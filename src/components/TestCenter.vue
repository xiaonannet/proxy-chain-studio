<script setup lang="ts">
import { computed, ref } from 'vue'
import { Activity, ArrowRight, Check, ChevronRight, CircleAlert, CircleCheck, Globe2, ListChecks,
  Route, ShieldAlert, ShieldCheck } from 'lucide-vue-next'
import { resolveRoute } from '../engine/inputs'
import { egressHost, secondaryEgressHost } from '../engine/egress'
import { active, client, clients, exits, generate, modes, original, panel, plan, rocket } from '../studio'
import { exportStep, missingStep, relayMissing, selectedRelays, sourceInfo, stepErrors, steps } from '../progress'
import Modal from './Modal.vue'
import ControllerTest from './ControllerTest.vue'
import EgressTest from './EgressTest.vue'

const props = defineProps<{ busy: boolean }>()
const emit = defineEmits<{ jump: [index: number] }>()
const tabs = [
  { title: '配置自检', icon: ListChecks }, { title: '分流模拟', icon: Route },
  { title: '节点与整链', icon: Activity }, { title: '出口 IP', icon: Globe2 },
]
const tab = ref(0)
const target = ref('api.anthropic.com')
const transport = ref<'TCP' | 'UDP'>('TCP')
const localCheck = computed(() => {
  if (props.busy) return '请先处理当前正在导入的文件或落地链接。'
  if (missingStep.value >= 0) return '请先完善「' + steps[missingStep.value].label + '」。'
  try {
    const generated = generate()
    if (generated.warning) return generated.warning
    return ''
  } catch (error) { return (error as Error).message }
})
const details = computed(() => {
  const { nodes, providers } = selectedRelays.value
  const relay = client.value === 'verge' && !original.value && !nodes.length && !providers.length
    ? '待客户端读取当前订阅' : nodes.length + ' 个中转节点 · ' + providers.length + ' 个提供器'
  return [
    clients[client.value].label + ' · ' + (original.value ? sourceInfo.value.ruleCount + ' 条原规则' : rocket.value ? '新建配置' : '使用当前订阅'),
    relayMissing.value ? '没有合格中转，保护域名将阻断' : relay,
    exits.value.length + ' 个固定落地' + (rocket.value ? ' · 在设备上绑定' : ' · 互不回退'),
    '受保护域名只允许指定出口，UDP 拒绝',
  ]
})

const simulated = computed(() => {
  if (!target.value.trim()) return { paths: [], note: '输入网址、域名或 IP 地址。' }
  try {
    const action = resolveRoute(target.value, plan.value)
    if (action === 'direct') return { paths: ['内网规则', 'DIRECT 直连'], note: '命中当前方案的内网域名或网段。' }
    if (action === 'original') return {
      paths: ['其他流量', rocket.value && !original.value ? '默认代理' : '原订阅规则'],
      note: '当前方案未接管此目标，具体去向由客户端的后续规则决定。',
    }
    if (transport.value === 'UDP' || relayMissing.value) return {
      paths: ['保护域名', 'REJECT 阻断'],
      note: transport.value === 'UDP' ? '已拒绝受保护域名的 UDP 流量。' : '没有合格的中转节点。',
    }
    const problem = stepErrors.value.find(Boolean)
    return {
      paths: ['保护域名', modes[plan.value.relayMode], '落地 ' + action + (problem ? ' · 待完善' : '')],
      note: problem || (rocket.value ? '这是规则目标。手机上需确认该落地的「代理通过」为 PCS-Relay，并已选用这个落地。' : '落地连接失败时请求会被阻断。'),
    }
  } catch (error) { return { paths: [], note: (error as Error).message } }
})

function edit(index: number) {
  panel.value = undefined
  emit('jump', index)
}
function prepare() {
  active.value.testEgress = true
  edit(exportStep)
}
</script>

