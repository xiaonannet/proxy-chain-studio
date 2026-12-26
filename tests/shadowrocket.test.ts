import { describe, expect, it } from 'vitest'
import type { Plan } from '../src/engine/model'
import { shadowrocketConf, shadowrocketSelections } from '../src/engine/shadowrocket'

const plan: Plan = {
  exit: {
    name: '固定出口',
    type: 'socks5',
    server: '192.0.2.24',
    port: 1080,
    username: 'example-user',
    password: 'example-password',
  },
  relayMode: 'manual',
  relayNames: ['中转 A', '中转 B'],
  manualNode: '中转 B',
  providerNames: [],
  aiDomains: ['ai.example'],
  intranetDomains: ['corp.example'],
  intranetCidrs: ['10.0.0.0/8'],
  intranetDns: 'system',
  aiDns: 'https://dns.example/dns-query',
}

const original = `# Local profile
[General]
close-if-proxy-chain-missing = false
dns-server = system
[Proxy Group]
Office = select, DIRECT, PROXY
[Rule]
DOMAIN-SUFFIX,example,DIRECT
FINAL,Office
[Host]
printer.test = 192.168.1.2
[URL Rewrite]
^https://ads.test - reject`

const secondary = {
  ...plan.exit, name: 'US Home', server: '198.51.100.2', username: 'second-user', password: 'second-password',
}
const multiple: Plan = {
  ...plan,
  extraExits: [secondary],
  aiDomains: ['openai.com', 'claude.ai', 'api.openai.com'],
  domainExits: { 'claude.ai': 2, 'api.openai.com': 2 },
}

