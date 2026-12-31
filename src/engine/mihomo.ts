import { parse, stringify } from 'yaml'
import type { Plan } from './model'

type Entry = Record<string, unknown>
type Endpoint = Pick<Plan['exit'], 'server'>
type RelayFilter = Pick<Plan, 'relayNames' | 'providerNames'> & { exit: Endpoint; extraExits?: Endpoint[]; includeNotices?: boolean }
type Stamp = {
  prefix: string
  policy: Record<string, unknown>
  policyOrder?: string[]
  directFollow?: boolean | null
  sniffer?: unknown
  sources: string[]
  fakeIpFilterAdded?: string[]
  fakeIpFilterWasAbsent?: boolean
  hostMappings?: Record<string, unknown>
  hostsWereAbsent?: boolean
}

export const subscriptionNoticePattern = '剩余|剩餘|到期|过期|過期|官网|官網|套餐|重置|订阅|訂閱|有效期|流量(?:剩余|剩餘|已用|用尽|查询|超出|不足|统计|更新)|流量\\s*[:：]\\s*\\d+(?:\\.\\d+)?\\s*(?:[KMGT]i?B|%)|^\\s*流量\\s*$|traffic remaining|expire|reset in'
export const isSubscriptionNotice = (name: string) => new RegExp(subscriptionNoticePattern, 'i').test(name)

