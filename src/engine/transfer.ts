import type { Client } from './model'

export interface Transfer {
  client: Client
  text: string
}

const prefix = '#pcs1='
const qrCapacity = 2953 // Version 40-L, byte mode, including the page's origin and path.
const maxPayload = 1024 * 1024
const utf8 = new TextEncoder()
const invalidPayload = '二维码内容无效或已损坏，请重新生成。'

function validate(value: unknown): Transfer {
  if (!value || typeof value !== 'object') throw new Error(invalidPayload)
  const { client, text } = value as Partial<Transfer>
  if (client !== 'mihomo' && client !== 'verge' && client !== 'shadowrocket') throw new Error(invalidPayload)
  if (typeof text !== 'string' || !text.trim()) throw new Error(invalidPayload)
  if (client === 'verge') {
    // Only transport plan data. The receiver validates the plan before rebuilding the script.
    let plan: unknown
    try {
      plan = JSON.parse(text)
    } catch {
      throw new Error(invalidPayload)
    }
    if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw new Error(invalidPayload)
  }
  return { client, text }
}

function parseUrl(input: string, hosted: boolean) {
  const invalid = hosted ? '请提供不含账号、密码或片段的 HTTPS 配置地址。' : '请从 HTTP 或 HTTPS 页面生成二维码。'
  const raw = input.trim()
  if (!/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(raw) || /[\\\s\p{Cc}]/u.test(raw)) {
    throw new Error(invalid)
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(invalid)
  }
  if (url.username || url.password || (hosted && (url.protocol !== 'https:' || raw.includes('#')))) {
    throw new Error(invalid)
  }
  return url
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function transferLink(payload: Transfer, pageUrl: string): Promise<string> {
  if (typeof CompressionStream === 'undefined') throw new Error('浏览器不支持压缩，请下载配置文件。')
  const page = parseUrl(pageUrl, false)
  page.hash = ''
  page.search = ''
  const tooLarge = payload.client === 'verge'
    ? '配置超过二维码容量，请精简参数或下载扩展脚本。'
    : '配置超过二维码容量，请使用托管链接或下载配置文件。'
  const body = utf8.encode(JSON.stringify(validate(payload)))
  if (body.byteLength > maxPayload) throw new Error(tooLarge)
  const compressed = new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer())
  if (bytes.length > qrCapacity) throw new Error(tooLarge)
  const link = page.href + prefix + base64url(bytes)
  if (utf8.encode(link).byteLength > qrCapacity) throw new Error(tooLarge)
  return link
}

// Bound expansion before buffering. Even a small, valid QR can contain a gzip bomb.
async function decompress(bytes: Uint8Array<ArrayBuffer>) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const output = new Uint8Array(maxPayload)
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (size + value.byteLength > maxPayload) {
      await reader.cancel()
      throw new Error(invalidPayload)
    }
    output.set(value, size)
    size += value.byteLength
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(output.subarray(0, size))
}

export async function readTransfer(hash: string): Promise<Transfer> {
  if (!hash.startsWith(prefix)) throw new Error('无法识别此版本的配置二维码。')
  if (hash.length > qrCapacity) throw new Error(invalidPayload)
  const encoded = hash.slice(prefix.length)
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error(invalidPayload)
  if (typeof DecompressionStream === 'undefined') throw new Error('浏览器不支持解压，请使用新版浏览器。')
  try {
    const raw = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
    const bytes = Uint8Array.from(raw, char => char.charCodeAt(0))
    if (base64url(bytes) !== encoded) throw new Error(invalidPayload)
    return validate(JSON.parse(await decompress(bytes)))
  } catch {
    // URL, parser and decompression errors may contain private bytes.
    throw new Error(invalidPayload)
  }
}

export function nativeLink(client: Client, url: string): string {
  const hosted = parseUrl(url, true).href
  if (client === 'mihomo') return 'clash://install-config?url=' + encodeURIComponent(hosted)
  if (client === 'shadowrocket') return 'shadowrocket://config/add/' + hosted
  throw new Error('Clash Verge 扩展脚本需在客户端中粘贴或导入。')
}
