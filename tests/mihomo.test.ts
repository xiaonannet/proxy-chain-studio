import { describe, expect, it, vi } from 'vitest'
import { parse, stringify } from 'yaml'
import { mihomoCandidates, mihomoYaml, vergeScript } from '../src/engine/mihomo'
import type { Plan } from '../src/engine/model'

const plan: Plan = {
  exit: {
    name: '住宅 A', type: 'socks5', server: '192.0.2.1', port: 1080,
    username: 'test', password: 'test-only',
  },
  relayMode: 'auto', manualNode: '', relayNames: [], providerNames: [],
  aiDomains: ['example.com'], intranetDomains: ['corp.test'],
  intranetCidrs: ['10.0.0.0/8', 'fc00::/7'],
  aiDns: 'https://1.1.1.1/dns-query', intranetDns: 'system',
}
const node = { type: 'socks5', name: 'Singapore', server: '198.51.100.1', port: 1080 }
const multi: Plan = {
  ...plan,
  extraExits: [
    { ...plan.exit, name: '住宅 B', server: '192.0.2.2', type: 'https', port: 443 },
    { ...plan.exit, name: '住宅 C', server: 'exit.example.net', type: 'http', port: 3128 },
  ],
  aiDomains: ['openai.com', 'anthropic.com', 'claude.ai', 'api.openai.com', 'primary.claude.ai'],
  domainExits: { 'anthropic.com': 2, 'claude.ai': 2, 'api.openai.com': 3, 'primary.claude.ai': 1 },
}
const original = {
  proxies: [node],
  'proxy-providers': { travel: { type: 'inline', payload: [{ ...node, name: 'JP' }] } },
  'proxy-groups': [{ name: 'Default', type: 'select', 'include-all': true }],
  rules: ['MATCH,Default'],
  dns: {
    enable: true, nameserver: ['9.9.9.9'],
    'enhanced-mode': 'fake-ip', 'fake-ip-filter-mode': 'rule',
    'fake-ip-filter': ['RULE-SET,private-domains,real-ip', 'MATCH,fake-ip'],
    'nameserver-policy': { '+.example.com': '9.9.9.9', '+.other.test': 'system' },
  },
  'rule-providers': {
    'private-domains': { type: 'inline', behavior: 'domain', payload: ['+.local'] },
  },
}