// The next three functions are also emitted by vergeScript. Keep their runtime
// dependencies local or pass them as explicit arguments.
function selectRelays(plan: RelayFilter, proxies: Entry[], providers: Entry, excluded = subscriptionNoticePattern) {
  // Traffic multipliers are ordinary node metadata. Keep the expression
  // compatible with both JavaScript and Mihomo's Go regular expressions.
  const statusName = new RegExp(excluded, 'i')
  const protocols = new Set([
    'ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2', 'tuic', 'snell',
    'socks5', 'http', 'ssh', 'anytls', 'wireguard', 'mieru', 'sudoku', 'masque',
    'trusttunnel', 'shadowquic', 'gost-relay',
  ])
  const all = !plan.relayNames.length && !plan.providerNames.length
  const selected = new Set(plan.relayNames)
  const endpoints = new Set([plan.exit, ...(plan.extraExits ?? [])].map(
    exit => exit.server.toLowerCase().replace(/^\[|\]$|\.$/g, ''),
  ))
  // Verge scripts need to run without browser URL APIs. Use the same matching
  // patterns for static nodes and Mihomo's provider refresh expressions.
  const ipv6Aliases: RegExp[] = []
  for (const address of endpoints) {
    if (!address.includes(':') || !/^[a-f0-9:]{2,39}$/.test(address)) continue
    const [left, right] = address.split('::')
    const head = left ? left.split(':') : []
    const tail = right ? right.split(':') : []
    const count = head.length + tail.length
    if (count > 8 || (right === undefined && count !== 8)) continue
    const words = [...head, ...Array(8 - count).fill('0'), ...tail]
    if (!words.every(word => /^[a-f0-9]{1,4}$/.test(word))) continue
    const parts = words.map(word => {
      const value = word.replace(/^0+/, '')
      return value ? '0{0,' + (4 - value.length) + '}' + value : '0{1,4}'
    })
    const forms = [parts.join(':')]
    // A single contiguous run of zero words may be written as "::".
    for (let i = 0; i < 8; i++) {
      for (let j = i; j < 8 && parts[j] === '0{1,4}'; j++) {
        forms.push(parts.slice(0, i).join(':') + '::' + parts.slice(j + 1).join(':'))
      }
    }
    ipv6Aliases.push(new RegExp('^(' + forms.join('|') + ')$'))
  }
  const privateHost = /(^|[.])(local|localhost)$|^(0|10|127|169[.]254|172[.](1[6-9]|2[0-9]|3[01])|192[.]168|100[.](6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7]))[.]/
  function eligible(node: Entry): boolean {
    if (!node) return false
    const name = node.name
    if (typeof name !== 'string' || !name.trim() || /^(DIRECT|REJECT|COMPATIBLE|PASS|GLOBAL)$/i.test(name)) return false
    if (!plan.includeNotices && !selected.has(name) && statusName.test(name)) return false
    if (node['dialer-proxy'] || !protocols.has(String(node.type))) return false
    const host = String(node.server || '').toLowerCase().replace(/^\[|\]$|\.$/g, '')
    if (!host || endpoints.has(host) || privateHost.test(host) || /[\s/@#%]/.test(host)) return false
    if (/^[0-9.]+$/.test(host)) {
      const fields = host.split('.')
      if (fields.length !== 4 || +fields[0] >= 224 || fields.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || +part > 255)) return false
    }
    if (host.includes(':') && (!/^[23][0-9a-f]{3}:[0-9a-f:]+$/.test(host) || ipv6Aliases.some(re => re.test(host)))) return false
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
  return { nodes, use, excluded, endpoints, ipv6Aliases, privateHost, eligible }
}

function mergeFakeIpRealDomains(dns: Entry, domains: string[], strict: boolean) {
  if (!domains.length) return []
  const mode = String(dns['fake-ip-filter-mode'] ?? 'blacklist').toLowerCase()
  const current = dns['fake-ip-filter']
  if (current !== undefined && !Array.isArray(current)) {
    if (strict) throw new Error('Fake-IP 过滤列表格式无效，无法安全添加真 IP 域名。')
    return []
  }
  const entries = (current ?? []) as unknown[]
  if (!entries.every(entry => typeof entry === 'string')) {
    if (strict) throw new Error('Fake-IP 过滤列表包含不支持的项目，无法安全添加真 IP 域名。')
    return []
  }
  if (mode === 'whitelist') {
    const overlaps = domains.some(domain => entries.some(entry => {
      const value = String(entry).trim().toLowerCase()
      if (/^(?:geosite|rule-set):/.test(value) || value.includes('*')) return true
      const suffix = value.replace(/^[+*.]+/, '').replace(/\.$/, '')
      return suffix && (domain === suffix || domain.endsWith('.' + suffix) || suffix.endsWith('.' + domain))
    }))
    if (overlaps && strict) {
      throw new Error('当前订阅使用 Fake-IP 白名单，且已有规则覆盖真 IP 域名。请将该订阅切换为 blacklist 或 rule 模式后再启用此配置。')
    }
    return []
  }
  const additions = mode === 'rule'
    ? domains.map(domain => 'DOMAIN-SUFFIX,' + domain + ',real-ip')
    : mode === 'blacklist'
      ? domains.map(domain => '+.' + domain)
      : []
  if (!additions.length && strict) throw new Error('当前订阅使用了未知的 Fake-IP 过滤模式。')
  const added = additions.filter(entry => !entries.includes(entry))
  if (added.length) {
    dns['fake-ip-filter'] = mode === 'rule' ? [...added, ...entries] : [...entries, ...added]
  }
  return added
}

function applyPlan(
  config: Entry, plan: Plan, pick: typeof selectRelays,
  mergeFakeIpFilters: typeof mergeFakeIpRealDomains,
): Entry {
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
  const common = ['中转选择', '手动选择', '自动优选', '故障切换']
  const staleGroups = new Set<string>()
  const staleRules = new Set<string>()
  if (previous) {
    const prefix = previous.prefix
    for (const label of [...common, '固定出口']) staleGroups.add(prefix + label)
    delete providers[prefix + '落地节点']
    for (const source of previous.sources || []) {
      if (!source.startsWith(prefix)) continue
      const label = source.slice(prefix.length)
      const numbered = /^落地节点 (\d+)$/.exec(label)
      if (numbered) staleGroups.add(prefix + '固定出口 ' + numbered[1])
      if (numbered || label.startsWith('中转源 ')) delete providers[source]
    }
    for (const network of ['UDP', 'TCP']) {
      delete tables[prefix + network]
      staleRules.add('SUB-RULE,(NETWORK,' + network.toLowerCase() + '),' + prefix + network)
    }
    for (const [key, value] of Object.entries(record(previous.policy))) {
      if (value === null) delete policy[key]
      else policy[key] = value
    }
    if (previous.fakeIpFilterAdded?.length && Array.isArray(dns['fake-ip-filter'])) {
      const added = new Set(previous.fakeIpFilterAdded)
      const filter = dns['fake-ip-filter'].filter(entry => !added.has(String(entry)))
      if (previous.fakeIpFilterWasAbsent && !filter.length) delete dns['fake-ip-filter']
      else dns['fake-ip-filter'] = filter
    }
    if (previous.hostMappings) {
      const hosts = { ...record(config.hosts) }
      for (const [name, original] of Object.entries(previous.hostMappings)) {
        for (const key of Object.keys(hosts)) {
          if (key.toLowerCase() === name) delete hosts[key]
        }
        if (original !== null) {
          const saved = record(original)
          if (typeof saved.key === 'string') hosts[saved.key] = saved.value
        }
      }
      if (previous.hostsWereAbsent && !Object.keys(hosts).length) delete config.hosts
      else config.hosts = hosts
    }
    if (previous.directFollow === null) delete dns['direct-nameserver-follow-policy']
    else if (previous.directFollow !== undefined) dns['direct-nameserver-follow-policy'] = previous.directFollow
    if (previous.sniffer === null) delete config.sniffer
    else if (previous.sniffer !== undefined) config.sniffer = previous.sniffer
  }

  // Re-check the whole namespace on reimport: adding an exit can now collide
  // with a pre-existing "固定出口 2" even if the old single-exit plan did not.
  const keptGroups = groups.filter(group => !staleGroups.has(String(group.name)))
  const occupied = new Set([
    ...proxies.map(node => node.name),
    ...keptGroups.map(group => group.name),
    ...Object.keys(providers),
    ...Object.keys(tables),
  ])
  const exits = [plan.exit, ...(plan.extraExits ?? [])].map((exit, index) => {
    const suffix = index === 0 ? '' : ' ' + (index + 1)
    return { exit, group: '固定出口' + suffix, provider: '落地节点' + suffix }
  })
  const labels = [...common, 'TCP', 'UDP', ...exits.flatMap(item => [item.group, item.provider])]
  let prefix = previous?.prefix ?? 'PCS · '
  let serial = 1
  while (labels.some(label => occupied.has(prefix + label))) prefix = 'PCS ' + ++serial + ' · '
  for (const label of labels) occupied.add(prefix + label)
  const relay = prefix + '中转选择'
  const manual = prefix + '手动选择'
  const auto = prefix + '自动优选'
  const fallback = prefix + '故障切换'
  const { nodes, use, excluded, endpoints, ipv6Aliases, privateHost, eligible } = pick(plan, proxies, providers)
  const available = !!(nodes.length || use.length)

  // Each exit lives in its own provider, outside all original static proxy lists.
  // Freeze wildcard provider membership before adding it, including health checks.
  const originalGroups = keptGroups.map(group => {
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
          ...Array.from(endpoints, endpoint => host + ' == ' + JSON.stringify(endpoint)),
          ...ipv6Aliases.map(re => '(' + host + ' | test(' + JSON.stringify(re.source) + '))'),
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
      'exclude-filter': '(?i)' + (nodes.some(name => new RegExp(excluded, 'i').test(name)) ? '' : '(' + excluded + ')|') + '^(DIRECT|REJECT|COMPATIBLE|PASS|GLOBAL)$',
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
    )
    for (const item of exits) {
      const { exit } = item
      const provider = prefix + item.provider
      const group = prefix + item.group
      let name = prefix + exit.name
      while (occupied.has(name)) name += ' ·'
      occupied.add(name)
      added.push({ name: group, type: 'select', use: [provider], 'empty-fallback': 'REJECT' })
      if (item !== exits[0]) sources.push(provider)
      providers[provider] = {
        type: 'inline',
        payload: [{
          ...exit,
          name,
          type: exit.type === 'https' ? 'http' : exit.type,
          ...(exit.type === 'https' ? { tls: true } : {}),
          'dialer-proxy': relay,
          udp: false,
        }],
      }
    }
  }

  // One-based assignments. Missing entries use exit 1, but a broken explicit
  // binding cannot silently transfer a protected service to a different exit.
  const bindings = record(plan.domainExits)
  const routes = plan.aiDomains.map(host => {
    const index = Object.prototype.hasOwnProperty.call(bindings, host) ? bindings[host] : 1
    const exit = typeof index === 'number' && Number.isInteger(index) ? exits[index - 1] : undefined
    return { host, target: available && exit ? prefix + exit.group : 'REJECT' }
  })
  // A child domain may have a separate exit from its parent. DNS also picks
  // the most specific suffix, so make the TCP first-match order agree.
  if (Object.keys(bindings).length) routes.sort((a, b) => b.host.length - a.host.length)

  // Explicit UDP rejection is necessary: a TCP-only policy can otherwise be
  // skipped by Mihomo and a later subscription rule could match that packet.
  const dispatch: string[] = []
  for (const network of ['UDP', 'TCP']) {
    const table = prefix + network
    tables[table] = [
      ...routes.map(({ host, target }) => 'DOMAIN-SUFFIX,' + host + ',' + (network === 'TCP' ? target : 'REJECT')),
      ...plan.intranetDomains.map(host => 'DOMAIN-SUFFIX,' + host + ',DIRECT'),
      ...[...plan.intranetCidrs, ...(plan.directIps ?? [])].map(cidr => (cidr.includes(':') ? 'IP-CIDR6,' : 'IP-CIDR,') + cidr + ',DIRECT,no-resolve'),
    ]
    dispatch.push('SUB-RULE,(NETWORK,' + network.toLowerCase() + '),' + table)
  }
  config.mode = 'rule'
  config.rules = [...dispatch, ...originalRules.filter(rule => !staleRules.has(rule))]
  config['sub-rules'] = tables
  config['proxy-providers'] = providers
  config['proxy-groups'] = [...originalGroups, ...added]

  // Keep existing fake-IP mode and filters, including RULE-SET entries. Route
  // only the selected domains' DNS requests through their configured resolvers.
  const overrides: Entry = {}
  const dnsPolicies = plan.dnsPolicies ?? (
    plan.intranetDns ? [{ domains: plan.intranetDomains, servers: [plan.intranetDns] }] : []
  )
  for (const item of dnsPolicies) {
    const servers: unknown = item.servers.length === 1 ? item.servers[0] : item.servers
    for (const host of item.domains) overrides['+.' + host] = servers
  }
  if (plan.aiDns) {
    for (const { host, target } of routes) {
      overrides['+.' + host] = target === 'REJECT' ? 'rcode://refused' : plan.aiDns + '#' + target
    }
  }
  const overwritten: Entry = Object.create(null)
  const nextStamp: Stamp = { prefix, policy: overwritten, sources, sniffer: config.sniffer ?? null }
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
    const directDnsDomains = new Set(plan.intranetDomains)
    const hasDirectDnsPolicy = dnsPolicies.some(item => item.domains.some(host => directDnsDomains.has(host)))
    if (hasDirectDnsPolicy && dns['direct-nameserver']) {
      nextStamp.directFollow = (dns['direct-nameserver-follow-policy'] as boolean | undefined) ?? null
      dns['direct-nameserver-follow-policy'] = true
    }
  }
  if (plan.fakeIpRealDomains?.length) {
    nextStamp.fakeIpFilterWasAbsent = dns['fake-ip-filter'] === undefined
    nextStamp.fakeIpFilterAdded = mergeFakeIpFilters(dns, plan.fakeIpRealDomains, true)
    dns.enable = true
  }
  if (plan.hostMappings?.length) {
    const hosts = { ...record(config.hosts) }
    nextStamp.hostsWereAbsent = config.hosts === undefined
    const managedHosts: Entry = Object.create(null)
    for (const mapping of plan.hostMappings) {
      const matchingKey = Object.keys(hosts).find(key => key.toLowerCase() === mapping.host)
      managedHosts[mapping.host] = matchingKey === undefined
        ? null : { key: matchingKey, value: hosts[matchingKey] }
      for (const key of Object.keys(hosts)) {
        if (key.toLowerCase() === mapping.host) delete hosts[key]
      }
      hosts[mapping.host] = mapping.addresses.length === 1 ? mapping.addresses[0] : mapping.addresses
    }
    nextStamp.hostMappings = managedHosts
    config.hosts = hosts
  }
  if (Object.keys(overrides).length || plan.fakeIpRealDomains?.length) {
    dns.enable = true
    dns.nameserver ??= ['system']
  }
  config.dns = dns

  // Apps that resolve names themselves connect by IP and would miss every domain
  // rule. Recover the name from the handshake, keeping an active sniffer's options.
  const current = record(config.sniffer)
  const active = current.enable === true
  const sniff: Entry = active ? { ...record(current.sniff) } : {}
  const sniffPorts: [string, number[]][] = [['TLS', [443, 8443]], ['HTTP', [80]], ['QUIC', [443, 8443]]]
  for (const [protocol, ports] of sniffPorts) {
    const key = Object.keys(sniff).find(name => name.toUpperCase() === protocol) ?? protocol
    const options = record(sniff[key])
    const listed: unknown[] = Array.isArray(options.ports) ? options.ports : []
    sniff[key] = { ...options, ports: [...listed, ...ports.filter(port => !listed.some(item => String(item) === String(port)))] }
  }
  const sniffer: Entry = {
    ...(active ? current : { 'override-destination': false }),
    enable: true, 'parse-pure-ip': true, 'force-dns-mapping': true, sniff,
  }
  if (active) {
    // Replacing a private address with its name would skip the intranet rules.
    const skipped: unknown[] = Array.isArray(current['skip-dst-address']) ? current['skip-dst-address'] : []
    sniffer['skip-dst-address'] = [...new Set([...skipped, ...plan.intranetCidrs])]
  }
  if (Array.isArray(sniffer['skip-domain'])) {
    sniffer['skip-domain'] = sniffer['skip-domain'].filter(entry => {
      const name = String(entry).toLowerCase().replace(/^[+*]?[.]/, '')
      return !plan.aiDomains.some(host => ('.' + name).endsWith('.' + host) || ('.' + host).endsWith('.' + name))
    })
  }
  config.sniffer = sniffer
  config[stampKey] = nextStamp
  return config
}

