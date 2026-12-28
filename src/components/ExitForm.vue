<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Plus, Trash2 } from 'lucide-vue-next'
import { active, addExit, exitIds, exitLabel, exits, removeExit } from '../studio'
import { exitNode } from '../engine/inputs'
import ExitEditor from './ExitEditor.vue'

const emit = defineEmits<{ busy: [value: boolean] }>()
const selectedId = ref(exitIds.value[0])
const index = computed(() => Math.max(0, exitIds.value.indexOf(selectedId.value)))
const editing = ref(false)
const removing = ref(false)
const linked = computed(() => active.value.selected.filter(name =>
  (active.value.serviceTargets[name] ?? exitIds.value[0]) === exitIds.value[index.value]))
const hasDomains = computed(() => active.value.additional[index.value - 1]?.domains.trim())
const complete = computed(() => exits.value.map(node => {
  try {
    exitNode(node, active.value.client)
    return true
  } catch { return false }
}))

function select(id: string) {
  selectedId.value = id
  removing.value = false
}
function append() {
  addExit()
  select(exitIds.value[exitIds.value.length - 1])
}
function remove() {
  if (!removing.value) {
    removing.value = true
    return
  }
  const previous = exitIds.value[index.value - 1]
  if (removeExit(selectedId.value)) select(previous)
}
function setBusy(value: boolean) {
  editing.value = value
  emit('busy', value)
}
</script>

<template>
  <div class="stack">
    <div class="line wrap">
      <b>固定落地 · {{ exits.length }} 个</b>
      <button class="link" :disabled="editing" @click="append"><Plus/>添加落地</button>
    </div>
    <div class="exit-tabs" role="group" aria-label="选择要编辑的落地">
      <button v-for="(id, i) in exitIds" :key="id" :aria-pressed="index === i" :disabled="editing && index !== i"
        @click="select(id)"><Check v-if="complete[i]"/>{{ exitLabel(i + 1) }}</button>
    </div>
    <ExitEditor :key="exitIds[index]" :index="index" @busy="setBusy"/>
    <div class="bindings">
      <p v-if="exits.length === 1" class="hint">需要让不同服务使用不同出口？添加落地后，在下一步按服务分配。</p>
      <template v-else>
        <p class="hint">{{ exitLabel(index + 1) }} · {{ linked.length ? linked.join('、') : '尚未绑定预设服务' }}{{ hasDomains ? ' · 已填自定义域名' : '' }}</p>
        <p v-if="index && (linked.length || hasDomains)" class="hint">移除前，先在分流规则中调整绑定的服务与域名。</p>
        <div v-else-if="index" class="line wrap">
          <button class="link danger" :disabled="editing" @click="remove"><Trash2/>{{ removing ? '确认移除该落地' : '移除此落地' }}</button>
          <button v-if="removing" class="link" @click="removing = false">取消</button>
        </div>
      </template>
    </div>
  </div>
</template>
<style scoped>
.exit-tabs { display: flex; flex-wrap: wrap; gap: 8px }
.exit-tabs button { max-width: 100%; min-width: 0; padding: 7px 12px; border: 1px solid var(--line); border-radius: 8px; font-size: 13px; overflow-wrap: anywhere; color: var(--secondary) }
.exit-tabs button[aria-pressed=true] { color: var(--action); background: var(--peach); border-color: var(--accent); font-weight: 600 }
.exit-tabs svg { color: var(--teal); width: 15px; height: 15px }
.bindings { display: grid; gap: 6px; padding-top: 13px; border-top: 1px solid var(--border) }
</style>
