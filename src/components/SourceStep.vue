<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Cat, Check, CircleAlert, ClipboardPaste, FileCheck2, FileUp, Link2, Pencil, RefreshCw, Rocket,
  ServerCog, UploadCloud } from 'lucide-vue-next'
import { sourceInfo as summary } from '../progress'
import { active, client, clients, original, rocket, sourceKey } from '../studio'
import { applyImport, removeImport } from '../importSource'
import { decodeSubscription } from '../engine/subscription'
import SubscriptionInput from './SubscriptionInput.vue'

const emit = defineEmits<{ busy: [value: boolean] }>()
const icons = { verge: Cat, mihomo: ServerCog, shadowrocket: Rocket }
const shortNames = { verge: 'Clash Verge', mihomo: 'Mihomo', shadowrocket: '小火箭' }
const methods = [
  { id: 'url', title: '订阅链接', icon: Link2 },
  { id: 'file', title: '本地文件', icon: FileUp },
  { id: 'text', title: '粘贴文本', icon: ClipboardPaste },
] as const
type Method = typeof methods[number]['id']
const method = ref<Method>('url')
const online = ref<InstanceType<typeof SubscriptionInput>>()
const picker = ref<HTMLInputElement>()
const draft = ref('')
const dragging = ref(false)
const reading = ref(false)
const onlineBusy = ref(false)
const readError = ref('')
const hasSource = computed(() => !!original.value.trim())
const names = computed(() => rocket.value ? active.value.rocketCandidates : [])
const currentSource = computed(() => active.value.sources[sourceKey.value])
const imported = computed(() => {
  const result = []
  const info = currentSource.value
  if (hasSource.value) {
    const stats = [summary.value.nodeCount + ' 个节点']
    if (summary.value.providerCount) stats.push(summary.value.providerCount + ' 个提供器')
    if (!info?.fromList) stats.push(summary.value.ruleCount + ' 条规则')
    result.push({ key: sourceKey.value, info, title: info?.fromList ? '节点订阅' : '配置', stats, error: summary.value.error } as const)
  }
  if (names.value.length) {
    result.push({ key: 'names' as const, info: active.value.sources.names, title: '节点订阅', stats: [names.value.length + ' 个候选备注'], error: '' })
  }
  return result
})
const accepted = computed(() => rocket.value ? '.conf,.txt,.yaml,.yml' : '.yaml,.yml,.txt')
const dirty = computed(() => !!draft.value.trim() && draft.value !== original.value)
let request = 0

const busy = computed(() => reading.value || onlineBusy.value || !!readError.value || dirty.value)
watch(busy, value => emit('busy', value), { flush: 'sync' })
function choose(value: Method) {
  request++
  method.value = value
  dragging.value = reading.value = onlineBusy.value = false
  draft.value = readError.value = ''
}
watch([active, client], () => choose('url'), { flush: 'sync' })
onBeforeUnmount(() => { request++; emit('busy', false) })

function applyText(text: string, name = '') {
  try {
    applyImport(decodeSubscription(text), '', name)
    draft.value = readError.value = ''
    if (method.value === 'text') choose('url')
  } catch (err) {
    readError.value = (err as Error).message
  }
}
function discard(key: 'yaml' | 'conf' | 'names') {
  removeImport(key)
  choose(method.value)
}
async function readFiles(files?: FileList | null) {
  dragging.value = false
  if (!files?.length || reading.value) return
  const file = files[0]
  const multiple = files.length > 1
  if (picker.value) picker.value.value = ''
  const ticket = ++request
  reading.value = true
  readError.value = ''
  try {
    if (multiple) readError.value = '一次只能导入一个配置文件。'
    else if (file.size > 4 * 1024 * 1024) readError.value = '请选择 4 MB 以内的文件。'
    else {
      const text = await file.text()
      if (ticket === request) applyText(text, file.name)
    }
  } catch {
    if (ticket === request) readError.value = '无法读取文件，请重新选择或粘贴配置文本。'
  } finally {
    if (ticket === request) reading.value = false
  }
}
function time(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false })
}
</script>

