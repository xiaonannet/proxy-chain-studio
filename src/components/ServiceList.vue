<script setup lang="ts">
import { computed, ref, watchPostEffect } from 'vue'
import { ChevronDown, Globe2, Network } from 'lucide-vue-next'
import { validateRouting } from '../engine/inputs'
import { stepErrors } from '../progress'
import ServiceIcon from './ServiceIcon.vue'
import ServicePicker from './ServicePicker.vue'
import { active, egressAssignment, exitIds, exitLabel, exits, fields, lanRanges, plan, rocket, serviceGroups } from '../studio'

const showDomains = ref(false)
const lan = ref<HTMLDetailsElement>()
const dns = ref<HTMLDetailsElement>()
function openIntranet() {
  if (!lan.value) return
  lan.value.open = true
  lan.value.querySelector('textarea')?.focus()
}
defineExpose({ openIntranet })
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
const publicIpError = computed(() => lanError.value && ruleError.value.startsWith('直连公网 IP'))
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
    <ServicePicker/>
    <div v-if="exits.length > 1 && serviceGroups.length" class="assignments">
      <div class="line wrap">
        <b>为服务指定落地</b>
        <small>默认使用 {{ exitLabel(1) }}，故障时不切换出口</small>
      </div>
      <label v-for="item in serviceGroups" :key="item.name" class="assignment">
        <ServiceIcon :name="item.name"/>
        <span>{{ item.name }}</span>
        <select :aria-label="item.name + ' 使用的落地'" :value="active.serviceTargets[item.name] ?? exitIds[0]"
          @change="active.serviceTargets[item.name] = ($event.target as HTMLSelectElement).value">
          <option v-for="(id, i) in exitIds" :key="id" :value="id">{{ exitLabel(i + 1) }}</option>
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
            :aria-label="exits.length > 1 ? exitLabel(1) + ' 自定义域名' : '自定义保护域名'"
            :aria-invalid="!protectedDomains || !plan.aiDomains.length" placeholder="每行一个域名或网址，自动包含子域名"></textarea>
        </label>
        <label v-for="(item, i) in active.additional" :key="item.id">{{ exitLabel(i + 2) }}
          <textarea v-model="item.domains" rows="2" spellcheck="false" autocapitalize="off"
            :aria-label="exitLabel(i + 2) + ' 自定义域名'" placeholder="可选，每行一个域名或网址"></textarea>
        </label>
      </div>
      <div v-if="showDomains && protectedDomains?.length" class="domains" role="region" tabindex="0" aria-label="全部保护域名">
        <span v-for="domain in protectedDomains" :key="domain">{{ domain }}</span>
      </div>
    </div>
    <section class="assignments" aria-label="出口 IP 验证规则">
      <label class="test-route">
        <input type="checkbox" v-model="active.testEgress">
        <span>使用固定出口核对 IP <small>默认启用。导入配置后访问检测网站，核对绑定的落地公网 IP。</small></span>
      </label>
      <template v-if="active.testEgress">
        <label class="probe-assignment">
          <span>{{ egressAssignment.host }}<small>查看公网 IP 与网站分流结果</small></span>
          <select aria-label="ip.net.coffee 使用的落地" v-model="active.testExit" :disabled="exits.length === 1">
            <option v-for="(id, i) in exitIds" :key="id" :value="id">{{ exitLabel(i + 1) }}</option>
          </select>
        </label>
        <p class="hint">修改验证网站使用的落地后，请重新生成并启用配置。</p>
      </template>
    </section>
    <div class="advanced">
      <details ref="lan">
        <summary>
          <Network/><b>直连名单</b>
          <small>{{ plan.intranetDomains.length }} 个域名 · {{ plan.intranetCidrs.length }} 个网段{{ plan.directIps?.length ? ' · ' + plan.directIps.length + ' 个公网 IP' : '' }}</small><ChevronDown/>
        </summary>
        <div class="stack">
          <div class="pair">
            <label>内网域名<textarea v-model="active.privateDomains" rows="3" spellcheck="false" autocapitalize="off"
              placeholder="每行一个主域名，例如 corp.example" aria-describedby="intranet-hint"
              :aria-invalid="lanError && !cidrError && !publicIpError"></textarea></label>
            <label>直连网段（CIDR）<textarea v-model="active.ranges" rows="3" spellcheck="false" placeholder="10.0.0.0/8"
              :aria-invalid="cidrError"></textarea></label>
          </div>
          <p id="intranet-hint" class="hint">内网域名填一级主域名即可，自动包含所有子域名。例如填 corp.example，git.corp.example 和 a.b.corp.example 都会直连，与 *.corp.example 写法等效。</p>
          <div class="line custom">
            <button class="link" @click="active.ranges = lanRanges.join('\n')">恢复常用私有网段</button>
            <button class="link" @click="active.ranges = ''">清空网段</button>
          </div>
          <label>直连公网 IP<textarea v-model="active.publicIps" rows="2" spellcheck="false" autocapitalize="off"
            placeholder="可选，每行一个，例如 203.0.113.10" aria-describedby="public-ip-hint"
            :aria-invalid="publicIpError"></textarea></label>
          <p id="public-ip-hint" class="hint">适合只认白名单 IP 的数据库、配置中心等，对方会看到本机的真实公网 IP。支持 IPv4 地址或 /24 至 /32 网段，不含端口。用域名访问的服务请填到「内网域名」。</p>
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
.assignments { display: grid; grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; gap: 10px; padding: 15px; background: var(--soft); border-radius: 12px }
.probe-assignment { display: grid; grid-template-columns: 1fr minmax(0, 55%); align-items: center; gap: 8px }
.probe-assignment small { display: block; font-size: 11px; font-weight: 400; overflow-wrap: anywhere }
.probe-assignment select, .assignment select { height: 36px; font-size: 13px; text-overflow: ellipsis }
.assignment { display: grid; grid-template-columns: auto 1fr minmax(0, 55%); align-items: center }
.custom-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; overflow-wrap: anywhere }
.test-route { flex-direction: row; align-items: start; gap: 9px; cursor: pointer }
.test-route input { width: 16px; height: 16px; accent-color: var(--accent); margin: 2px 0; flex-shrink: 0 }
.test-route small { font-weight: 400; margin-left: 4px; font-size: 12px }
.custom { flex-wrap: wrap; margin-bottom: 8px }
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
@container (max-width: 480px) {
  .probe-assignment { grid-template-columns: 1fr }
  .assignments { padding: 12px }
  .assignment { grid-template-columns: auto 1fr }
  .assignment select { grid-column: span 2 }
  .custom-grid { grid-template-columns: 1fr }
  .pair { grid-template-columns: 1fr }
  .advanced summary { gap: 6px }
  summary small { font-size: 12px }
}
</style>
