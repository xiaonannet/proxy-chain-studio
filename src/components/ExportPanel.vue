<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Check, ChevronDown, Copy, Download, FileCode2, Link2, QrCode, Share, TriangleAlert } from 'lucide-vue-next'
import { clients, generate, type Output } from '../studio'
import { missingStep, steps } from '../progress'
import { nativeLink, readTransfer, transferLink } from '../engine/transfer'
import { validatePlan } from '../engine/inputs'
import { vergeScript } from '../engine/mihomo'
import Modal from './Modal.vue'

const props = defineProps<{ inline?: boolean }>()
const emit = defineEmits<{ jump: [step: number] }>()
const received = ref<Output>()
const loadError = ref('')
const page = ref<'file' | 'qr' | 'native'>('file')
const preview = ref(false)
const success = ref('')
const actionError = ref('')
const url = ref('')
const qr = ref('')
const qrWidth = ref(0)
const qrError = ref('')
const scheme = ref('')
const localPage = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

const result = computed(() => {
  if (!props.inline) return { data: received.value, error: loadError.value }
  try {
    return { data: generate(), error: '' }
  } catch (err) {
    return { data: undefined, error: err instanceof Error ? err.message : '请检查填写的配置。' }
  }
})
const output = computed(() => result.value.data)
const fixStep = computed(() => Math.max(0, missingStep.value))
const file = computed(() => {
  const data = output.value
  if (!data) return
  const name = 'proxy-chain-studio.' + clients[data.client].extension
  return new File([data.text], name, { type: 'text/plain' })
})
const size = computed(() => {
  const bytes = file.value?.size ?? 0
  return bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB'
})
const canShare = computed(() => !!file.value && navigator.canShare?.({ files: [file.value] }))

onMounted(async () => {
  if (props.inline) return
  const hash = location.hash
  if (hash.startsWith('#pcs')) history.replaceState(null, '', location.pathname + location.search)
  try {
    const { client, text } = await readTransfer(hash)
    const content = client === 'verge' ? vergeScript(validatePlan(JSON.parse(text), client)) : text
    received.value = { client, text: content, compact: text, warning: '仅导入可信来源的配置，请先核对内容。' }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : '接收失败，请重新扫码。'
  }
})

watch(output, () => {
  preview.value = false
  page.value = 'file'
  url.value = success.value = actionError.value = ''
})

async function useFile(action: 'copy' | 'download' | 'share') {
  const current = file.value
  const data = output.value
  if (!current || !data) return
  success.value = actionError.value = ''
  try {
    if (action === 'copy') {
      await navigator.clipboard.writeText(data.text)
      if (file.value === current) success.value = '已复制到剪贴板'
    } else if (action === 'share') {
      await navigator.share({ files: [current] })
      if (file.value === current) success.value = '已打开系统分享'
    } else {
      const a = document.createElement('a')
      const href = URL.createObjectURL(current)
      a.href = href
      a.download = current.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(href), 15000)
      success.value = '已发起下载'
    }
  } catch (err) {
    if (file.value !== current || (err as Error).name === 'AbortError') return
    if (action === 'share') actionError.value = '无法打开系统分享，请下载后导入。'
    else {
      actionError.value = '操作失败，请手动复制下方配置。'
      preview.value = true
    }
  }
}

watch([page, url, output], async ([view, address, data], _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  qr.value = qrError.value = scheme.value = ''
  if (!data || view === 'file' || (view === 'native' && !address)) return
  try {
    const link = view === 'qr'
      ? await transferLink({ client: data.client, text: data.compact }, location.href)
      : nativeLink(data.client, address)
    const { default: QRCode } = await import('qrcode')
    if (!active) return
    // Dense YAML needs whole pixels per module for a reliably scannable image.
    const options = { errorCorrectionLevel: 'L', scale: 8, margin: 4 } as const
    const side = QRCode.create(link, options).modules.size + options.margin * 2
    const image = await QRCode.toDataURL(link, options)
    if (active) {
      const limit = Math.min(420, window.innerWidth - 72)
      qrWidth.value = side * Math.max(2, Math.floor(limit / side))
      qr.value = image
      if (view === 'native') scheme.value = link
    }
  } catch (err) {
    if (active) qrError.value = err instanceof Error ? err.message : '二维码生成失败，请下载文件。'
  }
})
</script>