<template>
  <div class="source-step">
    <div class="client-options" role="group" aria-label="目标客户端">
      <button v-for="(item, key) in clients" :key="key" type="button" class="client-option"
        :aria-label="item.label + ' · ' + item.format" :aria-pressed="client === key" @click="active.client = key">
        <span class="client-symbol" :class="key"><component :is="icons[key]"/></span>
        <span class="client-copy">
          <b class="full-name">{{ item.label }}</b><b class="short-name">{{ shortNames[key] }}</b>
          <small><span class="full-name">{{ item.format }} · </span>.{{ item.extension }}</small>
        </span>
        <span class="choice"><Check v-if="client === key"/></span>
      </button>
    </div>

    <div class="source-heading">
      <h3>导入订阅 <small>{{ client === 'mihomo' ? '必填' : '可选' }}</small></h3>
      <button v-if="hasSource && method !== 'text'" type="button" class="link" :disabled="reading || onlineBusy"
        @click="choose('text'); draft = original"><Pencil/>查看原文（含凭据）</button>
    </div>
    <div class="mode-tabs" role="group" aria-label="导入来源">
      <button v-for="entry in methods" :key="entry.id" :aria-pressed="method === entry.id"
        @click="method !== entry.id && choose(entry.id)"><component :is="entry.icon"/>{{ entry.title }}</button>
    </div>
    <SubscriptionInput v-if="method === 'url'" ref="online" @busy="onlineBusy = $event" @file="choose('file')"/>
    <template v-else-if="method === 'file'">
      <input ref="picker" type="file" hidden :accept="accepted" @change="readFiles(picker?.files)">
      <button type="button" class="drop-zone" :class="{ dragging }" :disabled="reading" @click="picker?.click()"
        @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="readFiles($event.dataTransfer?.files)">
        <UploadCloud/>
        <b v-if="reading">正在读取文件…</b>
        <b v-else-if="dragging">松开以导入配置</b>
        <b v-else>拖放文件到这里，或<span>选择文件</span></b>
        <small>{{ rocket ? '.conf · ' : '' }}.yaml / .yml · .txt · 最大 4 MB</small>
      </button>
    </template>
    <template v-else>
      <textarea v-model="draft" class="code" rows="5" aria-label="原始配置文本" autocomplete="off"
        autocapitalize="off" spellcheck="false" :placeholder="rocket ? '粘贴小火箭 .conf 配置或订阅节点列表' : '粘贴 Clash YAML、节点列表或 Base64 订阅文本'"
        @input="readError = ''"></textarea>
      <div class="line text-actions">
        <button v-if="hasSource" type="button" class="link" @click="draft = original; readError = ''">查看当前配置</button>
        <button class="btn" :disabled="!draft.trim() || !dirty" @click="applyText(draft)">解析并应用</button>
      </div>
    </template>
    <div v-if="readError" role="alert" class="read-error">
      <span>{{ readError }}<small v-if="imported.length" class="retained">本次导入未生效，已保留上次成功导入的数据。</small></span>
      <button type="button" class="link" @click="choose(method)">{{ imported.length ? '继续使用原数据' : '取消导入' }}</button>
    </div>
    <div v-for="item in imported" :key="item.key" class="source-summary" :class="{ invalid: item.error }" aria-live="polite">
      <CircleAlert v-if="item.error"/><FileCheck2 v-else/>
      <div class="file-details">
        <b>{{ item.info?.fileName || (item.info?.url ? item.title + '已拉取' : item.title + '已解析') }}
          <small v-if="item.info?.url"> · {{ time(item.info.importedAt) }}</small>
        </b>
        <small v-if="item.error">{{ item.error }}</small>
        <small v-else>{{ item.stats.join(' · ') }}
          <template v-if="item.info?.notices"> · 已过滤 {{ item.info.notices }} 条订阅提示</template>
          <template v-if="item.info?.skipped"> · 跳过 {{ item.info.skipped }} 项</template>
        </small>
      </div>
      <div v-if="!busy" class="file-actions">
        <template v-if="item.info?.url && method === 'url'">
          <button type="button" @click="online?.pull(item.info.url)"><RefreshCw/>刷新订阅</button>
          <button type="button" @click="online?.edit()">更换链接</button>
        </template>
        <button type="button" @click="discard(item.key)">{{ item.key === 'names' ? '移除列表' : '移除配置' }}</button>
      </div>
    </div>
    <p class="tip hint" v-if="hasSource && summary.providerCount && !summary.nodeCount">订阅提供器中的节点由客户端加载。下一步可直接选择提供器。</p>
    <p class="hint tip" v-else-if="client === 'verge'">{{ hasSource ? '下一步可勾选中转节点。请在 Clash Verge 中启用同一订阅。' : '已在 Clash Verge 添加订阅？直接下一步，脚本会读取当前订阅。' }}</p>
    <p class="hint tip" v-else-if="client === 'mihomo'">{{ currentSource?.fromList ? '当前订阅只有节点，其他流量使用「订阅节点」分组。' : '支持 Clash / Mihomo YAML 和常见节点列表。订阅更新后，请重新拉取并导出。' }}</p>
    <p class="hint tip" v-else>导入 .conf 可保留原规则。节点订阅只提取备注，仍需在小火箭首页添加同一订阅。</p>
  </div>
</template>