<template>
  <Modal title="测试中心" wide>
    <div class="mode-tabs" role="group" aria-label="测试类型">
      <button v-for="(item,i) in tabs" :key="item.title" :aria-pressed="tab === i" @click="tab = i">
        <component :is="item.icon"/>{{ item.title }}
      </button>
    </div>
    <div v-if="tab < 2" class="local-only">
      <ShieldCheck/>
      <span>自检和模拟仅在浏览器内完成，订阅、节点凭据和测试目标都留在本机。</span>
    </div>
    <template v-if="tab === 0">
      <div class="verdict" :class="{ problem: localCheck }" role="status">
        <ShieldAlert v-if="localCheck"/><CircleCheck v-else/>
        <div><b>{{ localCheck || '本地配置检查通过，可以生成文件。' }}</b>
          <p>检查当前输入和配置生成结果。导入后可继续测试连接与出口。</p>
        </div>
      </div>
      <div class="checks">
        <button v-for="(detail,i) in details" :key="i" :disabled="busy" @click="edit(i)">
          <CircleAlert v-if="stepErrors[i] || (i === 1 && relayMissing)" class="problem"/><Check v-else/>
          <span><b>{{ steps[i].label }}</b><small>{{ stepErrors[i] || detail }}</small></span><ChevronRight/>
        </button>
      </div>
      <div class="line wrap">
        <button class="btn" @click="tab = 1">模拟分流 <ArrowRight/></button>
        <button class="btn primary" @click="tab = 2"><Activity/>测节点与整链延迟</button>
      </div>
    </template>
    <template v-else-if="tab === 1">
      <label>测试目标<input v-model="target" placeholder="域名、网址或 IP 地址" autocapitalize="off" autocomplete="off" spellcheck="false"></label>
      <div class="chips"><button v-for="s in ['api.openai.com','api.anthropic.com','gemini.google.com','www.google.com','www.youtube.com','192.168.1.1','example.org',egressHost,...(exits.length > 1 ? [secondaryEgressHost] : [])]" :key="s" @click="target = s">{{ s }}</button></div>
      <div class="mode-tabs"><button v-for="s in (['TCP', 'UDP'] as const)" :key="s" :aria-pressed="transport===s" @click="transport = s">{{ s }}</button></div>
      <div class="note">
        <div class="path" aria-live="polite"><b>{{ transport }}</b><template v-for="(part,i) in simulated.paths" :key="i"><ArrowRight/><b>{{ part }}</b></template></div>
        <p>{{ simulated.note }}</p>
      </div>
      <small>只模拟本方案添加的规则。域名识别、连接状态和上游解析以客户端为准。</small>
    </template>
    <template v-else-if="tab === 2">
      <p v-if="rocket" class="note">小火箭请使用 App 内的连通性测试，并在「出口 IP」中核对当前地址。下方测速适用于本机已运行的 Mihomo 内核。</p>
      <ControllerTest/>
    </template>
    <EgressTest v-else-if="!busy" @prepare="prepare"/>
    <p v-else class="warning">请先完成或取消当前的导入操作。</p>
  </Modal>
</template>

<style scoped>
.mode-tabs button { gap: 6px; padding-block: 10px }
.mode-tabs svg, .path svg { width: 16px }
.local-only { display: flex; gap: 8px; font-size: 13px; line-height: 1.6; color: var(--teal) }
.local-only svg { width: 17px }
.verdict { display: flex; align-items: flex-start; gap: 10px; color: var(--teal); background: var(--mint); padding: 14px; border-radius: 12px }
.verdict p, .note p { font-size: 13px; margin-top: 4px; color: var(--secondary) }
.verdict.problem { background: var(--peach) }
.checks button { width: 100%; gap: 14px; padding: 12px 9px; border-bottom: 1px solid var(--border); text-align: left }
.checks button:hover { background: var(--soft) }
.checks span { flex: 1; overflow-wrap: anywhere }
.checks small { display: block; margin-top: 2px }
.checks svg { width: 18px; color: var(--teal) }
.checks svg:last-child { color: var(--muted) }
.verdict.problem, .checks .problem { color: var(--action) }
.path { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--action) }
@media (max-width: 575px) {
  .mode-tabs svg { display: none }
  .mode-tabs button { font-size: 12px; padding: 9px 1px }
}
</style>
