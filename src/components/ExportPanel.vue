<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Copy, Download, FileCode2, QrCode, Share, TriangleAlert } from 'lucide-vue-next'
import { clients, generate, panel, notify, type Output, type Panel } from '../studio'
import { nativeLink, readTransfer, transferLink } from '../engine/transfer'
import { validatePlan } from '../engine/inputs'
import { vergeScript } from '../engine/mihomo'
import Modal from './Modal.vue'

const received = ref(false)
const output = ref<Output>()
const error = ref('')
const qr = ref('')
const qrWidth = ref(0)
const qrError = ref('')
const url = ref('')
const page = ref<'file' | 'qr' | 'native'>('file')
const preview = ref(false)
const filename = computed(() => output.value && 'proxy-chain-studio.' + clients[output.value.client].extension)
const jump = computed<{ name: string; id: Panel }>(() => {
  if (/YAML|原配置|区段|配置文件/.test(error.value)) return { name: '导入原配置', id: 'source' }
  if (/DNS/.test(error.value)) return { name: '检查 DNS', id: 'dns' }
  if (/网段|内网/.test(error.value)) return { name: '编辑内网直连', id: 'intranet' }
  if (/保护域名|服务/.test(error.value) && !/服务器/.test(error.value)) return { name: '编辑规则', id: 'rules' }
  if (/中转/.test(error.value)) return { name: '选择中转', id: 'relays' }
  return { name: '填写落地节点', id: 'exit' }
})
const file = computed(() => output.value && filename.value
  ? new File([output.value.text], filename.value, { type: 'text/plain' }) : undefined)
const canShare = computed(() => !!file.value && navigator.canShare?.({ files: [file.value] }))

async function load() {
  const hash = location.hash
  const receiving = hash.startsWith('#pcs')
  received.value = receiving
  output.value = undefined
  error.value = ''
  preview.value = false
  page.value = 'file'
  if (receiving) history.replaceState(null, '', location.pathname + location.search)
  try {
    if (!receiving) { output.value = generate(); return }
    const { client, text } = await readTransfer(hash)
    const content = client === 'verge' ? vergeScript(validatePlan(JSON.parse(text), client)) : text
    output.value = { client, text: content, compact: text, warning: '仅导入可信来源的配置，请先核对内容。' }
  } catch (err) {
    error.value = err instanceof Error ? err.message : '无法生成配置，请检查输入。'
  }
}
onMounted(load)
function download() {
  if (!file.value) return
  const a = document.createElement('a')
  const href = URL.createObjectURL(file.value)
  a.href = href
  a.download = file.value.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 15000)
}
async function copy() {
  try {
    await navigator.clipboard.writeText(output.value!.text)
    notify('配置已复制')
    copied.value = true
  } catch {
    page.value = 'file'
    preview.value = true
    error.value = '剪贴板不可用，请手动复制下方内容。'
  }
}
const copied = ref(false)
async function share() {
  if (!file.value) return
  try { await navigator.share({ files: [file.value] }) }
  catch (err) {
    if ((err as Error).name !== 'AbortError') error.value = '系统分享不可用，请下载后从客户端导入。'
  }
}
const scheme = ref('')
const localPage = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
watch([page, url], async ([view, address], _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  const data = output.value
  qr.value = qrError.value = scheme.value = ''
  if (!data || view === 'file' || (view === 'native' && !address)) return
  try {
    const link = view === 'qr'
      ? await transferLink({ client: data.client, text: data.compact }, location.href)
      : nativeLink(data.client, address)
    const { default: QRCode } = await import('qrcode')
    // Render an integer number of pixels per QR module, even for dense YAML.
    const options = { errorCorrectionLevel: 'L', scale: 8, margin: 4 } as const
    const side = QRCode.create(link, options).modules.size + options.margin * 2
    const image = await QRCode.toDataURL(link, options)
    if (active) {
      const limit = Math.min(490, window.innerWidth * 0.95 - 36)
      qrWidth.value = side * Math.max(1, Math.floor(limit / side))
      qr.value = image
      if (view === 'native') scheme.value = link
    }
  } catch (err) {
    if (active) qrError.value = (err as Error).message
  }
})
</script>

