import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkEgress, normalizeIp } from '../src/engine/egress'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('IP comparison', () => {
  it.each([
    [' 192.0.2.5 ', '192.0.2.5'],
    ['[2001:0DB8:0:0:0:0:0:C]', '2001:db8::c'],
    ['::ffff:192.0.2.5', '::ffff:c000:205'],
  ])('normalizes %s before comparison', (value, expected) => {
    expect(normalizeIp(value)).toBe(normalizeIp(expected))
    expect(normalizeIp(value)).toBe(expected)
  })

  it.each([
    '1', '127.1', '0x7f000001', '192.0.02.1', '3.4.5.256', '192.0.2.1:80', '[::1]:80',
    '1.1.1.1/32', '2001::db8::', 'test.invalid', 'user@10.1.2.3', 'https://example.org/',
  ])('rejects non-literal and ambiguous addresses %s', value => {
    expect(normalizeIp(value)).toBeUndefined()
  })
})

function pendingFetch() {
  const fetch = vi.fn((_url: string, options: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      options.signal?.addEventListener('abort', () => reject(new Error('raw transport information')))
    })
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('public egress query', () => {
  it.each([
    [false, 'https://api64.ipify.org/?format=json'],
    [true, 'https://api.ipify.org/?format=json'],
  ] as const)('only queries the fixed endpoint, without credentials, cache or referrer (secondary=%s)', async (secondary, url) => {
    vi.useFakeTimers()
    const fetch = vi.fn(async () => {
      vi.advanceTimersByTime(125)
      return Response.json({ ip: '2001:db8:0::5' })
    })
    vi.stubGlobal('fetch', fetch)
    const result = await checkEgress(new AbortController().signal, secondary)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(url, {
      cache: 'no-store', credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer',
      redirect: 'error', signal: expect.any(AbortSignal),
    })
    expect(result).toEqual({ ip: '2001:db8::5', checkedAt: Date.now(), elapsedMs: 125 })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('reports a normalized IPv4 response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ip: '192.0.2.100' })))
    await expect(checkEgress(new AbortController().signal)).resolves.toMatchObject({ ip: '192.0.2.100' })
  })

  it.each([
    () => Response.json({ ip: 'secret.invalid' }),
    () => new Response('secret diagnostic'),
    () => Response.json({ ip: 12 }),
    () => new Response('secret diagnostic', { status: 503 }),
    () => { throw new Error('secret transport error') },
  ])('reports safe, localized errors #%#', async response => {
    vi.stubGlobal('fetch', vi.fn(async () => response()))
    const query = checkEgress(new AbortController().signal)
    await expect(query).rejects.toThrow(/检测服务|无法连接|暂时无法/)
    await expect(query).rejects.not.toThrow(/secret/)
  })

  it('aborts a stalled request and removes its deadline', async () => {
    vi.useFakeTimers()
    const fetch = pendingFetch()
    const query = checkEgress(new AbortController().signal)
    vi.advanceTimersByTime(15000)
    await expect(query).rejects.toThrow(/超时/)
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels on close and never fetches on an already closed panel', async () => {
    vi.useFakeTimers()
    const fetch = pendingFetch()
    const controller = new AbortController()
    const query = checkEgress(controller.signal)
    controller.abort()
    await expect(query).rejects.toThrow(/取消/)
    await expect(checkEgress(controller.signal)).rejects.toThrow(/取消/)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })
})
