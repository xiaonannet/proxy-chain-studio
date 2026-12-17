import { afterEach, describe, expect, it, vi } from 'vitest'
import { measureDelay, readChain, readChainOptions, sameBindings, summarizeDelays } from '../src/engine/controller'

const local = { address: 'http://127.0.0.1:9090', secret: 'dummy-secret' }
const signal = new AbortController().signal

function fixture(prefix = 'PCS · ') {
  const nodes = ['HK', 'JP', 'DIRECT', 'REJECT', 'alias', 'nested', 'HK']
  const proxy = (name: string) => ({ name, type: 'Socks5' })
  const group = (now: string, all: string[], type = 'Selector') => ({ type, now, all, emptyFallback: 'REJECT' })
  const exit = prefix + 'US'
  const relay = prefix + '中转选择'
  const landing = { ...proxy(exit), 'dialer-proxy': relay }
  const proxies = {
    HK: proxy('HK'),
    alias: { name: 'alias', type: 'Direct' },
    nested: { ...proxy('nested'), 'dialer-proxy': 'DIRECT' },
    [prefix + '固定出口']: group(exit, [exit]),
    [relay]: group(prefix + '自动优选', [prefix + '自动优选', prefix + '手动选择', prefix + '故障切换']),
    [prefix + '自动优选']: group('JP', nodes, 'URLTest'),
    [prefix + '手动选择']: group('HK', nodes),
    [prefix + '故障切换']: group('HK', nodes, 'Fallback'),
  }
  const providers = {
    default: { vehicleType: 'Compatible', proxies: [proxy('HK')] },
    travel: { vehicleType: 'HTTP', proxies: [proxy('JP')] },
    [prefix + '中转源 travel']: { vehicleType: 'HTTP', proxies: [proxy('JP')] },
    [prefix + '落地节点']: { vehicleType: 'Inline', proxies: [landing] },
  }
  return { proxies, providers, landing }
}

function mockController(data = fixture()) {
  const request = vi.fn(async (input: string, _init: RequestInit) => {
    const path = new URL(input).pathname
    if (path === '/proxies') return Response.json({ proxies: data.proxies })
    if (path === '/providers/proxies') return Response.json({ providers: data.providers })
    if (path === '/configs') return Response.json({ mode: 'Rule', password: 'ignored' })
    return Response.json({ delay: 73 })
  })
  vi.stubGlobal('fetch', request)
  return request
}

function addExit(data: ReturnType<typeof fixture>, prefix: string, index: number) {
  const name = prefix + '示例 ' + index
  const group = prefix + '固定出口 ' + index
  const landing = { name, type: 'Http', 'dialer-proxy': prefix + '中转选择' }
  Object.assign(data.proxies, {
    [group]: { type: 'Selector', all: [name], now: name, emptyFallback: 'REJECT' },
  })
  Object.assign(data.providers, {
    [prefix + '落地节点 ' + index]: { vehicleType: 'Inline', proxies: [landing] },
  })
  return { group, landing }
}

afterEach(() => vi.unstubAllGlobals())

