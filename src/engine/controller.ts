export interface Controller {
  address: string
  secret: string
}

export interface ChainInfo {
  group: string
  exit: string
  exitType: string
  relay: string
  nodes: string[]
  nodeProviders: Record<string, string>
  nodeTypes: Record<string, string>
  mode: string
}

export interface ChainOption {
  group: string
  index: number
  chain?: ChainInfo
}

// Measurements are only comparable within the same set of client bindings.
export function sameBindings(before: ChainOption[], after: ChainOption[]) {
  return before.length === after.length && before.every((option, i) => {
    const next = after[i]
    if (option.group !== next.group || option.index !== next.index) return false
    const a = option.chain
    const b = next.chain
    if (!a || !b) return a === b
    return a.exit === b.exit && a.exitType === b.exitType && a.relay === b.relay && a.mode === b.mode
      && a.nodes.length === b.nodes.length
      && a.nodes.every((name, j) => name === b.nodes[j] && a.nodeProviders[name] === b.nodeProviders[name]
        && a.nodeTypes[name] === b.nodeTypes[name])
  })
}

export type DelayResult = number | string

export function summarizeDelays(results: Iterable<DelayResult>) {
  let min = Infinity
  let max = 0
  let successes = 0
  let failures = 0
  for (const value of results) {
    if (typeof value === 'number') {
      successes++
      min = Math.min(min, value)
      max = Math.max(max, value)
    } else failures++
  }
  return { min: successes ? min : undefined, max, successes, failures }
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
const fixedGroup = /^(PCS(?: \d+)? · )固定出口(?: ([2-9]|[1-9]\d+))?$/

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
function relayInfo(prefix: string, proxies: Entry, providers: Entry) {
  const selector = prefix + '中转选择'
  const relayGroup = record(proxies[selector])
  const strategy = selected(relayGroup)
  const manual = record(proxies[prefix + '手动选择'])
  const relay = selected(record(proxies[strategy]))
  if (relayGroup.type !== 'Selector' || manual.type !== 'Selector' || !relay) return
  if (!['自动优选', '故障切换', '手动选择'].some(mode => strategy === prefix + mode)) return

  const nodeProviders: Record<string, string> = Object.create(null)
  const nodeTypes: Record<string, string> = Object.create(null)
  const allowed = new Set(members(manual).filter(name => !builtIn.test(name)))
  const nodes = new Set<string>()
  for (const name of allowed) {
    const node = record(proxies[name])
    if (!leaf(node)) continue
    nodes.add(name)
    nodeTypes[name] = String(node.type)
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
      nodeTypes[name] = String(node.type)
      nodes.add(name)
    }
  }
  if (!nodes.has(relay)) return
  return { relay, nodes: [...allowed].filter(name => nodes.has(name)), nodeProviders, nodeTypes }
}

function boundExit(prefix: string, option: ChainOption, proxies: Entry, providers: Entry) {
  const fixed = record(proxies[option.group])
  const exit = selected(fixed)
  if (fixed.type !== 'Selector' || members(fixed).length !== 1 || !exit.startsWith(prefix)) return
  const suffix = option.index === 1 ? '' : ' ' + option.index
  const provider = providers[prefix + '落地节点' + suffix]
  let target: Entry
  if (provider === undefined) {
    // A legacy, unnumbered group may reference a top-level landing node.
    if (option.index !== 1) return
    target = record(proxies[exit])
  } else {
    const entries = record(provider).proxies
    if (!Array.isArray(entries) || entries.length !== 1) return
    target = record(entries[0])
  }
  if (target.name !== exit || target['dialer-proxy'] !== prefix + '中转选择') return
  const exitType = String(target.type).toLowerCase()
  if (/^(socks5|https?)$/.test(exitType)) return { exit, exitType }
}

export async function readChainOptions(controller: Controller, signal: AbortSignal): Promise<ChainOption[]> {
  const proxies = record((await read(controller, '/proxies', signal)).proxies)
  const namespaces = new Map<string, ChainOption[]>()
  for (const group of Object.keys(proxies)) {
    const match = fixedGroup.exec(group)
    if (!match) continue
    const index = Number(match[2] ?? 1)
    if (!Number.isSafeInteger(index)) continue
    const options = namespaces.get(match[1]) ?? []
    options.push({ group, index })
    namespaces.set(match[1], options)
  }
  if (!namespaces.size) throw new Error('未找到 PCS 固定出口，请先在客户端启用生成的配置并检查中转节点。')
  const [metadata, settings] = await Promise.all([
    read(controller, '/providers/proxies', signal),
    read(controller, '/configs', signal),
  ])
  const providers = record(metadata.providers)
  const currentMode = String(settings.mode || '').toLowerCase()
  const mode = ['rule', 'global', 'direct'].includes(currentMode) ? currentMode : 'unknown'
  let matched: ChainOption[] | undefined
  for (const [prefix, options] of namespaces) {
    const shared = relayInfo(prefix, proxies, providers)
    if (!shared) continue
    for (const option of options) {
      const landing = boundExit(prefix, option, proxies, providers)
      if (landing && !shared.nodes.includes(landing.exit)) option.chain = { ...shared, group: option.group, ...landing, mode }
    }
    if (!options.some(option => option.chain)) continue
    if (matched) throw new Error('检测到多套 PCS 配置，请仅启用一套配置后重新检测。')
    matched = options
  }
  if (!matched) throw new Error('未找到有效的 PCS 代理链，请检查落地绑定和中转选择是否可用。')
  return matched.sort((a, b) => a.index - b.index)
}

export async function readChain(controller: Controller, signal: AbortSignal, index = 1): Promise<ChainInfo> {
  const options = await readChainOptions(controller, signal)
  const chain = options.find(option => option.index === index)?.chain
  if (!chain) throw new Error('选定的落地不存在或不可用，请核对客户端绑定。')
  return chain
}

export async function measureDelay(controller: Controller, name: string, signal: AbortSignal, provider?: string): Promise<number> {
  if (builtIn.test(name)) throw new Error('请选择代理节点或固定出口进行测速。')
  const path = provider === undefined
    ? '/proxies/' + segment(name) + '/delay'
    : '/providers/proxies/' + segment(provider) + '/' + segment(name) + '/healthcheck'
  const timeout = fixedGroup.test(name) ? 15000 : 8000
  const query = new URLSearchParams({
    url: 'https://www.gstatic.com/generate_204',
    timeout: String(timeout),
    expected: '204',
  })
  const { delay } = await read(controller, path + '?' + query, signal, timeout + 2000)
  if (typeof delay !== 'number' || !Number.isSafeInteger(delay) || delay < 1) {
    throw new Error('控制器未返回有效延迟。')
  }
  return delay
}
