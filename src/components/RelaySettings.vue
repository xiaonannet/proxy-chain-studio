<script setup lang="ts">
import { computed, ref } from 'vue'
import { active, candidates, client, fields, modes, panel, plan, rocket, lines } from '../studio'
const search = ref('')
const nodeItems = computed(() => {
  try {
    return [
      ...candidates.value.nodes.map(name => ({ name, key: 'relayNames' as const })),
      ...candidates.value.providers.map(name => ({ name, key: 'providerNames' as const })),
    ].filter(({ name }) => name.toLowerCase().includes(search.value.toLowerCase()))
  } catch { return [] }
})
function toggle(name: string, key: 'relayNames' | 'providerNames') {
  const set = new Set(plan.value[key])
  if (set.has(name)) set.delete(name)
  else set.add(name)
  if (rocket.value) active.value.manualNames = [...set].join('\n')
  else {
    fields.value[key] = [...set]
    if (!fields.value.relayNames.includes(fields.value.manualNode)) fields.value.manualNode = ''
  }
}
function clear() {
  if (rocket.value) active.value.manualNames = ''
  else {
    fields.value.relayNames = []
    fields.value.providerNames = []
    fields.value.manualNode = ''
  }
}
function changeNames(value: string) {
  const names = lines(value)
  fields.value.relayNames = names
  if (!names.includes(fields.value.manualNode)) fields.value.manualNode = ''
}
</script>
<template>
  <div class="mode-tabs">
    <button v-for="(title, mode) in modes" :key="mode" :aria-pressed="fields.relayMode === mode"
      @click="fields.relayMode = mode">{{ title }}</button>
  </div>
  <p v-if="rocket" class="note">填写小火箭首页的中转节点备注，首行作为手动首选。留空会阻断受保护流量。</p>
  <p v-else class="note">默认使用{{ client === 'verge' ? '客户端当前订阅' : '导入的 YAML' }}中的合格节点和提供器。指定名称后仅使用所选项，全部失效时阻断受保护流量。</p>
  <div class="line">
    <b>中转范围</b>
    <button class="link" @click="panel = 'source'">导入原配置</button>
  </div>
  <template v-if="rocket ? active.conf : active.yaml">
    <input v-model.trim="search" type="search" placeholder="按名称搜索节点或地区" aria-label="搜索节点">
    <div class="checklist">
      <label v-for="{ name, key } of nodeItems" :key="key + name">
        <input type="checkbox" :checked="plan[key].includes(name)" @change="toggle(name, key)">
        {{ name }}<small>{{ key === 'providerNames' ? '提供器' : '节点' }}</small>
      </label>
      <p v-if="!nodeItems.length" class="hint">没有匹配的中转节点。</p>
    </div>
  </template>
  <div class="line">
    <span>{{ plan.relayNames.length + plan.providerNames.length ? '已指定 ' + (plan.relayNames.length + plan.providerNames.length) + ' 项' : rocket ? '未指定中转' : '所有合格节点' }}</span>
    <button class="link" @click="clear">{{ rocket ? '清空' : '恢复全部' }}</button>
  </div>
  <label v-if="rocket">首页中转节点备注<textarea v-model="active.manualNames" placeholder="每行一个，与首页完全一致"></textarea></label>
  <template v-else>
    <label>指定节点名称<textarea :value="fields.relayNames.join('\n')" placeholder="每行一个，留空自动读取" @change="changeNames(($event.target as HTMLTextAreaElement).value)"></textarea></label>
    <label>指定提供器名称<textarea :value="fields.providerNames.join('\n')" placeholder="可选，每行一个" @change="fields.providerNames = lines(($event.target as HTMLTextAreaElement).value)"></textarea></label>
    <label v-if="fields.relayMode === 'manual'">手动首选节点
      <select v-if="fields.relayNames.length" v-model="fields.manualNode">
        <option value="">第一个可用节点</option>
        <option v-for="n in fields.relayNames" :value="n" :key="n">{{ n }}</option>
      </select>
      <input v-else v-model.trim="fields.manualNode" placeholder="可选，导入后也可在客户端切换">
    </label>
  </template>
</template>
