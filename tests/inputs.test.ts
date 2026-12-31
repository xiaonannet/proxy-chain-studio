import { describe, expect, it } from 'vitest'
import { matchRoute, parseProxyUrl, validatePlan } from '../src/engine/inputs'
import type { Plan } from '../src/engine/model'

const plan: Plan = {
  exit: { name: '住宅 A', type: 'socks5', server: 'exit.test', port: 1080, username: '', password: '' },
  relayMode: 'auto', manualNode: '', relayNames: ['东京', '香港'], providerNames: [],
  aiDomains: ['ai.test'], intranetDomains: ['lan.test'],
  intranetCidrs: ['10.0.0.0/8', 'fc00::/7', 'fe80::/10', '::1/128'],
  aiDns: 'https://1.1.1.1/dns-query', intranetDns: 'system',
}

describe('imported plans', () => {
  it('copies only known fields, normalizes URLs and suffixes and removes duplicates', () => {
    const actual = validatePlan({
      ...plan, extra: 'discard', exit: { ...plan.exit, port: '1080', extra: 'discard' },
      aiDomains: ['*.AI.test', '+.ai.test.', 'https://ai.test:8443/path', '例子.测试'],
      relayNames: ['东京', '东京', '香港'],
    }, 'mihomo')
    expect(actual).toEqual({ ...plan, aiDomains: ['ai.test', 'xn--fsqu00a.xn--0zwm56d'] })
  })

  it('normalizes DNS policy groups, multiple resolvers, real-IP filters and host mappings', () => {
    const actual = validatePlan({
      ...plan,
      dnsPolicies: [
        { domains: ['+.Corp.Example.', 'corp.example'], servers: ['10.0.0.53#DIRECT', 'https://dns.example/dns-query#DIRECT'] },
        { domains: ['api.other.example'], servers: ['system'] },
        { domains: [], servers: [] },
      ],
      fakeIpRealDomains: ['+.Corp.Example.', 'corp.example'],
      hostMappingLines: ['API.Corp.Example = 10.1.2.3', 'api.corp.example: 10.1.2.4'],
    }, 'verge')
    expect(actual.dnsPolicies).toEqual([
      { domains: ['corp.example'], servers: ['10.0.0.53#DIRECT', 'https://dns.example/dns-query#DIRECT'] },
      { domains: ['api.other.example'], servers: ['system'] },
    ])
    expect(actual.fakeIpRealDomains).toEqual(['corp.example'])
    expect(actual.hostMappings).toEqual([{ host: 'api.corp.example', addresses: ['10.1.2.3', '10.1.2.4'] }])
  })

  it('keeps legacy single-resolver plans and rejects ambiguous DNS or host mappings', () => {
    expect(validatePlan(plan, 'verge')).toEqual(plan)
    for (const dnsPolicies of [
      [{ domains: ['corp.example'], servers: ['10.0.0.53'] }, { domains: ['corp.example'], servers: ['10.0.0.54'] }],
      [{ domains: ['corp.example'], servers: ['dns.example'] }],
      [{ domains: ['corp.example'], servers: [] }],
    ]) {
      expect(() => validatePlan({ ...plan, dnsPolicies }, 'verge')).toThrow()
    }
    for (const hostMappingLines of [
      ['corp.example = dns.example'],
      ['com = 10.0.0.1'],
      ['corp.example = 10.0.0.1:53'],
      ['not a mapping'],
    ]) {
      expect(() => validatePlan({ ...plan, hostMappingLines }, 'verge')).toThrow(/Host/)
    }
  })

  it('rejects DNS features that Shadowrocket cannot represent', () => {
    expect(() => validatePlan({
      ...plan,
      dnsPolicies: [{ domains: ['lan.test'], servers: ['10.0.0.53', '10.0.0.54'] }],
    }, 'shadowrocket')).toThrow(/仅支持 Clash Verge 与 Mihomo/)
    expect(() => validatePlan({
      ...plan,
      hostMappingLines: ['host.lan = 10.0.0.1'],
    }, 'shadowrocket')).toThrow(/仅支持 Clash Verge 与 Mihomo/)
  })

  it('uses only the on-device alias for Shadowrocket', () => {
    const result = validatePlan({ ...plan, exit: { name: '设备落地', password: 'private' } }, 'shadowrocket')
    expect(result.exit).toEqual({ name: '设备落地', type: 'socks5', server: '', port: 0, username: '', password: '' })
  })

  it.each([
    null, 'wrong', [], {}, { ...plan, aiDomains: [] }, { ...plan, relayMode: 'direct' },
    { ...plan, aiDomains: ['127.0.0.1'] }, { ...plan, aiDomains: ['https://[::1]/'] },
    { ...plan, aiDomains: ['bad.test,DIRECT'] }, { ...plan, aiDomains: 'test' },
    { ...plan, relayNames: ['hk\n[Rule]'] }, { ...plan, manualNode: 'test, DIRECT' },
    { ...plan, relayNames: ['DIRECT'] },
    { ...plan, providerNames: ['\u0000x'] }, { ...plan, aiDns: 'http://doh.test' },
    { ...plan, aiDns: 'https://doh.test/#DIRECT' }, { ...plan, aiDns: 'https://user:pass@doh.test' },
    { ...plan, aiDns: 'https://doh.test\n' }, { ...plan, intranetDns: '8.8.8.8#DIRECT' },
    { ...plan, intranetDns: 'dns.test' }, { ...plan, intranetDomains: [null] },
  ])('rejects malformed or injectable plan #%#', value => {
    expect(() => validatePlan(value, 'verge')).toThrow()
  })

  it.each(['ai.test', 'sub.ai.test', '+.test'])('detects conflicting policies on %s', domain => {
    expect(() => validatePlan({ ...plan, intranetDomains: [domain] }, 'verge')).toThrow(/重叠/)
  })

  it('names both sides of an overlap in either direction', () => {
    expect(() => validatePlan({ ...plan, intranetDomains: ['lan.test', '*.test'] }, 'verge')).toThrow('内网域名 test 与保护域名 ai.test 重叠')
    expect(() => validatePlan({ ...plan, intranetDomains: ['git.ai.test'] }, 'verge')).toThrow('内网域名 git.ai.test 与保护域名 ai.test 重叠')
  })

  it.each(['corp.example', '*.corp.example', '+.corp.example', '.corp.example', 'https://corp.example/login'])(
    'covers the root and every subdomain when the intranet entry is %s', entry => {
      const result = validatePlan({ ...plan, intranetDomains: [entry] }, 'verge')
      expect(result.intranetDomains).toEqual(['corp.example'])
      for (const name of ['corp.example', 'git.corp.example', 'a.b.corp.example']) expect(matchRoute(name, result)).toBe('direct')
      expect(matchRoute('notcorp.example', result)).toBe('original')
    },
  )

  it.each(['com', '*.net', 'cn', '*.com.cn', '+.co.uk', '.edu.cn'])('rejects the public suffix %s as an intranet domain', entry => {
    expect(() => validatePlan({ ...plan, intranetDomains: [entry] }, 'verge')).toThrow(/范围过大/)
  })

  it.each(['lan', 'corp', 'internal', 'example.cn', 'example.com.cn', 'co.example'])('keeps the specific intranet zone %s', entry => {
    expect(validatePlan({ ...plan, intranetDomains: [entry] }, 'verge').intranetDomains).toEqual([entry])
  })

  it.each(['..corp.example', '*corp.example', '*.*.corp.example', '*.', '.'])('rejects the malformed wildcard %s', entry => {
    expect(() => validatePlan({ ...plan, intranetDomains: [entry] }, 'verge')).toThrow(/有效域名/)
  })

  it.each([
    { type: 'ssh' }, { name: 'A,B' }, { server: '[::1]:80' }, { server: 'user@host.test' },
    { server: '0x7f000001' }, { server: '127.1' }, { server: '192.168.01.1' },
    { port: 0 }, { port: 65536 }, { port: '1e2' }, { port: true }, { username: 'one' }, { password: 'one' },
  ])('rejects invalid endpoint #%#', override => {
    expect(() => validatePlan({ ...plan, exit: { ...plan.exit, ...override } }, 'verge')).toThrow()
  })

  it.each([
    '10.0.0.0/7', '127.0.0.0/0', '172.15.0.0/16', '172.32.0.0/16', '192.168.0.0/15',
    '100.64.0.0/10', '10.5.0.0/8', '10.0.0.0/33', 'fe80::/9', 'fc00::/6', '::1/127',
    '2001:db8::/32', 'fd12::/129', '::ffff:192.168.1.1/128', 'not-an-ip/16',
  ])('disallows misaligned, invalid or non-private networks %s', cidr => {
    expect(() => validatePlan({ ...plan, intranetCidrs: [cidr] }, 'verge')).toThrow()
  })

  it('normalizes public direct addresses and omits an empty list', () => {
    const entries = ['203.0.113.10', '203.0.113.10/32', '198.51.100.0/24']
    const result = validatePlan({ ...plan, directIps: entries }, 'verge')
    expect(result.directIps).toEqual(['203.0.113.10/32', '198.51.100.0/24'])
    expect(validatePlan(result, 'verge')).toEqual(result)
    expect(validatePlan({ ...plan, directIps: [] }, 'verge')).toEqual(plan)
    expect(matchRoute('203.0.113.10', result)).toBe('direct')
    expect(matchRoute('http://198.51.100.255:8848/nacos', result)).toBe('direct')
    expect(matchRoute('203.0.113.11', result)).toBe('original')
    expect(matchRoute('198.51.101.0', result)).toBe('original')
  })

  it.each([
    '203.0.113.0/23', '0.0.0.0/0', '0.0.0.0', '224.0.0.1', '255.255.255.255', '203.0.113.10/24', '203.0.113.10/33',
    '203.0.113.10:3306', '203.0.113', '203.0.113.010', '256.1.1.1', '0x7f000001', '2001:db8::1', 'db.example', '203.0.113.10,DIRECT', '',
  ])('rejects the unsafe or malformed public address %s', entry => {
    expect(() => validatePlan({ ...plan, directIps: [entry] }, 'verge')).toThrow(/^直连公网 IP/)
  })

  it.each(['10.0.0.1', '127.0.0.1', '169.254.1.1', '172.16.0.0/24', '192.168.1.1'])(
    'keeps the private address %s out of the public list', entry => {
      const range = entry.includes('/') ? entry : entry + '/32'
      expect(() => validatePlan({ ...plan, directIps: [entry] }, 'verge')).toThrow('不含私有地址，请将 ' + range + ' 填入')
      expect(validatePlan({ ...plan, intranetCidrs: [range] }, 'verge').intranetCidrs).toEqual([range])
    },
  )

  it.each(['x', [null], ['1.1.1.1\n2.2.2.2'], {}])('rejects a malformed public list #%#', directIps => {
    expect(() => validatePlan({ ...plan, directIps }, 'verge')).toThrow()
  })
})

