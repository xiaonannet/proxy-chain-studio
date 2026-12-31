import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { nativeLink, readTransfer, secureTransferLink, type Transfer } from '../src/engine/transfer'
import { mihomoYaml } from '../src/engine/mihomo'
import { validatePlan } from '../src/engine/inputs'
import { parseNodeList } from '../src/engine/nodeList'

const page = 'https://studio.example/tools/?debug=secret#old'
const samples: Transfer[] = [
  { client: 'verge', text: JSON.stringify({ exit: { name: '出口 🇸🇬', password: 'example' } }) },
  { client: 'mihomo', text: 'proxies: []\r\nrules:\r\n  - MATCH,DIRECT\r\n' },
  { client: 'shadowrocket', text: '[Rule]\nDOMAIN-SUFFIX,example.test,中转\nFINAL,PROXY\n' },
]

function forgedHash(body: string | Uint8Array) {
  return '#pcs1=' + gzipSync(body).toString('base64url')
}

function decryptPacket(hash: string, code: string) {
  const packet = Buffer.from(hash.slice(6), 'base64url')
  const salt = packet.subarray(0, 16)
  const iv = packet.subarray(16, 28)
  const key = pbkdf2Sync(code.replaceAll('-', ''), salt, 600_000, 32, 'sha256')
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from('#pcs2='))
  decipher.setAuthTag(packet.subarray(-16))
  const compressed = Buffer.concat([decipher.update(packet.subarray(28, -16)), decipher.final()])
  return JSON.parse(gunzipSync(compressed).toString())
}

function encryptedFixture(data: unknown, code: string) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = pbkdf2Sync(code.replaceAll('-', ''), salt, 600_000, 32, 'sha256')
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from('#pcs2='))
  const ciphertext = cipher.update(gzipSync(JSON.stringify(data)))
  return '#pcs2=' + Buffer.concat([salt, iv, ciphertext, cipher.final(), cipher.getAuthTag()]).toString('base64url')
}

