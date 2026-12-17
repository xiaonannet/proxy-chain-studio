<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Globe2, MessagesSquare, Search, Sparkles } from 'lucide-vue-next'
import { filterPresets, services } from '../servicePresets'
import { active, toggleService, toggleServices } from '../studio'
import ServiceIcon from './ServiceIcon.vue'

const query = ref('')
const searching = computed(() => !!query.value.trim())
const icons: Record<string, typeof Globe2> = { 'AI 服务': Sparkles, '常用服务': Globe2, '社交与通讯': MessagesSquare }
const groups = computed(() => filterPresets(query.value).map(group => {
  const names = group.items.map(item => item.name)
  const count = names.filter(name => active.value.selected.includes(name)).length
  return { ...group, names, count, all: count === names.length }
}))
const allNames = services.map(item => item.name)
</script>

<template>
  <div class="picker stack">
    <div class="toolbar line wrap">
      <b>经固定出口访问 <small aria-live="polite">已选 {{ active.selected.length }} / {{ services.length }}</small></b>
      <label class="search">
        <Search aria-hidden="true"/>
        <input type="search" v-model="query" aria-label="搜索服务或域名" placeholder="搜索服务或域名" autocomplete="off"
          autocapitalize="off" spellcheck="false">
      </label>
      <button v-if="searching" type="button" class="link" @click="query = ''">清除搜索</button>
      <button v-else type="button" class="link" @click="toggleServices(allNames)">
        {{ active.selected.length === services.length ? '清空预设' : '全选服务' }}
      </button>
    </div>
    <p v-if="!groups.length" class="hint empty" role="status">没有匹配的预设。可以在下方填写自定义保护域名。</p>
    <section v-for="group in groups" :key="group.name" class="group" :aria-label="group.name">
      <div class="line">
        <h3><component :is="icons[group.name]" aria-hidden="true"/>{{ group.name }}
          <small>{{ group.count }} / {{ group.items.length }}</small>
        </h3>
        <button v-if="!searching" type="button" class="link batch" :aria-label="(group.all ? '清空' : '全选') + group.name"
          @click="toggleServices(group.names)">{{ group.all ? '清空本类' : '全选本类' }}</button>
      </div>
      <div class="tile-grid">
        <button v-for="item in group.items" :key="item.name" class="tile" type="button"
          :aria-pressed="active.selected.includes(item.name)" :title="item.sub + ' · ' + item.domains.join('、')"
          @click="toggleService(item.name)">
          <ServiceIcon :name="item.name"/>
          <span>{{ item.name }}</span>
          <span class="tick" aria-hidden="true"><Check v-if="active.selected.includes(item.name)"/></span>
        </button>
      </div>
    </section>
    <div v-if="active.selected.includes('Google') || active.selected.includes('GitHub')" class="scope">
      <p v-if="active.selected.includes('Google')">Google 包含 Gmail 等 google.com 子域名。{{ active.selected.includes('Gemini')
        ? 'Gemini 和 AI Studio 优先使用 Gemini 的落地。' : '需要为 Gemini 单独指定落地时，请勾选 Gemini。' }} YouTube 可独立勾选。</p>
      <p v-if="active.selected.includes('GitHub')">GitHub 包含 github.com 和 githubusercontent.com 的子域名。单独勾选 GitHub Copilot 后，其专用域名优先走 Copilot 的落地。</p>
    </div>
  </div>
</template>

<style scoped>
.toolbar b { margin-right: auto }
.toolbar small { margin-left: 6px; font-weight: 450 }
.toolbar .link { min-height: 34px }
.search { position: relative; width: min(40%, 240px); margin-right: 5px }
.search svg { position: absolute; width: 16px; height: 16px; left: 11px; top: 10px; color: var(--muted) }
.search input { height: 36px; padding-left: 34px; font-size: 13px }
.group + .group { border-top: 1px solid var(--border); padding-top: 12px }
.group h3 { display: flex; align-items: center; gap: 7px; font-size: 14px; min-height: 28px }
.group h3 svg { width: 17px; height: 17px; color: var(--teal) }
.group h3 small { font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 450 }
.batch { min-height: 30px; color: var(--secondary) }
.batch:hover { color: var(--action) }
.tile-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px; margin-top: 7px }
.tile {
  text-align: left; justify-content: flex-start; padding: 9px; min-height: 45px; gap: 7px;
  font-size: 13px; font-weight: 550; border: 1px solid var(--line); border-radius: 9px;
  color: var(--secondary); overflow-wrap: anywhere;
}
.tile:hover { border-color: var(--accent) }
.tile[aria-pressed="true"] { border-color: var(--accent); background: var(--peach); color: var(--ink) }
.tick { width: 15px; height: 15px; flex: none; border: 1px solid var(--line); border-radius: 5px; margin-left: auto }
.tick svg { width: 13px; height: 13px; stroke-width: 3 }
.tile[aria-pressed="true"] .tick { color: white; background: var(--accent); border-color: var(--accent) }
.scope, .empty { background: var(--soft); border-radius: 9px; padding: 10px 14px }
.scope p { font-size: 13px; color: var(--secondary) }
@container (max-width: 645px) {
  .tile-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) }
}
@container (max-width: 480px) {
  .search { width: 100%; order: 1; margin: 0 }
  .tile-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px }
  .tile { font-size: 12px; padding: 6px; gap: 5px }
}
@container (max-width: 315px) {
  .tile .service-icon { display: none }
}
</style>
