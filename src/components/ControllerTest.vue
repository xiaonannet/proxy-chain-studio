<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { Activity, ArrowRight, ChevronDown, Gauge, Router, ShieldCheck, Square } from 'lucide-vue-next'
import { measureDelay, readChain, type ChainInfo } from '../engine/controller'

type Job = 'read' | 'chain' | 'node' | 'batch'
type Result = number | string
const origin = typeof location === 'undefined' ? '' : location.origin
const address = ref('http://127.0.0.1:9090')
const secret = ref('')
const chain = shallowRef<ChainInfo>()
const job = shallowRef<{ kind: Job; request: AbortController }>()
const error = ref('')
const stopped = ref(false)
const latency = ref<Result>()
const results = reactive(new Map<string, Result>())
const pending = reactive(new Set<string>())
const fastest = computed(() => {
  let best = Infinity
  for (const value of results.values()) {
    if (typeof value === 'number') best = Math.min(value, best)
  }
  return best
})

function clearResults() {
  latency.value = undefined
  results.clear()
  pending.clear()
}

function stop() {
  job.value?.request.abort()
  job.value = undefined
  pending.clear()
  stopped.value = true
}

watch([address, secret], () => {
  stop()
  stopped.value = false
  error.value = ''
  chain.value = undefined
  clearResults()
}, { flush: 'sync' })
onBeforeUnmount(() => { stop(); secret.value = '' })

function sameChain(a: ChainInfo, b: ChainInfo) {
  return a.group === b.group && a.exit === b.exit && a.relay === b.relay && a.mode === b.mode
    && a.nodes.length === b.nodes.length
    && a.nodes.every((name, i) => name === b.nodes[i] && a.nodeProviders[name] === b.nodeProviders[name])
}

async function run(kind: Job, node?: string) {
  if (job.value) return
  const previous = chain.value
  const controller = { address: address.value.trim(), secret: secret.value }
  const request = new AbortController()
  const signal = request.signal
  job.value = { kind, request }
  stopped.value = false
  error.value = ''

  // Check both boundaries. The user can switch subscriptions or relays in the client.
  async function verify() {
    const current = await readChain(controller, signal)
    if (signal.aborted) return false
    if (kind !== 'read' && previous && sameChain(previous, current)) return true
    chain.value = current
    clearResults()
    if (kind !== 'read') error.value = '客户端链路已变化。下方已更新为最新链路，请重新测速。'
    return false
  }

  async function measure(name: string, provider?: string): Promise<Result> {
    try { return await measureDelay(controller, name, signal, provider) }
    catch (err) { return err instanceof Error ? err.message : '测速失败' }
  }

  try {
    if (!await verify() || !previous) return
    if (kind === 'chain') {
      latency.value = undefined
      const delay = await measure(previous.group)
      if (!signal.aborted && await verify()) latency.value = delay
      return
    }

    if (node) results.delete(node)
    else results.clear()
    const targets = node ? [node] : previous.nodes
    const providers = previous.nodeProviders
    const queue = targets.values()
    async function worker() {
      for (const name of queue) {
        if (signal.aborted) return
        pending.add(name)
        const delay = await measure(name, providers[name])
        if (signal.aborted) return
        pending.delete(name)
        results.set(name, delay)
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, targets.length) }, worker))
    if (!signal.aborted) await verify()
  } catch (err) {
    if (signal.aborted) return
    clearResults()
    chain.value = undefined
    error.value = err instanceof Error ? err.message : '读取失败，请检查客户端外部控制器。'
  } finally {
    if (!signal.aborted) job.value = undefined
  }
}
</script>

