export const egressHost = 'ip.net.coffee'
export const egressUrl = 'https://' + egressHost + '/'
export const egressTraceUrl = egressUrl + 'cdn-cgi/trace'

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

export async function checkEgress(signal: AbortSignal): Promise<EgressResult> {
  if (signal.aborted) throw new Error('检测已取消。')
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, 15000)
  const started = performance.now()
  let message = '无法连接 Net.Coffee，请检查网络、代理规则或浏览器拦截设置。'
  try {
    const response = await fetch(egressTraceUrl, {
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      mode: 'cors',
    })
    if (!response.ok) {
      message = 'Net.Coffee 暂时无法提供服务，请稍后再试。'
      throw new Error(message)
    }
    message = '检测服务返回的 IP 无效，请稍后再试。'
    const fields = (await response.text()).split(/\r?\n/).filter(line => line.startsWith('ip='))
    const ip = fields.length === 1 ? normalizeIp(fields[0].slice(3)) : undefined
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
