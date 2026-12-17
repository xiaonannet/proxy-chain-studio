<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Download, Eye, EyeOff, KeyRound, LockKeyhole, QrCode } from 'lucide-vue-next'
import { nativeLink, secureTransferLink } from '../engine/transfer'
import { active, clients, plan, type Output } from '../studio'

const props = defineProps<{ output: Output; native: boolean }>()
const url = ref('')
const code = ref('')
const showCode = ref(false)
const image = ref('')
const imageWidth = ref(0)
const scheme = ref('')
const error = ref('')
const working = ref(false)
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
let revision = 0
let timer: ReturnType<typeof setTimeout>

function hide() {
  clearTimeout(timer)
  showCode.value = false
  if (props.native) {
    image.value = scheme.value = ''
    working.value = false
    revision++
  }
}
function reveal() {
  if (showCode.value) { hide(); return }
  showCode.value = true
  timer = setTimeout(hide, 30000)
}
function reset() {
  revision++
  hide()
  code.value = error.value = scheme.value = image.value = ''
  working.value = false
}

async function create() {
  reset()
  const ticket = revision
  working.value = true
  try {
    const { client, compact } = props.output
    const recipe = client === 'mihomo' && active.value.sources.yaml?.fromList
      ? { plan: plan.value, original: active.value.yaml } : undefined
    const packet = props.native
      ? { link: nativeLink(client, url.value), code: '' }
      : await secureTransferLink({ client, text: compact }, location.href, recipe)
    const { default: QRCode } = await import('qrcode')
    if (ticket !== revision) return
    const options = { errorCorrectionLevel: 'L', scale: 8, margin: 4 } as const
    const side = QRCode.create(packet.link, options).modules.size + options.margin * 2
    const data = await QRCode.toDataURL(packet.link, options)
    if (ticket !== revision) return
    const limit = Math.min(420, window.innerWidth - 72)
    imageWidth.value = side * Math.max(2, Math.floor(limit / side))
    code.value = packet.code
    image.value = data
    if (props.native) {
      scheme.value = packet.link
      timer = setTimeout(hide, 60000)
    }
  } catch (err) {
    if (ticket === revision) error.value = err instanceof Error ? err.message : '请下载配置文件。'
  } finally {
    if (ticket === revision) working.value = false
  }
}
function onVisibilityChange() {
  if (document.hidden) hide()
}
watch(url, reset)
watch(() => props.output, reset)
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (!props.native) void create()
})
onUnmounted(() => {
  reset()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<template>
  <div class="stack">
    <template v-if="native">
      <label>已托管的{{ clients[output.client].format }} HTTPS 链接
        <input v-model.trim="url" autocomplete="off" spellcheck="false" type="password" placeholder="粘贴已生成文件的私有直链" @keyup.enter="url && create()">
      </label>
      <p class="hint">唤起码直接包含托管链接，扫码后客户端会从该地址下载文件。链接可能带有访问密钥，请仅给可信设备扫码。</p>
      <button class="btn" :disabled="!url || working" @click="image ? reset() : create()">
        <EyeOff v-if="image"/><Eye v-else/>{{ image ? '收起唤起码' : '显示客户端唤起码' }}
      </button>
    </template>
    <template v-else>
      <div class="secure"><LockKeyhole/>配置在本机加密，解锁码单独显示。请在离开此页前完成接收。</div>
      <p class="hint">用手机相机扫码，打开接收页，再点「查看解锁码」并在手机上输入。每次重新生成都会更换解锁码。</p>
      <p class="warning" v-if="local">当前页面仅本机可访问，请在手机能访问的 HTTPS 站点生成二维码。</p>
    </template>
    <div v-if="error" class="error" role="alert">{{ error }}</div>
    <p v-else-if="working" role="status">正在生成二维码…</p>
    <template v-else-if="image">
      <div class="key" v-if="showCode">
        <small>16 位解锁码 · 30 秒后隐藏</small>
        <code>{{ code }}</code>
        <p>请与二维码分开保管。</p>
      </div>
      <img v-else class="qr" :width="imageWidth" :src="image" :alt="native ? '客户端唤起二维码' : '加密配置二维码'">
      <div class="center wrap">
        <button v-if="!native" class="btn primary" @click="reveal">
          <QrCode v-if="showCode"/><KeyRound v-else/>{{ showCode ? '返回二维码' : '查看解锁码' }}
        </button>
        <a v-if="!showCode" class="btn" :href="image" download="proxy-chain-studio.png"><Download/>保存二维码</a>
        <a v-if="scheme" class="btn primary" :href="scheme" rel="noreferrer">在本机打开客户端</a>
      </div>
    </template>
  </div>
</template>

<style scoped>
.secure, .key { border-radius: 10px; background: var(--mint); color: var(--teal); padding: 12px 15px }
.secure { display: flex; align-items: center; gap: 8px; font-size: 13px }
.key { text-align: center; padding: 30px 8px }
.key code { display: block; font: 650 clamp(17px, 4.1cqw, 27px) / 1.7 ui-monospace, monospace; color: var(--ink); margin: 10px 0 }
.key p { font-size: 13px }
.qr { display: block; max-width: 100%; height: auto; margin-inline: auto; image-rendering: pixelated }
</style>
