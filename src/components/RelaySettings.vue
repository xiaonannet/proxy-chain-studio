<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, Check, ChevronDown, ListOrdered, MousePointerClick, Search, Zap } from 'lucide-vue-next'
import { active, candidates, fields, modes, plan, rocket, lines, original } from '../studio'
import { isSubscriptionNotice } from '../engine/mihomo'
import { selectedRelays } from '../progress'

defineEmits<{ source: [] }>()
const strategies = {
  auto: { icon: Zap, hint: '定时测速，优先使用低延迟节点。' },
  manual: { icon: MousePointerClick, hint: '指定首选节点，稍后也能在客户端中切换。' },
  fallback: { icon: ListOrdered, hint: '按候选顺序选择可用中转，故障时自动切换。' },
}
const search = ref('')
const showNotices = ref(false)
const noticeCount = computed(() => candidates.value.nodes.filter(isSubscriptionNotice).length)
const count = computed(() => plan.value.relayNames.length + plan.value.providerNames.length)
const selected = computed(() => [
  ...plan.value.relayNames.map(name => ({ name, key: 'relayNames' as const, found: candidates.value.nodes.includes(name) })),
  ...plan.value.providerNames.map(name => ({ name, key: 'providerNames' as const, found: candidates.value.providers.includes(name) })),
])
const compareList = computed(() => rocket.value ? active.value.rocketCandidates.length > 0 : !!original.value.trim())
const showStale = computed(() => compareList.value && selected.value.some(item => !item.found))
const nodeItems = computed(() => [
  ...candidates.value.nodes.map(name => ({ name, key: 'relayNames' as const })),
  ...candidates.value.providers.map(name => ({ name, key: 'providerNames' as const })),
].filter(({ name, key }) => (key !== 'relayNames' || showNotices.value || plan.value.relayNames.includes(name) || !isSubscriptionNotice(name)) && name.toLowerCase().includes(search.value.toLowerCase())))
const showNames = ref(!original.value && !!count.value)
const custom = ref(fields.value.relayNames.join('\n'))
const providers = ref(fields.value.providerNames.join('\n'))
function changeNames() {
  fields.value.relayNames = lines(custom.value)
  fields.value.providerNames = lines(providers.value)
  if (!fields.value.relayNames.includes(fields.value.manualNode)) fields.value.manualNode = ''
}
watch([custom, providers], changeNames)
function toggle(name: string, key: 'relayNames' | 'providerNames') {
  const set = new Set(plan.value[key])
  if (set.has(name)) set.delete(name)
  else set.add(name)
  const text = [...set].join('\n')
  if (rocket.value) active.value.manualNames = text
  else {
    if (key === 'relayNames') custom.value = text
    else providers.value = text
  }
}
function clear() {
  if (rocket.value) active.value.manualNames = ''
  else {
    custom.value = providers.value = ''
  }
}
</script>
<template>
  <div class="stack">
    <div class="mode-tabs" aria-label="中转策略">
      <button v-for="(title, mode) in modes" :key="mode" :aria-pressed="fields.relayMode === mode"
        @click="fields.relayMode = mode"><component :is="strategies[mode].icon"/>{{ title }}</button>
    </div>
    <p class="hint">{{ strategies[fields.relayMode].hint }} 切换中转时，落地节点保持固定。</p>
    <div class="line wrap">
      <h3>中转范围</h3>
      <button class="link" @click="$emit('source')"><ArrowLeft/>{{ original ? '更换配置' : '导入原配置' }}</button>
    </div>
    <div v-if="showStale" class="warning" role="status">{{ rocket ? '订阅中找不到部分已填备注，请核对小火箭首页。' : '部分已选节点在新订阅中找不到。请核对下方标记或重新选择。' }}</div>
    <div v-if="candidates.nodes.length || candidates.providers.length" class="pool">
      <label class="search"><Search/><input v-model.trim="search" type="search" placeholder="搜索节点或地区" aria-label="搜索节点"></label>
      <div v-if="noticeCount" class="line wrap notice-toggle">
        <small>发现 {{ noticeCount }} 个疑似订阅提示，可按需选择。</small>
        <button class="link" @click="showNotices = !showNotices">{{ showNotices ? '隐藏疑似提示' : '显示疑似提示' }}</button>
      </div>
      <div class="checklist">
        <label v-for="{ name, key } of nodeItems.slice(0, 100)" :key="key + name">
          <input type="checkbox" :checked="plan[key].includes(name)" @change="toggle(name, key)">
          {{ name }}<small>{{ key === 'providerNames' ? '提供器' : isSubscriptionNotice(name) ? '疑似提示' : '节点' }}</small>
        </label>
        <p v-if="!nodeItems.length" class="hint">没有匹配项，请换个关键词。</p>
        <p v-else-if="nodeItems.length > 100" class="hint">共 {{ nodeItems.length }} 项，显示前 100 项，可搜索更多节点。</p>
      </div>
    </div>
    <div v-else-if="!rocket && !original" class="policy">
      <Check/><div><b>自动读取当前订阅</b><p>自动选择时会跳过疑似订阅提示及不可用的中转类型。要从列表勾选节点，可返回上一步拉取订阅或导入文件。</p></div>
    </div>
    <div class="line">
      <b class="scope">{{ count ? '已指定 ' + count + ' 项' : rocket ? '请勾选节点或填写备注' : '默认使用全部合格节点' }}</b>
      <button v-if="count" class="link" @click="clear">{{ rocket ? '清空' : '恢复全部' }}</button>
    </div>
    <div v-if="count && !rocket" class="chips chosen">
      <button v-for="item of selected" :key="item.key + item.name" :class="{ missing: compareList && !item.found }"
        :title="'移除 ' + item.name" @click="toggle(item.name, item.key)">{{ item.name }}{{ compareList && !item.found ? ' · 未找到' : '' }} ×</button>
    </div>
    <label v-if="rocket">小火箭首页的中转节点备注
      <textarea v-model="active.manualNames" placeholder="每行一个，与小火箭首页完全一致" rows="4"></textarea>
      <small>手动选择时，首行是默认中转。</small>
    </label>
    <template v-else>
      <button class="plain expand" :aria-expanded="showNames" @click="showNames = !showNames">按名称指定中转范围<ChevronDown/></button>
      <div class="pair" v-if="showNames">
        <label>节点名称<textarea v-model="custom" placeholder="每行一个，按订阅名称填写"></textarea></label>
        <label>提供器名称<textarea v-model="providers" placeholder="每行一个，可选"></textarea></label>
      </div>
      <label v-if="fields.relayMode === 'manual'">手动首选节点
        <select v-if="selectedRelays.nodes.length" v-model="fields.manualNode">
          <option value="">第一个可用节点</option>
          <option v-for="n in selectedRelays.nodes" :value="n" :key="n">{{ n }}</option>
        </select>
        <input v-else v-model.trim="fields.manualNode" placeholder="可选，导入后也可在客户端切换">
      </label>
    </template>
  </div>
