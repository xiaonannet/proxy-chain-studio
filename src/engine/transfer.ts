import { stringify } from 'yaml'
import { validatePlan } from './inputs'
import { mihomoCandidates, mihomoYaml, parseConfig } from './mihomo'
import type { Client, Plan } from './model'

export interface Transfer {
  client: Client
  text: string
}

interface RecipeInput {
  plan: Plan
  original: string
}

const legacyPrefix = '#pcs1='
const securePrefix = '#pcs2='
const qrCapacity = 2953 // Version 40-L, byte mode, including the page's origin and path.
const maxPayload = 1024 * 1024
const maxRecipe = 32 * 1024
const utf8 = new TextEncoder()
const invalidPayload = '二维码内容无效或已损坏，请重新生成。'
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const saltSize = 16
const ivSize = 12
const tagSize = 16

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

function webCrypto() {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前浏览器无法使用安全加密，请通过 HTTPS 或本机 localhost 打开工作台。')
  }
  return globalThis.crypto
}

function newCode() {
  // Each byte yields one unbiased character from a 32-symbol alphabet.
  const random = webCrypto().getRandomValues(new Uint8Array(16))
  return Array.from(random, byte => codeAlphabet[byte & 31]).join('')
}

function normalizeCode(value: string) {
  const code = value.replace(/[-\s]/g, '').toUpperCase()
  if (code.length !== 16 || ![...code].every(char => codeAlphabet.includes(char))) {
    throw new Error('请输入发送方提供的 16 位解锁码。')
  }
  return code
}

async function transferKey(code: string, salt: Uint8Array<ArrayBuffer>, usage: 'encrypt' | 'decrypt') {
  const { subtle } = webCrypto()
  const material = await subtle.importKey('raw', utf8.encode(code), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, [usage],
  )
}

function cipher(iv: Uint8Array<ArrayBuffer>) {
  return { name: 'AES-GCM', iv, additionalData: utf8.encode(securePrefix), tagLength: tagSize * 8 }
}

