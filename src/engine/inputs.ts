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
  const name = target(value.replace(/^[*+]?\./, ''), message)
  if (isIp(name)) throw new Error(message)
  return name
}

// Every entry matches its subdomains, so a registry suffix would send unrelated
// public sites DIRECT. Private single-label zones such as lan stay available.
const publicSuffix = /^(?:com|net|org|gov|edu|info|biz|(?:(?:com|net|org|gov|edu|co|ac)\.)?[a-z]{2})$/

function intranetDomain(value: string) {
  const name = domain(value)
  if (publicSuffix.test(name)) {
    throw new Error('内网域名 ' + name + ' 范围过大，会让无关的公网网站直连。请填写完整主域名，例如 corp.example。')
  }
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

function isNetworkStart(ip: string, prefix: number) {
  const shift = BigInt((ip.includes(':') ? 128 : 32) - prefix)
  return ipNumber(ip) === (ipNumber(ip) >> shift << shift)
}

function privateCidr(value: string) {
  const message = '内网直连仅接受私有、回环或链路本地网段，例如 10.0.0.0/8。公网地址请填入「直连公网 IP」。'
  const match = /^([^/\s]+)\/(0|[1-9]\d{0,2})$/.exec(value)
  if (!match) throw new Error(message)
  const ip = host(match[1], message)
  const prefix = Number(match[2])
  const width = ip.includes(':') ? 128 : 32
  if (!isIp(ip) || prefix > width || !privateNetworks.some(range =>
    prefix >= Number(range.split('/')[1]) && contains(ip, range)
  )) throw new Error(message)
  if (!isNetworkStart(ip, prefix)) {
    throw new Error('请填写网段起始地址。单个地址请使用 /32 或 /128。')
  }
  return ip + '/' + prefix
}

// These destinations see the device's own address. Keep each entry narrow, and
// leave private ranges to the field above so a typo cannot pass in either one.
function publicCidr(value: string) {
  const message = '直连公网 IP 仅接受 IPv4 地址或 /24 至 /32 网段，不含端口，例如 203.0.113.10。'
  const match = /^([\d.]+)(?:\/(2[4-9]|3[0-2]))?$/.exec(value)
  if (!match) throw new Error(message)
  const ip = host(match[1], message)
  const first = Number(ip.split('.')[0])
  if (first === 0 || first >= 224) throw new Error(message)
  const prefix = Number(match[2] ?? 32)
  if (privateNetworks.some(range => contains(ip, range))) {
    throw new Error('直连公网 IP 不含私有地址，请将 ' + ip + '/' + prefix + ' 填入「直连网段」。')
  }
  if (!isNetworkStart(ip, prefix)) {
    throw new Error('直连公网 IP 的网段请填写起始地址，例如 203.0.113.0/24。单个地址省略斜杠即可。')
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

function scopedDomain(value: string, label: string) {
  try {
    return intranetDomain(value)
  } catch (error) {
    throw new Error(label + '：' + (error as Error).message)
  }
}

function nameserver(value: unknown) {
  const input = field(value, 'DNS 服务器').trim()
  if (input === 'system') return input
  const message = 'DNS 服务器请填写 IP、system，或 UDP、TCP、DoT、DoH、DoQ 地址。'
  const fragment = input.lastIndexOf('#')
  const address = fragment < 0 ? input : input.slice(0, fragment)
  const proxy = fragment < 0 ? '' : input.slice(fragment + 1).trim()
  if (!address || (fragment >= 0 && (!proxy || /[\s,;#]/.test(proxy)))) throw new Error(message)
  if (!address.includes('://')) {
    const ip = host(address, message)
    if (!isIp(ip)) throw new Error(message)
    return ip + (proxy ? '#' + proxy : '')
  }
  const match = /^([a-z][a-z\d+.-]*):\/\//i.exec(address)
  if (!match || !['udp', 'tcp', 'tls', 'https', 'quic', 'h3'].includes(match[1]!.toLowerCase())) {
    throw new Error(message)
  }
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw new Error(message)
  }
  if (!url.hostname || url.username || url.password || url.port === '0') throw new Error(message)
  host(url.hostname.replace(/^\[|\]$/g, ''), message)
  return address + (proxy ? '#' + proxy : '')
}

function dnsPolicies(value: unknown) {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error('请检查 DNS 策略列表。')
  const assigned = new Set<string>()
  const result: NonNullable<Plan['dnsPolicies']> = []
  for (const entry of value) {
    const item = record(entry)
    const domains = list(item.domains, 'DNS 匹配域名', value => scopedDomain(value, 'DNS 策略域名'))
    const servers = list(item.servers, 'DNS 服务器', nameserver)
    if (!domains.length && !servers.length) continue
    if (!domains.length || !servers.length) {
      throw new Error('DNS 策略需要同时填写匹配域名和至少一个 DNS 服务器。')
    }
    for (const name of domains) {
      if (assigned.has(name)) throw new Error('DNS 域名 ' + name + ' 被多个策略重复配置。')
      assigned.add(name)
    }
    result.push({ domains, servers })
  }
  return result
}

function fakeIpRealDomains(value: unknown) {
  if (value === undefined) return undefined
  return list(value, 'Fake-IP 真 IP 域名', value => scopedDomain(value, 'Fake-IP 域名'))
}

function hostAddress(value: unknown) {
  const message = 'Host 映射地址请填写 IPv4 或 IPv6 地址，不含端口。'
  const ip = host(field(value, 'Host 映射地址').trim(), message)
  if (!isIp(ip)) throw new Error(message)
  return ip
}

function hostMappingLines(value: unknown) {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error('Host 映射需要使用逐行列表。')
  const result: { host: string; addresses: string[] }[] = []
  for (const entry of value) {
    const line = field(entry, 'Host 映射').trim()
    if (!line) continue
    const match = /^([^=,\s:]+)\s*(?:=|:|,|\s)\s*(.+)$/.exec(line)
    if (!match) throw new Error('Host 映射请使用「域名 = IP」格式，每行一条。')
    const name = scopedDomain(match[1]!, 'Host 映射域名')
    const addresses = [...new Set(match[2]!.split(/[,\s]+/).map(hostAddress))]
    const existing = result.find(item => item.host === name)
    if (existing) existing.addresses = [...new Set([...existing.addresses, ...addresses])]
    else result.push({ host: name, addresses })
  }
  return result
}

function normalizeHostMappings(value: unknown) {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) throw new Error('Host 映射列表格式错误。')
  const lines: string[] = []
  for (const entry of value) {
    const item = record(entry)
    if (!Array.isArray(item.addresses)) throw new Error('Host 映射地址需要使用列表格式。')
    const name = field(item.host, 'Host 域名')
    for (const address of item.addresses) lines.push(name + ' = ' + field(address, 'Host 地址'))
  }
  return hostMappingLines(lines)
}

function dnsSettings(data: Record<string, unknown>, client: Client, intranetDomains: string[]) {
  const policies = dnsPolicies(data.dnsPolicies)
  const realDomains = fakeIpRealDomains(data.fakeIpRealDomains)
  const hosts = normalizeHostMappings(data.hostMappings)
  const draftHosts = hostMappingLines(data.hostMappingLines)
  const mergedHosts = [...(hosts ?? [])]
  for (const item of draftHosts) {
    const existing = mergedHosts.find(entry => entry.host === item.host)
    if (existing) existing.addresses = [...new Set([...existing.addresses, ...item.addresses])]
    else mergedHosts.push(item)
  }
  const hasAdvancedSettings = !!(
    (policies && policies.some(item =>
      item.domains.length > 0 && (item.domains.some(name => !intranetDomains.includes(name)) || item.servers.length > 1)))
    || realDomains?.length || mergedHosts.length
  )
  if (client === 'shadowrocket' && hasAdvancedSettings) {
    throw new Error('多 DNS 策略、Fake-IP 过滤和精确 Host 映射仅支持 Clash Verge 与 Mihomo。')
  }
  return {
    ...(policies ? { dnsPolicies: policies } : {}),
    ...(realDomains ? { fakeIpRealDomains: realDomains } : {}),
    ...(mergedHosts.length ? { hostMappings: mergedHosts } : {}),
  }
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

function findSuffix(name: string, domains: Set<string>) {
  const labels = name.split('.')
  return labels.map((_, index) => labels.slice(index).join('.')).find(suffix => domains.has(suffix))
}

export function validateExits(data: Record<string, unknown>, client: Client) {
  const extras = data.extraExits ?? []
  if (!Array.isArray(extras)) throw new Error('请检查落地列表。')
  const names = new Set<string>()
  const nodes = [data.exit, ...extras].map((input, index) => {
    try {
      const node = exitNode(input, client)
      const key = node.name.toLowerCase()
      if (names.has(key)) throw new Error('落地名称已使用，请换一个名称。')
      names.add(key)
      return node
    } catch (error) {
      if (!extras.length) throw error
      const name = (input as { name?: unknown } | null)?.name
      const label = (typeof name === 'string' && name.trim()) || '落地 ' + (index + 1)
      throw new Error(label + ' · ' + (error as Error).message)
    }
  })
  return nodes
}

function domainAssignments(data: Record<string, unknown>, domains: string[]) {
  if (data.domainExits === undefined) return {}
  const maxExit = 1 + (Array.isArray(data.extraExits) ? data.extraExits.length : 0)
  const targets = new Set(domains)
  const assigned = new Map<string, number>()
  for (const [raw, index] of Object.entries(record(data.domainExits))) {
    const name = domain(field(raw, '分流域名').trim())
    if (!targets.has(name) || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index > maxExit) {
      throw new Error('请为保护域名选择有效的落地节点。')
    }
    if (!index || (assigned.has(name) && assigned.get(name) !== index)) {
      throw new Error('同一域名分配了多个落地，请检查服务预设和自定义域名。')
    }
    assigned.set(name, index)
  }
  return { domainExits: Object.fromEntries(assigned) }
}

export function routes(data: Record<string, unknown>) {
  const aiDomains = list(data.aiDomains, '保护域名', domain)
  const intranetDomains = list(data.intranetDomains, '内网域名', intranetDomain)
  const intranetCidrs = list(data.intranetCidrs, '内网网段', privateCidr)
  const directIps = list(data.directIps ?? [], '直连公网 IP', publicCidr)
  const ai = new Set(aiDomains)
  const local = new Set(intranetDomains)
  const overlap = (lan: string, guarded: string) =>
    new Error('内网域名 ' + lan + ' 与保护域名 ' + guarded + ' 重叠，请移除重复域名或有冲突的上级域名。')
  for (const name of aiDomains) {
    const parent = findSuffix(name, local)
    if (parent) throw overlap(parent, name)
  }
  for (const name of intranetDomains) {
    const parent = findSuffix(name, ai)
    if (parent) throw overlap(name, parent)
  }
  return {
    aiDomains, intranetDomains, intranetCidrs, ...(directIps.length ? { directIps } : {}),
    ...domainAssignments(data, aiDomains),
  }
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

export function validateDnsSettings(data: Record<string, unknown>, client: Client) {
  const routing = validateRouting(data)
  return dnsSettings(data, client, routing.intranetDomains)
}

// Rebuild the entire plan from known fields, including when decoding a QR payload.
export function validatePlan(input: unknown, client: Client): Plan {
  const data = record(input)
  const [exit, ...extraExits] = validateExits(data, client)
  const routing = validateRouting(data)
  const dns = validateDnsSettings(data, client)
  return {
    exit, ...(extraExits.length ? { extraExits } : {}),
    ...validateRelays(data), ...routing, ...dns,
  }
}

export function parseProxyUrl(text: string): Plan['exit'] {
  const value = field(text, '代理链接').trim()
  // Split before decoding so escaped delimiters remain part of the credentials.
  const provider = /^(?:socks5:\/\/)?(\[[\da-f:.]+\]|[^:/?#@\s\\]+):(\d+):([^:/?#@\s\\]+):([^:/?#@\s\\]+)$/i.exec(value)
  if (provider) {
    const [, server, port, username, password] = provider
    return exitNode({
      name: '住宅出口', type: 'socks5', server, port,
      username: decodePart(username), password: decodePart(password),
    }, 'verge')
  }
  const match = /^(socks5|https?):\/\/(?:([^@/?#]*)@)?(\[[\da-f:.]+\]|[^:/?#@\s\\]+)(?::(\d+))?\/?(?:#(.*))?$/i.exec(value)
  if (!match) throw new Error('请检查代理链接，或按 地址:端口:用户名:密码 填写 SOCKS5 节点。')
  const [, scheme, auth, server, explicitPort, fragment] = match
  const type = scheme.toLowerCase() as Plan['exit']['type']
  const defaults = { socks5: 1080, http: 80, https: 443 }
  const split = auth?.indexOf(':') ?? -1
  if (auth !== undefined && split <= 0) throw new Error('节点认证请使用 用户名:密码 的格式。')
  // A raw @ in a four-part credential could redirect the login to a different host.
  if (type === 'socks5' && auth && /^(?:\[[\da-f:.]+\]|[^:]+):\d+:/i.test(auth)) {
    throw new Error('链接中的分隔符有歧义，请将账号或密码中的特殊字符进行 URL 编码。')
  }
  return exitNode({
    type, server, port: explicitPort ?? defaults[type],
    name: decodePart(fragment || (auth ? '住宅出口' : server)),
    username: auth ? decodePart(auth.slice(0, split)) : '',
    password: auth ? decodePart(auth.slice(split + 1)) : '',
  }, 'verge')
}

function decodePart(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error('节点链接的编码无效，请检查百分号转义。')
  }
}

export function resolveRoute(input: string, plan: Plan) {
  const name = target(field(input, '测试目标').trim(), '请输入有效域名、网址或 IP 地址。')
  const rules = routes(record(plan))
  if (isIp(name)) {
    return [...rules.intranetCidrs, ...(rules.directIps ?? [])].some(cidr => contains(name, cidr)) ? 'direct' : 'original'
  }
  const suffixes = new Set(rules.aiDomains)
  const labels = name.split('.')
  for (let i = 0; i < labels.length; i++) {
    const suffix = labels.slice(i).join('.')
    if (suffixes.has(suffix)) return rules.domainExits?.[suffix] ?? 1
  }
  return findSuffix(name, new Set(rules.intranetDomains)) ? 'direct' : 'original'
}

export function matchRoute(input: string, plan: Plan): 'exit' | 'direct' | 'original' {
  const result = resolveRoute(input, plan)
  return typeof result === 'number' ? 'exit' : result
}
