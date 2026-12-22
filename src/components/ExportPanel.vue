<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Check, ChevronDown, Copy, Download, FileCode2, KeyRound, Link2, QrCode, Share, TriangleAlert } from 'lucide-vue-next'
import { active, clients, egressAssignments, exitLabel, generate, type Output } from '../studio'
import { missingStep, steps } from '../progress'
import { readTransfer } from '../engine/transfer'
import { validatePlan } from '../engine/inputs'
import { vergeScript } from '../engine/mihomo'
import Modal from './Modal.vue'
import RocketSetup from './RocketSetup.vue'
import TransferCode from './TransferCode.vue'

const props = defineProps<{ inline?: boolean }>()
const emit = defineEmits<{ jump: [step: number] }>()
const received = ref<Output>()
const loadError = ref('')
const page = ref<'file' | 'qr' | 'native'>('file')
const preview = ref(false)
// A confirmation belongs to this export only, never to a new plan or a QR recipient.
const confirmedRocketExits = ref<string[]>([])
const success = ref('')
const actionError = ref('')
let incoming = ''
const locked = ref(false)
const unlockCode = ref('')
const unlocking = ref(false)
const unlockError = ref('')

const result = computed(() => {
  if (!props.inline) return { data: received.value, error: loadError.value }
  try {
    return { data: generate(confirmedRocketExits.value), error: '' }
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

function hidePreview() {
  if (document.hidden) preview.value = false
}

async function receive() {
  if (unlocking.value) return
  unlocking.value = true
  unlockError.value = ''
  try {
    const { client, text } = await readTransfer(incoming, unlockCode.value)
    const content = client === 'verge' ? vergeScript(validatePlan(JSON.parse(text), client)) : text
    const warning = locked.value ? '已在本机解锁，请核对来源再导入。' : '旧版二维码未加密，请仅导入可信来源的配置。'
    received.value = { client, text: content, compact: text, warning }
    locked.value = false
    incoming = ''
  } catch (err) {
    const message = err instanceof Error ? err.message : '接收失败，请重新扫码。'
    if (locked.value) unlockError.value = message
    else loadError.value = message
  } finally {
    unlockCode.value = ''
    unlocking.value = false
  }
}

onMounted(() => {
  document.addEventListener('visibilitychange', hidePreview)
  if (props.inline) return
  incoming = location.hash
  if (incoming.startsWith('#pcs')) history.replaceState(null, '', location.pathname + location.search)
  locked.value = incoming.startsWith('#pcs2=')
  if (!locked.value) void receive()
})
onUnmounted(() => {
  document.removeEventListener('visibilitychange', hidePreview)
  incoming = ''
  unlockCode.value = ''
})

watch(output, () => {
  page.value = 'file'
  success.value = actionError.value = ''
})
watch([output, page], () => { preview.value = false })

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
      actionError.value = '操作失败。确认周围环境安全后，点击「查看完整配置」手动复制。'
    }
  }
}

</script>

<template>
  <component :is="inline ? 'div' : Modal" v-bind="inline ? {} : { title: '接收配置', wide: true }">
    <div class="export-panel stack">
      <form v-if="locked" class="stack" @submit.prevent="receive">
        <p class="note">这份配置已加密。请在发送设备上点击「查看解锁码」，输入后在本机解密。</p>
        <label>16 位解锁码
          <input v-model.trim="unlockCode" type="password" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" :disabled="unlocking">
        </label>
        <p v-if="unlockError" role="alert" class="error">{{ unlockError }}</p>
        <button type="submit" class="btn primary" :disabled="!unlockCode || unlocking">
          <KeyRound/>{{ unlocking ? '正在解锁…' : '解锁配置' }}
        </button>
      </form>
      <template v-else-if="result.error">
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
        <RocketSetup v-if="output.client === 'shadowrocket' && page === 'file'" :text="output.text" :editable="!!inline"
          @confirm="confirmedRocketExits = $event"/>
        <div v-if="inline" class="mode-tabs" role="group" aria-label="导出方式">
          <button :aria-pressed="page === 'file'" @click="page = 'file'"><FileCode2/>配置文件</button>
          <button :aria-pressed="page === 'qr'" @click="page = 'qr'"><QrCode/>扫码传输</button>
          <button v-if="output.client !== 'verge'" :aria-pressed="page === 'native'" @click="page = 'native'"><Link2/>客户端唤起码</button>
        </div>
        <template v-if="page === 'file'">
          <p v-if="output.client === 'shadowrocket'" class="hint">工作台只引用节点备注。原 .conf 中已有的凭据会保留，请妥善保管。</p>
          <p v-else class="hint">复制、下载或分享会包含完整配置和明文凭据，请只在可信设备上使用。</p>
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
          <div v-if="output.client !== 'shadowrocket'" class="instructions">
            <b>如何导入</b>
            <ol v-if="output.client === 'verge'">
              <li>请先在客户端添加并选中用于中转的订阅。</li>
              <li>复制脚本，打开 Clash Verge Rev 的「订阅 → 全局扩展脚本」。</li>
              <li>粘贴并保存，启用规则模式。在「PCS · 中转选择」中切换中转策略。</li>
            </ol>
            <ol v-else>
              <li>下载 YAML，在兼容 Mihomo 的客户端中选择本地文件导入。</li>
              <li>启用规则模式，在「PCS · 中转选择」中切换中转策略。</li>
            </ol>
          </div>
          <p v-if="output.client === 'shadowrocket'" class="hint">连接后用小火箭检查连通性，在测试中心核对出口 IP。</p>
          <p v-else class="hint">启用后可在测试中心核对整链延迟与浏览器出口。</p>
          <div v-if="inline && active.testEgress" class="instructions">
            <b>启用配置后验证出口</b>
            <p class="hint">打开下列网站，核对本次访问所用的公网 IP 与绑定落地的预期出口是否一致。</p>
            <div v-for="item in egressAssignments" :key="item.host" class="line wrap probe-link">
              <a class="link" :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.host }} <Link2/></a>
              <small>{{ exitLabel(item.exit) }}</small>
            </div>
          </div>
        </template>
        <TransferCode v-else :key="page" :output="output" :native="page === 'native'"/>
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
.probe-link { margin-top: 9px }
@container (max-width: 420px) {
  .mode-tabs svg { display: none }
  .mode-tabs button { font-size: 12px; padding-inline: 2px }
  .export-actions button { font-size: 13px; gap: 5px }
}
</style>