</template>

<style scoped>
.mode-tabs button { padding: 12px 6px; font-size: 14px }
.mode-tabs svg { width: 17px }
.hint { margin-top: -6px }
.pool { border: 1px solid var(--line); border-radius: 12px; overflow: hidden }
.notice-toggle { padding: 8px 15px }
.checklist { padding: 0 15px }
.checklist p { padding: 15px 0 }
.search { display: flex; position: relative }
.search svg { position: absolute; left: 14px; top: 10px; width: 17px; color: var(--muted) }
.search input { padding-left: 41px; border: 0; border-bottom: 1px solid var(--line); border-radius: 0 }
.search input:focus { box-shadow: inset 0 0 0 2px var(--accent) }
.policy { display: flex; padding: 17px; gap: 10px; border-radius: 11px; background: var(--mint) }
.policy svg, .scope { color: var(--teal) }
.chosen { max-height: 125px; overflow: auto; padding: 3px }
.chosen button { overflow-wrap: anywhere; max-width: 100%; text-align: left; background: var(--mint); color: var(--teal) }
.chosen button.missing { color: var(--action); background: var(--peach) }
.policy p { margin-top: 4px; font-size: 13px; color: var(--secondary) }
.expand { padding: 10px 13px; justify-content: space-between; background: var(--soft) }
.expand[aria-expanded=true] svg { transform: rotate(180deg) }
@media (max-width: 560px) {
  .mode-tabs button { font-size: 13px }
  .mode-tabs svg { display: none }
  .pair { grid-template-columns: 1fr }
}
</style>
