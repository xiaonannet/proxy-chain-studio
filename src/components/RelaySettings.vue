<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, Check, ChevronDown, ListOrdered, MousePointerClick, Search, Zap } from 'lucide-vue-next'
import { active, candidates, fields, modes, plan, rocket, lines, original } from '../studio'
import { selectedRelays } from '../progress'

defineEmits<{ source: [] }>()
const strategies = {
  auto: { icon: Zap, hint: '定时测速，优先使用低延迟节点。' },
  manual: { icon: MousePointerClick, hint: '指定首选节点，稍后也能在客户端中切换。' },
  fallback: { icon: ListOrdered, hint: '按候选顺序选择可用中转，故障时自动切换。' },
}
const search = ref('')
const count = computed(() => plan.value.relayNames.length + plan.value.providerNames.length)
const nodeItems = computed(() => [
  ...candidates.value.nodes.map(name => ({ name, key: 'relayNames' as const })),
  ...candidates.value.providers.map(name => ({ name, key: 'providerNames' as const })),
].filter(({ name }) => name.toLowerCase().includes(search.value.toLowerCase())))
const showNames = ref(rocket.value || !!count.value)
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
    <div v-if="original.trim() && (candidates.nodes.length || candidates.providers.length)" class="pool">
      <label class="search"><Search/><input v-model.trim="search" type="search" placeholder="搜索节点或地区" aria-label="搜索节点"></label>
      <div class="checklist">
        <label v-for="{ name, key } of nodeItems.slice(0, 100)" :key="key + name">
          <input type="checkbox" :checked="plan[key].includes(name)" @change="toggle(name, key)">
          {{ name }}<small>{{ key === 'providerNames' ? '提供器' : '节点' }}</small>
        </label>
        <p v-if="!nodeItems.length" class="hint">没有匹配项，请换个关键词。</p>
        <p v-else-if="nodeItems.length > 100" class="hint">共 {{ nodeItems.length }} 项，显示前 100 项，可搜索更多节点。</p>
      </div>
    </div>
    <div v-else-if="!rocket && !original" class="policy">
      <Check/><div><b>自动读取当前订阅</b><p>脚本会过滤流量提示和不可用的中转类型。要从列表勾选节点，可以在上一步导入订阅 YAML。</p></div>
    </div>
    <div class="line">
      <b class="scope">{{ count ? '已指定 ' + count + ' 项' : rocket ? '待填写中转节点' : '使用全部合格节点' }}</b>
      <button v-if="count" class="link" @click="clear">{{ rocket ? '清空' : '恢复全部' }}</button>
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
.checklist { padding: 0 15px }
.checklist p { padding: 15px 0 }
.search { display: flex; position: relative }
.search svg { position: absolute; left: 14px; top: 10px; width: 17px; color: var(--muted) }
.search input { padding-left: 41px; border: 0; border-bottom: 1px solid var(--line); border-radius: 0 }
.search input:focus { box-shadow: inset 0 0 0 2px var(--accent) }
.policy { display: flex; padding: 17px; gap: 10px; border-radius: 11px; background: var(--mint) }
.policy svg, .scope { color: var(--teal) }
.policy p { margin-top: 4px; font-size: 13px; color: var(--secondary) }
.expand { padding: 10px 13px; justify-content: space-between; background: var(--soft) }
.expand[aria-expanded=true] svg { transform: rotate(180deg) }
@media (max-width: 560px) {
  .mode-tabs button { font-size: 13px }
  .mode-tabs svg { display: none }
  .pair { grid-template-columns: 1fr }
}
</style>