describe('local QR transfer', () => {
  it.each(samples)('preserves $client data exactly and strips the previous query and hash', async payload => {
    const { link, code } = await secureTransferLink(payload, page)
    expect(link).toMatch(/^https:\/\/studio\.example\/tools\/#pcs2=[A-Za-z0-9_-]+$/)
    expect(code).toMatch(/^(?:[A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/)
    expect(link).not.toContain(code)
    expect(link).not.toContain(code.replaceAll('-', ''))
    expect(link).not.toContain('secret')
    expect(await readTransfer(new URL(link).hash, code)).toEqual(payload)
    expect(await readTransfer(forgedHash(JSON.stringify(payload)))).toEqual(payload)
  })

  it('uses independent randomness and accepts the code typed without separators or with spaces', async () => {
    const data = samples[1]!
    const first = await secureTransferLink(data, page)
    const second = await secureTransferLink(data, page)
    const hash = new URL(first.link).hash
    expect(first.code).not.toBe(second.code)
    const packet = Buffer.from(hash.slice(6), 'base64url')
    const other = Buffer.from(new URL(second.link).hash.slice(6), 'base64url')
    expect(packet.subarray(0, 16)).not.toEqual(other.subarray(0, 16))
    expect(packet.subarray(16, 28)).not.toEqual(other.subarray(16, 28))
    await expect(readTransfer(hash, first.code.toLowerCase().replaceAll('-', ''))).resolves.toEqual(data)
    await expect(readTransfer(hash, first.code.replaceAll('-', ' '))).resolves.toEqual(data)
    await expect(readTransfer(hash, second.code)).rejects.toThrow('解锁码不正确')
    await expect(readTransfer(hash)).rejects.toThrow('16 位解锁码')
    await expect(readTransfer(hash, '0I1O'.repeat(4))).rejects.toThrow('16 位解锁码')
  })

  it('authenticates compressed data with the PCS2 header and rejects modified bytes', async () => {
    const data = samples[0]!
    const { link, code } = await secureTransferLink(data, page)
    const hash = new URL(link).hash
    const packet = Buffer.from(hash.slice(6), 'base64url')
    expect(packet.includes('example')).toBe(false)
    expect(decryptPacket(hash, code)).toEqual(data)
    for (const i of [0, 16, 28, packet.length - 1]) {
      const modified = Buffer.from(packet)
      modified[i] ^= 1
      await expect(readTransfer('#pcs2=' + modified.toString('base64url'), code)).rejects.toThrow('二维码已损坏')
    }
    await expect(readTransfer(hash.replace('pcs2', 'pcs1'), code)).rejects.toThrow('二维码')
  })

  it('includes the base URL in the byte capacity and handles the exact version 40-L boundary', async () => {
    const payload = samples[1]!
    const base = 'http://localhost:5173/'
    const { link } = await secureTransferLink(payload, base)
    const long = base + 'a'.repeat(2953 - link.length)
    const exact = await secureTransferLink(payload, long)
    expect(exact.link).toHaveLength(2953)
    expect(await readTransfer(new URL(exact.link).hash, exact.code)).toEqual(payload)
    const derive = vi.spyOn(crypto.subtle, 'deriveKey')
    try {
      await expect(secureTransferLink(payload, long + 'a')).rejects.toThrow('使用托管链接')
      await expect(secureTransferLink({ client: 'mihomo', text: 'x'.repeat(1024 * 1024) }, base)).rejects.toThrow('容量')
      await expect(readTransfer('#pcs2=' + 'a'.repeat(2954), exact.code)).rejects.toThrow('无效')
      await expect(readTransfer('#pcs2=YQ', exact.code)).rejects.toThrow('无效')
      expect(derive).not.toHaveBeenCalled()
    } finally {
      derive.mockRestore()
    }
  })

  it('never falls back to plaintext on browsers without Web Crypto', async () => {
    vi.stubGlobal('crypto', undefined)
    try {
      await expect(secureTransferLink(samples[0]!, page)).rejects.toThrow('HTTPS')
      await expect(readTransfer(forgedHash(JSON.stringify(samples[2])))).resolves.toEqual(samples[2])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('enforces the decompressed limit even for externally encoded tiny gzip inputs', async () => {
    const hash = forgedHash(JSON.stringify({ client: 'mihomo', text: 'x'.repeat(1024 * 1024) }))
    expect(hash.length).toBeLessThan(2953)
    await expect(readTransfer(hash)).rejects.toThrow('无效')
  })

  it('rejects unknown versions, malformed encodings and untrusted payload types', async () => {
    for (const invalid of [
      '', '#pcs3=abcdef', '#pcs2=abcdef', '#pcs1=', '#pcs1=UQ==', '#pcs1=A', '#pcs1=aaaa', '#pcs1=' + 'a'.repeat(2954),
      forgedHash('broken-json'), forgedHash('null'), forgedHash('{"client":"unknown","text":"hi"}'),
      forgedHash('{"client":"verge","text":"function main(){}"}'), forgedHash('{"client":"verge","text":"[]"}'),
      forgedHash('{"client":"shadowrocket","text":{}}'), forgedHash('{"client":"mihomo","text":""}'),
      forgedHash(new Uint8Array([0xff, 0xfd])),
    ]) {
      await expect(readTransfer(invalid)).rejects.toThrow(/二维码/)
    }
    await expect(secureTransferLink({ client: 'verge', text: 'function main() {}' }, page)).rejects.toThrow('二维码')
  })
})

describe('compact Mihomo transfer', () => {
  const original = parseNodeList(Array.from({ length: 5 }, (_, i) =>
    `socks5://relay:example@192.0.2.${i + 1}:1080#Relay-${i}`,
  ).join('\n'))!.yaml
  const plan = validatePlan({
    exit: { name: 'Exit A', type: 'socks5', server: '203.0.113.1', port: 1080, username: 'first', password: 'example' },
    extraExits: [{ name: 'Exit B', type: 'https', server: '203.0.113.2', port: 443, username: 'second', password: 'demo' }],
    relayMode: 'auto', manualNode: '', relayNames: [], providerNames: [],
    aiDomains: Array.from({ length: 200 }, (_, i) => 'service-' + i + '.example.org'),
    domainExits: { 'service-1.example.org': 2 }, intranetDomains: ['corp.test'],
    intranetCidrs: ['10.0.0.0/8'], aiDns: 'https://1.1.1.1/dns-query', intranetDns: 'system',
  }, 'mihomo')
  const payload: Transfer = { client: 'mihomo', text: mihomoYaml(plan, original) }

  it('restores the identical dual-exit YAML from encrypted nodes and normalized plan', async () => {
    await expect(secureTransferLink(payload, page)).rejects.toThrow('二维码容量')
    const input = { plan: { ...plan, stale: 'do-not-transmit' }, original: '# do-not-transmit\n' + original }
    const { link, code } = await secureTransferLink(payload, page, input)
    const hash = new URL(link).hash
    const data = decryptPacket(hash, code)
    expect(data.recipe).toBe(1)
    expect(JSON.stringify(data)).not.toContain('do-not-transmit')
    expect(link).not.toContain('example.org')
    expect(await readTransfer(hash, code)).toEqual(payload)
    await expect(readTransfer(forgedHash(JSON.stringify(data)))).rejects.toThrow('二维码')
    data.plan.exit.name = 'Different'
    await expect(readTransfer(encryptedFixture(data, code), code)).rejects.toThrow('二维码')
  })

  it('round-trips reusable DNS policies, real-IP filters and exact host mappings', async () => {
    const configured = {
      ...plan,
      dnsPolicies: [
        { domains: ['corp.test'], servers: ['10.0.0.53#DIRECT', '10.0.0.54#DIRECT'] },
        { domains: ['apps.other.test'], servers: ['https://dns.example/query#DIRECT'] },
      ],
      fakeIpRealDomains: ['corp.test'],
      hostMappings: [{ host: 'api.corp.test', addresses: ['10.0.0.8', '10.0.0.9'] }],
    }
    const payload: Transfer = { client: 'mihomo', text: mihomoYaml(configured, original) }
    const { link, code } = await secureTransferLink(payload, page, { plan: configured, original })
    const data = decryptPacket(new URL(link).hash, code)
    expect(data.recipe).toBe(1)
    expect(data.plan.dnsPolicies).toEqual(configured.dnsPolicies)
    expect(data.plan.fakeIpRealDomains).toEqual(configured.fakeIpRealDomains)
    expect(data.plan.hostMappings).toEqual(configured.hostMappings)
    await expect(readTransfer(new URL(link).hash, code)).resolves.toEqual(payload)
  })

  it('rebuilds a full profile from its settings instead of repeating every rule', async () => {
    const profile = '# do-not-transmit\n' + [
      'mixed-port: 7890', 'proxies:', '  - { name: HK, type: socks5, server: 192.0.2.11, port: 1080 }',
      'proxy-providers:', '  travel: { type: http, url: "https://sub.example.org/list", interval: 3600 }',
      'proxy-groups:', '  - { name: Default, type: select, proxies: [HK], use: [travel] }',
      'dns: { enable: true, nameserver: [system] }', 'rules:', '  - DOMAIN-SUFFIX,example.net,DIRECT', '  - MATCH,Default',
    ].join('\n')
    const sent: Transfer = { client: 'mihomo', text: mihomoYaml(plan, profile) }
    const { link, code } = await secureTransferLink(sent, page, { plan, original: profile })
    const hash = new URL(link).hash
    const data = decryptPacket(hash, code)
    expect(data).toMatchObject({ recipe: 1 })
    expect(data).not.toHaveProperty('nodes')
    expect(JSON.stringify(data)).not.toContain('do-not-transmit')
    expect(await readTransfer(hash, code)).toEqual(sent)
    for (const source of [undefined, 1, data.source + '\nallow-lan: true', 'proxies: [']) {
      await expect(readTransfer(encryptedFixture({ ...data, source }, code), code)).rejects.toThrow('二维码')
    }
  })

  it('never sends a landing that the new export has replaced', async () => {
    const small = { ...plan, aiDomains: plan.aiDomains.slice(0, 3) }
    const retired = { ...small, exit: { ...plan.exit, server: '203.0.113.77', password: 'retired-secret' } }
    const previous = mihomoYaml(retired, original)
    const sent: Transfer = { client: 'mihomo', text: mihomoYaml(small, previous) }
    expect(sent.text).not.toContain('retired-secret')
    const { link, code } = await secureTransferLink(sent, page, { plan: small, original: previous })
    expect(decryptPacket(new URL(link).hash, code)).toEqual(sent)
  })

  it('restores public direct addresses with the compact recipe', async () => {
    const direct = { ...plan, directIps: ['203.0.113.10/32'] }
    const sent: Transfer = { client: 'mihomo', text: mihomoYaml(direct, original) }
    const { link, code } = await secureTransferLink(sent, page, { plan: direct, original })
    const hash = new URL(link).hash
    expect(decryptPacket(hash, code).recipe).toBe(1)
    expect(await readTransfer(hash, code)).toEqual(sent)
  })

  it('never carries credentials from an unavailable chain or an unrelated profile', async () => {
    const unavailable = { ...plan, aiDomains: plan.aiDomains.slice(0, 3), relayNames: ['missing'] }
    const blocked: Transfer = { client: 'mihomo', text: mihomoYaml(unavailable, original) }
    const { link, code } = await secureTransferLink(blocked, page, { plan: unavailable, original })
    expect(decryptPacket(new URL(link).hash, code)).toEqual(blocked)
    expect(blocked.text).not.toContain('203.0.113.')
    const unrelated = { plan, original: 'x-proxy-chain-studio: {token: private}\n' + original }
    const direct = await secureTransferLink(blocked, page, unrelated)
    expect(decryptPacket(new URL(direct.link).hash, direct.code)).toEqual(blocked)
  })
})

describe('native links', () => {
  it('preserves signed query strings for each supported scheme', () => {
    const url = 'https://files.example/profile?token=a%2Bb&expires=123'
    expect(nativeLink('mihomo', url)).toBe('clash://install-config?url=' + encodeURIComponent(url))
    expect(nativeLink('shadowrocket', url)).toBe('shadowrocket://config/add/' + url)
    expect(() => nativeLink('verge', url)).toThrow('扩展脚本')
  })

  it.each([
    'http://files.example/file', '//files.example', 'https://user:secret@files.example/profile',
    'https://files.example/profile#fragment', 'javascript:alert(1)', 'https://', 'https://files.example/\nconfig',
    'https://@files.example', 'https://files.example/\u0000conf',
  ])('rejects unsafe or incomplete input without echoing it', url => {
    expect(() => nativeLink('mihomo', url)).toThrow('请提供不含账号、密码或片段的 HTTPS 配置地址。')
  })
})
