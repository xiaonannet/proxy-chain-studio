<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import { Check, ChevronDown, Globe2, Network, Puzzle } from 'lucide-vue-next'
import { validateRouting } from '../engine/inputs'
import { stepErrors } from '../progress'
import { serviceIcons } from '../serviceIcons'
import { active, exitLabel, exits, fields, lanRanges, plan, rocket, serviceGroups, services, toggleService } from '../studio'

const showDomains = ref(false)
const lan = ref<HTMLDetailsElement>()
const dns = ref<HTMLDetailsElement>()
function openIntranet() {
  if (!lan.value) return
  lan.value.open = true
  lan.value.querySelector('textarea')?.focus()
}
defineExpose({ openIntranet })
const allSelected = computed(() => active.value.selected.length === services.length)
const protectedDomains = computed(() => {
  if (!plan.value.aiDomains.length) return []
  try {
    // Keep the preview normalized even if another, unrelated setting is invalid.
    return validateRouting({
      aiDomains: plan.value.aiDomains, intranetDomains: [], intranetCidrs: [], aiDns: '', intranetDns: '',
    }).aiDomains
  } catch { return null }
})
const ruleError = computed(() => stepErrors.value[3])
const dnsError = computed(() => /DNS|Host/.test(ruleError.value))
const lanError = computed(() => !dnsError.value && !ruleError.value.includes('落地') && protectedDomains.value !== null && Boolean(ruleError.value) && plan.value.aiDomains.length > 0)
const cidrError = computed(() => lanError.value && /^(内网直连仅接受|请填写网段|内网网段)/.test(ruleError.value))
const dnsSummary = computed(() => {
  if (rocket.value) return '代理远端解析'
  if (!fields.value.aiDns) return '沿用原配置'
  try { return 'DoH · ' + new URL(fields.value.aiDns).hostname }
  catch { return '检查 DoH 地址' }
})
watchPostEffect(() => {
  if (lanError.value && lan.value) lan.value.open = true
  if (dnsError.value && dns.value) dns.value.open = true
})
</script>