async function compress(bytes: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function digest(text: string) {
  return base64url(new Uint8Array(await webCrypto().subtle.digest('SHA-256', utf8.encode(text))))
}

// A node-list import has one deterministic selector and no provider URLs,
// listeners or existing PCS metadata, so its nodes alone can rebuild the profile.
function nodeProfile(proxies: unknown) {
  if (!Array.isArray(proxies) || !proxies.length || proxies.length > 128) throw new Error(invalidPayload)
  const names = proxies.map(node => {
    if (!node || !['ss', 'vmess', 'vless', 'socks5', 'trojan', 'hysteria2'].includes(node.type)
      || typeof node.name !== 'string' || !node.name || typeof node.server !== 'string'
      || !Number.isInteger(node.port) || node['dialer-proxy']) throw new Error(invalidPayload)
    return node.name
  })
  if (new Set(names).size !== names.length) throw new Error(invalidPayload)
  return stringify({
    proxies,
    'proxy-groups': [{ name: '订阅节点', type: 'select', proxies: names }],
    rules: ['MATCH,订阅节点'],
  }, { lineWidth: 0 })
}

function isNodeProfile(proxies: unknown, original: string) {
  try { return nodeProfile(proxies) === original }
  catch { return false }
}

async function compactRecipe(text: string, input: RecipeInput) {
  if (input.original.length > maxRecipe) return
  try {
    const source = parseConfig(input.original)
    // An earlier export still holds the landing it replaces. Never send that copy.
    if ('x-proxy-chain-studio' in source) return
    const original = stringify(source, { lineWidth: 0 })
    const plan = validatePlan(input.plan, 'mihomo')
    const { nodes, providers } = mihomoCandidates(plan, source)
    // A fail-closed export with no eligible relay excludes the landing credentials.
    if (!nodes.length && !providers.length) return
    plan.relayNames = plan.relayNames.filter(name => nodes.includes(name))
    plan.providerNames = plan.providerNames.filter(name => providers.includes(name))
    if (!plan.intranetDomains.length) plan.intranetDns = ''
    if (mihomoYaml(plan, original) !== text) return
    const profile = isNodeProfile(source.proxies, original) ? { nodes: source.proxies } : { source: original }
    const data = utf8.encode(JSON.stringify({ recipe: 1, plan, ...profile, digest: await digest(text) }))
    if (data.byteLength <= maxRecipe) return await compress(data)
  } catch {
    // An unsupported recipe still permits the original encrypted file transfer.
    return
  }
}

async function restoreRecipe(data: Record<string, unknown>): Promise<Transfer> {
  if (data.recipe !== 1 || typeof data.digest !== 'string' || !/^[\w-]{43}$/.test(data.digest)) {
    throw new Error(invalidPayload)
  }
  const plan = validatePlan(data.plan, 'mihomo')
  // The generated DNS policy repeats the DoH address once for each domain.
  if (plan.aiDomains.length * (plan.aiDns.length + 128) > maxPayload) throw new Error(invalidPayload)
  if (data.nodes === undefined && typeof data.source !== 'string') throw new Error(invalidPayload)
  const text = mihomoYaml(plan, data.nodes === undefined ? data.source as string : nodeProfile(data.nodes))
  if (utf8.encode(text).byteLength > maxPayload || await digest(text) !== data.digest) throw new Error(invalidPayload)
  return { client: 'mihomo', text }
}

export async function secureTransferLink(
  payload: Transfer, pageUrl: string, recipe?: RecipeInput,
): Promise<{ link: string; code: string }> {
  if (typeof CompressionStream === 'undefined') throw new Error('浏览器不支持压缩，请下载配置文件。')
  const crypto = webCrypto()
  const page = parseUrl(pageUrl, false)
  page.hash = ''
  page.search = ''
  const tooLarge = payload.client === 'verge'
    ? '配置超过二维码容量，请精简参数或下载扩展脚本。'
    : '配置超过二维码容量，请使用托管链接或下载配置文件。'
  if (payload.text.length > maxPayload) throw new Error(tooLarge)
  const body = utf8.encode(JSON.stringify(validate(payload)))
  if (body.byteLength > maxPayload) throw new Error(tooLarge)
  let bytes = await compress(body)
  if (payload.client === 'mihomo' && recipe) {
    const compact = await compactRecipe(payload.text, recipe)
    if (compact && compact.length < bytes.length) bytes = compact
  }
  const prefix = page.href + securePrefix
  // Check the exact unpadded Base64 length before doing key derivation.
  const size = saltSize + ivSize + bytes.length + tagSize
  if (utf8.encode(prefix).byteLength + Math.ceil(size * 4 / 3) > qrCapacity) throw new Error(tooLarge)

  // PCS2 bytes: random salt | random IV | ciphertext | GCM tag. The code travels separately.
  const packet = new Uint8Array(size)
  const salt = crypto.getRandomValues(packet.subarray(0, saltSize))
  const iv = crypto.getRandomValues(packet.subarray(saltSize, saltSize + ivSize))
  const code = newCode()
  const key = await transferKey(code, salt, 'encrypt')
  const encrypted = await crypto.subtle.encrypt(cipher(iv), key, bytes)
  packet.set(new Uint8Array(encrypted), saltSize + ivSize)
  return { link: prefix + base64url(packet), code: code.match(/.{4}/g)!.join('-') }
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

async function unlock(packet: Uint8Array<ArrayBuffer>, code: string) {
  if (packet.length <= saltSize + ivSize + tagSize) throw new Error(invalidPayload)
  const salt = packet.subarray(0, saltSize)
  const iv = packet.subarray(saltSize, saltSize + ivSize)
  const ciphertext = packet.subarray(saltSize + ivSize)
  const key = await transferKey(normalizeCode(code), salt, 'decrypt')
  try {
    const bytes = await webCrypto().subtle.decrypt(cipher(iv), key, ciphertext)
    return new Uint8Array(bytes)
  } catch {
    throw new Error('解锁码不正确或二维码已损坏，请核对后重试。')
  }
}

export async function readTransfer(hash: string, code = ''): Promise<Transfer> {
  const encrypted = hash.startsWith(securePrefix)
  if (!encrypted && !hash.startsWith(legacyPrefix)) throw new Error('无法识别此版本的配置二维码。')
  if (hash.length > qrCapacity) throw new Error(invalidPayload)
  const encoded = hash.slice(encrypted ? securePrefix.length : legacyPrefix.length)
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error(invalidPayload)
  if (typeof DecompressionStream === 'undefined') throw new Error('浏览器不支持解压，请使用新版浏览器。')
  let packet: Uint8Array<ArrayBuffer>
  try {
    const raw = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))
    packet = Uint8Array.from(raw, char => char.charCodeAt(0))
    if (base64url(packet) !== encoded) throw new Error(invalidPayload)
  } catch {
    throw new Error(invalidPayload)
  }
  const bytes = encrypted ? await unlock(packet, code) : packet
  try {
    const body = await decompress(bytes)
    const data = JSON.parse(body)
    if (encrypted && data && typeof data === 'object' && Object.hasOwn(data, 'recipe')) {
      if (utf8.encode(body).length > maxRecipe) throw new Error(invalidPayload)
      return await restoreRecipe(data)
    }
    return validate(data)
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