describe('Mihomo controller', () => {
  it('keeps unavailable measurements out of latency comparisons', () => {
    expect(summarizeDelays(['超时', 389, 107, 107, '不可用'])).toEqual({ min: 107, max: 389, successes: 3, failures: 2 })
    expect(summarizeDelays(['超时'])).toEqual({ min: undefined, max: 0, successes: 0, failures: 1 })
    expect(summarizeDelays([])).toEqual({ min: undefined, max: 0, successes: 0, failures: 0 })
  })

  it('invalidates previous measurements on relay, provider, mode or secondary binding changes', async () => {
    const data = fixture()
    addExit(data, 'PCS · ', 2)
    mockController(data)
    const before = await readChainOptions(local, signal)
    expect(sameBindings(before, await readChainOptions(local, signal))).toBe(true)
    for (const change of [{ relay: 'HK' }, { exit: 'another' }, { mode: 'direct' }, { nodeProviders: {} }, { nodes: ['JP'] }]) {
      const after = structuredClone(before)
      Object.assign(after[1].chain!, change)
      expect(sameBindings(before, after)).toBe(false)
    }
    expect(sameBindings(before, before.slice(0, 1))).toBe(false)
    expect(sameBindings(before, [before[0], { ...before[1], chain: undefined }])).toBe(false)
    data.landing.type = 'Http'
    expect(sameBindings(before, await readChainOptions(local, signal))).toBe(false)
    data.landing.type = 'Socks5'
    data.proxies.HK.type = 'Vless'
    expect(sameBindings(before, await readChainOptions(local, signal))).toBe(false)
  })

  it('displays timeouts separately without exposing server response content', async () => {
    const request = mockController()
    request.mockResolvedValueOnce(new Response('private', { status: 504 }))
    await expect(measureDelay(local, 'PCS · 固定出口 2', signal)).rejects.toThrow('节点测速超时，请检查链路。')
  })

  it('resolves a namespaced chain and filters nested and direct relay choices', async () => {
    const data = fixture('PCS 2 · ')
    Object.assign(data.proxies, { 'PCS · 固定出口': { type: 'Selector', now: 'DIRECT', all: ['DIRECT'] } })
    const request = mockController(data)
    expect(await readChain(local, signal)).toEqual({
      group: 'PCS 2 · 固定出口', exit: 'PCS 2 · US', exitType: 'socks5', relay: 'JP', mode: 'rule',
      nodeTypes: { HK: 'Socks5', JP: 'Socks5' },
      nodes: ['HK', 'JP'], nodeProviders: { JP: 'PCS 2 · 中转源 travel' },
    })
    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/proxies', '/providers/proxies', '/configs',
    ])
    for (const [url, init] of request.mock.calls) {
      expect(url).not.toContain(local.secret)
      expect(init).toMatchObject({
        method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit',
        referrerPolicy: 'no-referrer', headers: { Authorization: 'Bearer ' + local.secret },
      })
    }
  })

  it('rejects a wrong exit binding, an absent configuration or an empty relay', async () => {
    const invalid = fixture()
    invalid.landing['dialer-proxy'] = 'DIRECT'
    mockController(invalid)
    await expect(readChain(local, signal)).rejects.toThrow(/代理链/)
    const empty = fixture()
    Object.assign(empty.proxies['PCS · 自动优选'], { now: 'REJECT', all: ['REJECT'] })
    mockController(empty)
    await expect(readChain(local, signal)).rejects.toThrow(/代理链/)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ proxies: {} })))
    await expect(readChain(local, signal)).rejects.toThrow(/固定出口/)
  })

  it('lists numbered exits by index, tests the requested group and never mutates the active policy', async () => {
    const prefix = 'PCS 3 · '
    const data = fixture(prefix)
    addExit(data, prefix, 10)
    const second = addExit(data, prefix, 2)
    const request = mockController(data)
    const options = await readChainOptions(local, signal)
    expect(options.map(o => o.index)).toEqual([1, 2, 10])
    expect(options.map(o => o.chain?.relay)).toEqual(['JP', 'JP', 'JP'])
    expect((await readChain(local, signal)).exit).toEqual(data.landing.name)
    const choice = await readChain(local, signal, 2)
    expect(choice).toMatchObject({ group: second.group, exit: second.landing.name, nodes: ['HK', 'JP'] })
    await measureDelay(local, choice.group, signal)
    const delayUrl = new URL(request.mock.calls.at(-1)![0])
    expect(decodeURIComponent(delayUrl.pathname)).toBe('/proxies/' + second.group + '/delay')
    expect(delayUrl.searchParams.get('timeout')).toBe('15000')
    expect(request.mock.calls.every(([,init]) => init.method === 'GET')).toBe(true)
  })

  it('keeps the secondary usable when the primary is down without silently changing the requested target', async () => {
    const data = fixture()
    const second = addExit(data, 'PCS · ', 2)
    Object.assign(data.proxies['PCS · 固定出口'], { now: 'REJECT', all: ['REJECT'] })
    mockController(data)
    const options = await readChainOptions(local, signal)
    expect(options[0].chain).toBeUndefined()
    expect(options[1].chain?.group).toBe(second.group)
    await expect(readChain(local, signal)).rejects.toThrow('不可用')
    await expect(readChain(local, signal, 2)).resolves.toMatchObject({ group: second.group })
  })

  it('isolates incorrect and removed bindings and rejects ambiguous PCS namespaces', async () => {
    const data = fixture()
    const second = addExit(data, 'PCS · ', 2)
    second.landing['dialer-proxy'] = 'DIRECT'
    mockController(data)
    await expect(readChain(local, signal, 2)).rejects.toThrow('不可用')
    await expect(readChain(local, signal)).resolves.toMatchObject({ exit: data.landing.name })
    second.landing['dialer-proxy'] = 'PCS · 中转选择'
    delete data.providers['PCS · 落地节点 2']
    await expect(readChain(local, signal, 2)).rejects.toThrow('不可用')
    await expect(readChain(local, signal, 3)).rejects.toThrow('不可用')
    const other = fixture('PCS 2 · ')
    Object.assign(data.proxies, other.proxies)
    Object.assign(data.providers, other.providers)
    await expect(readChainOptions(local, signal)).rejects.toThrow('多套')
  })

  it('uses the encoded endpoint, expected status and timeout for individual and full-chain measurements', async () => {
    const request = mockController()
    const controller = { address: 'https://[::1]:8443/', secret: '' }
    expect(await measureDelay(controller, 'PCS · 固定出口', signal)).toBe(73)
    expect(await measureDelay(controller, 'HK 1/2?#', signal, '亚洲 / A')).toBe(73)
    const [first, second] = request.mock.calls.map(([url]) => new URL(url))
    expect(first.origin).toBe('https://[::1]:8443')
    expect(first.pathname).toBe('/proxies/' + encodeURIComponent('PCS · 固定出口') + '/delay')
    expect(first.searchParams.get('timeout')).toBe('15000')
    expect(second.pathname).toBe('/providers/proxies/' + encodeURIComponent('亚洲 / A') + '/HK%201%2F2%3F%23/healthcheck')
    expect(Object.fromEntries(second.searchParams)).toEqual({
      url: 'https://www.gstatic.com/generate_204', expected: '204', timeout: '8000',
    })
    expect(request.mock.calls[0][1].headers).toEqual({})
  })

  it('rejects non-loopback, ambiguous and non-base controller addresses before fetching', async () => {
    const request = mockController()
    for (const address of [
      'https://localhost:9090@example.com:9090', 'http://127.1:9090', 'http://localhost.example.com:9090',
      'http://192.168.1.11:9900', 'http://2130706433:9000', 'file://localhost:9090', 'http://localhost',
      'http://[::1]:0', 'http://[::1]:65536', 'http://localhost:9090/a/..', 'http://localhost:9090?secret=x',
      'http://localhost:9090/#x',
    ]) {
      await expect(readChain({ ...local, address }, signal)).rejects.toThrow(/本机控制器地址/)
    }
    for (const name of ['.', '..', '', 'DIRECT', 'REJECT', 'global']) {
      await expect(measureDelay(local, name, signal)).rejects.toThrow()
    }
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps errors and cancellation free of secret and server-supplied strings', async () => {
    const request = mockController()
    const stop = new AbortController()
    stop.abort(new Error(local.secret))
    await expect(readChain(local, stop.signal)).rejects.toMatchObject({ name: 'AbortError', message: '已取消检测。' })
    expect(request).not.toHaveBeenCalled()
    request.mockResolvedValueOnce(new Response(local.secret, { status: 401 }))
    await expect(readChain(local, signal)).rejects.toThrow(/密钥/)
    request.mockRejectedValueOnce(new Error(local.secret))
    await expect(readChain(local, signal)).rejects.toThrow(/无法连接本机控制器/)
    request.mockResolvedValueOnce(Response.json({ delay: 0 }))
    await expect(measureDelay(local, 'Hong Kong', signal)).rejects.toThrow(/有效延迟/)
  })
})