<template>
  <component :is="inline ? 'div' : Modal" v-bind="inline ? {} : { title: '接收配置', wide: true }">
    <div class="export-panel stack">
      <template v-if="result.error">
        <div class="error" role="alert">{{ result.error }}</div>
        <button v-if="inline" class="btn primary" @click="emit('jump', fixStep)">检查{{ steps[fixStep].label }}</button>
      </template>
      <template v-else-if="output && file">
        <div class="summary">
          <span class="file-icon"><FileCode2/></span>
          <div>
            <b>{{ clients[output.client].label }} · {{ clients[output.client].format }}</b>
            <small>{{ file.name }} · {{ size }}</small>
          </div>
        </div>
        <div class="warning" v-if="output.warning"><TriangleAlert/>{{ output.warning }}
          <button class="link" v-if="inline" @click="emit('jump', 1)">调整中转</button>
        </div>
        <div v-if="inline" class="mode-tabs" role="group" aria-label="导出方式">
          <button :aria-pressed="page === 'file'" @click="page = 'file'"><FileCode2/>配置文件</button>
          <button :aria-pressed="page === 'qr'" @click="page = 'qr'"><QrCode/>扫码传输</button>
          <button v-if="output.client !== 'verge'" :aria-pressed="page === 'native'" @click="page = 'native'"><Link2/>客户端唤起码</button>
        </div>
        <template v-if="page === 'file'">
          <div class="export-actions">
            <button class="btn" :class="{ primary: output.client === 'verge' }" @click="useFile('copy')"><Copy/>复制配置</button>
            <button class="btn" :class="{ primary: output.client !== 'verge' }" @click="useFile('download')"><Download/>下载文件</button>
            <button v-if="canShare" class="btn" @click="useFile('share')"><Share/>系统分享</button>
          </div>
          <div v-if="success" class="success" role="status"><Check/>{{ success }}</div>
          <p v-if="actionError" class="error" role="alert">{{ actionError }}</p>
          <button class="link" :aria-expanded="preview" @click="preview = !preview">
            {{ preview ? '收起预览' : '查看完整配置（含敏感信息）' }}<ChevronDown :class="{ open: preview }"/>
          </button>
          <textarea v-if="preview" readonly class="code" aria-label="完整配置" :value="output.text" rows="8" spellcheck="false"></textarea>
          <div class="instructions">
            <b>如何导入</b>
            <ol v-if="output.client === 'verge'">
              <li>请先在客户端添加并选中用于中转的订阅。</li>
              <li>复制脚本，打开 Clash Verge Rev 的「订阅 → 全局扩展脚本」。</li>
              <li>粘贴并保存，启用规则模式。在「PCS · 中转选择」中切换中转策略。</li>
            </ol>
            <ol v-else-if="output.client === 'mihomo'">
              <li>下载 YAML，在兼容 Mihomo 的客户端中选择本地文件导入。</li>
              <li>启用规则模式，在「PCS · 中转选择」中切换中转策略。</li>
            </ol>
            <ol v-else>
              <li>先在小火箭首页添加与配置同名的落地节点和中转节点。</li>
              <li>导入并选用 .conf，在落地节点的「代理通过」中绑定 PCS-Relay。</li>
              <li>全局路由选「配置」，关闭「启用回退」。核对绑定后，将 PCS-Exit 从 REJECT 切至落地节点。</li>
            </ol>
          </div>
          <p class="hint">文件可能含有凭据，请妥善保管。实际连接和出口 IP 需在客户端验证。</p>
        </template>
        <template v-else>
          <template v-if="page === 'native'">
            <label>已托管的{{ clients[output.client].format }} HTTPS 链接<input v-model.trim="url" autocomplete="off" spellcheck="false" type="url" placeholder="https://…"></label>
            <p class="hint">先将生成的文件放在手机可访问的私有地址，再粘贴直链生成唤起码。页面仅编码链接，配置由客户端从该地址下载。</p>
          </template>
          <p v-else>用手机系统相机扫码，在接收页下载或分享给客户端。二维码包含可还原的配置和凭据，请勿公开分享。</p>
          <p class="warning" v-if="localPage && page === 'qr'">当前地址仅本机可用。请在手机可访问的站点打开工作台后生成二维码。</p>
          <div v-if="qrError" class="error" role="alert">{{ qrError }}</div>
          <template v-else-if="qr">
            <img class="qr" :width="qrWidth" :src="qr" :alt="page === 'qr' ? '配置传输二维码' : '客户端唤起二维码'">
            <div class="center wrap">
              <a class="btn" :href="qr" download="proxy-chain-studio.png"><Download/>保存二维码</a>
              <a v-if="scheme" class="btn primary" :href="scheme">在本机打开客户端</a>
            </div>
          </template>
          <p v-else-if="page === 'qr' || url" role="status">正在生成二维码…</p>
        </template>
      </template>
      <p v-else role="status">正在读取配置…</p>
    </div>
  </component>
</template>

<style scoped>
.export-panel { min-width: 0; container-type: inline-size }
.summary, .success, .export-actions { display: flex; align-items: center; gap: 12px }
.summary { overflow-wrap: anywhere }
.summary small { display: block; margin-top: 3px }
.warning { flex-wrap: wrap }
.file-icon { display: grid; place-items: center; flex: none; width: 46px; height: 46px; border-radius: 12px; color: var(--teal); background: var(--mint) }
.file-icon svg { width: 24px; height: 24px }
.mode-tabs svg, .success svg { width: 16px; height: 16px }
.export-actions { flex-wrap: wrap; gap: 9px }
.export-actions button { flex: 1; padding-inline: 9px }
.success { color: var(--teal); font-size: 13px; gap: 5px }
.open { transform: rotate(180deg) }
.instructions { padding: 16px; background: var(--soft); border-radius: 10px }
.instructions ol { margin: 6px 0 0; padding-left: 20px; font-size: 13px; color: var(--secondary) }
.instructions li + li { margin-top: 6px }
.qr { display: block; max-width: 100%; height: auto; margin-inline: auto; image-rendering: pixelated }
@container (max-width: 420px) {
  .mode-tabs svg { display: none }
  .mode-tabs button { font-size: 12px; padding-inline: 2px }
  .export-actions button { font-size: 13px; gap: 5px }
}
</style>
