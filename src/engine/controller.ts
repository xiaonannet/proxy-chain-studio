export interface Controller {
  address: string
  secret: string
}

export interface ChainInfo {
  group: string
  exit: string
  relay: string
  nodes: string[]
  nodeProviders: Record<string, string>
  mode: string
}

type Entry = Record<string, unknown>

function record(value: unknown): Entry {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Entry : {}
}

function endpoint(address: string) {
  // Check the raw spelling before URL normalization can expand e.g. "127.1".
  const match = /^(https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):([1-9]\d{0,4}))\/?$/i.exec(address.trim())
  if (!match || Number(match[2]) > 65535) {
    throw new Error('仅允许使用本机控制器地址，请填写协议和端口，例如 http://127.0.0.1:9090。')
  }
  return match[1]
}

function segment(name: string) {
  if (!name.trim() || name === '.' || name === '..' || /[\x00-\x1f\x7f]/.test(name)) {
    throw new Error('无效的节点或提供器名称。')
  }
  try {
    return encodeURIComponent(name)
  } catch {
    throw new Error('节点或提供器名称的编码无效。')
  }
}

class ControllerError extends Error {}

async function read(controller: Controller, path: string, signal: AbortSignal, timeout = 4500) {
  const url = endpoint(controller.address) + path
  const deadline = AbortSignal.timeout(timeout)
  const cancel = AbortSignal.any([signal, deadline])
  try {
    cancel.throwIfAborted()
    const reply = await fetch(url, {
      method: 'GET',
      headers: controller.secret ? { Authorization: 'Bearer ' + controller.secret } : {},
      signal: cancel,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    if (reply.status === 401 || reply.status === 403) throw new ControllerError('控制器拒绝访问，请检查密钥和访问权限。')
    if (reply.status === 404) throw new ControllerError('控制器找不到该节点或接口，请重新读取当前配置。')
    if (reply.status === 504) throw new ControllerError('节点测速超时，请检查链路。')
    if (reply.status === 503) throw new ControllerError('测速请求失败，请检查节点和测试地址的可达性。')
    if (!reply.ok) throw new ControllerError('控制器请求失败（HTTP ' + reply.status + '）。')
    return record(await reply.json())
  } catch (error) {
    if (signal.aborted) throw new DOMException('已取消检测。', 'AbortError')
    if (deadline.aborted) throw new Error('本机控制器响应超时。')
    if (error instanceof ControllerError) throw error
    if (error instanceof SyntaxError) throw new Error('本机服务返回的内容不是有效的控制器数据。')
    throw new Error('无法连接本机控制器，请检查地址、浏览器本地网络权限和控制器的跨域设置。')
  }
}

const builtIn = /^(?:DIRECT|REJECT(?:-?DROP)?|COMPATIBLE|PASS(?:-?RULE)?|DNS|REMATCH|GLOBAL)$/i

function members(group: Entry): string[] {
  return Array.isArray(group.all) ? group.all.filter(name => typeof name === 'string' && name.trim()) : []
}

function selected(group: Entry) {
  const name = group.now
  if (typeof name !== 'string' || builtIn.test(name) || !members(group).includes(name)) return ''
  return name
}

function leaf(proxy: Entry) {
  return typeof proxy.type === 'string' && !!proxy.type && !builtIn.test(proxy.type)
    && !proxy.all && !proxy.now && !proxy['dialer-proxy']
}

// /proxies only carries top-level nodes. Provider members require the
// provider-scoped healthcheck endpoint, even when listed in a selector.
function matchChain(group: string, proxies: Entry, providers: Entry) {
  const prefix = group.slice(0, -'固定出口'.length)
  const fixed = record(proxies[group])
  const exit = selected(fixed)
  const selector = prefix + '中转选择'
  const relayGroup = record(proxies[selector])
  const strategy = selected(relayGroup)
  const manual = record(proxies[prefix + '手动选择'])
  const relay = selected(record(proxies[strategy]))
  if (fixed.type !== 'Selector' || members(fixed).length !== 1 || !exit.startsWith(prefix)) return
  if (relayGroup.type !== 'Selector' || manual.type !== 'Selector' || !relay) return
  if (!['自动优选', '故障切换', '手动选择'].some(mode => strategy === prefix + mode)) return

  const landing = record(providers[prefix + '落地节点']).proxies
  const target = Array.isArray(landing) && landing.length === 1 ? record(landing[0]) : record(proxies[exit])
  if (target.name !== exit || target['dialer-proxy'] !== selector || !/^(socks5|https?)$/i.test(String(target.type))) return

  const nodeProviders: Record<string, string> = Object.create(null)
  const allowed = new Set(members(manual).filter(name => name !== exit && !builtIn.test(name)))
  const nodes = new Set<string>()
  for (const name of allowed) {
    if (leaf(record(proxies[name]))) nodes.add(name)
  }
  for (const [id, source] of Object.entries(providers)) {
    const provider = record(source)
    if (provider.vehicleType === 'Compatible' || !Array.isArray(provider.proxies)) continue
    for (const value of provider.proxies) {
      const node = record(value)
      const name = node.name
      if (typeof name !== 'string' || !allowed.has(name) || !leaf(node)) continue
      // Prefer the isolated PCS provider over the same subscription's
      // unfiltered copy. Static proxies are ordered first in the selector.
      if (nodes.has(name) && (!nodeProviders[name] || !id.startsWith(prefix + '中转源 '))) continue
      nodeProviders[name] = id
      nodes.add(name)
    }
  }
  if (!nodes.has(relay)) return
  return { group, exit, relay, nodes: [...allowed].filter(name => nodes.has(name)), nodeProviders }
}

export async function readChain(controller: Controller, signal: AbortSignal): Promise<ChainInfo> {
  const proxies = record((await read(controller, '/proxies', signal)).proxies)
  const groups = Object.keys(proxies).filter(name => /^PCS(?: \d+)? · 固定出口$/.test(name))
  if (!groups.length) throw new Error('未找到 PCS 固定出口，请先在客户端启用生成的配置并检查中转节点。')
  const [metadata, settings] = await Promise.all([
    read(controller, '/providers/proxies', signal),
    read(controller, '/configs', signal),
  ])
  const providers = record(metadata.providers)
  const chains = groups.map(group => matchChain(group, proxies, providers)).filter(chain => !!chain)
  if (!chains.length) throw new Error('未找到有效的 PCS 代理链，请检查落地绑定和中转选择是否可用。')
  if (chains.length > 1) throw new Error('检测到多条 PCS 代理链，请仅启用一套配置后重新检测。')
  const mode = String(settings.mode || '').toLowerCase()
  return { ...chains[0], mode: ['rule', 'global', 'direct'].includes(mode) ? mode : 'unknown' }
}

export async function measureDelay(controller: Controller, name: string, signal: AbortSignal, provider?: string): Promise<number> {
  if (builtIn.test(name)) throw new Error('请选择代理节点或固定出口进行测速。')
  const path = provider === undefined
    ? '/proxies/' + segment(name) + '/delay'
    : '/providers/proxies/' + segment(provider) + '/' + segment(name) + '/healthcheck'
  const query = new URLSearchParams({
    url: 'https://www.gstatic.com/generate_204',
    timeout: '8000',
    expected: '204',
  })
  const { delay } = await read(controller, path + '?' + query, signal, 10000)
  if (typeof delay !== 'number' || !Number.isSafeInteger(delay) || delay < 1) {
    throw new Error('控制器未返回有效延迟。')
  }
  return delay
}