<style scoped>
.source-step { container-type: inline-size }
.client-options { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px }
.client-option {
  position: relative; align-items: flex-start; text-align: left; flex-direction: column;
  border: 1px solid var(--line); border-radius: 13px; padding: 17px 16px; gap: 12px;
}
.client-option:hover { border-color: var(--accent) }
.client-option[aria-pressed=true] {
  background: color-mix(in srgb, var(--peach) 62%, var(--surface));
  border-color: var(--accent); box-shadow: inset 0 0 0 .5px var(--accent);
}
.client-symbol, .choice { display: grid; place-items: center; flex-shrink: 0 }
.client-symbol { width: 42px; height: 42px; border-radius: 12px }
.client-symbol svg { width: 24px; height: 24px }
.verge { color: #416dcf; background: #e3ecff }
.mihomo { color: #078873; background: #dcf7ef }
.shadowrocket { color: #8655d9; background: #f1eaff }
.choice {
  position: absolute; top: 15px; right: 14px; width: 18px; height: 18px;
  border-radius: 50%; border: 1px solid var(--line);
}
[aria-pressed=true] .choice { background: var(--accent); border-color: var(--accent); color: white }
.choice svg { width: 13px; height: 13px; stroke-width: 3 }
.client-copy, .file-details { display: grid; min-width: 0; gap: 3px }
.client-copy b { font-size: 15px; font-weight: 650 }
.client-copy small { font-size: 12px }
.source-heading { display: flex; align-items: center; justify-content: space-between; margin: 24px 0 11px }
.source-heading h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px }
.source-heading small { font-weight: 450; font-size: 12px }
.drop-zone, .source-summary, .code, .read-error { margin-top: 12px }
.drop-zone {
  width: 100%; min-height: 112px; padding: 17px 5px; gap: 5px; flex-direction: column;
  border-radius: 12px; border: 1.5px dashed var(--line); background: color-mix(in srgb, var(--soft) 64%, var(--surface));
}
.drop-zone > * { pointer-events: none }
.drop-zone:hover, .drop-zone.dragging { background: var(--peach); border-color: var(--accent) }
.drop-zone svg { width: 32px; height: 32px; stroke-width: 1.6; margin-bottom: 6px; color: var(--muted) }
.drop-zone span { margin-inline-start: 5px; color: var(--action) }
.drop-zone b { font-weight: 550; color: var(--secondary) }
.drop-zone small { font-size: 12px }
.source-summary, .read-error {
  display: flex; align-items: center; gap: 12px; background: var(--mint); color: var(--teal);
  padding: 16px; border-radius: 10px; overflow-wrap: anywhere;
}
.file-details { flex: 1 }
.file-details small { color: var(--secondary) }
.file-actions { display: flex; gap: 14px; font-weight: 550; font-size: 13px }
.file-actions button:hover { text-decoration: underline }
.source-summary.invalid, .read-error { background: var(--peach); color: var(--action) }
.read-error { justify-content: space-between }
.read-error button { white-space: nowrap; text-decoration: underline }
.retained { display: block; margin-top: 4px; color: var(--secondary) }
.short-name { display: none }
.file-details b small { font-size: 12px; font-weight: 450; color: var(--muted) }
.file-actions svg { width: 14px; height: 14px }
.file-actions button { gap: 4px }
@container (max-width: 560px) {
  .client-options { gap: 7px }
  .client-option { padding: 12px 4px 9px; gap: 6px; align-items: center; text-align: center }
  .client-copy { gap: 0 }
  .client-copy b { font-size: 13px }
  .client-symbol { width: 34px; height: 34px; border-radius: 10px }
  .client-symbol svg { width: 21px }
  .full-name { display: none }
  .short-name { display: block }
  .choice { width: 15px; height: 15px; top: 5px; right: 5px }
  .client-option:not([aria-pressed=true]) .choice { display: none }
  .source-heading { margin-top: 20px }
  .drop-zone { min-height: 120px }
  .source-summary { flex-wrap: wrap; padding: 13px }
  .file-actions { width: 100%; justify-content: flex-end; flex-wrap: wrap; gap: 6px 15px }
  .file-actions button { min-height: 32px }
}
@container (max-width: 300px) {
  .client-copy b { font-size: 11px }
  .choice { width: 12px; height: 12px; right: 3px }
}
.mode-tabs button { min-width: 0 }
.mode-tabs svg { width: 16px; height: 16px }
.tip { margin-top: 13px }
.text-actions { margin-top: 6px; flex-wrap: wrap }
.text-actions .btn { margin-left: auto }
.file-details { min-width: 0 }
@container (max-width: 470px) {
  .mode-tabs svg { display: none }
  .mode-tabs button { font-size: 12px }
  .file-details { min-width: 60% }
}
</style>