<template>
  <section class="stack controller" aria-label="本机控制器测速">
    <p class="hint">先把生成的配置导入本机 Mihomo 或 Clash Verge 并启用，再填写客户端外部控制器的地址与密钥。</p>
    <div class="access">
      <label>控制器地址
        <input v-model="address" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="http://127.0.0.1:9090">
      </label>
      <label>控制器密钥
        <input v-model="secret" type="password" autocomplete="off" placeholder="未设置可留空">
      </label>
      <button type="button" class="btn" :class="{ primary: !chain }" :disabled="!!job || !address.trim()" @click="run('read')">
        {{ job?.kind === 'read' ? '正在读取…' : '读取当前链路' }}
      </button>
    </div>
    <details>
      <summary><ChevronDown/>仅连接本机，密钥仅供本次检测使用</summary>
      <p class="hint">如连接受限，请核对端口、密钥和浏览器本地网络权限。若需开启跨域访问，请在客户端的 CORS 允许来源中仅添加受信任的当前站点 <code>{{ origin }}</code>。</p>
    </details>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="stopped" class="hint" role="status">已停止检测。</p>
    <template v-if="chain">
      <p v-if="chain.mode !== 'rule'" class="warning">当前模式为 {{ chain.mode }}，请先切换到规则模式再验证分流。</p>
      <div class="path">
        <div class="hops">
          <div><small><Router/>当前中转</small><b>{{ chain.relay }}</b></div>
          <ArrowRight/>
          <div><small><ShieldCheck/>固定出口</small><b>{{ chain.exit }}</b></div>
        </div>
        <div class="line wrap">
          <span role="status" class="measurement">
            <template v-if="job?.kind === 'chain'">正在测试整链…</template>
            <b v-else-if="typeof latency === 'number'" class="success">整链 {{ latency }} ms</b>
            <span v-else-if="latency" class="danger">{{ latency }}</span>
            <template v-else>整链延迟待测</template>
          </span>
          <button class="btn primary" type="button" :disabled="!!job" @click="run('chain')"><Activity/>测试整链</button>
        </div>
      </div>
      <p class="hint">点击测速后，客户端会经指定代理访问 www.gstatic.com/generate_204。整链延迟包含中转和落地，单节点延迟仅测中转。结果反映 HTTPS 请求耗时，无法验证实际出口 IP。</p>
    </template>
    <div v-if="job || chain?.nodes.length" class="line wrap">
      <h3 v-if="chain?.nodes.length">中转节点 <small>{{ results.size }} / {{ chain.nodes.length }} 已测</small></h3>
      <button type="button" v-if="job" class="btn" @click="stop"><Square/>停止</button>
      <button type="button" v-else class="btn" @click="run('batch')"><Gauge/>批量测速</button>
    </div>
    <template v-if="chain?.nodes.length">
      <progress v-if="job?.kind === 'batch'" aria-label="批量测速进度" :value="results.size" :max="chain.nodes.length"></progress>
      <ul class="nodes">
        <li v-for="name in chain.nodes" :key="name">
          <span>{{ name }} <small v-if="name === chain.relay">当前</small></span>
          <span v-if="pending.has(name)">测试中…</span>
          <span v-else-if="typeof results.get(name) === 'number'" class="timing">
            <small v-if="results.size > 1 && results.get(name) === fastest">最低</small>
            {{ results.get(name) }} ms
          </span>
          <span v-else-if="results.has(name)" class="danger">{{ results.get(name) }}</span>
          <span v-else>待测</span>
          <button type="button" class="link" :aria-label="'测速 ' + name" :disabled="!!job" @click="run('node', name)">测速</button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.controller { container-type: inline-size; font-size: 13px; gap: 13px; overflow-wrap: anywhere }
.access, .hops { display: grid; gap: 12px }
.access { grid-template-columns: 1.25fr 1fr auto; align-items: end }
.access label, .hops div { min-width: 0 }
summary, .hops small, .timing { display: flex; align-items: center; gap: 6px }
summary { cursor: pointer; color: var(--muted); width: fit-content }
summary::-webkit-details-marker { display: none }
summary svg, .hops small svg { width: 15px; height: 15px }
details[open] summary svg { transform: rotate(180deg) }
details p { margin-top: 6px }
code { color: var(--ink); user-select: all }
.path { padding: 14px; background: var(--soft); border-radius: 12px }
.hops { grid-template-columns: 1fr auto 1fr; padding-bottom: 12px; border-bottom: 1px solid var(--line); margin-bottom: 12px }
.hops > svg { align-self: center; color: var(--muted) }
.hops small svg { color: var(--accent) }
.hops small { font-size: 12px; margin-bottom: 5px }
.hops b, .measurement b { font-size: 15px }
.measurement { flex: 1 1 120px; color: var(--muted) }
.success, li small { color: var(--teal) }
.nodes { padding: 0; margin: 0; overflow-y: auto; max-height: 240px; border-top: 1px solid var(--border) }
li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 10px; align-items: center; border-bottom: 1px solid var(--border); padding: 5px 0; color: var(--muted) }
li > :first-child { color: var(--ink) }
li small { background: var(--mint); font-size: 11px; padding: 2px 6px; border-radius: 6px; white-space: nowrap }
li button { min-height: 34px; padding-inline: 5px }
.timing { flex-wrap: wrap; font-variant-numeric: tabular-nums; color: var(--secondary) }
progress { width: 100%; height: 7px; accent-color: var(--teal) }
@container (max-width: 480px) {
  .access { grid-template-columns: 1fr }
  .hops { gap: 6px }
  .hops b { font-size: 13px }
  .btn { padding-inline: 10px }
}
</style>
