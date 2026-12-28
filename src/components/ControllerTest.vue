<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { Activity, ArrowRight, ChevronDown, Eye, EyeOff, Gauge, LockKeyhole, Router, ShieldCheck, Square } from 'lucide-vue-next'
import { measureDelay, readChainOptions, sameBindings, summarizeDelays, type ChainOption, type DelayResult } from '../engine/controller'

type Job = 'read' | 'chain' | 'all' | 'node' | 'batch'
const origin = typeof location === 'undefined' ? '' : location.origin
const address = ref('http://127.0.0.1:9090')
const secret = ref('')
const options = shallowRef<ChainOption[]>([])
const selectedGroup = ref<string>()
const chosen = computed(() => options.value.find(item => item.group === selectedGroup.value))
const chain = computed(() => chosen.value?.chain)
const revealNames = ref(false)
const relayIndex = computed(() => chain.value ? chain.value.nodes.indexOf(chain.value.relay) + 1 : 0)
const job = shallowRef<{ kind: Job; request: AbortController; discard?: () => void }>()
const error = ref('')
const stopped = ref(false)
const chains = reactive(new Map<string, DelayResult>())
const results = reactive(new Map<string, DelayResult>())
const pending = reactive(new Set<string>())
const latency = computed(() => chain.value && chains.get(chain.value.group))
const comparing = computed(() => job.value?.kind === 'chain' || job.value?.kind === 'all')
const available = computed(() => options.value.filter(item => item.chain))
const chainStats = computed(() => summarizeDelays(chains.values()))
const nodeStats = computed(() => summarizeDelays(results.values()))
const sortByDelay = ref(false)
const rows = computed(() => {
  const nodes = (chain.value?.nodes ?? []).map((name, i) => {
    const result = results.get(name)
    return { name, number: i + 1, result, order: typeof result === 'number' ? result : Infinity }
  })
  if (sortByDelay.value && !job.value) nodes.sort((a, b) => a.order - b.order)
  return nodes
})

function clearResults() {
  chains.clear()
  sortByDelay.value = false
  results.clear()
  pending.clear()
}

function stop() {
  job.value?.request.abort()
  job.value?.discard?.()
  job.value = undefined
  pending.clear()
  stopped.value = true
}

watch([address, secret], () => {
  stop()
  stopped.value = false
  error.value = ''
  options.value = []
  selectedGroup.value = undefined
  revealNames.value = false
  clearResults()
}, { flush: 'sync' })
onBeforeUnmount(() => { stop(); secret.value = '' })

function changeExit(event: Event) {
  selectedGroup.value = (event.target as HTMLSelectElement).value
  stopped.value = false
  error.value = ''
}

async function run(kind: Job, node?: string) {
  if (job.value) return
  const previousOptions = options.value
  const previous = chain.value
  const controller = { address: address.value.trim(), secret: secret.value }
  const request = new AbortController()
  const signal = request.signal
  job.value = { kind, request }
  stopped.value = false
  error.value = ''

  // Check both boundaries. The user can switch subscriptions or relays in the client.
  async function verify() {
    const snapshot = await readChainOptions(controller, signal)
    if (signal.aborted) return false
    options.value = snapshot
    // Default to the primary exit only on first read. Never change a missing
    // selection into a successful test of some other exit.
    if (selectedGroup.value === undefined) selectedGroup.value = snapshot.find(item => item.index === 1)?.group
    const current = chain.value
    if (kind !== 'read' && current && sameBindings(previousOptions, snapshot)) return true
    revealNames.value = false
    clearResults()
    if (!current) {
      selectedGroup.value = ''
      error.value = '原落地不存在或绑定不可用，请手动选择要测试的落地。'
    } else if (kind !== 'read') {
      error.value = '客户端链路已变化。下方已更新为最新链路，请重新测速。'
    }
    return false
  }

  async function measure(name: string, provider?: string): Promise<DelayResult> {
    try { return await measureDelay(controller, name, signal, provider) }
    catch (err) { return err instanceof Error ? err.message : '测速失败' }
  }

  try {
    if (!await verify() || !previous || signal.aborted || !job.value) return
    const providers = previous.nodeProviders
    const whole = kind === 'chain' || kind === 'all'
    const targets = kind === 'all' ? available.value.map(item => item.group)
      : kind === 'chain' ? [previous.group] : node ? [node] : previous.nodes
    const destination = whole ? chains : results
    // A cancelled run has no second snapshot to confirm the path.
    job.value.discard = () => { for (const name of targets) destination.delete(name) }
    for (const name of targets) destination.delete(name)
    const queue = targets.values()
    async function worker() {
      for (const name of queue) {
        if (signal.aborted) return
        pending.add(name)
        const delay = await measure(name, whole ? undefined : providers[name])
        if (signal.aborted) return
        pending.delete(name)
        destination.set(name, delay)
      }
    }
    await Promise.all(Array.from({ length: Math.min(whole ? 2 : 3, targets.length) }, worker))
    if (!signal.aborted) await verify()
  } catch (err) {
    if (signal.aborted) return
    clearResults()
    options.value = []
    revealNames.value = false
    error.value = err instanceof Error ? err.message : '读取失败，请检查客户端外部控制器。'
  } finally {
    if (!signal.aborted) job.value = undefined
  }
}
</script>