describe('Mihomo and Clash Verge', () => {
  it('isolates each fixed egress, keeps the relay shared and routes protected DNS and TCP together', () => {
    const run = new Function(vergeScript(multi) + '\nreturn main')()
    const result = run(structuredClone(original))
    expect(result).toEqual(parse(mihomoYaml(multi, stringify(original))))
    const groups = result['proxy-groups']
    const providers = result['proxy-providers']
    expect(groups.filter((item: { name: string }) => item.name.endsWith('中转选择'))).toHaveLength(1)
    expect(groups[0].use).toEqual(['travel'])
    const all = [plan.exit, ...multi.extraExits!]
    for (const [index, exit] of all.entries()) {
      const suffix = index === 0 ? '' : ' ' + (index + 1)
      const provider = 'PCS · 落地节点' + suffix
      const group = 'PCS · 固定出口' + suffix
      expect(groups).toContainEqual({ name: group, type: 'select', use: [provider], 'empty-fallback': 'REJECT' })
      expect(providers[provider].payload).toEqual([expect.objectContaining({
        name: 'PCS · ' + exit.name,
        server: exit.server,
        'dialer-proxy': 'PCS · 中转选择',
        udp: false,
      })])
      expect(!!providers[provider].payload[0].tls).toBe(exit.type === 'https')
    }
    const tcp = result['sub-rules']['PCS · TCP']
    for (const host of multi.aiDomains) {
      const number = multi.domainExits?.[host] ?? 1
      const group = number === 1 ? 'PCS · 固定出口' : 'PCS · 固定出口 ' + number
      expect(tcp).toContain('DOMAIN-SUFFIX,' + host + ',' + group)
      expect(result['sub-rules']['PCS · UDP']).toContain('DOMAIN-SUFFIX,' + host + ',REJECT')
      expect(result.dns['nameserver-policy']['+.' + host]).toBe(plan.aiDns + '#' + group)
    }
    expect(tcp.indexOf('DOMAIN-SUFFIX,api.openai.com,PCS · 固定出口 3'))
      .toBeLessThan(tcp.indexOf('DOMAIN-SUFFIX,openai.com,PCS · 固定出口'))
    expect(tcp.indexOf('DOMAIN-SUFFIX,primary.claude.ai,PCS · 固定出口'))
      .toBeLessThan(tcp.indexOf('DOMAIN-SUFFIX,claude.ai,PCS · 固定出口 2'))
    expect(result.rules.at(-1)).toBe('MATCH,Default')
  })

  it('keeps exit aliases distinct from built-ins and managed policy names', () => {
    const input = {
      ...multi, exit: { ...plan.exit, name: 'DIRECT' },
      extraExits: multi.extraExits!.map(exit => ({ ...exit, name: '固定出口 2' })),
    }
    const output = parse(mihomoYaml(input, stringify(original)))
    const groups = output['proxy-groups'].map((group: { name: string }) => group.name)
    const names = ['', ' 2', ' 3'].map(suffix => output['proxy-providers']['PCS · 落地节点' + suffix].payload[0].name)
    expect(names[0]).toBe('PCS · DIRECT')
    expect(new Set(names).size).toBe(3)
    expect(names.every(name => !groups.includes(name))).toBe(true)
  })

  it('does not route a broken assignment through the first egress', () => {
    const bad = { ...multi, domainExits: { 'claude.ai': 4, 'anthropic.com': 0 } }
    const config = parse(mihomoYaml(bad, stringify(original)))
    for (const host of ['claude.ai', 'anthropic.com']) {
      expect(config['sub-rules']['PCS · TCP']).toContain('DOMAIN-SUFFIX,' + host + ',REJECT')
      expect(config.dns['nameserver-policy']['+.' + host]).toBe('rcode://refused')
    }
    expect(config['sub-rules']['PCS · TCP']).toContain('DOMAIN-SUFFIX,openai.com,PCS · 固定出口')
  })

  it('keeps all exit servers out of static, inline and refreshed provider relay lists', () => {
    const endpoints = [plan.exit, ...multi.extraExits!].map(exit => ({ ...node, name: exit.name, server: exit.server }))
    const source = stringify({
      proxies: endpoints,
      'proxy-providers': { own: { type: 'inline', payload: endpoints } },
      rules: ['MATCH,DIRECT'],
    })
    expect(mihomoCandidates(multi, source)).toEqual({ nodes: [], providers: [] })
    const blocked = parse(mihomoYaml(multi, source))
    for (const host of multi.aiDomains) {
      expect(blocked['sub-rules']['PCS · TCP']).toContain('DOMAIN-SUFFIX,' + host + ',REJECT')
      expect(blocked.dns['nameserver-policy']['+.' + host]).toBe('rcode://refused')
    }
    const remote = parse(mihomoYaml(multi, stringify({
      'proxy-providers': { upstream: { type: 'http', url: 'https://source.example/feed' } },
    })))
    const check = remote['proxy-providers']['PCS · 中转源 upstream'].override['override-expr'][0]
    for (const item of endpoints) expect(check).toContain(JSON.stringify(item.server))
  })

  it('recognizes alternative IPv6 spellings of a landing in both relay filters and the Verge script', () => {
    const input = { ...multi, extraExits: [{ ...plan.exit, name: 'IPv6', server: '2001:db8::2' }] }
    const aliases = ['2001:0db8::0002', '[2001:DB8:0:0:0:0:0:2]', '2001:db8:00::0:2']
    const proxies = aliases.map((server, i) => ({ ...node, server, name: 'relay-' + i }))
    const source = { proxies, 'proxy-providers': { own: { type: 'inline', payload: proxies } } }
    expect(mihomoCandidates(input, source)).toEqual({ nodes: [], providers: [] })
    const run = new Function(vergeScript(input) + '\nreturn main')()
    const result = run(structuredClone(source))
    expect(result['sub-rules']['PCS · TCP']).toContain('DOMAIN-SUFFIX,claude.ai,REJECT')
    const other = { ...node, server: '2001:db8::20' }
    expect(mihomoCandidates(input, { proxies: [...proxies, other] }).nodes).toEqual([other.name])
    const remote = run({ 'proxy-providers': { upstream: { type: 'file', path: 'nodes.yaml' } } })
    const rule = remote['proxy-providers']['PCS · 中转源 upstream'].override['override-expr'][0]
    expect(rule).toContain('0{0,1}db8')
  })

  it('preserves colliding names when growing a plan and removes obsolete secondary exits on reimport', () => {
    const input = stringify({
      ...original,
      'proxy-groups': [...original['proxy-groups'], { name: 'PCS · 固定出口 2', type: 'select', proxies: ['DIRECT'] }],
    })
    const expanded = mihomoYaml(multi, mihomoYaml(plan, input))
    const first = parse(expanded)
    expect(first['proxy-groups'][1]).toMatchObject({ name: 'PCS · 固定出口 2', proxies: ['DIRECT'] })
    expect(first['sub-rules']['PCS 2 · TCP']).toContain('DOMAIN-SUFFIX,claude.ai,PCS 2 · 固定出口 2')
    expect(first['sub-rules']['PCS · TCP']).toBeUndefined()
    expect(first.rules).toHaveLength(3)
    expect(parse(mihomoYaml(multi, expanded))).toEqual(first)
    expect(mihomoCandidates(multi, expanded)).toEqual({ nodes: ['Singapore'], providers: ['travel'] })
    const reduced = mihomoYaml(plan, expanded)
    expect(reduced).not.toContain('PCS 2 · 落地节点 2')
    expect(reduced).not.toContain('PCS 2 · 固定出口 3')
    expect(reduced).not.toContain('exit.example.net')
    expect(parse(reduced).dns['nameserver-policy']['+.claude.ai']).toBeUndefined()
    expect(parse(mihomoYaml(plan, reduced))).toEqual(parse(reduced))
  })

  it('recovers protected names from connections made by IP without redirecting other traffic', () => {
    const { sniffer } = parse(mihomoYaml(plan, stringify(original)))
    expect(sniffer).toEqual({
      enable: true, 'parse-pure-ip': true, 'force-dns-mapping': true, 'override-destination': false,
      sniff: { TLS: { ports: [443, 8443] }, HTTP: { ports: [80] }, QUIC: { ports: [443, 8443] } },
    })
    const disabled = { ...original, sniffer: { enable: false, 'override-destination': true, sniff: { TLS: { ports: [1] } } } }
    expect(parse(mihomoYaml(plan, stringify(disabled))).sniffer).toEqual(sniffer)
  })

  it('keeps an active sniffer, except where it would hide protected names, and restores it on re-import', () => {
    const custom = {
      enable: true, 'parse-pure-ip': false, 'override-destination': true, 'skip-dst-address': ['91.108.4.0/22'],
      'skip-domain': ['Mijia Cloud', '+.apple.com', '+.example.com', 'api.example.com', '+.notexample.com'],
      sniff: { tls: { ports: ['443', '10000-10010'] }, HTTP: { ports: ['8080-8880'], 'override-destination': false } },
    }
    const text = mihomoYaml(plan, stringify({ ...original, sniffer: custom }))
    const output = parse(text)
    expect(output.sniffer).toEqual({
      ...custom, 'parse-pure-ip': true, 'force-dns-mapping': true, 'skip-domain': ['Mijia Cloud', '+.apple.com', '+.notexample.com'],
      'skip-dst-address': ['91.108.4.0/22', ...plan.intranetCidrs],
      sniff: {
        tls: { ports: ['443', '10000-10010', 8443] },
        HTTP: { ports: ['8080-8880', 80], 'override-destination': false }, QUIC: { ports: [443, 8443] },
      },
    })
    expect(parse(mihomoYaml(plan, text))).toEqual(output)
    const moved = parse(mihomoYaml({ ...plan, aiDomains: ['claude.ai'] }, text))
    expect(moved.sniffer['skip-domain']).toEqual(custom['skip-domain'])
  })

  it.each([
    ['rules', { a: 1 }], ['proxies', ['bad']], ['proxy-groups', 'bad'], ['proxy-providers', []], ['sub-rules', [1]],
    ['dns', []], ['sniffer', 'bad'],
  ])('blocks proxied traffic instead of falling back to the profile when %s is malformed', (key, value) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const run = new Function(vergeScript({ ...plan, directIps: ['203.0.113.10/32'] }) + '\nreturn main')()
      const output = run({ ...structuredClone(original), 'mixed-port': 7890, tunnels: ['tcp,127.0.0.1:1,example.com:443,Default'], [key]: value })
      expect(log).toHaveBeenCalledTimes(1)
      expect(output.rules).toEqual([
        'DOMAIN-SUFFIX,corp.test,DIRECT', 'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve', 'IP-CIDR6,fc00::/7,DIRECT,no-resolve',
        'IP-CIDR,203.0.113.10/32,DIRECT,no-resolve', 'MATCH,PCS · 生成失败已阻断',
      ])
      expect(output['proxy-groups']).toEqual([{ name: 'PCS · 生成失败已阻断', type: 'select', proxies: ['REJECT'] }])
      expect(output).toMatchObject({ mode: 'rule', 'mixed-port': 7890, dns: { enable: true, nameserver: ['system'] } })
      for (const removed of ['proxies', 'proxy-providers', 'sub-rules', 'sniffer', 'tunnels']) expect(output).not.toHaveProperty(removed)
      expect(JSON.stringify(output)).not.toContain(plan.exit.password)
    } finally { log.mockRestore() }
  })

  it('sends listed public addresses direct after protected rules and removes them on re-import', () => {
    const direct = { ...plan, directIps: ['203.0.113.10/32', '198.51.100.0/24'] }
    const text = mihomoYaml(direct, stringify(original))
    const output = parse(text)
    const listed = ['IP-CIDR,203.0.113.10/32,DIRECT,no-resolve', 'IP-CIDR,198.51.100.0/24,DIRECT,no-resolve']
    for (const table of ['PCS · TCP', 'PCS · UDP']) {
      expect(output['sub-rules'][table][0]).toMatch(/^DOMAIN-SUFFIX,example\.com,/)
      expect(output['sub-rules'][table].slice(-2)).toEqual(listed)
    }
    const run = new Function(vergeScript(direct) + '\nreturn main')()
    expect(run(structuredClone(original))).toEqual(output)
    expect(parse(mihomoYaml(plan, text))).toEqual(parse(mihomoYaml(plan, stringify(original))))
  })

  it('binds TCP to one chained exit and rejects AI UDP before original rules', () => {
    const output = parse(mihomoYaml(plan, stringify(original)))
    expect(output.rules).toEqual([
      'SUB-RULE,(NETWORK,udp),PCS · UDP', 'SUB-RULE,(NETWORK,tcp),PCS · TCP', 'MATCH,Default',
    ])
    expect(output['sub-rules']['PCS · UDP'][0]).toBe('DOMAIN-SUFFIX,example.com,REJECT')
    expect(output['sub-rules']['PCS · TCP']).toEqual([
      'DOMAIN-SUFFIX,example.com,PCS · 固定出口', 'DOMAIN-SUFFIX,corp.test,DIRECT',
      'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve', 'IP-CIDR6,fc00::/7,DIRECT,no-resolve',
    ])
    expect(output['proxy-providers']['PCS · 落地节点'].payload).toEqual([
      expect.objectContaining({ 'dialer-proxy': 'PCS · 中转选择', udp: false }),
    ])
    expect(output.proxies).toEqual(original.proxies)
    expect(output['proxy-groups'][0]).toEqual({
      name: 'Default', type: 'select', 'include-all-proxies': true, use: ['travel'],
    })
    expect(output['proxy-groups'].slice(1)).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'url-test', proxies: ['Singapore'], use: ['travel'] }),
      expect.objectContaining({ type: 'fallback', proxies: ['Singapore'], use: ['travel'] }),
      expect.objectContaining({ name: 'PCS · 固定出口', use: ['PCS · 落地节点'] }),
    ]))
    for (const group of output['proxy-groups'].slice(1)) {
      expect(group['empty-fallback']).toBe('REJECT')
      expect(group.proxies ?? []).not.toContain('DIRECT')
    }
  })

  it('supports provider-only profiles and selection scoped to known names', () => {
    const source = stringify(original)
    expect(mihomoCandidates({ ...plan, providerNames: ['travel'] }, source))
      .toEqual({ nodes: [], providers: ['travel'] })
    expect(mihomoCandidates({ ...plan, relayNames: ['Singapore'] }, source))
      .toEqual({ nodes: ['Singapore'], providers: [] })
    const providerOnly = { 'proxy-providers': original['proxy-providers'] }
    const output = parse(mihomoYaml({ ...plan, relayMode: 'manual' }, stringify(providerOnly)))
    expect(output['proxy-groups'][0].proxies[0]).toBe('PCS · 手动选择')
    expect(output['proxy-groups'][1].use).toEqual(['travel'])
  })

  it('isolates refreshed and mixed sources without changing the original subscription', () => {
    const source = {
      remote: { type: 'http', url: 'https://feed.test/subscription', path: './original.yaml' },
      mixed: { type: 'inline', payload: [node, { ...node, name: 'local', server: '127.0.0.1' }] },
      nested: { type: 'file', path: './nested.yaml', override: { 'dialer-proxy': 'DIRECT' } },
    }
    const input = stringify({ ...original, 'proxy-providers': source })
    const generated = mihomoYaml(plan, input)
    const output = parse(generated)
    expect(output['proxy-providers']).toMatchObject(source)
    expect(output['proxy-groups'][0].use).toEqual(['mixed', 'nested', 'remote'])
    const [remote, mixed] = output['proxy-groups'][2].use
    const copy = output['proxy-providers'][remote]
    expect(copy.override['override-expr'][0]).toContain('dialer-proxy')
    expect(copy.url.split('#')[0]).toBe(source.remote.url)
    expect(copy.path).toBeUndefined()
    expect(output['proxy-providers'][mixed].payload).toEqual([node])
    expect(mihomoCandidates(plan, generated).providers).toEqual(['remote', 'mixed'])
    expect(parse(mihomoYaml(plan, generated))).toEqual(output)
  })

  it('fails closed on no eligible relay while leaving ordinary traffic alone', () => {
    const unusable = [
      { ...node, name: '剩余流量' },
      { ...node, name: 'same exit', server: plan.exit.server },
      { ...node, name: 'nested', 'dialer-proxy': 'DIRECT' },
      { ...node, name: 'localhost', server: '127.0.0.1' },
      { type: 'direct', name: 'passthrough' },
    ]
    const source = stringify({ proxies: unusable, rules: ['MATCH,DIRECT'] })
    const output = parse(mihomoYaml(plan, source))
    expect(output['sub-rules']['PCS · TCP'][0]).toBe('DOMAIN-SUFFIX,example.com,REJECT')
    expect(output.rules.at(-1)).toBe('MATCH,DIRECT')
    expect(output.dns['nameserver-policy']['+.example.com']).toBe('rcode://refused')
    expect(output['proxy-providers']).toEqual({})
    expect(mihomoCandidates(plan, source)).toEqual({ nodes: [], providers: [] })
  })

  it('keeps traffic multiplier remarks in both generated outputs and provider filters', () => {
    const name = 'Singapore 流量倍率:1.0'
    const config = { proxies: [{ ...node, name }, { ...node, name: '剩余流量' }], rules: ['MATCH,DIRECT'] }
    const output = parse(mihomoYaml(plan, stringify(config)))
    const run = new Function(vergeScript(plan) + '\nreturn main')()
    expect(run(structuredClone(config))).toEqual(output)
    expect(mihomoCandidates(plan, config).nodes).toEqual([name])
    const group = output['proxy-groups'].find((item: {name: string}) => item.name === 'PCS · 手动选择')
    const filter = new RegExp(group['exclude-filter'].replace('(?i)', ''), 'i')
    expect(filter.test(name)).toBe(false)
    expect(filter.test('剩余流量')).toBe(true)
  })

  it('preserves existing rule providers and fake-IP filters across repeated generation', () => {
    const generated = mihomoYaml(plan, stringify(original))
    const output = parse(generated)
    expect(output['rule-providers']).toEqual(original['rule-providers'])
    expect(output.dns['fake-ip-filter']).toEqual(original.dns['fake-ip-filter'])
    expect(output.dns['nameserver-policy']).toMatchObject({
      '+.example.com': plan.aiDns + '#PCS · 固定出口', '+.corp.test': 'system', '+.other.test': 'system',
    })
    expect(parse(mihomoYaml(plan, generated))).toEqual(output)
    expect(mihomoCandidates(plan, generated)).toEqual({ nodes: ['Singapore'], providers: ['travel'] })
    const changed = parse(mihomoYaml({ ...plan, aiDomains: ['changed.test'] }, generated))
    expect(changed.dns['nameserver-policy']['+.example.com']).toBe('9.9.9.9')
    expect(changed['sub-rules']['PCS · TCP'][0]).toContain('changed.test')
  })

  it('removes more specific DNS policies and restores original composite keys and order', () => {
    const policy = {
      'api.example.com': '192.0.2.2',
      '*.example.com': '192.0.2.3',
      '+.accounts.Example.com': '192.0.2.4',
      '*.auth.example.com,unrelated.test,office.corp.test': ['192.0.2.5'],
      'rule-set:private-domains': 'system',
      'notexample.com': '192.0.2.6',
      'plain.test': '192.0.2.7',
      'plain.test,assets.example.com': '192.0.2.8',
    }
    const source = stringify({
      ...original,
      dns: { ...original.dns, 'nameserver-policy': policy, 'direct-nameserver': ['192.0.2.9'] },
    })
    const generated = mihomoYaml(plan, source)
    const output = parse(generated)
    expect(output.dns['nameserver-policy']).toEqual({
      '+.example.com': plan.aiDns + '#PCS · 固定出口',
      '+.corp.test': 'system',
      'unrelated.test': ['192.0.2.5'],
      'rule-set:private-domains': 'system',
      'notexample.com': '192.0.2.6',
      'plain.test': '192.0.2.8',
    })
    expect(output.dns['direct-nameserver-follow-policy']).toBe(true)
    expect(parse(mihomoYaml(plan, generated))).toEqual(output)
    const restored = parse(mihomoYaml({ ...plan, aiDns: '', intranetDns: '' }, generated))
    expect(restored.dns['nameserver-policy']).toEqual(policy)
    expect(Object.keys(restored.dns['nameserver-policy'])).toEqual(Object.keys(policy))
    expect(restored.dns['direct-nameserver-follow-policy']).toBeUndefined()
  })

  it('applies reusable multi-DNS, Fake-IP and exact Host settings and restores prior values', () => {
    const settings: Plan = {
      ...plan,
      dnsPolicies: [
        { domains: ['corp.example'], servers: ['10.0.0.53#DIRECT', '10.0.0.54#DIRECT'] },
        { domains: ['apps.other.example'], servers: ['https://dns.example/query#DIRECT'] },
      ],
      fakeIpRealDomains: ['corp.example', 'apps.other.example'],
      hostMappings: [{ host: 'api.corp.example', addresses: ['10.1.2.3', '10.1.2.4'] }],
    }
    const source = stringify({
      ...original,
      hosts: { 'api.corp.example': '192.0.2.8', 'keep.example': '192.0.2.9' },
      dns: { ...original.dns, 'fake-ip-filter-mode': 'rule' },
    })
    const generated = mihomoYaml(settings, source)
    const output = parse(generated)
    const run = new Function(vergeScript(settings) + '\nreturn main')()
    expect(run(parse(source))).toEqual(output)
    expect(output.dns['nameserver-policy']['+.corp.example']).toEqual([
      '10.0.0.53#DIRECT', '10.0.0.54#DIRECT',
    ])
    expect(output.dns['nameserver-policy']['+.apps.other.example']).toBe('https://dns.example/query#DIRECT')
    expect(output.dns['fake-ip-filter'].slice(0, 2)).toEqual([
      'DOMAIN-SUFFIX,corp.example,real-ip',
      'DOMAIN-SUFFIX,apps.other.example,real-ip',
    ])
    expect(output.hosts).toEqual({
      'api.corp.example': ['10.1.2.3', '10.1.2.4'],
      'keep.example': '192.0.2.9',
    })
    expect(parse(mihomoYaml(settings, generated))).toEqual(output)

    const restored = parse(mihomoYaml(plan, generated))
    expect(restored.hosts).toEqual({
      'api.corp.example': '192.0.2.8',
      'keep.example': '192.0.2.9',
    })
    expect(restored.dns['fake-ip-filter']).toEqual(original.dns['fake-ip-filter'])
    expect(restored.dns['nameserver-policy']['+.corp.example']).toBeUndefined()
    expect(restored.dns['nameserver-policy']['+.apps.other.example']).toBeUndefined()
  })

  it('adds real-IP suffixes in blacklist mode and refuses unsafe whitelist overrides', () => {
    const blacklist = {
      ...plan, fakeIpRealDomains: ['corp.example'],
    }
    const source = stringify({
      ...original, dns: { ...original.dns, 'fake-ip-filter-mode': 'blacklist' },
    })
    const output = parse(mihomoYaml(blacklist, source))
    expect(output.dns['fake-ip-filter']).toContain('+.corp.example')
    const whitelist = stringify({
      ...original,
      dns: {
        ...original.dns,
        'fake-ip-filter-mode': 'whitelist',
        'fake-ip-filter': ['+.corp.example'],
      },
    })
    const blockedLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const run = new Function(vergeScript(blacklist) + '\nreturn main')()
      const failedClosed = run(parse(whitelist))
      expect(failedClosed.rules.at(-1)).toBe('MATCH,PCS · 生成失败已阻断')
      expect(blockedLog).toHaveBeenCalled()
    } finally {
      blockedLog.mockRestore()
    }
  })

  it('runs the self-contained JS with escaped credentials and matches YAML semantics', () => {
    const exit = { ...plan.exit, password: '"\n){}; // \\ `\u2028#' }
    const custom: Plan = { ...plan, exit: { ...exit, type: 'https' } }
    const run = new Function(vergeScript(custom) + '\nreturn main')()
    const output = run(structuredClone(original))
    expect(output).toEqual(parse(mihomoYaml(custom, stringify(original))))
    expect(output['proxy-providers']['PCS · 落地节点'].payload[0]).toMatchObject({
      type: 'http', tls: true, password: exit.password,
    })
  })

  it('keeps colliding original names intact and rejects malformed YAML', () => {
    const source = { proxies: [node], 'proxy-groups': [{ name: 'PCS · 固定出口', type: 'select', proxies: ['DIRECT'] }] }
    const config = parse(mihomoYaml(plan, stringify(source)))
    expect(config['proxy-groups'][0]).toEqual(source['proxy-groups'][0])
    expect(config['sub-rules']['PCS 2 · TCP'][0]).toBe('DOMAIN-SUFFIX,example.com,PCS 2 · 固定出口')
    expect(() => mihomoYaml(plan, 'proxies: [')).toThrow(/YAML/)
    expect(() => mihomoYaml(plan, 'only text')).toThrow(/Mihomo/)
  })
})
