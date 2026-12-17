<script setup lang="ts">
import { computed } from 'vue'
import { CheckCircle2, Smartphone } from 'lucide-vue-next'
import { shadowrocketSelections } from '../engine/shadowrocket'

const props = defineProps<{ text: string; editable: boolean }>()
const emit = defineEmits<{ confirm: [names: string[]] }>()
const choices = computed(() => shadowrocketSelections(props.text))
const pending = computed(() => choices.value.filter(item => !item.preselected))
const selected = computed(() => choices.value.filter(item => item.preselected))

function toggle(name: string) {
  const names = new Set(selected.value.map(item => item.name))
  if (names.has(name)) names.delete(name)
  else names.add(name)
  emit('confirm', [...names])
}
</script>

<template>
  <section v-if="choices.length" class="setup" aria-label="小火箭落地设置">
    <div class="line wrap">
      <h3><Smartphone/>小火箭落地设置</h3>
      <small role="status">已预选 {{ selected.length }} / {{ choices.length }}</small>
    </div>
    <template v-if="editable">
      <p>第一次用？直接下载，按下方步骤设置。已在手机上把「代理通过」设为 <b>PCS-Relay</b> 的落地可以勾选，省去手动选出口。</p>
      <label v-for="(item, i) in choices" :key="item.group" :class="{ enabled: item.preselected }">
        <input type="checkbox" :aria-label="'导入时预选落地 ' + (i+1)" :checked="item.preselected" @change="toggle(item.name)">
        <span>导入时预选「{{ item.name }}」</span>
        <small>{{ item.preselected ? '已预选' : '首次设置' }}</small>
      </label>
    </template>
    <p v-if="selected.length" class="bound"><CheckCircle2/>已写入出口选择。换手机时，请先在新设备上绑定中转。</p>
    <ol>
      <li>先断开连接，在小火箭「配置」里导入并选用 .conf。全局路由选「配置」，关闭「启用回退」。</li>
      <li v-if="pending.length || !editable">首页点落地节点右侧 ⓘ → 代理通过 → <b>PCS-Relay</b> → 保存。已绑定的节点可跳过。</li>
      <li v-else>连接前核对每个落地的「代理通过」都是 <b>PCS-Relay</b>。</li>
      <li v-if="pending.length">首页下拉打开「代理分组」，将以下分组从 REJECT 切到对应落地。
        <div v-for="item in pending" :key="item.group" class="mapping"><b>{{ item.group }}</b> → {{ item.name }}</div>
      </li>
      <li v-if="selected.length">核对预选结果。若小火箭保留了旧选择，请在「代理分组」中改回下列落地。
        <div v-for="item in selected" :key="item.group" class="mapping"><b>{{ item.group }}</b> → {{ item.name }}</div>
      </li>
    </ol>
    <p v-if="pending.length">REJECT 表示暂时阻断。完成绑定和选择后再连接。</p>
  </section>
  <p v-else class="note">请先核对小火箭中的落地、中转和代理分组。没有可用中转时，受保护域名会被阻断。</p>
</template>

<style scoped>
.setup { display: grid; gap: 10px; padding: 15px; border-radius: 12px; background: var(--soft); overflow-wrap: anywhere }
h3, label, .bound { display: flex; align-items: center; gap: 8px }
svg { width: 17px; height: 17px; color: var(--teal) }
label { flex-direction: row; cursor: pointer; background: var(--surface); padding: 11px 12px; border-radius: 9px; border: 1px solid var(--line) }
input { width: 16px; height: 16px; flex: none; margin: 0; accent-color: var(--teal) }
label small { font-size: 12px; margin-left: auto; flex: none }
.enabled { border-color: var(--teal) }
.enabled small { color: var(--teal) }
.bound { align-items: start }
.bound svg { margin-top: 3px }
ol, p { color: var(--secondary); line-height: 1.65; font-size: 13px }
ol { padding-left: 20px }
li + li { margin-top: 6px }
.mapping { margin-top: 4px; padding: 5px 9px; border-radius: 6px; background: var(--surface) }
</style>