<template>
  <section class="stack controller" aria-label="本机控制器测速">
    <div class="privacy-line"><LockKeyhole/>密钥只发送给本机控制器。关闭测试中心或切换页签后清空。</div>
    <p class="hint">请先在本机 Mihomo 或 Clash Verge 启用生成的配置，再填写外部控制器地址和密钥。</p>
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
      <summary><ChevronDown/>无法读取链路？</summary>
      <p class="hint">如连接受限，请核对端口、密钥和浏览器本地网络权限。若需开启跨域访问，请在客户端的 CORS 允许来源中仅添加受信任的当前站点 <code>{{ origin }}</code>。</p>
    </details>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="stopped" class="hint" role="status">已停止检测。</p>
    <template v-if="options.length">
      <div class="line wrap">
        <b>客户端当前链路</b>
        <button type="button" class="link names" @click="revealNames = !revealNames">
          <EyeOff v-if="revealNames"/><Eye v-else/>{{ revealNames ? '隐藏节点名称' : '显示节点名称' }}
        </button>
      </div>
      <label v-if="options.length > 1 || chosen?.index !== 1" class="exit-choice">测速落地
        <select :value="selectedGroup" :disabled="!!job" @change="changeExit">
          <option disabled value="">请选择落地</option>
          <option v-for="item in options" :key="item.group" :value="item.group" :disabled="!item.chain">
            {{ revealNames && item.chain ? item.chain.exit : '落地 ' + item.index }}{{ !item.chain ? ' · 绑定不可用' : '' }}
          </option>
        </select>
        <small>此处只选择整链测速的目标。客户端仍按原有分流规则联网。</small>
      </label>
    </template>
    <template v-if="chain">
      <p v-if="chain.mode !== 'rule'" class="warning">当前模式为 {{ chain.mode }}，请先切换到规则模式再验证分流。</p>
      <div class="path">
        <div class="hops">
          <div><small><Router/>当前中转</small><b>{{ revealNames ? chain.relay : '节点 ' + relayIndex }}</b>
            <span v-if="typeof results.get(chain.relay) === 'number'" class="relay-ms">{{ results.get(chain.relay) }} ms</span>
          </div>
          <ArrowRight/>
          <div><small><ShieldCheck/>固定出口</small><b>{{ revealNames ? chain.exit : '落地 ' + chosen?.index }}</b></div>
        </div>
        <p class="hint">测速时客户端会访问 www.gstatic.com/generate_204。该服务可见本次请求的出口 IP，工作台不会向它发送订阅链接、代理账号、密码或控制器密钥。</p>
        <div class="line wrap">
          <span role="status" class="measurement">
            <template v-if="job?.kind === 'all'">已测 {{ chains.size }} / {{ available.length }} 条链路</template>
            <template v-else-if="job?.kind === 'chain'">正在测试整链…</template>
            <b v-else-if="typeof latency === 'number'" class="success">整链 {{ latency }} ms</b>
            <span v-else-if="latency" class="danger">{{ latency }}</span>
            <template v-else>整链延迟待测</template>
          </span>
          <button class="btn primary" type="button" :disabled="!!job" @click="run('chain')"><Activity/>测试整链</button>
          <button v-if="available.length > 1" class="btn" type="button" :disabled="!!job" @click="run('all')">测试全部落地</button>
        </div>
      </div>
      <div v-if="options.length > 1" class="comparison">
        <div class="line wrap">
          <h3>整链延迟对比</h3>
          <small v-if="chains.size">成功 {{ chainStats.successes }} · 失败 {{ chainStats.failures }}</small>
        </div>
        <table aria-label="整链延迟对比">
          <tbody>
            <tr v-for="item in options" :key="item.group">
              <th scope="row">{{ revealNames && item.chain ? item.chain.exit : '落地 ' + item.index }}</th>
              <td v-if="typeof chains.get(item.group) === 'number'" class="delay">
                <span class="bar" aria-hidden="true"><i :style="{width: Number(chains.get(item.group)) / chainStats.max * 100 + '%'}"></i></span>
                <small v-if="chainStats.successes > 1 && chains.get(item.group) === chainStats.min">最低</small>
                <b>{{ chains.get(item.group) }} ms</b>
              </td>
              <td v-else-if="!item.chain" class="danger">绑定不可用</td>
              <td v-else-if="comparing && pending.has(item.group)">测试中…</td>
              <td v-else-if="chains.has(item.group)" class="danger">{{ chains.get(item.group) }}</td>
              <td v-else>{{ job?.kind === 'all' ? '等待中' : '待测' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hint">整链延迟包含中转和落地。下方只测中转。数值越小，响应越快。测速不会切换客户端策略。</p>
    </template>
    <div v-if="job || chain?.nodes.length" class="line wrap">
      <h3 v-if="chain?.nodes.length">中转节点 <small>{{ results.size }} / {{ chain.nodes.length }} 已测</small></h3>
      <button v-if="!job && results.size > 1" class="link" type="button" :aria-pressed="sortByDelay"
        @click="sortByDelay = !sortByDelay">{{ sortByDelay ? '恢复原顺序' : '按延迟排序' }}</button>
      <button type="button" v-if="job" class="btn" @click="stop"><Square/>停止</button>
      <button type="button" v-else class="btn" @click="run('batch')"><Gauge/>批量测速</button>
    </div>
    <template v-if="chain?.nodes.length">
      <progress v-if="job?.kind === 'batch'" aria-label="批量测速进度" :value="results.size" :max="chain.nodes.length"></progress>
      <ul class="nodes">
        <li v-for="{name, number, result} in rows" :key="name">
          <span>{{ revealNames ? name : '节点 ' + number }} <small v-if="name === chain.relay">当前</small></span>
          <span v-if="pending.has(name)">测试中…</span>
          <span v-else-if="typeof result === 'number'" class="timing">
            <small v-if="nodeStats.successes > 1 && result === nodeStats.min">最低</small>
            <b>{{ result }} ms</b>
          </span>
          <span v-else-if="result" class="danger">{{ result }}</span>
          <span v-else>待测</span>
          <button type="button" class="link" :aria-label="revealNames ? '测速 ' + name : '测速节点 ' + number" :disabled="!!job" @click="run('node', name)">测速</button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.controller { container-type: inline-size; font-size: 13px; gap: 13px; overflow-wrap: anywhere }
.privacy-line { display: flex; gap: 8px; line-height: 1.6; color: var(--teal) }
.privacy-line svg { width: 17px }
.names { min-height: 28px }
.access, .hops { display: grid; gap: 12px }
.access { grid-template-columns: 1.25fr 1fr auto; align-items: end }
.access label, .hops div { min-width: 0 }
.exit-choice { min-width: 0 }
.exit-choice small { font-size: 12px; font-weight: 400 }
summary, .hops small, .timing { display: flex; align-items: center; gap: 6px }
summary { cursor: pointer; color: var(--muted); width: fit-content }
summary::-webkit-details-marker { display: none }
summary svg, .hops small svg { width: 15px; height: 15px }
details[open] summary svg { transform: rotate(180deg) }
details p { margin-top: 6px }
code { color: var(--ink); user-select: all }
.path { padding: 14px; background: var(--soft); border-radius: 12px }
.path p { margin-bottom: 12px; color: var(--secondary) }
.hops { grid-template-columns: 1fr auto 1fr; padding-bottom: 12px; border-bottom: 1px solid var(--line); margin-bottom: 12px }
.hops > svg { align-self: center; color: var(--muted) }
.hops small svg { color: var(--accent) }
.hops small { font-size: 12px; margin-bottom: 5px }
.hops b, .measurement b { font-size: 15px }
.measurement { flex: 1 1 120px; color: var(--muted) }
.success, li small, .delay small, .relay-ms { color: var(--teal) }
.relay-ms { display: inline-block; margin-left: 8px; white-space: nowrap; font-weight: 650 }
.comparison table { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums }
.comparison tr { border-bottom: 1px solid var(--border) }
.comparison th, .comparison td { padding: 10px 0 }
.comparison th { width: 36%; padding-right: 10px; text-align: left; font-weight: 550 }
.comparison td { text-align: right }
.delay { display: flex; align-items: center; gap: 10px }
.delay b { min-width: 65px; font-size: 14px; white-space: nowrap }
.bar { flex: 1; height: 6px; border-radius: 4px; overflow: hidden; background: var(--soft) }
.bar i { display: block; background: var(--teal); height: 100%; border-radius: inherit; min-width: 2px }
.nodes { padding: 0; margin: 0; overflow-y: auto; max-height: 240px; border-top: 1px solid var(--border) }
li { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 10px; align-items: center; border-bottom: 1px solid var(--border); padding: 5px 0; color: var(--muted) }
li > :first-child { color: var(--ink) }
li small, .delay small { background: var(--mint); font-size: 11px; padding: 2px 6px; border-radius: 6px; white-space: nowrap }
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
