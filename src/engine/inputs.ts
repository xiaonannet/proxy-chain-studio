import type { Client, Plan } from './model'

const controls = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/
const decimalHost = /^[\d.]+$/
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('配置格式错误，请重新导入完整方案。')
  }
  return value as Record<string, unknown>
}

function field(value: unknown, label: string): string {
  if (typeof value !== 'string' || controls.test(value)) {
    throw new Error(label + '格式错误，请检查是否含有换行或控制字符。')
  }
  return value
}

function list(value: unknown, label: string, normalize: (s: string) => string): string[] {
  if (!Array.isArray(value)) throw new Error('请检查' + label + '列表。')
  return [...new Set(value.map(item => normalize(field(item, label).trim())))]
}

function selector(name: string) {
  if (!name || /[,;#=]/.test(name)) throw new Error('节点或分组名称不能为空，请避开 , ; # = 分隔符。')
  return name
}

function nodeName(name: string) {
  if (/^(direct|reject(-.*)?|global|pass(-rule)?|compatible|dns)$/i.test(name)) {
    throw new Error('节点名称与内置策略冲突，请换一个名称。')
  }
  return selector(name)
}

function port(value: unknown) {
  if (typeof value === 'string' && /^\d{1,5}$/.test(value)) value = Number(value)
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error('落地端口必须是 1 到 65535 之间的整数。')
  }
  return value
}

// URL validates IPv6 and converts internationalized hostnames to ASCII. Reject
// its abbreviated, legacy octal and hexadecimal IPv4 spellings in user input.
function host(value: string, message: string) {
  const ipv6 = value.includes(':')
  const raw = ipv6 ? value.trim() : value.trim().replace(/\.$/, '')
  if (!raw || /[\s\\/?#@%]/.test(raw)) throw new Error(message)
  const address = ipv6 && !raw.startsWith('[') ? '[' + raw + ']' : raw
  if (ipv6 && !/^\[[\da-f:.]+\]$/i.test(address)) throw new Error(message)
  let parsed: URL
  try {
    parsed = new URL('http://' + address)
  } catch {
    throw new Error(message)
  }
  if (ipv6) return parsed.hostname.slice(1, -1)
  const result = parsed.hostname
  if (decimalHost.test(result) && raw !== result) throw new Error(message)
  if (result.length > 253 || !result.split('.').every(part => dnsLabel.test(part))) throw new Error(message)
  return result
}

function target(value: string, message: string) {
  if (!/^https?:\/\//i.test(value)) return host(value, message)
  const authority = /^https?:\/\/([^/?#]+)/i.exec(value)?.[1]
  if (!authority || /[@\\\s]/.test(authority)) throw new Error(message)
  try {
    const url = new URL(value)
    if (url.port === '0') throw new Error(message)
    return host(authority.replace(/:\d+$/, ''), message)
  } catch {
    throw new Error(message)
  }
}

function isIp(value: string) {
  return value.includes(':') || decimalHost.test(value)
}

function domain(value: string) {
  const message = '请输入有效域名或 HTTP(S) 网址，IP 地址请填入网段。'
  const name = target(value.replace(/^[*+]\./, ''), message)
  if (isIp(name)) throw new Error(message)
  return name
}

function ipNumber(ip: string): bigint {
  if (!ip.includes(':')) {
    return ip.split('.').reduce((sum, part) => (sum << 8n) + BigInt(part), 0n)
  }
  const [left, right] = ip.split('::')
  const head = left ? left.split(':') : []
  const tail = right ? right.split(':') : []
  const fill = Array(8 - head.length - tail.length).fill('0')
  return BigInt('0x' + [...head, ...fill, ...tail].map(word => word.padStart(4, '0')).join(''))
}

function contains(ip: string, cidr: string) {
  const [network, prefix] = cidr.split('/')
  if (network.includes(':') !== ip.includes(':')) return false
  const shift = BigInt((ip.includes(':') ? 128 : 32) - Number(prefix))
  return (ipNumber(ip) >> shift) === (ipNumber(network) >> shift)
}

const privateNetworks = [
  '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16',
  '::1/128', 'fc00::/7', 'fe80::/10',
]

function privateCidr(value: string) {
  const message = '内网直连仅接受私有、回环或链路本地网段，例如 10.0.0.0/8。'
  const match = /^([^/\s]+)\/(0|[1-9]\d{0,2})$/.exec(value)
  if (!match) throw new Error(message)
  const ip = host(match[1], message)
  const prefix = Number(match[2])
  const width = ip.includes(':') ? 128 : 32
  if (!isIp(ip) || prefix > width || !privateNetworks.some(range =>
    prefix >= Number(range.split('/')[1]) && contains(ip, range)
  )) throw new Error(message)
  const shift = BigInt(width - prefix)
  if (ipNumber(ip) !== (ipNumber(ip) >> shift << shift)) {
    throw new Error('请填写网段起始地址。单个地址请使用 /32 或 /128。')
  }
  return ip + '/' + prefix
}

function doh(value: string) {
  if (!value) return ''
  const message = 'AI DNS 请填写 HTTPS DoH 地址，去掉凭据和 # 代理参数。'
  if (!/^https:\/\//i.test(value) || /[\s#\\]/.test(value)) throw new Error(message)
  target(value, message)
  return new URL(value).href
}

function localDns(value: string) {
  if (!value || value === 'system') return value
  const message = '内网 DNS 请填写 IP 地址或选择系统 DNS。'
  const ip = host(value, message)
  if (!isIp(ip)) throw new Error(message)
  return ip
}

export function exitNode(input: unknown, client: Client): Plan['exit'] {
  const node = record(input)
  const name = nodeName(field(node.name, '落地名称').trim())
  if (client === 'shadowrocket') {
    return { name, type: 'socks5', server: '', port: 0, username: '', password: '' }
  }
  const type = node.type
  if (type !== 'socks5' && type !== 'http' && type !== 'https') throw new Error('请选择有效的落地协议。')
  const server = host(field(node.server, '落地服务器'), '请填写有效的落地服务器域名或 IP 地址。')
  const username = field(node.username, '用户名')
  const password = field(node.password, '密码')
  if (Boolean(username) !== Boolean(password)) throw new Error('落地用户名和密码需同时填写或同时留空。')
  return { name, type, server, port: port(node.port), username, password }
}

function hasSuffix(name: string, domains: Set<string>) {
  const labels = name.split('.')
  return labels.some((_, index) => domains.has(labels.slice(index).join('.')))
}

export function routes(data: Record<string, unknown>) {
  const aiDomains = list(data.aiDomains, '保护域名', domain)
  const intranetDomains = list(data.intranetDomains, '内网域名', domain)
  const intranetCidrs = list(data.intranetCidrs, '内网网段', privateCidr)
  const ai = new Set(aiDomains)
  const local = new Set(intranetDomains)
  if (aiDomains.some(d => hasSuffix(d, local)) || intranetDomains.some(d => hasSuffix(d, ai))) {
    throw new Error('内网直连与保护域名重叠，请移除重复域名或有冲突的上级域名。')
  }
  return { aiDomains, intranetDomains, intranetCidrs }
}

export function validateRelays(data: Record<string, unknown>) {
  const relayMode = data.relayMode
  if (relayMode !== 'auto' && relayMode !== 'fallback' && relayMode !== 'manual') {
    throw new Error('请选择有效的中转模式。')
  }
  const manual = field(data.manualNode, '手动中转节点').trim()
  const relayNames = list(data.relayNames, '中转节点', nodeName)
  const providerNames = list(data.providerNames, '节点提供器', selector)
  return { relayMode: relayMode as Plan['relayMode'], relayNames, providerNames, manualNode: manual ? nodeName(manual) : '' }
}

export function validateRouting(data: Record<string, unknown>) {
  const rules = routes(data)
  if (!rules.aiDomains.length) throw new Error('请至少选择一个服务或添加一个需要保护的域名。')
  return {
    ...rules,
    aiDns: doh(field(data.aiDns, 'AI DNS').trim()),
    intranetDns: localDns(field(data.intranetDns, '内网 DNS').trim()),
  }
}

// Rebuild the entire plan from known fields, including when decoding a QR payload.
export function validatePlan(input: unknown, client: Client): Plan {
  const data = record(input)
  return { exit: exitNode(data.exit, client), ...validateRelays(data), ...validateRouting(data) }
}

export function parseProxyUrl(text: string): Plan['exit'] {
  const value = field(text, '代理链接').trim()
  const match = /^(socks5|https?):\/\/(?:([^@/?#]*)@)?(\[[\da-f:.]+\]|[^:/?#@\s\\]+)(?::(\d+))?\/?(?:#(.*))?$/i.exec(value)
  if (!match) throw new Error('请粘贴完整的 socks5://、http:// 或 https:// 节点链接。')
  const [, scheme, auth, server, explicitPort, fragment] = match
  const type = scheme.toLowerCase() as Plan['exit']['type']
  const defaults = { socks5: 1080, http: 80, https: 443 }
  const split = auth?.indexOf(':') ?? -1
  if (auth !== undefined && split <= 0) throw new Error('节点认证请使用 用户名:密码 的格式。')
  let decoded
  try {
    decoded = {
      name: decodeURIComponent(fragment || server),
      username: auth ? decodeURIComponent(auth.slice(0, split)) : '',
      password: auth ? decodeURIComponent(auth.slice(split + 1)) : '',
    }
  } catch {
    throw new Error('节点链接的编码无效，请检查百分号转义。')
  }
  return exitNode({ ...decoded, type, server, port: explicitPort ?? defaults[type] }, 'verge')
}

export function matchRoute(input: string, plan: Plan): 'exit' | 'direct' | 'original' {
  const name = target(field(input, '测试目标').trim(), '请输入有效域名、网址或 IP 地址。')
  const rules = routes(record(plan))
  if (isIp(name)) return rules.intranetCidrs.some(cidr => contains(name, cidr)) ? 'direct' : 'original'
  if (hasSuffix(name, new Set(rules.aiDomains))) return 'exit'
  if (hasSuffix(name, new Set(rules.intranetDomains))) return 'direct'
  return 'original'
}
