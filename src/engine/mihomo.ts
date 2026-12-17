import { parse, stringify } from 'yaml'
import type { Plan } from './model'

type Entry = Record<string, unknown>
type RelayFilter = Pick<Plan, 'relayNames' | 'providerNames'> & { exit: Pick<Plan['exit'], 'server'> }
type Stamp = {
  prefix: string
  policy: Record<string, unknown>
  policyOrder?: string[]
  directFollow?: boolean | null
  sources: string[]
}

// These two functions are also emitted by vergeScript. Keep their runtime
// dependencies local or pass them as explicit arguments.
function selectRelays(plan: RelayFilter, proxies: Entry[], providers: Entry) {
  const excluded = '剩余|到期|过期|過期|官网|官網|套餐|流量|重置|订阅|訂閱|traffic|expire|reset in'
  const statusName = new RegExp(excluded, 'i')
  const protocols = new Set([
    'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2', 'tuic', 'snell',
    'socks5', 'http', 'ssh', 'anytls', 'wireguard', 'mieru', 'sudoku', 'masque',
    'trusttunnel', 'shadowquic', 'gost-relay',
  ])
  const all = !plan.relayNames.length && !plan.providerNames.length
  const selected = new Set(plan.relayNames)
  const endpoint = plan.exit.server.toLowerCase().replace(/^\[|\]$|\.$/g, '')
  const privateHost = /(^|[.])(local|localhost)$|^(0|10|127|169[.]254|172[.](1[6-9]|2[0-9]|3[01])|192[.]168|100[.](6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))[.]/
  function eligible(node: Entry): boolean {
    if (!node) return false
    const name = node.name
    if (typeof name !== 'string' || !name.trim() || statusName.test(name) || /^(DIRECT|REJECT|COMPATIBLE|PASS|GLOBAL)$/i.test(name)) return false
    if (node['dialer-proxy'] || !protocols.has(String(node.type))) return false
    const host = String(node.server || '').toLowerCase().replace(/^\[|\]$|\.$/g, '')
    if (!host || host === endpoint || privateHost.test(host) || /[\s/@#%]/.test(host)) return false
    if (/^[0-9.]+$/.test(host)) {
      const fields = host.split('.')
      if (fields.length !== 4 || +fields[0] >= 224 || fields.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || +part > 255)) return false
    }
    if (host.includes(':') && !/^[23][0-9a-f]{3}:[0-9a-f:]+$/.test(host)) return false
    const port = Number(node.port)
    return Number.isInteger(port) && port > 0 && port <= 65535
  }

  const nodes = proxies.filter(eligible).map(node => String(node.name)).filter(name => all || selected.has(name))
  const use = Object.keys(providers).filter(name => {
    if (!all && !plan.providerNames.includes(name)) return false
    const source = providers[name] as Entry
    if (!source || typeof source !== 'object') return false
    const override = (source.override ?? {}) as Entry
    if (source['dialer-proxy'] || override['dialer-proxy'] || override['override-expr']) return false
    if (source.type === 'inline') {
      return Array.isArray(source.payload) && source.payload.some(eligible)
    }
    if (source.type === 'http') return /^https?:\/\/\S+$/i.test(String(source.url))
    return source.type === 'file' && typeof source.path === 'string' && !!source.path.trim()
  })
  return { nodes, use, excluded, endpoint, privateHost, eligible }
}

function applyPlan(config: Entry, plan: Plan, pick: typeof selectRelays): Entry {
  function record(value: unknown): Entry {
    if (value == null) return {}
    if (typeof value !== 'object' || Array.isArray(value)) throw new Error('配置中存在无效的映射项')
    return value as Entry
  }

  function entries(key: string): Entry[] {
    const list = config[key] ?? []
    if (!Array.isArray(list)) throw new Error(key + ' 需要使用列表格式')
    return list.map(record)
  }

  const proxies = entries('proxies')
  const providers = { ...record(config['proxy-providers']) }
  const tables = { ...record(config['sub-rules']) }
  const dns = { ...record(config.dns) }
  const policy: Entry = Object.assign(Object.create(null), record(dns['nameserver-policy']))
  const originalRules = config.rules ?? []
  if (!Array.isArray(originalRules)) throw new Error('rules 需要使用列表格式')
  const groups = entries('proxy-groups')
  const stampKey = 'x-proxy-chain-studio'
  const stamp = config[stampKey] as Stamp | undefined
  const previous = stamp && /^PCS(?: \d+)? · $/.test(stamp.prefix) ? stamp : undefined
  const occupied = new Set([
    ...proxies.map(node => node.name),
    ...groups.map(group => group.name),
    ...Object.keys(providers),
    ...Object.keys(tables),
  ])

  // A profile can already have a group called PCS · 中转选择. Allocate one
  // namespace and remember it when the exported YAML is edited and reimported.
  const labels = ['中转选择', '手动选择', '自动优选', '故障切换', '固定出口', '落地节点', 'TCP', 'UDP']
  let prefix = 'PCS · '
  if (previous) {
    prefix = previous.prefix
    for (const source of previous.sources || []) {
      if (source.startsWith(prefix + '中转源 ')) delete providers[source]
    }
    for (const [key, value] of Object.entries(record(previous.policy))) {
      if (value === null) delete policy[key]
      else policy[key] = value
    }
    if (previous.directFollow === null) delete dns['direct-nameserver-follow-policy']
    else if (previous.directFollow !== undefined) dns['direct-nameserver-follow-policy'] = previous.directFollow
  } else {
    let serial = 1
    while (labels.some(label => occupied.has(prefix + label))) {
      prefix = 'PCS ' + ++serial + ' · '
    }
  }
  const relay = prefix + '中转选择'
  const manual = prefix + '手动选择'
  const auto = prefix + '自动优选'
  const fallback = prefix + '故障切换'
  const fixed = prefix + '固定出口'
  const provider = prefix + '落地节点'
  const managed = new Set([relay, manual, auto, fallback, fixed])
  delete providers[provider]

  const { nodes, use, excluded, endpoint, privateHost, eligible } = pick(plan, proxies, providers)
  const available = !!(nodes.length || use.length)

  // The exit lives in its own provider, outside all original static proxy lists.
  // Freeze wildcard provider membership before adding it, including health checks.
  const originalGroups = groups.filter(group => !managed.has(String(group.name))).map(group => {
    if (!group['include-all'] && !group['include-all-providers']) return group
    const copy: Entry = { ...group, use: Object.keys(providers).sort() }
    if (group['include-all']) copy['include-all-proxies'] = true
    delete copy['include-all']
    delete copy['include-all-providers']
    return copy
  })
  const added: Entry[] = []
  const sources: string[] = []
  if (available) {
    // Preserve the original provider for unrelated rules. Apply relay guards
    // to each refresh of the private copy, including its initial payload.
    const relaySources = use.map(name => {
      const source = providers[name] as Entry
      if (source.type === 'inline' && (source.payload as Entry[]).every(eligible)) return name
      let id = prefix + '中转源 ' + name
      while (providers[id] || groups.some(group => group.name === id)) id += ' ·'
      const copy: Entry = { ...source }
      if (source.type === 'inline') {
        copy.payload = (source.payload as Entry[]).filter(eligible)
      } else {
        // The HTTP cache key uses the full URL. A URL fragment is local to
        // the client and gives the separate fetch a distinct cache path.
        if (source.type === 'http') {
          delete copy.path
          copy.url = String(source.url) + '#pcs-' + encodeURIComponent(id)
        }
        const host = '(.server // "" | tostring | downcase | sub("^[[]|[]]$|[.]$"; ""))'
        const invalid = [
          '(."dialer-proxy" // "") != ""',
          host + ' == ' + JSON.stringify(endpoint),
          '(' + host + ' | test(' + JSON.stringify(privateHost.source) + '))',
          '((' + host + ' | contains(":")) and (' + host + ' | test("^[23][0-9a-f]{3}:[0-9a-f:]+$") | not))',
        ]
        copy.override = {
          ...record(source.override),
          'override-expr': [
            '(select(' + invalid.join(' or ') + ') | .type) = "reject"',
            'del(."dialer-proxy")',
          ],
        }
      }
      sources.push(id)
      providers[id] = copy
      return id
    })
    const candidates = {
      ...(nodes.length ? { proxies: nodes } : {}),
      ...(relaySources.length ? { use: relaySources } : {}),
      'empty-fallback': 'REJECT',
      'exclude-type': 'Direct|Reject|RejectDrop|Compatible|Pass|PassRule|Dns|Rematch|Tailscale|ZeroTier|EasyTier',
      'exclude-filter': '(?i)(' + excluded + ')|^(DIRECT|REJECT|COMPATIBLE|PASS|GLOBAL)$',
    }
    const check = {
      url: 'https://www.gstatic.com/generate_204',
      interval: 300, timeout: 5000, 'expected-status': '204',
    }
    const modes = { auto, fallback, manual }
    const preference = modes[plan.relayMode]
    added.push(
      { name: relay, type: 'select', proxies: [preference, ...Object.values(modes).filter(n => n !== preference)], 'empty-fallback': 'REJECT' },
      { name: manual, type: 'select', ...candidates, 'default-selected': plan.manualNode },
      { name: auto, type: 'url-test', ...candidates, ...check, tolerance: 100 },
      { name: fallback, type: 'fallback', ...candidates, ...check },
      { name: fixed, type: 'select', use: [provider], 'empty-fallback': 'REJECT' },
    )
    const exit = plan.exit
    providers[provider] = {
      type: 'inline',
      payload: [{
        ...exit,
        name: prefix + exit.name,
        type: exit.type === 'https' ? 'http' : exit.type,
        ...(exit.type === 'https' ? { tls: true } : {}),
        'dialer-proxy': relay,
        udp: false,
      }],
    }
  }

  // Explicit UDP rejection is necessary: a TCP-only policy can otherwise be
  // skipped by Mihomo and a later subscription rule could match that packet.
  const dispatch: string[] = []
  for (const network of ['UDP', 'TCP']) {
    const table = prefix + network
    const destination = network === 'TCP' && available ? fixed : 'REJECT'
    tables[table] = [
      ...plan.aiDomains.map(host => 'DOMAIN-SUFFIX,' + host + ',' + destination),
      ...plan.intranetDomains.map(host => 'DOMAIN-SUFFIX,' + host + ',DIRECT'),
      ...plan.intranetCidrs.map(cidr => (cidr.includes(':') ? 'IP-CIDR6,' : 'IP-CIDR,') + cidr + ',DIRECT,no-resolve'),
    ]
    dispatch.push('SUB-RULE,(NETWORK,' + network.toLowerCase() + '),' + table)
  }
  config.mode = 'rule'
  config.rules = [...dispatch, ...originalRules.filter(rule => !dispatch.includes(rule))]
  config['sub-rules'] = tables
  config['proxy-providers'] = providers
  config['proxy-groups'] = [...originalGroups, ...added]

  // Keep existing fake-IP mode and filters, including RULE-SET entries. Route
  // only the selected domains' DNS requests through their configured resolvers.
  const overrides: Record<string, string> = {}
  if (plan.intranetDns) {
    for (const host of plan.intranetDomains) overrides['+.' + host] = plan.intranetDns
  }
  if (plan.aiDns) {
    const target = available ? plan.aiDns + '#' + fixed : 'rcode://refused'
    for (const host of plan.aiDomains) overrides['+.' + host] = target
  }
  const overwritten: Entry = Object.create(null)
  const nextStamp: Stamp = { prefix, policy: overwritten, sources }
  const suffixes = new Set(Object.keys(overrides).map(key => key.slice(2).toLowerCase()))
  if (suffixes.size || (previous && Object.keys(record(previous.policy)).length)) {
    // Mihomo combines adjacent domain policies into a trie. A more specific
    // name will win even if the new +.suffix appeared first in the mapping.
    function covered(domain: string) {
      let host = domain.trim().toLowerCase().replace(/\.$/, '')
      while (host) {
        if (suffixes.has(host)) return true
        const dot = host.indexOf('.')
        if (dot < 0) break
        host = host.slice(dot + 1)
      }
      return false
    }
    const retained: Entry = Object.create(null)
    const order = new Set([...(previous?.policyOrder ?? []), ...Object.keys(policy)])
    const keys = [...order].filter(key => key in policy)
    for (const key of keys) {
      if (/^(geosite|rule-set):/i.test(key)) {
        retained[key] = policy[key]
        continue
      }
      const remaining = key.split(',').filter(domain => !covered(domain)).join(',')
      if (remaining !== key) {
        overwritten[key] = policy[key]
        if (remaining) overwritten[remaining] = policy[remaining] ?? null
        nextStamp.policyOrder = keys
      }
      if (remaining) retained[remaining] = policy[key]
    }
    for (const key of Object.keys(overrides)) overwritten[key] = policy[key] ?? null
    dns.enable = true
    dns.nameserver ??= ['system']
    dns['nameserver-policy'] = { ...overrides, ...retained }
    if (plan.aiDns) dns['proxy-server-nameserver'] ??= ['system']
    if (plan.intranetDns && plan.intranetDomains.length && dns['direct-nameserver']) {
      nextStamp.directFollow = (dns['direct-nameserver-follow-policy'] as boolean | undefined) ?? null
      dns['direct-nameserver-follow-policy'] = true
    }
    config.dns = dns
  }
  config[stampKey] = nextStamp
  return config
}

export function vergeScript(plan: Plan): string {
  const data = JSON.stringify(plan, null, 2).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return [
    '// ProxyChain Studio · Clash Verge Rev',
    '// 使用规则模式。配置含代理凭据，请妥善保管。',
    'const pcsPlan = ' + data + ';',
    '',
    'const pickRelays = ' + selectRelays.toString() + ';',
    '',
    'const configure = ' + applyPlan.toString() + ';',
    '',
    'function main(config) {',
    '  return configure(config, pcsPlan, pickRelays);',
    '}',
    '',
  ].join('\n')
}

export function parseConfig(original: string): Entry {
  let source: unknown
  try {
    source = original.trim() ? parse(original, { merge: true, maxAliasCount: 100, logLevel: 'error' }) : {}
  } catch {
    throw new Error('无法读取 Mihomo YAML，请检查缩进和重复字段')
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw new Error('请导入完整的 Mihomo 配置文件')
  }
  return source as Entry
}

export function mihomoCandidates(plan: RelayFilter, original: string | Entry) {
  const config = typeof original === 'string' ? parseConfig(original) : original
  const stamp = config['x-proxy-chain-studio'] as Stamp | undefined
  const proxies = Array.isArray(config.proxies) ? config.proxies.filter(Boolean) : []
  const providers = { ...(config['proxy-providers'] as Entry | undefined) }
  if (stamp) {
    delete providers[stamp.prefix + '落地节点']
    for (const name of stamp.sources || []) delete providers[name]
  }
  const result = selectRelays(plan, proxies, providers)
  return { nodes: result.nodes, providers: result.use }
}

export function mihomoYaml(plan: Plan, original: string): string {
  return stringify(applyPlan(parseConfig(original), plan, selectRelays), { lineWidth: 0 })
}
