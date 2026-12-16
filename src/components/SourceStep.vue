<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Cat, Check, CircleAlert, ClipboardPaste, FileCheck2, FileUp, Pencil, Rocket, ServerCog, UploadCloud } from 'lucide-vue-next'
import { checkSource, sourceInfo as summary } from '../progress'
import { active, client, clients, original, rocket } from '../studio'

const emit = defineEmits<{ busy: [value: boolean] }>()
const icons = { verge: Cat, mihomo: ServerCog, shadowrocket: Rocket }
const tips = {
  verge: '脚本会读取 Clash Verge 当前订阅，可直接进入下一步。导入 YAML 后可按名称勾选中转节点。',
  mihomo: '导入完整的 Clash 或 Mihomo YAML，保留原有节点、策略组和分流规则。',
  shadowrocket: '导入已有配置可保留原规则。也可以直接下一步，填写小火箭首页的中转节点备注。',
}
const picker = ref<HTMLInputElement>()
const editor = ref<HTMLTextAreaElement>()
const editing = ref(false)
const dragging = ref(false)
const reading = ref(false)
const readError = ref('')
const fileName = ref('')
const hasSource = computed(() => !!original.value.trim())
const accepted = computed(() => rocket.value ? '.conf,.txt' : '.yaml,.yml,.txt')
let request = 0

function resetView() {
  request++
  editing.value = dragging.value = reading.value = false
  readError.value = fileName.value = ''
  emit('busy', false)
}
watch(client, resetView, { flush: 'sync' })
onBeforeUnmount(resetView)

function update(text: string, name = '') {
  if (rocket.value) active.value.conf = text
  else active.value.yaml = text
  fileName.value = name
  readError.value = ''
  emit('busy', false)
}

function editText() {
  readError.value = ''
  emit('busy', false)
  editing.value = true
  nextTick(() => editor.value?.focus())
}

async function readFiles(files: FileList | null | undefined) {
  dragging.value = false
  if (!files?.length || reading.value) return
  const file = files[0]
  const multiple = files.length > 1
  if (picker.value) picker.value.value = ''
  const ticket = ++request
  reading.value = true
  readError.value = ''
  emit('busy', true)
  try {
    if (multiple) readError.value = '一次只能导入一个配置文件。'
    else if (file.size > 4 * 1024 * 1024) readError.value = '文件过大，请选择 4 MB 以内的配置。'
    else {
      const text = await file.text()
      if (ticket !== request) return
      if (!text.trim()) readError.value = '所选文件为空，请检查原始配置。'
      else if (text.includes('\0')) readError.value = '请选择 UTF-8 编码的文本配置。'
      else if (hasSource.value) readError.value = checkSource(client.value, text).error
      if (!readError.value) {
        update(text, file.name)
        editing.value = false
      }
    }
  } catch {
    if (ticket === request) readError.value = '无法读取文件，请重新选择或粘贴配置文本。'
  } finally {
    if (ticket === request) reading.value = false
  }
}
</script>

<template>
  <div class="source-step">
    <div class="client-options" role="group" aria-label="目标客户端">
      <button v-for="(item, key) in clients" :key="key" type="button" class="client-option"
        :aria-pressed="client === key" @click="active.client = key">
        <span class="client-symbol" :class="key"><component :is="icons[key]"/></span>
        <span class="client-copy"><b>{{ item.label }}</b><small>{{ item.format }} · .{{ item.extension }}</small></span>
        <span class="choice"><Check v-if="client === key"/></span>
      </button>
    </div>

    <div class="source-heading">
      <h3>原始配置 <small>{{ client === 'mihomo' ? '必填' : '可选' }}</small></h3>
      <button v-if="!editing" type="button" class="link" :disabled="reading" @click="editText">
        <Pencil v-if="hasSource"/><ClipboardPaste v-else/>{{ hasSource ? '编辑原文' : '粘贴文本' }}
      </button>
      <button v-else type="button" class="link" @click="editing = false">
        <FileUp v-if="!hasSource"/>{{ hasSource ? '收起原文' : '改用文件' }}
      </button>
    </div>
    <p class="hint">{{ tips[client] }}</p>
    <input ref="picker" type="file" hidden :accept="accepted" @change="readFiles(picker?.files)">
    <textarea v-if="editing && !reading" ref="editor" class="code" rows="6" :value="original" aria-label="原始配置文本"
      autocomplete="off" autocapitalize="off" spellcheck="false" :aria-invalid="hasSource && !!summary.error"
      :placeholder="rocket ? '在此粘贴小火箭 .conf 文件内容' : '在此粘贴完整 YAML 配置内容'"
      @input="update(($event.target as HTMLTextAreaElement).value)"></textarea>
    <button v-else-if="!hasSource || reading" type="button" class="drop-zone" :class="{ dragging }"
      :disabled="reading" @click="picker?.click()" @dragover.prevent="dragging = true"
      @dragleave="dragging = false" @drop.prevent="readFiles($event.dataTransfer?.files)">
      <UploadCloud/>
      <b v-if="reading">正在读取文件…</b>
      <b v-else-if="dragging">松开以导入配置</b>
      <b v-else>拖放文件到这里，或<span>选择文件</span></b>
      <small>{{ rocket ? '.conf' : '.yaml / .yml' }} · .txt · 最大 4 MB</small>
    </button>
    <div v-if="readError" role="alert" class="read-error">
      <span>{{ readError }}</span>
      <button type="button" class="link" @click="readError = ''; emit('busy', false)">{{ hasSource ? '保留原配置' : '取消导入' }}</button>
    </div>
    <div v-if="hasSource && !reading" class="source-summary" :class="{ invalid: summary.error }" aria-live="polite">
      <CircleAlert v-if="summary.error"/><FileCheck2 v-else/>
      <div class="file-details">
        <b>{{ fileName || (summary.error ? '请检查配置' : '配置已解析') }}</b>
        <small v-if="summary.error">{{ summary.error }}</small>
        <small v-else>
          {{ summary.nodeCount }} 个节点 · <template v-if="!rocket">{{ summary.providerCount }} 个提供器 · </template>{{ summary.ruleCount }} 条原规则
        </small>
      </div>
      <div class="file-actions">
        <button type="button" @click="picker?.click()">替换文件</button>
        <button type="button" @click="update(''); editing = false">移除</button>
      </div>
    </div>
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
.source-heading { display: flex; align-items: center; justify-content: space-between; margin: 26px 0 6px }
.source-heading h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px }
.source-heading small { font-weight: 450; font-size: 12px }
.drop-zone, .source-summary, .code, .read-error { margin-top: 14px }
.drop-zone {
  width: 100%; min-height: 143px; padding: 17px 5px; gap: 5px; flex-direction: column;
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
@container (max-width: 515px) {
  .client-options { grid-template-columns: minmax(0,1fr); gap: 8px }
  .client-option { flex-direction: row; justify-content: flex-start; align-items: center; padding: 10px 13px }
  .client-copy { gap: 0 }
  .choice { position: static; margin-left: auto }
  .source-heading { margin-top: 20px }
  .drop-zone { min-height: 127px }
  .source-summary { flex-wrap: wrap; padding: 13px }
  .file-actions { width: 100%; justify-content: flex-end }
}
</style>