// Clash Verge Rev keeps the original profile when a script throws, which would
// carry protected domains. Return a valid config that only reaches the direct list.
function blockTraffic(
  config: unknown, plan: Plan, mergeFakeIpFilters: typeof mergeFakeIpRealDomains,
): Entry {
  const source = config && typeof config === 'object' && !Array.isArray(config) ? config as Entry : {}
  const blocked: Entry = { ...source }
  for (const key of [
    'proxies', 'proxy-providers', 'rule-providers', 'sub-rules', 'sniffer', 'tunnels', 'listeners',
    'ss-config', 'vmess-config', 'tuic-server', 'iptables', 'x-proxy-chain-studio',
  ]) delete blocked[key]
  const group = 'PCS · 生成失败已阻断'
  blocked.mode = 'rule'
  blocked['proxy-groups'] = [{ name: group, type: 'select', proxies: ['REJECT'] }]
  blocked.rules = [
    ...plan.intranetDomains.map(host => 'DOMAIN-SUFFIX,' + host + ',DIRECT'),
    ...[...plan.intranetCidrs, ...(plan.directIps ?? [])].map(cidr =>
      (cidr.includes(':') ? 'IP-CIDR6,' : 'IP-CIDR,') + cidr + ',DIRECT,no-resolve'),
    'MATCH,' + group,
  ]
  const dns = source.dns && typeof source.dns === 'object' && !Array.isArray(source.dns)
    ? { ...(source.dns as Entry) } : {}
  dns.enable = true
  dns['enhanced-mode'] ??= 'fake-ip'
  const policy = dns['nameserver-policy'] && typeof dns['nameserver-policy'] === 'object'
    && !Array.isArray(dns['nameserver-policy']) ? { ...(dns['nameserver-policy'] as Entry) } : {}
  const dnsPolicies = plan.dnsPolicies ?? (
    plan.intranetDns ? [{ domains: plan.intranetDomains, servers: [plan.intranetDns] }] : []
  )
  const directPolicy = dnsPolicies.find(item =>
    item.domains.some(host => plan.intranetDomains.includes(host)))
  const defaultServers = directPolicy?.servers
  dns.nameserver = defaultServers?.length ? [...defaultServers] : [plan.intranetDns || 'system']
  for (const item of dnsPolicies) {
    const servers = item.servers.length === 1 ? item.servers[0] : item.servers
    for (const host of item.domains) policy['+.' + host] = servers
  }
  for (const host of plan.aiDomains) policy['+.' + host] = 'rcode://refused'
  dns['nameserver-policy'] = policy
  mergeFakeIpFilters(dns, plan.fakeIpRealDomains ?? [], false)
  blocked.dns = dns
  if (plan.hostMappings?.length) {
    const hosts = source.hosts && typeof source.hosts === 'object' && !Array.isArray(source.hosts)
      ? { ...(source.hosts as Entry) } : {}
    for (const mapping of plan.hostMappings) {
      for (const key of Object.keys(hosts)) {
        if (key.toLowerCase() === mapping.host) delete hosts[key]
      }
      hosts[mapping.host] = mapping.addresses.length === 1 ? mapping.addresses[0] : mapping.addresses
    }
    blocked.hosts = hosts
  }
  return blocked
}

