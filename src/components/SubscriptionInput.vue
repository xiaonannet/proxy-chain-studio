<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Eye, EyeOff, Link2, LoaderCircle, RefreshCw, X } from 'lucide-vue-next'
import { active, client, original, rocket, sourceKey } from '../studio'
import { applyImport } from '../importSource'
import { fetchSubscription } from '../engine/subscription'

const emit = defineEmits<{ busy: [value: boolean]; file: [] }>()
const input = ref<HTMLInputElement>()
const url = ref('')
const reveal = ref(false)
const error = ref('')
const loading = ref(false)
const editing = ref(false)
const saved = computed(() => active.value.sources[sourceKey.value]?.url ||
  (rocket.value && active.value.sources.names?.url))
const hasData = computed(() => !!original.value || rocket.value && active.value.rocketCandidates.length > 0)
const busy = computed(() => loading.value || !!error.value || !!url.value)
let request: AbortController | undefined
watch(busy, value => emit('busy', value), { flush: 'sync' })

function reset() {
  request?.abort()
  request = undefined
  error.value = url.value = ''
  loading.value = reveal.value = editing.value = false
}
watch([active, client], reset, { flush: 'sync' })
onBeforeUnmount(() => { reset(); emit('busy', false) })

function edit() {
  reset()
  editing.value = true
  nextTick(() => input.value?.focus())
}

async function pull(link: string) {
  if (!link || loading.value) return
  const controller = new AbortController()
  request = controller
  loading.value = true
  reveal.value = false
  error.value = ''
  try {
    const decoded = await fetchSubscription(link, controller.signal)
    if (controller.signal.aborted) return
    applyImport(decoded, link)
    reset()
  } catch (err) {
    if (!controller.signal.aborted) {
      error.value = err instanceof Error && !(err instanceof DOMException)
        ? err.message : '无法解析订阅，请检查地址或下载后重试。'
      editing.value = true
      url.value = link
    }
  } finally {
    if (request === controller) {
      loading.value = false
      request = undefined
    }
  }
}
defineExpose({ pull, edit })
</script>

<template>
  <form class="online" autocomplete="off" @submit.prevent="pull(url)">
    <div v-if="loading" class="loading" role="status">
      <LoaderCircle class="spin"/>正在拉取和解析订阅…
      <button type="button" class="link" @click="reset">取消拉取</button>
    </div>
    <template v-else-if="!saved || editing">
      <div class="input-line">
        <div class="subscription">
          <Link2 class="link-icon"/>
        <input ref="input" v-model.trim="url" :type="reveal ? 'text' : 'password'" inputmode="url" placeholder="粘贴机场提供的 HTTPS 订阅链接"
            aria-label="订阅链接" autocapitalize="off" autocomplete="off" spellcheck="false" @input="error = ''">
          <button v-if="url" type="button" class="icon" :aria-label="reveal ? '隐藏链接' : '显示链接'"
            @click="reveal = !reveal"><EyeOff v-if="reveal"/><Eye v-else/></button>
          <button v-if="url" type="button" class="icon" aria-label="清空输入" @click="edit"><X/></button>
        </div>
        <button class="btn" :class="url ? 'primary' : 'idle'" type="submit" :disabled="!url">
          <RefreshCw v-if="error"/>{{ error ? '重新拉取' : '拉取订阅' }}
        </button>
      </div>
      <div v-if="error" role="alert" class="warning">
        {{ error }}
        <button type="button" class="link" @click="emit('file')">改用文件</button>
      </div>
      <div v-if="hasData && (editing || busy)" class="revert">
        <span>原有内容已保留</span>
        <button type="button" class="link" @click="reset">继续使用原配置</button>
      </div>
      <small v-else-if="!error">点击拉取后，浏览器只向订阅服务商请求数据。链接保存在本页内存中。</small>
      <button v-else type="button" class="link cancel" @click="reset">取消导入</button>
    </template>
  </form>
</template>

<style scoped>
.online { container-type: inline-size }
.online small { display: block; margin-top: 8px; font-size: 12px; line-height: 1.6 }
.input-line, .subscription, .revert, .loading { display: flex; align-items: center; gap: 10px }
.input-line, .loading { margin-top: 15px }
.subscription { flex: 1; padding: 0 6px 0 12px; border: 1px solid var(--line); border-radius: 9px; gap: 0; min-width: 0 }
.subscription:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px #fa886521 }
.subscription input { border: none; min-width: 0; box-shadow: none; height: 44px }
.subscription .icon { width: 30px; height: 30px; color: var(--muted) }
.link-icon { color: var(--muted); width: 17px }
.icon svg { width: 16px }
.input-line .btn { min-height: 46px }
.idle { background: var(--soft); color: var(--secondary); border-color: var(--soft) }
.loading { padding: 14px; background: var(--soft); border-radius: 10px; color: var(--secondary) }
.loading button { margin-left: auto }
.revert, .cancel { margin-top: 10px; font-size: 13px; justify-content: end }
.revert span { color: var(--muted) }
.warning { margin-top: 10px; justify-content: space-between; flex-wrap: wrap }
.warning .link { flex-shrink: 0; text-decoration: underline }
.spin { animation: spin 1.2s linear infinite }
@keyframes spin { to { transform: rotate(360deg) } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none } }
@container (max-width: 450px) {
  .input-line { flex-direction: column; align-items: stretch }
  .subscription input { font-size: 16px; min-height: 44px }
  .subscription input::placeholder { font-size: 13px }
  .input-line .idle { display: none }
}
</style>