<template>
  <Modal :title="received ? '接收配置' : '生成配置'" wide>
    <div v-if="error" class="error" role="alert">{{ error }}</div>
    <button v-if="error && !output && !received" class="btn primary" @click="panel = jump.id">{{ jump.name }}</button>
    <template v-if="output">
      <div class="line wrap"><b>{{ clients[output.client].label }} · {{ clients[output.client].format }}</b><small>{{ filename }}</small></div>
      <p class="warning" v-if="output.warning"><TriangleAlert/>{{ output.warning }}</p>
      <div v-if="!received" class="mode-tabs">
        <button :aria-pressed="page === 'file'" @click="page = 'file'"><FileCode2/>配置文件</button>
        <button :aria-pressed="page === 'qr'" @click="page = 'qr'"><QrCode/>扫码传输</button>
        <button v-if="output.client !== 'verge'" :aria-pressed="page === 'native'" @click="page = 'native'">客户端唤起码</button>
      </div>
      <template v-if="page === 'file'">
        <div class="note" v-if="output.client === 'verge'">
          在 Clash Verge Rev 的「订阅 → 全局扩展脚本」粘贴并保存，启用规则模式。在「PCS · 中转选择」中切换策略。
        </div>
        <div class="note" v-else-if="output.client === 'mihomo'">
          在兼容 Mihomo 的客户端通过本地文件导入 YAML，启用规则模式。可在「PCS · 中转选择」中切换策略。
        </div>
        <ol class="note" v-else>
          <li>先在小火箭首页添加与配置同名的落地节点和中转节点。</li>
          <li>导入 .conf 并选用，在落地节点的「代理通过」中绑定 PCS-Relay。</li>
          <li>全局路由选「配置」，关闭「启用回退」。核对绑定后，将 PCS-Exit 从 REJECT 切至落地节点。</li>
        </ol>
        <p class="hint">配置可能含凭据，请妥善保管。当前仅生成文件，实际连接和出口 IP 需在客户端验证。</p>
        <button class="link" @click="preview = !preview">{{ preview ? '收起预览' : '查看完整配置（含敏感信息）' }}</button>
        <textarea v-if="preview" readonly class="code" aria-label="完整配置" :value="output.text" rows="10" spellcheck="false"></textarea>
      </template>
      <template v-else>
        <template v-if="page === 'native'">
          <label>已托管的{{ clients[output.client].format }} HTTPS 链接<input v-model.trim="url" autocomplete="off" type="url" placeholder="https://…"></label>
          <p class="hint">将生成的文件放在手机可访问的私有地址，填写直链后用手机相机扫码唤起客户端。此页面仅编码链接，不会上传配置。</p>
        </template>
        <p v-else>用手机系统相机扫码，在接收页下载或分享给客户端。二维码包含可还原的配置和凭据，请勿公开分享。</p>
        <p class="warning" v-if="localPage && page === 'qr'">当前地址仅本机可用。请在手机可访问的站点打开工作台后生成二维码。</p>
        <div class="error" role="alert" v-if="qrError">{{ qrError }}</div>
        <img class="qr" v-if="qr" :width="qrWidth" :src="qr" :alt="page === 'qr' ? '配置传输二维码' : '客户端唤起二维码'">
        <div v-if="qr" class="center">
          <a class="link" :href="qr" download="proxy-chain-studio.png">保存二维码</a>
          <a v-if="scheme" class="link" :href="scheme">在本机打开客户端</a>
        </div>
      </template>
    </template>
    <template #footer v-if="output">
      <button v-if="canShare" class="btn" @click="share"><Share/>系统分享</button>
      <button class="btn" @click="copy"><Copy/>{{ copied ? '已复制' : '复制配置' }}</button>
      <button class="btn primary" @click="download"><Download/>下载文件</button>
    </template>
  </Modal>
</template>
