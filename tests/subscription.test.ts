import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { decodeSubscription, fetchSubscription, subscriptionUrl } from '../src/engine/subscription'
import { watch } from 'vue'
import { active, blankWorkspace, current, generate, newWorkspace, removeCurrentWorkspace, workspaces, candidates } from '../src/studio'
import { applyImport, removeImport } from '../src/importSource'
import { relayMissing, sourceInfo } from '../src/progress'

const url = 'https://sub.example.org/import?token=fixture%2Bonly&format=clash'
const yaml = [
  'proxies:',
  '  - {name: 测试香港, type: socks5, server: 192.0.2.50, port: 1080}',
  'rules:',
  '  - MATCH,DIRECT',
].join('\n')
const signal = new AbortController().signal
const get = vi.fn<typeof fetch>()
beforeEach(() => {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('测试'))
  vi.stubGlobal('fetch', get.mockReset())
  vi.stubGlobal('location', new URL('https://studio.example/'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('direct subscription requests', () => {
  it('only requests the supplied address and decodes UTF-8, BOM and wrapped base64', async () => {
    const wrapped = Buffer.from('\uFEFF' + yaml).toString('base64url').replace(/.{20}/g, '$&\n')
    get.mockResolvedValueOnce(new Response(wrapped))
    expect(await fetchSubscription(' ' + url + ' ', signal)).toBe(yaml)
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith(url, expect.objectContaining({
      mode: 'cors', credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    }))
    expect(decodeSubscription('\uFEFF' + yaml)).toBe(yaml)
  })

  it.each(['http://sub.example/sub', 'https://127.1/test', 'https://[::1]/private',
    'javascript:alert(1)', 'https://name:password@host.example/', 'https://example.org/#redirect',
    'https://192.168.0.1:8080/private', 'https://localhost/', 'not a link'])('validates before fetching #%#', async input => {
    await expect(fetchSubscription(input, signal)).rejects.toThrow()
    expect(get).not.toHaveBeenCalled()
  })

  it('supports local HTTP preview against a local server', () => {
    vi.stubGlobal('location', new URL('http://localhost:5180/'))
    expect(subscriptionUrl('http://127.0.0.1:8999/sub').hostname).toBe('127.0.0.1')
  })

  it('does not leak credentials or response excerpts into errors', async () => {
    get.mockRejectedValueOnce(new TypeError('failed to fetch ' + url))
      .mockResolvedValueOnce(new Response('fixture private', { status: 403 }))
      .mockResolvedValueOnce(new Response('<html>fixture</html>'))
    for (const message of [/跨域/, /拒绝/, /网页/]) {
      await expect(fetchSubscription(url, signal)).rejects.toThrow(message)
    }
  })

  it('applies the size cap with and without a Content-Length header', async () => {
    get.mockResolvedValueOnce(new Response('a', { headers: { 'Content-Length': '4194305' } }))
      .mockResolvedValueOnce(new Response(new Uint8Array(4194305)))
    await expect(fetchSubscription(url, signal)).rejects.toThrow(/4 MB/)
    await expect(fetchSubscription(url, signal)).rejects.toThrow(/4 MB/)
  })

  it('cancels an unfinished stream, including a timeout after receiving headers', async () => {
    vi.useFakeTimers()
    const cancel = vi.fn()
    get.mockImplementation(async () => new Response(new ReadableStream({ cancel })))
    const controller = new AbortController()
    const first = fetchSubscription(url, controller.signal)
    await vi.advanceTimersByTimeAsync(1)
    controller.abort()
    await expect(first).rejects.toThrow(/取消/)
    const second = expect(fetchSubscription(url, signal)).rejects.toThrow(/超时/)
    await vi.advanceTimersByTimeAsync(15001)
    await second
    expect(cancel).toHaveBeenCalledTimes(2)
  })
})

describe('importing subscription results into a workspace', () => {
  it('keeps synchronous client watchers on a valid workspace during deletion', () => {
    newWorkspace('blank')
    applyImport(yaml, url)
    const stop = watch(() => active.value.client, () => {}, { flush: 'sync' })
    try {
      removeCurrentWorkspace()
      expect(current.value).toBe(0)
      expect(active.value.sources).toEqual({})
    } finally { stop() }
  })

  it('keeps YAML warnings containing configuration excerpts out of the console', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      applyImport(yaml + '\ncustom: !unknown fixture')
      expect(warning).not.toHaveBeenCalled()
    } finally { warning.mockRestore() }
  })

  it('keeps the fetch URL out of exports, preserves previous data and never silently broadens selection', () => {
    active.value.plan.exit.server = '203.0.113.1'
    applyImport(yaml, url)
    expect(candidates.value.nodes).toEqual(['测试香港'])
    expect(sourceInfo.value.ruleCount).toBe(1)
    active.value.plan.relayNames = ['测试香港']
    for (const client of ['verge', 'mihomo'] as const) {
      active.value.client = client
      expect(generate().text).not.toContain('fixture')
      expect(generate().compact).not.toContain('fixture')
    }
    expect(() => applyImport('error: denied', 'https://bad.example')).toThrow()
    expect(active.value.sources.yaml?.url).toBe(url)
    expect(active.value.yaml).toBe(yaml)
    applyImport(yaml.replace('测试香港', '测试东京'), url)
    expect(relayMissing.value).toBe(true)
    expect(generate().warning).toContain('阻断')
    removeImport('yaml')
    expect(active.value.sources.yaml).toBeUndefined()
    expect(active.value.yaml).toBe('')
  })

  it('keeps a Shadowrocket profile while importing candidate names from a separate subscription', () => {
    active.value.client = 'shadowrocket'
    active.value.rocketExit = '固定出口'
    const profile = '[General]\n[Rule]\nFINAL,DIRECT'
    applyImport(profile)
    applyImport(yaml, url)
    expect(candidates.value.nodes).toEqual(['测试香港'])
    active.value.manualNames = '测试香港'
    const result = generate().text
    expect(result).toContain('FINAL,DIRECT')
    expect(result).not.toContain('192.0.2.50')
    expect(result).not.toContain(url)
    removeImport('names')
    expect(candidates.value.nodes).toEqual([])
    expect(active.value.conf).toBe(profile)
  })

  it('imports multiplier remarks and allows intentional selection of suspicious remarks', () => {
    active.value.client = 'shadowrocket'
    applyImport(yaml, url)
    const profile = [
      'proxies:',
      '  - {name: "香港 流量倍率:1.0", type: trojan, server: relay.example, port: 443}',
      '  - {name: "东京 流量倍率:0.5", type: anytls, server: relay2.example, port: 443}',
      '  - {name: "剩余: 10 GB", type: trojan, server: relay.example, port: 443}',
      '  - {name: "流量: 10 GB", type: trojan, server: relay.example, port: 443}',
    ].join('\n')
    applyImport(profile, '', 'fixture.yaml')
    expect(candidates.value.nodes).toHaveLength(4)
    expect(active.value.sources.names).toMatchObject({ fileName: 'fixture.yaml', skipped: 0 })
    expect(() => applyImport('proxies: []')).toThrow(/中转备注/)
    expect(candidates.value.nodes).toHaveLength(4)
    active.value.client = 'mihomo'
    applyImport(profile)
    expect(candidates.value.nodes).toHaveLength(4)
    active.value.plan.exit.server = '203.0.113.1'
    active.value.plan.relayNames = ['剩余: 10 GB']
    expect(generate().warning).toBe('')
  })

  it('imports a wrapped node list as a real selectable group and isolates workspaces', () => {
    active.value.client = 'mihomo'
    active.value.plan.exit.server = '203.0.113.1'
    const links = 'socks5://192.0.2.12:1080#Test\nunknown://example.test'
    applyImport(decodeSubscription(Buffer.from(links).toString('base64')), url)
    expect(active.value.sources.yaml).toMatchObject({ fromList: true, skipped: 1 })
    expect(candidates.value.nodes).toEqual(['Test'])
    expect(parse(generate().text).rules.at(-1)).toBe('MATCH,订阅节点')
    newWorkspace('blank')
    expect(active.value.sources).toEqual({})
    expect(active.value.yaml).toBe('')
  })
})
