import { describe, expect, it } from 'vitest'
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
