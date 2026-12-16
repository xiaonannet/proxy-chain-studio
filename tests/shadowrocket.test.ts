import { describe, expect, it } from 'vitest'
import type { Plan } from '../src/engine/model'
import { shadowrocketConf } from '../src/engine/shadowrocket'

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

  it('removes stale routes and blocks protected traffic if the last relay disappears', () => {
    const previous = shadowrocketConf(plan, original)
    const updated = shadowrocketConf({ ...plan, aiDomains: ['new.example'], relayNames: [] }, previous)
    expect(updated).toContain('DOMAIN-SUFFIX,new.example,REJECT')
    expect(updated).not.toContain('ai.example')
    expect(updated).not.toContain('PCS-Exit')
    expect(updated).not.toContain('PCS-Relay')
    expect(updated).toContain('FINAL,Office')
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
