import { stringify } from 'yaml'
import { isSubscriptionNotice } from './mihomo'
import { exitNode, parseProxyUrl } from './inputs'

type Options = Record<string, unknown>
type ProxyEntry = Options & { type: string; name: string; server: string; port: number }

const groupName = '订阅节点'
const reserved = /^(?:direct|reject(?:-.*)?|pass(?:-rule)?|global|compatible|dns|订阅节点)$/i
const controls = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const ciphers = new Set([
  'aes-128-gcm', 'aes-192-gcm', 'aes-256-gcm', 'chacha20-ietf-poly1305', 'xchacha20-ietf-poly1305',
  '2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm', '2022-blake3-chacha20-poly1305',
])

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('无法识别该节点。')
}

function decodeBase64(value: string) {
  const data = atob(value.replaceAll('-', '+').replaceAll('_', '/'))
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(data, ch => ch.charCodeAt(0)))
}

function endpoint(server: unknown, port: unknown) {
  const valid = exitNode({ server, port, name: '校验', type: 'socks5', username: '', password: '' }, 'mihomo')
  return { server: valid.server, port: valid.port }
}

function text(value: unknown) {
  if (value == null) return ''
  requireValid(typeof value === 'string' && !controls.test(value))
  return value
}

// A node's remark is also a selector entry. Avoid leaking its credentials when
// an upstream subscription puts the whole link or user ID in the remark.
function nodeLabel(remark: string, ...secrets: string[]) {
  const name = remark.trim()
  if (reserved.test(name) || /:\/\/|[@#=;,，]/.test(name)) return ''
  if (secrets.some(secret => secret && (name === secret || (secret.length >= 4 && name.includes(secret))))) return ''
  return name
}

function transport(network: string, host: string, path: string): Options {
  if (!network || network === 'tcp') return { network: 'tcp' }
  if (network === 'grpc') return { network, 'grpc-opts': { 'grpc-service-name': path } }
  requireValid(network === 'ws' && !host.includes(','))
  const ws: Options = { path: path || '/' }
  if (host) ws.headers = { Host: host }
  return { network, 'ws-opts': ws }
}

function tlsFields(sni: string, alpn: string, fingerprint: string, key = 'servername'): Options {
  const options: Options = {}
  if (sni) options[key] = sni
  if (alpn) options.alpn = alpn.split(',').filter(Boolean)
  if (fingerprint) options['client-fingerprint'] = fingerprint
  return options
}

function vmess(payload: string, remark: string): ProxyEntry {
  const node = JSON.parse(decodeBase64(payload))
  const id = text(node.id)
  const alterId = Number(node.aid ?? 0)
  const cipher = text(node.scy) || 'auto'
  requireValid(uuid.test(id) && Number.isSafeInteger(alterId) && alterId >= 0 && alterId <= 65535)
  requireValid(['auto', 'aes-128-gcm', 'chacha20-poly1305', 'none', 'zero'].includes(cipher))
  requireValid(['', 'none'].includes(text(node.type)))
  const tls = text(node.tls).toLowerCase()
  requireValid(['', 'tls', 'none'].includes(tls) && !node.security && !node.pbk && !node.pinSHA256)
  requireValid(tls === 'tls' || (!node.sni && !node.alpn && !node.fp))
  requireValid(!node.allowInsecure || node.allowInsecure === '0' || node.allowInsecure === 'false')
  return {
    type: 'vmess', name: nodeLabel(remark || text(node.ps), id, payload), ...endpoint(node.add, node.port),
    uuid: id, alterId, cipher, udp: true, tls: tls === 'tls',
    ...transport(text(node.net), text(node.host), text(node.path)),
    ...tlsFields(text(node.sni), text(node.alpn), text(node.fp)),
  }
}

function shadowsocks(auth: string) {
  const decoded = auth.includes(':') ? auth : decodeBase64(auth)
  const split = decoded.indexOf(':')
  const cipher = decoded.slice(0, split)
  const password = text(decoded.slice(split + 1))
  requireValid(split > 0 && ciphers.has(cipher) && password)
  if (cipher.startsWith('2022-')) {
    const length = cipher.includes('128') ? 16 : 32
    requireValid(password.split(':').every(key => atob(key).length === length))
  }
  return { cipher, password }
}

function checkParams(params: URLSearchParams, allowed: string[]) {
  const keys = new Set(allowed)
  for (const [key, value] of params) {
    requireValid(keys.delete(key) && !controls.test(value) && !value.includes('\uFFFD'))
  }
}

function proxyOptions(type: string, auth: string, params: URLSearchParams): Options {
  const query = (key: string) => params.get(key) || ''
  if (type === 'ss') {
    checkParams(params, ['group'])
    return shadowsocks(auth)
  }
  const verification = ['allowInsecure', 'insecure', 'skip-cert-verify']
  for (const name of verification) requireValid(['', 'false', '0'].includes(query(name)))
  const sni = query('sni') || query('peer') || query('servername')
  if (query('servername')) requireValid(query('servername').toLowerCase() === sni.toLowerCase())
  if (type === 'hysteria2') {
    checkParams(params, [...verification, 'sni', 'obfs', 'obfs-password', 'alpn'])
    const obfs = query('obfs')
    requireValid(!obfs || (obfs === 'salamander' && query('obfs-password')))
    return {
      password: auth, ...tlsFields(sni, query('alpn'), '', 'sni'),
      ...(obfs ? { obfs, 'obfs-password': query('obfs-password') } : {}),
    }
  }
  requireValid(type === 'trojan' || type === 'vless')
  const shared = ['security', 'type', 'sni', 'peer', 'alpn', 'fp', 'headerType', 'host', 'path', 'serviceName', 'mode']
  const vless = ['encryption', 'pbk', 'sid', 'spx', 'flow', 'packetEncoding', 'servername']
  checkParams(params, [...verification, ...shared, ...(type === 'vless' ? vless : [])])
  const network = query('type') || 'tcp'
  // Some providers emit the gRPC mode on TCP links, where it has no effect.
  const tcpDefault = type === 'vless' && network === 'tcp' && query('mode') === 'multi'
  requireValid(['', 'none'].includes(query('headerType')) && (tcpDefault || ['', 'gun'].includes(query('mode'))))
  const security = query('security')
  const tls = tlsFields(sni, query('alpn'), query('fp'), type === 'trojan' ? 'sni' : 'servername')
  const net = transport(network, query('host'), network === 'grpc' ? query('serviceName') : query('path'))
  if (type === 'trojan') {
    requireValid(!security || security === 'tls')
    return { password: auth, ...net, ...tls }
  }
  requireValid(uuid.test(auth) && ['', 'none'].includes(query('encryption')))
  requireValid(['', 'none', 'tls', 'reality'].includes(security))
  const packet = query('packetEncoding') || 'xudp'
  requireValid(['none', 'packet', 'xudp'].includes(packet))
  const secure = security === 'tls' || security === 'reality'
  requireValid(secure || (!sni && !query('fp') && !query('alpn')))
  const opts: Options = { uuid: auth, tls: secure, ...net, ...tls }
  if (packet !== 'none') opts[packet === 'packet' ? 'packet-addr' : 'xudp'] = true
  if (query('flow')) {
    requireValid(secure && network === 'tcp' && query('flow') === 'xtls-rprx-vision')
    opts.flow = query('flow')
  }
  if (security === 'reality') {
    const key = query('pbk')
    const sid = query('sid')
    requireValid(sni && /^[\w-]{43}$/.test(key) && /^(?:[a-f0-9]{2}){0,8}$/i.test(sid))
    opts['reality-opts'] = { 'public-key': key, 'short-id': sid }
    opts['client-fingerprint'] ||= 'chrome'
  } else requireValid(!query('pbk') && !query('sid') && !query('spx'))
  return opts
}

function parseLink(line: string): ProxyEntry {
  const match = /^([\w+-]+):\/\/([^?#]+)(?:\?([^#]*))?(?:#(.*))?$/.exec(line)
  requireValid(match)
  const [, scheme, body, query, tag] = match
  const type = /^hy2$/i.test(scheme) ? 'hysteria2' : scheme.toLowerCase()
  const remark = text(decodeURIComponent(tag || ''))
  if (type === 'socks5') {
    requireValid(!query)
    const { server, port, username, password } = parseProxyUrl('socks5://' + body)
    return { type, server, port, username, password, name: nodeLabel(remark, username, password) }
  }
  if (type === 'vmess') {
    requireValid(!query)
    return vmess(body, remark)
  }
  // Legacy Shadowsocks encodes the whole authority instead of just userinfo.
  const legacy = type === 'ss' && !body.includes('@')
  const authority = legacy ? decodeBase64(body) : body
  const at = authority.lastIndexOf('@')
  requireValid(at > 0)
  const raw = authority.slice(0, at)
  const auth = text(legacy ? raw : decodeURIComponent(raw))
  const location = /^(\[[\da-fA-F:.]+\]|[^:/@]+)(?::(\d+))?\/?$/.exec(authority.slice(at + 1))
  requireValid(location && auth)
  const address = endpoint(location[1], location[2] ?? (type === 'hysteria2' ? 443 : undefined))
  const opts = proxyOptions(type, auth, new URLSearchParams(query))
  const name = nodeLabel(remark, text(opts.password ?? opts.uuid), raw, text(opts['obfs-password']))
  return { type, name, ...address, udp: true, ...opts }
}

export function parseNodeList(text: string, includeNotices = false) {
  const lines = text.split(/\r\n?|\n/).map(line => line.trim()).filter(line => line && !/^[#;]/.test(line))
  // Complete profiles may have standalone URLs inside scripts or multiline YAML.
  if (lines.some(line => /^(?:\[|\{|[\w-]+:(?!\/\/))/.test(line))) return
  if (!lines.some(line => /^[a-z][\w+.-]*:\/\//i.test(line))) return
  const proxies: ProxyEntry[] = []
  const names = new Set<string>()
  const ordinaryNames: string[] = []
  const counts = new Map<string, number>()
  let notices = 0
  for (const line of lines) {
    try {
      const proxy = parseLink(line)
      const notice = isSubscriptionNotice(proxy.name)
      if (notice) {
        notices++
        if (!includeNotices) continue
      }
      const base = proxy.name || proxy.type.toUpperCase() + ' ' + (proxies.length + 1)
      let count = counts.get(base) || 1
      proxy.name = base
      while (names.has(proxy.name)) {
        count += 1
        proxy.name = base + ' (' + count + ')'
      }
      counts.set(base, count)
      names.add(proxy.name)
      if (!notice) ordinaryNames.push(proxy.name)
      proxies.push(proxy)
    } catch {
      // URL and JSON parser errors may include credentials. Report only the count.
    }
  }
  if (!proxies.length) throw new Error('没有可导入的节点链接，请改用服务商提供的 Clash YAML 订阅。')
  const yaml = stringify({
    proxies,
    'proxy-groups': [{ name: groupName, type: 'select', proxies: ordinaryNames.length ? ordinaryNames : ['REJECT'] }],
    rules: ['MATCH,' + groupName],
  }, { lineWidth: 0 })
  return { yaml, names: [...names], skipped: lines.length - proxies.length - (includeNotices ? 0 : notices), notices: includeNotices ? 0 : notices }
}
