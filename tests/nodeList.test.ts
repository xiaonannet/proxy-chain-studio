import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { parseNodeList } from '../src/engine/nodeList'

const id = '00000000-0000-4000-8000-000000000001'
const address = '192.0.2.11:443'
const b64 = (value: string) => Buffer.from(value).toString('base64url')
const vmess = {
  add: '192.0.2.10', port: '443', id, scy: 'auto', net: 'ws', tls: 'tls',
  host: 'ws.example', sni: 'tls.example', path: '/path', ps: '日本节点',
}

describe('plain provider node lists', () => {
  it('retains traffic multiplier remarks but discards quota notices', () => {
    const base = 'trojan://fixture@192.0.2.11:443#'
    const result = parseNodeList(['香港 流量倍率:1.0', '剩余流量:10GB', '流量:10GB']
      .map(name => base + encodeURIComponent(name)).join('\n'))!
    expect(result.names).toEqual(['香港 流量倍率:1.0'])
    expect(result.notices).toBe(2)
  })
  it('accepts duplicate SNI aliases and unused multi on TCP without weakening gRPC validation', () => {
    const key = Buffer.alloc(32, 4).toString('base64url')
    const base = 'vless://' + id + '@' + address + '?mode=multi&security=reality&encryption=none&type=tcp' +
      '&flow=xtls-rprx-vision&pbk=' + key + '&sid=1a2b&sni=example.org&servername=example.org&spx=%2F&fp=chrome'
    const list = parseNodeList([
      base + '#剩余流量', base + '#下次重置', base + '#套餐到期', base + '#Tokyo',
      base.replace('sni=example.org&', '') + '#Sydney',
      base.replace('servername=example.org', 'servername=other.test') + '#Conflict',
      base.replace('type=tcp&flow=xtls-rprx-vision', 'type=grpc') + '#Unsupported',
    ].join('\n'))!
    expect(list.names).toEqual(['Tokyo', 'Sydney'])
    expect(list.notices).toBe(3)
    expect(list.skipped).toBe(2)
    expect(list.yaml).not.toContain('流量')
    for (const proxy of parse(list.yaml).proxies) {
      expect(proxy).toMatchObject({ type: 'vless', tls: true, network: 'tcp', servername: 'example.org',
        flow: 'xtls-rprx-vision', 'reality-opts': { 'public-key': key, 'short-id': '1a2b' } })
    }
  })
  it('leaves complete configs alone', () => {
    expect(parseNodeList('proxies: []\nrules: [MATCH,DIRECT]')).toBeUndefined()
    expect(parseNodeList('[Rule]\nFINAL,PROXY')).toBeUndefined()
    expect(parseNodeList('[Rule]\nFINAL,PROXY\n[Script]\nhttps://example.org')).toBeUndefined()
    expect(parseNodeList('proxies: []\nprovider: |\n  trojan://demo@192.0.2.4:1080')).toBeUndefined()
    expect(parseNodeList('  # comment')).toBeUndefined()
  })

  it('accepts SOCKS5 provider nodes without using account data as the label', () => {
    const result = parseNodeList('socks5://sample:test%3Aonly@192.0.2.15:1080#sample\nsocks5://192.0.2.16:1080#JP')!
    expect(result.names).toEqual(['SOCKS5 1', 'JP'])
    expect(parse(result.yaml).proxies[0]).toMatchObject({ username: 'sample', password: 'test:only' })
  })

  it('decodes SIP002 userinfo, legacy full URLs, escaped passwords and unique labels', () => {
    const list = parseNodeList([
      'ss://' + b64('aes-256-gcm:demo+@secret') + '@' + address + '/#A',
      'ss://' + b64('chacha20-ietf-poly1305:other@secret@' + address) + '#A',
      'ss://aes-128-gcm:pass%2Fword%40demo@[2001:db8::1]:1234#A',
      'ss://' + b64('aes-128-gcm:test-only') + '@' + address + '#DIRECT',
    ].join('\r\n'))!
    expect(list.names).toEqual(['A', 'A (2)', 'A (3)', 'SS 4'])
    const output = parse(list.yaml)
    expect(output.proxies[0]).toMatchObject({ cipher: 'aes-256-gcm', password: 'demo+@secret' })
    expect(output.proxies[1].password).toBe('other@secret')
    expect(output.proxies[2]).toMatchObject({ password: 'pass/word@demo', server: '2001:db8::1', port: 1234 })
    expect(output['proxy-groups']).toEqual([{ name: '订阅节点', type: 'select', proxies: list.names }])
    expect(output.rules).toEqual(['MATCH,订阅节点'])
  })

  it('keeps TLS, WebSocket, Reality, gRPC and Hysteria2 options', () => {
    const key = Buffer.alloc(32, 4).toString('base64url')
    const list = parseNodeList([
      '# test',
      'vmess://' + b64(JSON.stringify(vmess)),
      'vless://' + id + '@' + address + '?encryption=none&security=reality&flow=xtls-rprx-vision&sni=example.org&pbk=' + key + '&sid=1a2b#JP',
      'trojan://sample%40pass@' + address + '?type=grpc&serviceName=Demo&sni=example.org#HK%2001',
      'hy2://another-demo@192.0.2.8?sni=example.org&obfs=salamander&obfs-password=pass#HK%2002',
      'vless://' + id + '@' + address + '?type=ws&security=tls&host=example.org&path=%2Fws&alpn=h2,http%2F1.1#SG',
    ].join('\n'))!
    expect(list.skipped).toBe(0)
    expect(list.names).toEqual(['日本节点', 'JP', 'HK 01', 'HK 02', 'SG'])
    const nodes = parse(list.yaml).proxies
    expect(nodes[0]).toMatchObject({ uuid: id, tls: true, servername: vmess.sni, 'ws-opts': { path: '/path', headers: { Host: vmess.host } } })
    expect(nodes[1]).toMatchObject({ tls: true, flow: 'xtls-rprx-vision', 'reality-opts': { 'public-key': key, 'short-id': '1a2b' } })
    expect(nodes[2]).toMatchObject({ password: 'sample@pass', 'grpc-opts': { 'grpc-service-name': 'Demo' } })
    expect(nodes[3]).toMatchObject({ type: 'hysteria2', password: 'another-demo', port: 443, obfs: 'salamander' })
    expect(nodes[4]).toMatchObject({ tls: true, network: 'ws', alpn: ['h2','http/1.1'], 'ws-opts': { path: '/ws' } })
  })

  it('skips incomplete or incompatible links without exposing secrets', () => {
    const bad = [
      'ftp://example.org',
      'vmess://malformed',
      'vmess://' + b64(JSON.stringify({ ...vmess, net: 'unsupported' })),
      'ss://aes-128-gcm:demo@' + address + '/?plugin=v2ray-plugin',
      'vless://' + id + '@' + address + '?security=reality',
      'vless://' + id + '@' + address + '?security=xtls',
      'vless://' + id + '@' + address + '?type=xhttp',
      'trojan://test-credential@' + address + '?insecure=1',
      'trojan://test-credential@' + address + '?security=none',
      'trojan://test-credential@' + address + '#bad%0Aremark',
      'trojan://badpass@example.test:65536',
    ]
    expect(() => parseNodeList(bad.join('\n'))).toThrow('没有可导入的节点链接，请改用服务商提供的 Clash YAML 订阅。')
    const list = parseNodeList([...bad, 'trojan://test-credential@' + address + '#alias-test-credential'].join('\n'))!
    expect(list.skipped).toBe(bad.length)
    expect(list.names).toEqual(['TROJAN 1'])
  })
})