describe('node links', () => {
  it.each(['socks5://', 'SOCKS5://', ''])('imports provider credentials without copying them into the alias #%#', prefix => {
    const node = parseProxyUrl(prefix + '192.0.2.23:42000:demo-user:synthetic-pass')
    expect(node).toEqual({
      type: 'socks5', name: '住宅出口', server: '192.0.2.23', port: 42000,
      username: 'demo-user', password: 'synthetic-pass',
    })
  })
  it('decodes each provider field once and keeps credentials separate from the host', () => {
    const expected = {
      type: 'socks5', name: '住宅出口', server: '2001:db8::1', port: 1080,
      username: 'sample@user', password: 'p:a#b/1?+%23',
    }
    expect(parseProxyUrl('[2001:db8::01]:1080:sample%40user:p%3Aa%23b%2F1%3F+%2523')).toEqual(expected)
    expect(parseProxyUrl('socks5://sample%40user:p%3Aa%23b%2F1%3F+%2523@[2001:db8::01]:1080')).toEqual(expected)
    expect(parseProxyUrl('https://user:pass@exit.test/')).toMatchObject({ name: '住宅出口', port: 443 })
    expect(parseProxyUrl('http://user:pass@exit.test/#HQ')).toMatchObject({ name: 'HQ', port: 80 })
  })
  it.each([
    'socks5://exit.test:65536:demo:private', 'exit.test:0:demo:private', 'exit.test:1e3:demo:private',
    'socks5://exit.test:1080::private', 'socks5://exit.test:1080:private:', 'private:1080:demo',
    'socks5://exit.test:1080:demo:private:extra', 'https://exit.test:1080:demo:private',
    'exit.test:1080:demo:private%ZZ', 'socks5://exit.test:1080:demo:private%0Ainjection',
    'socks5://exit.test:1080:demo:private@other.test', 'exit.test:1080:demo:private#suffix',
    'socks5://[2001:db8::1]:1080:demo:private@other.test', 'socks5://exit.test:1080:private@other.test:1234',
    'exit.test:1080:demo:private/other', 'exit.test:1080:demo:private?q=1',
    '2001:db8::1:1080:demo:private', '[2001:db8:::1]:1080:demo:private',
  ])('fails closed on invalid or ambiguous provider input #%#', text => {
    expect(() => parseProxyUrl(text)).toThrow()
    expect(() => parseProxyUrl(text)).not.toThrow(/private|demo|exit\.test/)
  })
  it('decodes authentication and IPv6 endpoints, including a custom alias', () => {
    expect(parseProxyUrl('socks5://a%40b:p%3Aa%2Fs@[2001:db8::01]:65535#%E6%B5%8B%E8%AF%95')).toEqual({
      type: 'socks5', username: 'a@b', password: 'p:a/s', server: '2001:db8::1', port: 65535, name: '测试',
    })
    expect(parseProxyUrl('https://exit.test/')).toMatchObject({ name: 'exit.test', port: 443, type: 'https' })
    expect(parseProxyUrl('http://exit.test:1')).toMatchObject({ port: 1 })
  })
  it.each([
    'socks5://only-user@exit.test', 'ftp://exit.test', 'http://bad:pass@exit.test/path',
    'http://a:%00@exit.test', 'https://bad:pass@exit.test:0', 'http://u:%zz@exit.test',
    'https://exit.test#%0Asection',
  ])('fails without including user input in the error #%#', text => {
    expect(() => parseProxyUrl(text)).toThrow(/^[^:]*[\u4e00-\u9fff]/)
    expect(() => parseProxyUrl(text)).not.toThrow('pass@')
  })
})

describe('route previews', () => {
  it('normalizes custom rules even when no landing server has been entered', () => {
    const draft = { ...plan, exit: { ...plan.exit, server: '' }, aiDomains: ['+.EXAMPLE.com'] }
    expect(matchRoute('example.com', draft)).toBe('exit')
    expect(matchRoute('api.example.com', draft)).toBe('exit')
  })

  it.each([
    ['https://a.b.AI.test/path', 'exit'], ['ai.test.', 'exit'], ['unrelated-ai.test', 'original'],
    ['b.lan.test', 'direct'], ['10.255.255.255', 'direct'], ['11.0.0.0', 'original'],
    ['https://[fdff:ffff::1]:443/', 'direct'], ['febf::fff', 'direct'], ['fec0::', 'original'],
    ['::1', 'direct'], ['::2', 'original'], ['[2001:db8::1]', 'original'],
  ])('matches %s', (text, expected) => {
    expect(matchRoute(text, plan)).toBe(expected)
  })
  it.each(['', 'bad input', 'ftp://ai.test', '::::', '300.0.0.1', 'https://user:pass@ai.test'])(
    'rejects invalid preview input %s', text => expect(() => matchRoute(text, plan)).toThrow()
  )
})
