const maxBytes = 4 * 1024 * 1024
const tooLarge = '订阅内容超过 4 MB，请精简后再导入。'
const empty = '订阅内容为空，请检查链接和订阅状态。'
const invalidEncoding = '订阅编码无效，请使用 UTF-8 文本或 Base64 格式。'
const invalidAddress = '请粘贴完整的 HTTPS 订阅链接，去掉账号密码和 # 片段。'

class SubscriptionError extends Error {}

// URL.hostname canonicalizes non-decimal IPv4 and IPv6 literals before these checks.
function localHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (host.startsWith('[')) return !/^\[[23][0-9a-f]{3}:/.test(host)
  if (!host.includes('.') || /(?:^|\.)(?:localhost|local|lan|internal|home\.arpa)$/.test(host)) return true
  if (!/^[\d.]+$/.test(host)) return false
  const [first, second] = host.split('.').map(Number)
  return first === 0 || first === 10 || first === 127 || first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
}

export function subscriptionUrl(value: string): URL {
  const raw = value.trim()
  if (!/^https?:\/\/[^/?#@]+(?:[/?]|$)/i.test(raw) || /[\\\s#\p{Cc}]/u.test(raw)) {
    throw new SubscriptionError(invalidAddress)
  }
  let url: URL
  try { url = new URL(raw) }
  catch { throw new SubscriptionError(invalidAddress) }

  if (url.username || url.password || url.port === '0') throw new SubscriptionError(invalidAddress)
  const localPage = typeof location !== 'undefined' && !!location.hostname && localHost(location.hostname)
  const localTarget = localHost(url.hostname)
  if (localTarget && !localPage) throw new SubscriptionError('在线版无法读取本机或内网订阅，请改用本地文件。')
  if (url.protocol !== 'https:' && !(localPage && location.protocol === 'http:' && localTarget)) {
    throw new SubscriptionError('请使用 HTTPS 订阅链接。HTTP 仅供本地 HTTP 部署访问内网订阅。')
  }
  return url
}

function utf8(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new SubscriptionError(invalidEncoding)
  }
}

export function decodeSubscription(value: string): string {
  if (value.length > maxBytes || new TextEncoder().encode(value).length > maxBytes) {
    throw new SubscriptionError(tooLarge)
  }
  let text = value.replace(/^\uFEFF/, '')
  // Some subscriptions wrap the entire text in Base64, possibly split across lines.
  const compact = text.replace(/[\t\n\r ]/g, '')
  if (/^[\w+/=-]+$/.test(compact)) {
    try {
      const binary = atob(compact.replaceAll('-', '+').replaceAll('_', '/'))
      text = utf8(Uint8Array.from(binary, char => char.charCodeAt(0)))
    } catch {
      throw new SubscriptionError(invalidEncoding)
    }
  }
  if (!text.trim()) throw new SubscriptionError(empty)
  if (/[\0\uFFFD]/.test(text)) throw new SubscriptionError(invalidEncoding)
  if (text.trimStart().startsWith('<')) throw new SubscriptionError('链接返回了网页，请使用订阅直链，或下载配置文件后导入。')
  return text
}

function statusError(status: number) {
  if (status === 401 || status === 403) return '订阅服务拒绝访问，请检查链接是否过期或被限制。'
  if (status === 404 || status === 410) return '找不到订阅，请检查链接或向服务商获取新链接。'
  if (status === 429) return '订阅请求过于频繁，请稍后重试。'
  if (status >= 500) return '订阅服务暂时不可用，请稍后重试。'
  return '订阅请求失败，请检查订阅地址。'
}

async function download(url: URL, signal: AbortSignal) {
  const response = await fetch(url.href, {
    method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
    redirect: 'error', referrerPolicy: 'no-referrer', signal,
  })
  if (signal.aborted || !response.ok || Number(response.headers.get('Content-Length')) > maxBytes) {
    void response.body?.cancel().catch(() => {})
    signal.throwIfAborted()
    throw new SubscriptionError(response.ok ? tooLarge : statusError(response.status))
  }
  if (!response.body) throw new SubscriptionError(empty)
  const reader = response.body.getReader()
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const bytes = new Uint8Array(maxBytes)
    let size = 0
    while (true) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return decodeSubscription(utf8(bytes.subarray(0, size)))
      if (size + value.length > maxBytes) {
        cancel()
        throw new SubscriptionError(tooLarge)
      }
      bytes.set(value, size)
      size += value.length
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
}

export async function fetchSubscription(value: string, signal: AbortSignal): Promise<string> {
  const cancelled = '已取消拉取订阅。'
  if (signal.aborted) throw new SubscriptionError(cancelled)
  const url = subscriptionUrl(value)
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 15000)
  try {
    return await download(url, controller.signal)
  } catch (err) {
    if (signal.aborted) throw new SubscriptionError(cancelled)
    if (controller.signal.aborted) throw new SubscriptionError('拉取订阅超时，请稍后重试或改用本地文件。')
    if (err instanceof SubscriptionError) throw err
    // Browser exceptions can contain the entire private URL. Never pass them to the UI.
    throw new SubscriptionError('拉取失败。请检查网络和订阅直链。若服务商限制跨域访问或要求跳转，请下载配置后导入。')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
