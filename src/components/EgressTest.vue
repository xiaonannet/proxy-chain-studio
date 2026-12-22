<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, Eye, EyeOff, Globe, RefreshCw, ShieldCheck } from 'lucide-vue-next'
import { checkEgress, normalizeIp, type EgressResult } from '../engine/egress'
import { active, egressAssignments, exitLabel, exits, rocket } from '../studio'

defineEmits<{ prepare: [] }>()

const expected = ref('')
const revealExpected = ref(false)
const revealResult = ref(false)
const expectedIp = computed(() => normalizeIp(expected.value))
const selected = ref(0)
const assignment = computed(() => egressAssignments.value[selected.value])
const landingIp = computed(() => rocket.value ? undefined : normalizeIp(exits.value[assignment.value.exit - 1]?.server ?? ''))
const invalid = computed(() => !!expected.value.trim() && !expectedIp.value)
const result = ref<EgressResult>()
const error = ref('')
const pending = ref(false)
let request: AbortController | undefined

function reset() {
  request?.abort()
  request = undefined
  pending.value = false
  revealExpected.value = revealResult.value = false
  result.value = undefined
  error.value = ''
}

onBeforeUnmount(reset)
watch([active, selected, () => active.value.testEgress, () => assignment.value.exit], () => {
  reset()
  expected.value = ''
})
watch(expected, () => { revealResult.value = false })

async function run() {
  if (invalid.value || pending.value) return
  reset()
  const controller = new AbortController()
  request = controller
  pending.value = true
  try {
    const response = await checkEgress(controller.signal, selected.value === 1)
    if (!controller.signal.aborted) result.value = response
  } catch (err) {
    if (!controller.signal.aborted) error.value = (err as Error).message
  } finally {
    if (request === controller) {
      request = undefined
      pending.value = false
    }
  }
}
</script>

<template>
  <div class="stack">
    <div v-if="!active.testEgress" class="warning preparation">
      检测域名尚未加入保护规则，当前查询可能沿用原网络出口。
      <button type="button" class="link prepare" @click="$emit('prepare')">
        加入检测规则并生成配置 <ArrowRight />
      </button>
    </div>
    <p v-else>请先把包含检测规则的配置导入客户端，启用规则模式，并让浏览器使用该代理。</p>
    <div v-if="active.testEgress" class="probe-links">
      <div v-for="(item, i) in egressAssignments" :key="item.host" class="probe-row">
        <button class="btn" :aria-pressed="selected === i" @click="selected = i">
          {{ item.host }} · 落地 {{ item.exit }}
        </button>
        <a class="link" :href="item.url" target="_blank" rel="noopener noreferrer">打开网站 <ArrowRight/></a>
      </div>
      <small>当前核对 {{ exitLabel(assignment.exit) }}。其他网站分流测试可能显示不同 IP。</small>
    </div>
    <div class="expected">
      <div class="line wrap">
        <label for="expected-ip">预期出口 IP（选填）</label>
        <button v-if="landingIp && !pending" type="button" class="link"
          @click="revealExpected = false; expected = landingIp">
          {{ expectedIp === landingIp ? '已填入落地 IP' : '使用已填的落地 IP' }}
        </button>
      </div>
      <div class="password">
        <input v-model="expected" id="expected-ip" :type="revealExpected ? 'text' : 'password'"
          placeholder="输入 IPv4 或 IPv6 地址" autocomplete="off" :disabled="pending"
          autocapitalize="off" spellcheck="false" :aria-invalid="invalid"
          :aria-describedby="invalid ? 'ip-format' : undefined">
        <button v-if="expected && !pending" type="button" class="icon"
          :aria-label="revealExpected ? '隐藏预期 IP' : '显示预期 IP'" @click="revealExpected = !revealExpected">
          <EyeOff v-if="revealExpected"/><Eye v-else/>
        </button>
      </div>
      <span v-if="invalid" id="ip-format" class="danger">请填写单个 IP 地址，去掉端口和网段前缀。</span>
    </div>
    <div class="stack action">
      <div class="privacy-line"><ShieldCheck/>预期 IP 仅在本地比对。检测请求不含订阅链接、代理账号或密码。</div>
      <p>点击检测后，浏览器访问 {{ assignment.api }}，与所选网站绑定同一个出口。该服务可见本次请求的公网 IP。</p>
      <button v-if="pending" type="button" class="btn" @click="reset">取消检测</button>
      <button v-else type="button" class="btn primary" :disabled="invalid" @click="run">
        <RefreshCw v-if="result || error" /><Globe v-else />
        {{ result || error ? '重新检测' : '检测当前出口' }}
      </button>
    </div>
    <div v-if="pending || error || result" role="status" aria-live="polite">
      <p v-if="pending" class="note">正在查询本次请求的公网 IP…</p>
      <div v-else-if="error" class="error">{{ error }}</div>
      <div v-else-if="result" class="note">
        <div class="line wrap">
          <span>浏览器出口 · {{ result.ip.includes(':') ? 'IPv6' : 'IPv4' }}</span>
          <strong v-if="expectedIp" :class="result.ip === expectedIp ? 'match' : 'danger'">
            {{ result.ip === expectedIp ? '与预期一致' : '与预期不一致' }}
          </strong>
        </div>
        <div class="line wrap">
          <strong class="address-value">{{ revealResult ? result.ip : '•••• ••••' }}</strong>
          <button type="button" class="link reveal" @click="revealResult = !revealResult">
            <EyeOff v-if="revealResult"/><Eye v-else/>{{ revealResult ? '隐藏 IP' : '显示 IP' }}
          </button>
        </div>
        <div class="line wrap">
          <b>IP 查询耗时 {{ result.elapsedMs }} ms</b>
          <small>{{ new Date(result.checkedAt).toLocaleTimeString('zh-CN') }}</small>
        </div>
        <small>此时间包含查 IP 服务的响应时间。测代理延迟请用「节点与整链」。</small>
      </div>
    </div>
    <p>结果只反映浏览器本次请求的出口。其他域名和应用的实际路径请在客户端连接记录中核对。</p>
  </div>
</template>

<style scoped>
.preparation { display: block }
.prepare { margin-top: 6px; text-align: left }
.expected { display: grid; gap: 7px }
.expected .danger { font-size: 13px }
.action { gap: 10px }
.action button:disabled { opacity: .55; cursor: not-allowed }
.privacy-line { display: flex; gap: 8px; line-height: 1.6; color: var(--teal); font-size: 13px }
.privacy-line svg { width: 17px }
.reveal { min-height: 34px }
.address-value { display: block; font-size: 20px; margin: 4px 0; color: var(--ink); user-select: all }
.match { color: var(--teal) }
.probe-links { display: grid; gap: 8px }
.probe-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap }
.probe-row .btn { flex: 1; font-size: 13px; white-space: normal }
.probe-row .btn[aria-pressed=true] { border-color: var(--accent); color: var(--action); background: var(--peach) }
</style>
