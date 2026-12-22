export const egressHost = 'api64.ipify.org'
export const secondaryEgressHost = 'api.ipify.org'
export const egressSites = [
  { host: 'ip-api.com', url: 'https://ip-api.com/', api: egressHost },
  { host: 'ip.net.coffee', url: 'https://ip.net.coffee/', api: secondaryEgressHost },
] as const

export interface EgressResult {
  ip: string
  checkedAt: number
  elapsedMs: number
}

// Accept IP literals only. The browser compresses IPv6 addresses consistently,
// but its URL parser also accepts abbreviated and octal IPv4, which we exclude.
export function normalizeIp(value: string): string | undefined {
  const raw = value.trim()
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(raw)) {
    if (raw.split('.').every(part => Number(part) <= 255 && String(Number(part)) === part)) return raw
    return
  }
  const ip = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw
  if (!ip.includes(':') || !/^[a-f\d:.]+$/i.test(ip)) return
  try {
    return new URL('http://[' + ip + ']').hostname.slice(1, -1)
  } catch {
    return
  }
}

export async function checkEgress(signal: AbortSignal, secondary = false): Promise<EgressResult> {
  if (signal.aborted) throw new Error('检测已取消。')
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, 15000)
  const started = performance.now()
  let message = '无法连接 ipify，请检查网络、代理规则或浏览器拦截设置。'
  try {
    const response = await fetch('https://' + (secondary ? secondaryEgressHost : egressHost) + '/?format=json', {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      mode: 'cors',
    })
    if (!response.ok) {
      message = 'ipify 暂时无法提供服务，请稍后再试。'
      throw new Error(message)
    }
    message = '检测服务返回的 IP 无效，请稍后再试。'
    const data: unknown = await response.json()
    const ip = data && typeof data === 'object' && 'ip' in data && typeof data.ip === 'string'
      ? normalizeIp(data.ip)
      : undefined
    if (!ip || controller.signal.aborted) throw new Error(message)
    return { ip, checkedAt: Date.now(), elapsedMs: Math.round(performance.now() - started) }
  } catch {
    if (signal.aborted) throw new Error('检测已取消。')
    if (controller.signal.aborted) throw new Error('检测超时，请检查当前网络和代理连接后重试。')
    throw new Error(message)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}
