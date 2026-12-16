<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, Globe, RefreshCw } from 'lucide-vue-next'
import { checkEgress, egressHost, normalizeIp, type EgressResult } from '../engine/egress'
import { active } from '../studio'

defineEmits<{ prepare: [] }>()

const expected = ref('')
const expectedIp = computed(() => normalizeIp(expected.value))
const invalid = computed(() => !!expected.value.trim() && !expectedIp.value)
const result = ref<EgressResult>()
const error = ref('')
const pending = ref(false)
let request: AbortController | undefined

function reset() {
  request?.abort()
  pending.value = false
  result.value = undefined
  error.value = ''
}

onBeforeUnmount(reset)
watch([active, () => active.value.testEgress], () => {
  reset()
  expected.value = ''
})

async function run() {
  if (invalid.value || pending.value) return
  reset()
  const controller = new AbortController()
  request = controller
  pending.value = true
  try {
    const response = await checkEgress(controller.signal)
    if (!controller.signal.aborted) result.value = response
  } catch (err) {
    if (!controller.signal.aborted) error.value = (err as Error).message
  } finally {
    if (request === controller) pending.value = false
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
    <label>
      预期出口 IP（选填）
      <input v-model="expected" placeholder="输入 IPv4 或 IPv6 地址" autocomplete="off"
        autocapitalize="off" spellcheck="false" :aria-invalid="invalid"
        :aria-describedby="invalid ? 'ip-format' : undefined">
      <span v-if="invalid" id="ip-format" class="danger">请填写单个 IP 地址，去掉端口和网段前缀。</span>
    </label>
    <div class="stack action">
      <p>点击检测会访问 {{ egressHost }}，该服务可见本次请求的公网 IP。预期 IP 仅在本地比对。</p>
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
        <strong class="address-value">{{ result.ip }}</strong>
        <small>{{ new Date(result.checkedAt).toLocaleString('zh-CN') }} · 请求耗时 {{ result.elapsedMs }} ms</small>
      </div>
    </div>
    <p>结果只反映浏览器本次请求的出口。其他域名和应用的实际路径请在客户端连接记录中核对。</p>
  </div>
</template>

<style scoped>
.preparation { display: block }
.prepare { margin-top: 6px; text-align: left }
.action { gap: 10px }
.action button:disabled { opacity: .55; cursor: not-allowed }
.address-value { display: block; font-size: 20px; margin: 4px 0; color: var(--ink); user-select: all }
.match { color: var(--teal) }
</style>
