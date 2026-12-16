import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { nativeLink, readTransfer, transferLink, type Transfer } from '../src/engine/transfer'

const page = 'https://studio.example/tools/?debug=secret#old'
const samples: Transfer[] = [
  { client: 'verge', text: JSON.stringify({ exit: { name: '出口 🇸🇬', password: 'example' } }) },
  { client: 'mihomo', text: 'proxies: []\r\nrules:\r\n  - MATCH,DIRECT\r\n' },
  { client: 'shadowrocket', text: '[Rule]\nDOMAIN-SUFFIX,example.test,中转\nFINAL,PROXY\n' },
]

function forgedHash(body: string | Uint8Array) {
  return '#pcs1=' + gzipSync(body).toString('base64url')
}

describe('local QR transfer', () => {
  it.each(samples)('preserves $client data exactly and strips the previous query and hash', async payload => {
    const link = await transferLink(payload, page)
    expect(link).toMatch(/^https:\/\/studio\.example\/tools\/#pcs1=[A-Za-z0-9_-]+$/)
    expect(await readTransfer(new URL(link).hash)).toEqual(payload)
  })

  it('includes the base URL in the byte capacity and handles the exact version 40-L boundary', async () => {
    const payload = samples[1]!
    const base = 'http://localhost:5173/'
    const link = await transferLink(payload, base)
    const long = base + 'a'.repeat(2953 - link.length)
    expect(await transferLink(payload, long)).toHaveLength(2953)
    await expect(transferLink(payload, long + 'a')).rejects.toThrow('使用托管链接')
    await expect(transferLink({ client: 'mihomo', text: 'x'.repeat(1024 * 1024) }, base)).rejects.toThrow('容量')
  })

  it('enforces the decompressed limit even for externally encoded tiny gzip inputs', async () => {
    const hash = forgedHash(JSON.stringify({ client: 'mihomo', text: 'x'.repeat(1024 * 1024) }))
    expect(hash.length).toBeLessThan(2953)
    await expect(readTransfer(hash)).rejects.toThrow('无效')
  })

  it('rejects unknown versions, malformed encodings and untrusted payload types', async () => {
    for (const invalid of [
      '', '#pcs2=abcdef', '#pcs1=', '#pcs1=UQ==', '#pcs1=A', '#pcs1=aaaa', '#pcs1=' + 'a'.repeat(2954),
      forgedHash('broken-json'), forgedHash('null'), forgedHash('{"client":"unknown","text":"hi"}'),
      forgedHash('{"client":"verge","text":"function main(){}"}'), forgedHash('{"client":"verge","text":"[]"}'),
      forgedHash('{"client":"shadowrocket","text":{}}'), forgedHash('{"client":"mihomo","text":""}'),
      forgedHash(new Uint8Array([0xff, 0xfd])),
    ]) {
      await expect(readTransfer(invalid)).rejects.toThrow(/二维码/)
    }
    await expect(transferLink({ client: 'verge', text: 'function main() {}' }, page)).rejects.toThrow('二维码')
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