describe('Shadowrocket export', () => {
  it('requires a manual chain binding before opening the exit and leaves credentials on the device', () => {
    const result = shadowrocketConf(plan, '')
    expect(result).toContain('PCS-Relay = select, 中转 A, 中转 B, select=1')
    expect(result).toContain('PCS-Exit = select, REJECT, 固定出口, select=0')
    expect(result).toContain('代理通过')
    expect(result).toContain('close-if-proxy-chain-missing = true')
    expect(result).toContain('FINAL,PROXY')
    expect(result).not.toContain(plan.exit.server)
    expect(result).not.toContain(plan.exit.username)
    expect(result).not.toContain(plan.exit.password)
    expect(result).not.toContain(plan.aiDns)
    expect(shadowrocketConf(plan, result)).toBe(result)
  })

  it('prioritizes the UDP block and protected routes, retaining rules, DNS and other sections on re-import', () => {
    const result = shadowrocketConf(plan, '\uFEFF' + original.replaceAll('\n', '\r\n'))
    expect(result).toContain('AND,((PROTOCOL,UDP),(DOMAIN-SUFFIX,ai.example)),REJECT\nDOMAIN-SUFFIX,ai.example,PCS-Exit')
    expect(result).toContain('DOMAIN-SUFFIX,corp.example,DIRECT')
    expect(result).toContain('IP-CIDR,10.0.0.0/8,DIRECT,no-resolve')
    expect(result).toContain('corp.example = server:system\n*.corp.example = server:system')
    expect(result).toContain('printer.test = 192.168.1.2')
    expect(result).toContain('dns-server = system')
    expect(result).toContain('Office = select, DIRECT, PROXY')
    expect(result).not.toContain('close-if-proxy-chain-missing = false')
    expect(result).toContain('[URL Rewrite]\n^https://ads.test - reject')
    expect(result.indexOf('ai.example,PCS-Exit')).toBeLessThan(result.indexOf('DOMAIN-SUFFIX,example,DIRECT'))
    expect(result.match(/^FINAL,.+$/gm)).toEqual(['FINAL,Office'])
    expect(shadowrocketConf(plan, result)).toBe(result)
  })

  it('sends listed public addresses direct between the protected and original rules', () => {
    const result = shadowrocketConf({ ...plan, directIps: ['203.0.113.10/32'] }, original)
    const rule = result.indexOf('IP-CIDR,203.0.113.10/32,DIRECT,no-resolve')
    expect(rule).toBeGreaterThan(result.indexOf('DOMAIN-SUFFIX,ai.example,PCS-Exit'))
    expect(rule).toBeLessThan(result.indexOf('DOMAIN-SUFFIX,example,DIRECT'))
    expect(shadowrocketConf(plan, result)).toBe(shadowrocketConf(plan, original))
  })

  it('removes stale routes and blocks protected traffic if the last relay disappears', () => {
    const previous = shadowrocketConf(plan, original)
    const updated = shadowrocketConf({ ...plan, aiDomains: ['new.example'], relayNames: [] }, previous)
    expect(updated).toContain('DOMAIN-SUFFIX,new.example,REJECT')
    expect(updated).not.toContain('ai.example')
    expect(updated).not.toContain('PCS-Exit')
    expect(updated).not.toContain('PCS-Relay')
    expect(updated).toContain('FINAL,Office')
  })

  it('binds each service to exactly one gated exit, with the shared relay and specific suffix first', () => {
    const result = shadowrocketConf(multiple, original)
    expect(result.match(/^PCS-Relay = .*$/gm)).toEqual(['PCS-Relay = select, 中转 A, 中转 B, select=1, policy-select-name=中转 B'])
    expect(result.match(/^PCS-Exit.* = .*$/gm)).toEqual([
      'PCS-Exit = select, REJECT, 固定出口, select=0, policy-select-name=REJECT',
      'PCS-Exit-2 = select, REJECT, US Home, select=0, policy-select-name=REJECT',
    ])
    expect(result).toContain('将 PCS-Exit-2 从 REJECT 切至「US Home」')
    for (const domain of multiple.aiDomains) {
      const group = domain === 'openai.com' ? 'PCS-Exit' : 'PCS-Exit-2'
      expect(result).toContain(`AND,((PROTOCOL,UDP),(DOMAIN-SUFFIX,${domain})),REJECT\nDOMAIN-SUFFIX,${domain},${group}\n`)
    }
    expect(result.indexOf('DOMAIN-SUFFIX,api.openai.com')).toBeLessThan(result.indexOf('DOMAIN-SUFFIX,openai.com'))
    for (const value of [secondary.server, secondary.username, secondary.password]) expect(result).not.toContain(value)
    expect(shadowrocketConf(multiple, result)).toBe(result)
    expect(shadowrocketConf(plan, result)).toBe(shadowrocketConf(plan, original))
  })

  it('preselects just the confirmed device aliases and keeps the block option for every exit', () => {
    const text = shadowrocketConf(multiple, original, [secondary.name])
    expect(text).toContain('PCS-Exit = select, REJECT, 固定出口, select=0, policy-select-name=REJECT')
    expect(text).toContain('PCS-Exit-2 = select, REJECT, US Home, select=1, policy-select-name=US Home')
    expect(text).toContain('close-if-proxy-chain-missing = true')
    expect(text).not.toContain('将 PCS-Exit-2 从 REJECT')
    expect(shadowrocketSelections(text)).toEqual([
      { name: plan.exit.name, group: 'PCS-Exit', preselected: false },
      { name: secondary.name, group: 'PCS-Exit-2', preselected: true },
    ])
    expect(text.split('[Rule]')[1]).toBe(shadowrocketConf(multiple, original).split('[Rule]')[1])
    for (const node of [plan.exit, secondary]) {
      for (const value of [node.username, node.password, node.server]) expect(text).not.toContain(value)
    }
    expect(shadowrocketConf(multiple, text, [secondary.name])).toBe(text)
    expect(shadowrocketConf(multiple, text)).toBe(shadowrocketConf(multiple, original))
  })

  it('requires an exact confirmation, and cannot activate a chain without a relay', () => {
    const text = shadowrocketConf(plan, '', [plan.exit.name])
    expect(text).toContain('PCS-Exit = select, REJECT, 固定出口, select=1, policy-select-name=固定出口')
    expect(shadowrocketSelections(text)[0].preselected).toBe(true)
    expect(shadowrocketConf(plan, '', ['固定出口 2'])).toEqual(shadowrocketConf(plan, ''))
    const unavailable = shadowrocketConf({ ...plan, relayNames: [] }, text, [plan.exit.name])
    expect(unavailable).toContain('DOMAIN-SUFFIX,ai.example,REJECT')
    expect(shadowrocketSelections(unavailable)).toEqual([])
    expect(unavailable).not.toContain('policy-select-name=')
  })

  it('recognizes old safe files on the receiving device and ignores outside groups', () => {
    const old = shadowrocketConf(plan, '').replaceAll(/, policy-select-name=[^\n]+/g, '')
    expect(shadowrocketSelections(old.replaceAll('\n', '\r\n'))).toEqual([
      { name: plan.exit.name, group: 'PCS-Exit', preselected: false },
    ])
    expect(shadowrocketSelections('[Proxy Group]\nPCS-Exit = select, REJECT, Home, select=1, policy-select-name=Home')).toEqual([])
    const indented = shadowrocketConf(plan, '[General]\n  [ Proxy Group ] # existing\n[Rule]\nFINAL,PROXY', [plan.exit.name])
    expect(shadowrocketSelections(indented)[0].preselected).toBe(true)
  })

  it('fails closed when all relays are missing or a numbered landing no longer exists', () => {
    const generated = shadowrocketConf(multiple, original)
    const unavailable = shadowrocketConf({ ...multiple, relayNames: [] }, generated)
    expect(unavailable).not.toContain('PCS-Exit')
    for (const domain of multiple.aiDomains) expect(unavailable).toContain(`DOMAIN-SUFFIX,${domain},REJECT`)
    const removed = shadowrocketConf({ ...multiple, extraExits: [] }, generated)
    expect(removed).toContain('DOMAIN-SUFFIX,claude.ai,REJECT')
    expect(removed).toContain('DOMAIN-SUFFIX,openai.com,PCS-Exit\n')
    expect(removed).not.toContain('PCS-Exit-2')
    expect(removed).toContain('FINAL,Office')
  })

  it('guards each numbered gate against ambiguous exits, relays, and existing policies', () => {
    for (const name of ['固定出口', '中转 a', 'pCs-ExIt-2', 'pcs-relay', 'REJECT', 'US Home, DIRECT']) {
      expect(() => shadowrocketConf({ ...plan, extraExits: [{ ...secondary, name }] }, '')).toThrow()
    }
    expect(() => shadowrocketConf({ ...multiple, relayNames: ['PCS-Exit-2'] }, '')).toThrow()
    expect(() => shadowrocketConf(multiple, '[Proxy Group]\npcs-exit-2 = select, DIRECT')).toThrow(/占用/)
    expect(() => shadowrocketConf(multiple, '[Proxy]\nus home = direct')).toThrow(/占用/)
  })

  it.each([['auto', 'url-test'], ['fallback', 'fallback']] as const)('limits %s to the relay list', (mode, kind) => {
    const result = shadowrocketConf({ ...plan, relayMode: mode }, original)
    expect(result).toContain(`PCS-Relay = ${kind}, 中转 A, 中转 B, url=`)
  })

  it.each(['DIRECT', 'proxy', 'REJECT', 'PCS-Exit', '固定出口', 'A, DIRECT', 'A\n[Rule]', 'A#B', 'A=1'])(
    'rejects unsafe relay alias %s',
    name => expect(() => shadowrocketConf({ ...plan, relayNames: [name], manualNode: '' }, '')).toThrow(),
  )

  it('refuses ambiguous profiles without leaking their original contents', () => {
    expect(() => shadowrocketConf(plan, 'proxies: []')).toThrow(/\.conf/)
    expect(() => shadowrocketConf(plan, '[Rule]\n[rule]')).toThrow(/重复/)
    expect(() => shadowrocketConf(plan, '[Proxy Group]\npcs-exit = select, DIRECT')).toThrow(/占用/)
    expect(() => shadowrocketConf(plan, '[Proxy Group]\n中转 A = select, DIRECT')).toThrow(/策略冲突/)
    expect(() => shadowrocketConf(plan, '[Proxy]\n中转 B = direct')).toThrow(/策略冲突/)
    expect(() => shadowrocketConf(plan, '[Host]\n*.corp.example = 10.0.0.1')).toThrow(/冲突/)
    expect(() => shadowrocketConf(plan, '[Rule]\n# >>> ProxyChain Studio')).toThrow(/结束标记/)
    expect(() => shadowrocketConf({ ...plan, manualNode: 'gone' }, '')).toThrow(/中转节点/)
    expect(() => shadowrocketConf({ ...plan, providerNames: ['remote'] }, '')).toThrow(/代理提供器/)
  })
})