<template>
  <section class="routing stack">
    <div class="line presets">
      <b>经固定出口访问 <small>已选 {{ active.selected.length }} / {{ services.length }}</small></b>
      <button class="link" @click="active.selected = allSelected ? [] : services.map(s => s.name)">
        {{ allSelected ? '清空预设' : '全选服务' }}
      </button>
    </div>
    <div class="tile-grid" role="group" aria-label="预设服务">
      <button v-for="item in services" :key="item.name" class="tile" :aria-pressed="active.selected.includes(item.name)"
        :title="item.name + ' · ' + item.sub + ' · ' + item.domains.length + ' 个域名'" @click="toggleService(item.name)">
        <span class="logo"><img v-if="serviceIcons[item.name]" :src="serviceIcons[item.name]" alt=""><Puzzle v-else/></span>
        <span>{{ item.name }}</span>
        <span class="tick"><Check v-if="active.selected.includes(item.name)"/></span>
      </button>
    </div>
    <div v-if="exits.length > 1 && serviceGroups.length" class="assignments">
      <div class="line wrap">
        <b>为服务指定落地</b>
        <small>默认落地 1，故障时不切换出口</small>
      </div>
      <label v-for="item in serviceGroups" :key="item.name" class="assignment">
        <span class="logo"><img v-if="serviceIcons[item.name]" :src="serviceIcons[item.name]" alt=""><Puzzle v-else/></span>
        <span>{{ item.name }}</span>
        <select :aria-label="item.name + ' 使用的落地'" :value="active.serviceTargets[item.name] ?? 1"
          @change="active.serviceTargets[item.name] = Number(($event.target as HTMLSelectElement).value)">
          <option v-for="(_,i) in exits" :key="i" :value="i+1">{{ exitLabel(i+1) }}</option>
        </select>
      </label>
    </div>
    <div>
      <div class="line custom">
        <b>自定义保护域名</b>
        <button v-if="protectedDomains?.length" class="link" :aria-expanded="showDomains" @click="showDomains = !showDomains">
          {{ showDomains ? '收起' : '查看' }} {{ protectedDomains.length }} 个域名 <ChevronDown :class="{ up: showDomains }"/>
        </button>
      </div>
      <div :class="{ 'custom-grid': exits.length > 1 }">
        <label><span v-if="exits.length > 1">{{ exitLabel(1) }}</span>
          <textarea v-model="active.customDomains" rows="2" spellcheck="false" autocapitalize="off"
            :aria-label="exits.length > 1 ? '落地 1 自定义域名' : '自定义保护域名'"
            :aria-invalid="!protectedDomains || !plan.aiDomains.length" placeholder="每行一个域名或网址，自动包含子域名"></textarea>
        </label>
        <label v-for="(item,i) in active.additional" :key="i">{{ exitLabel(i+2) }}
          <textarea v-model="item.domains" rows="2" spellcheck="false" autocapitalize="off"
            :aria-label="'落地 ' + (i+2) + ' 自定义域名'" placeholder="可选，每行一个域名或网址"></textarea>
        </label>
      </div>
      <div v-if="showDomains && protectedDomains?.length" class="domains" role="region" tabindex="0" aria-label="全部保护域名">
        <span v-for="domain in protectedDomains" :key="domain">{{ domain }}</span>
      </div>
    </div>
    <label class="test-route">
      <input type="checkbox" v-model="active.testEgress">
      <span>使用固定出口核对 IP <small>{{ exits.length > 1 ? '通过两个独立的检测域名分别核对落地 1 和落地 ' + active.testExit + '。' : '将 api64.ipify.org 加入保护域名，导入配置后可在测试中心核对。' }}</small></span>
    </label>
    <label v-if="active.testEgress && exits.length > 2">与落地 1 一起核对的出口
      <select v-model.number="active.testExit">
        <option v-for="(_, i) in active.additional" :key="i" :value="i+2">{{ exitLabel(i+2) }}</option>
      </select>
    </label>
    <div class="advanced">
      <details ref="lan">
        <summary>
          <Network/><b>内网直连</b>
          <small>{{ plan.intranetDomains.length }} 个域名 · {{ plan.intranetCidrs.length }} 个网段</small><ChevronDown/>
        </summary>
        <div class="stack">
          <div class="pair">
            <label>内网域名<textarea v-model="active.privateDomains" rows="3" spellcheck="false" autocapitalize="off"
              placeholder="corp.example" :aria-invalid="lanError && !cidrError"></textarea></label>
            <label>直连网段（CIDR）<textarea v-model="active.ranges" rows="3" spellcheck="false" placeholder="10.0.0.0/8"
              :aria-invalid="cidrError"></textarea></label>
          </div>
          <div class="line custom">
            <button class="link" @click="active.ranges = lanRanges.join('\n')">恢复常用私有网段</button>
            <button class="link" @click="active.ranges = ''">清空网段</button>
          </div>
        </div>
      </details>
      <details ref="dns">
        <summary>
          <Globe2/><b>DNS 设置</b>
          <small>{{ dnsSummary }}</small><ChevronDown/>
        </summary>
        <div class="stack">
          <template v-if="!rocket">
            <label>保护域名的 DoH 地址（经固定出口）
              <input v-model.trim="fields.aiDns" placeholder="留空沿用原 DNS" autocapitalize="off" spellcheck="false"
                :aria-invalid="dnsError && /AI DNS/.test(ruleError)">
            </label>
            <div class="chips">
              <button v-for="ip in ['1.1.1.1','8.8.8.8']" :key="ip" @click="fields.aiDns = 'https://' + ip + '/dns-query'">{{ ip }}</button>
              <button @click="fields.aiDns = ''">沿用原配置</button>
            </div>
          </template>
          <p v-else class="hint">小火箭由代理远端解析保护域名，请在客户端核对 DNS 和回退设置。</p>
          <label>内网域名 DNS
            <input v-model.trim="fields.intranetDns" placeholder="system 或 DNS 服务器 IP" autocapitalize="off" spellcheck="false"
              :aria-invalid="dnsError && !/AI DNS/.test(ruleError)">
          </label>
          <div class="chips">
            <button @click="fields.intranetDns = 'system'">系统 DNS</button>
            <button @click="fields.intranetDns = ''">沿用原配置</button>
          </div>
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
.routing { container-type: inline-size; min-width: 0 }
.assignments { display: grid; gap: 10px; padding: 15px; background: var(--soft); border-radius: 12px }
.assignment { display: grid; grid-template-columns: auto 1fr minmax(0, 55%); align-items: center }
.assignment select { height: 36px; font-size: 13px; text-overflow: ellipsis }
.custom-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; overflow-wrap: anywhere }
.test-route { flex-direction: row; align-items: start; gap: 9px; cursor: pointer }
.test-route input { width: 16px; height: 16px; accent-color: var(--accent); margin: 2px 0; flex-shrink: 0 }
.test-route small { font-weight: 400; margin-left: 4px; font-size: 12px }
.presets, .custom { flex-wrap: wrap }
.presets small { margin-left: 6px; font-weight: 450; font-size: 12px }
.tile-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px }
.tile {
  text-align: left; justify-content: flex-start; padding: 9px; min-height: 45px; gap: 7px;
  font-size: 13px; font-weight: 550; border: 1px solid var(--line); border-radius: 9px;
  color: var(--secondary); overflow-wrap: anywhere;
}
.tile:hover { border-color: var(--accent) }
.tile[aria-pressed="true"] { border-color: var(--accent); background: var(--peach); color: var(--ink) }
.logo { display: grid; place-items: center; background: white; width: 24px; height: 24px; border-radius: 7px; flex: none; color: #14949a }
.logo img, .logo svg { width: 19px; height: 19px }
.tick { width: 15px; height: 15px; flex: none; border: 1px solid var(--line); border-radius: 5px; margin-left: auto }
.tick svg { width: 13px; height: 13px; stroke-width: 3 }
.tile[aria-pressed="true"] .tick { color: white; background: var(--accent); border-color: var(--accent) }
.custom { margin-bottom: 8px }
.custom svg, summary svg:last-child { width: 15px; height: 15px }
textarea { display: block }
.domains { display: flex; flex-wrap: wrap; gap: 5px; max-height: 155px; overflow: auto; margin-top: 10px }
.domains span { background: var(--soft); color: var(--secondary); font-size: 12px; padding: 4px 8px; border-radius: 6px; overflow-wrap: anywhere }
.advanced { border-block: 1px solid var(--border) }
.advanced details { margin: 0; font-size: 14px; color: var(--secondary) }
.advanced details + details { border-top: 1px solid var(--border) }
.advanced summary { display: flex; align-items: center; width: 100%; min-height: 48px; gap: 10px; list-style: none }
summary::-webkit-details-marker { display: none }
summary small { margin-left: auto; text-overflow: ellipsis; white-space: nowrap; overflow: hidden }
summary b { flex-shrink: 0 }
summary svg:first-child { color: var(--teal); width: 17px }
details[open] summary svg:last-child, .up { transform: rotate(180deg) }
details .stack { padding: 0 0 12px; gap: 10px }
[aria-invalid="true"] { border-color: var(--accent) }
@container (max-width: 645px) {
  .tile-grid { grid-template-columns: repeat(3, minmax(0, 1fr)) }
}
@container (max-width: 480px) {
  .assignments { padding: 12px }
  .assignment { grid-template-columns: auto 1fr }
  .assignment select { grid-column: span 2 }
  .custom-grid { grid-template-columns: 1fr }
  .tile-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px }
  .pair { grid-template-columns: 1fr }
  .tile { font-size: 12px; padding: 6px; gap: 5px }
  .advanced summary { gap: 6px }
  summary small { font-size: 12px }
}
</style>