export function vergeScript(plan: Plan): string {
  const data = JSON.stringify(plan, null, 2).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  return [
    '// ProxyChain Studio · Clash Verge Rev',
    '// 使用规则模式。配置含代理凭据，请妥善保管。',
    'const pcsPlan = ' + data + ';',
    '',
    'const pickRelays = (plan, proxies, providers) => (' + selectRelays.toString() + ')(plan, proxies, providers, ' + JSON.stringify(subscriptionNoticePattern) + ');',
    '',
    'const configure = ' + applyPlan.toString() + ';',
    '',
    'const mergeFakeIpFilters = ' + mergeFakeIpRealDomains.toString() + ';',
    '',
    'const block = ' + blockTraffic.toString() + ';',
    '',
    'function main(config) {',
    '  try {',
    '    return configure(config, pcsPlan, pickRelays, mergeFakeIpFilters);',
    '  } catch (error) {',
    '    // 客户端会在脚本报错时改用原配置，因此这里直接阻断，避免保护域名走错出口。',
    '    if (typeof console !== "undefined") console.error("ProxyChain Studio 生成失败，已阻断代理流量。" + error);',
    '    return block(config, pcsPlan, mergeFakeIpFilters);',
    '  }',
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
  return stringify(applyPlan(parseConfig(original), plan, selectRelays, mergeFakeIpRealDomains), { lineWidth: 0 })
}
