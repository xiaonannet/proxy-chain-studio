<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronDown, ChevronRight, Globe2, Laptop, LockKeyhole, Network, Puzzle,
  Router, ShieldCheck, Smartphone, Waypoints } from 'lucide-vue-next'
import { active, client, clients, exits, modes, original, plan, rocket, serviceGroups } from '../studio'
import { relayMissing, routeSummary, selectedRelays, sourceInfo, stepErrors } from '../progress'
import { serviceIcons } from '../serviceIcons'

defineProps<{ step: number; busy: boolean }>()
defineEmits<{ jump: [index: number, section?: 'intranet'] }>()

const hasSource = computed(() => !!original.value.trim())
const ready = computed(() => stepErrors.value.slice(0, 4).filter((error, i) =>
  !error && !(i === 1 && relayMissing.value)
).length)
const sourceDetail = computed(() => {
  if (sourceInfo.value.error) return hasSource.value ? '请检查原配置' : '待导入 YAML'
  if (rocket.value && active.value.rocketCandidates.length) {
    return active.value.rocketCandidates.length + ' 个候选备注' + (hasSource.value ? ' · 已有配置' : '')
  }
  if (!hasSource.value) return rocket.value ? '新建配置' : '读取客户端当前订阅'
  const { nodeCount, providerCount } = sourceInfo.value
  if (rocket.value) return '合并已有 .conf 配置'
  return nodeCount + ' 个节点' + (providerCount ? ' · ' + providerCount + ' 个提供器' : '')
})

const relayDetail = computed(() => {
  const { manualNode, relayMode, relayNames } = plan.value
  if (stepErrors.value[1]) return rocket.value && !relayNames.length ? '待填写中转备注' : '请检查中转范围'
  if (sourceInfo.value.error) return '等待原配置'
  if (relayMissing.value) return '暂无候选，保护域名将阻断'
  const { nodes, providers } = selectedRelays.value
  const first = manualNode || nodes[0]
  if (relayMode === 'manual' && first) return '首选 ' + first
  if (!nodes.length && !providers.length) return '从当前订阅中选择'
  if (nodes.length + providers.length === 1) return nodes[0] || providers[0]
  const counts = []
  if (nodes.length) counts.push(nodes.length + ' 个候选节点')
  if (providers.length) counts.push(providers.length + ' 个提供器')
  return counts.join(' · ')
})

const landing = computed(() => {
  if (exits.value.length > 1) {
    return { title: exits.value.length + ' 个固定落地', detail: '各自分流，互不回退' }
  }
  const { server, type, name, username, password } = plan.value.exit
  if (stepErrors.value[2]) {
    if (rocket.value) return { title: '小火箭落地', detail: '请确认首页节点备注' }
    return { title: name.trim() || '固定出口', detail: server ? '请检查地址和认证信息' : '填写服务器地址' }
  }
  if (rocket.value) return { title: name, detail: '在小火箭内绑定中转' }
  const auth = !!(username && password)
  const title = name.includes(server) ? '固定出口' : name
  return { title, detail: auth ? '地址已隐藏 · 已填认证' : '地址已隐藏 · 无认证', protocol: type.toUpperCase(), auth }
})

const hops = computed(() => [
  { label: '客户端', icon: rocket.value ? Smartphone : Laptop, title: clients[client.value].label, detail: sourceDetail.value },
  { label: '中转节点', icon: Router, title: modes[plan.value.relayMode], detail: relayDetail.value },
  { label: '落地节点', icon: ShieldCheck, ...landing.value },
  { label: '保护域名', icon: Waypoints, title: routeSummary.value ? routeSummary.value.aiDomains.length + ' 个域名' : '规则待检查', detail: '' },
])
const defaultRoute = computed(() => {
  if (sourceInfo.value.error) return '待确认原配置'
  if (rocket.value && !hasSource.value) return '默认代理'
  if (client.value === 'mihomo' && active.value.sources.yaml?.fromList) return '使用「订阅节点」分组'
  return sourceInfo.value.ruleCount ? '沿用 ' + sourceInfo.value.ruleCount + ' 条原规则' : '沿用原订阅规则'
})
</script>

<template>
  <section class="card preview" aria-label="链路预览">
    <div class="section-title">
      <h2>链路预览</h2>
      <span class="protection" title="保护域名仅走指定落地，连接失败时阻断"><LockKeyhole/>故障阻断</span>
    </div>
    <div class="timeline">
      <button v-for="(hop, i) in hops" :key="hop.label" type="button" class="hop"
        :class="{ current: step === i }"
        :disabled="busy" :aria-current="step === i ? 'step' : undefined" @click="$emit('jump', i)">
        <span class="tile"><component :is="hop.icon" aria-hidden="true"/></span>
        <span class="details">
          <span class="caption">
            {{ hop.label }}
            <span v-if="i === 1 && relayMissing" class="pending-text">无中转</span>
            <span v-else-if="stepErrors[i] || (i === 1 && sourceInfo.error)" class="pending-text">待完善</span>
            <Check v-else aria-label="已配置"/>
          </span>
          <span class="value">
            <b :title="hop.title">{{ hop.title }}</b>
            <template v-if="i === 2 && landing.protocol">
              <small>{{ landing.protocol }}</small>
              <span v-if="landing.auth" title="已填写认证信息"><LockKeyhole aria-label="已填写认证信息"/></span>
            </template>
          </span>
          <span v-if="i === 3 && active.selected.length" class="logos" :title="active.selected.join('、')">
            <span v-for="service in active.selected.slice(0, 5)" :key="service">
              <img v-if="serviceIcons[service]" :src="serviceIcons[service]" :alt="service">
              <Puzzle v-else :aria-label="service"/>
            </span>
            <small v-if="active.selected.length > 5">+{{ active.selected.length - 5 }}</small>
          </span>
          <small v-else-if="hop.detail" :title="hop.detail">{{ hop.detail }}</small>
          <small v-else>{{ plan.aiDomains.length ? '自定义域名' : '选择服务或添加域名' }}</small>
        </span>
        <ChevronRight class="edit" aria-hidden="true"/>
        <ChevronDown v-if="i < 3" class="arrow" aria-hidden="true"/>
      </button>
    </div>
    <div class="routes">
      <button v-for="(_, i) in (exits.length > 1 ? exits : [])" :key="i" type="button"
        class="mapped" :disabled="busy" @click="$emit('jump', 3)">
        <b>落地 {{ i + 1 }}</b>
        <small>{{ serviceGroups.filter(s => (active.serviceTargets[s.name] ?? 1) === i + 1).map(s => s.name).join('、') || '未分配预设服务' }}</small>
      </button>
      <button type="button" :disabled="busy" @click="$emit('jump', 3, 'intranet')">
        <Network/>内网直连
        <small v-if="routeSummary">{{ routeSummary.intranetDomains.length }} 个域名 · {{ routeSummary.intranetCidrs.length }} 个网段</small>
        <small v-else>检查规则</small>
      </button>
      <button type="button" :disabled="busy" @click="$emit('jump', 0)"><Globe2/>其他流量<small>{{ defaultRoute }}</small></button>
      <div class="readiness">
        <div class="line"><b>{{ ready === 4 ? '配置已就绪' : '还有 ' + (4 - ready) + ' 项待完善' }}</b>
          <button class="link" v-if="step !== 4 && !busy" @click="$emit('jump', relayMissing ? 1 : 4)">{{ ready === 4 ? '前往导出' : '去完善' }}<ChevronRight/></button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.preview { padding: 0; overflow: hidden; --inset: clamp(16px, 1.6vw, 24px) }
.section-title { padding: 18px var(--inset); border-bottom: 1px solid var(--border) }
.protection { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; color: var(--teal); background: var(--mint); border-radius: 16px; font-size: 12px; font-weight: 600 }
.protection svg, .value svg { width: 13px; height: 13px }
.timeline {
  background: radial-gradient(color-mix(in srgb, var(--line) 60%, transparent) .8px, transparent 1px) center / 14px 14px;
  padding: 12px calc(var(--inset) - 10px);
}
.hop {
  position: relative; width: 100%; display: grid; grid-template-columns: 40px minmax(0, 1fr) 16px;
  text-align: left; column-gap: 14px; padding: 9px 10px; border-radius: 11px;
}
.hop:nth-child(1) { --tone: #4180e4 }
.hop:nth-child(2) { --tone: #ee7748 }
.hop:nth-child(3) { --tone: #04aa91 }
.hop:nth-child(4) { --tone: #8666db }
.hop.current, .hop:hover { background: color-mix(in srgb, var(--tone) 7%, var(--surface)) }
.hop.current .caption, .hop.current .edit { color: color-mix(in srgb, var(--tone) 55%, var(--ink)) }
.hop:not(:last-child)::after {
  content: ''; position: absolute; left: 29px; top: calc(50% + 23px); height: calc(100% - 46px);
  border-left: 2px dashed var(--line); z-index: 1;
}
.arrow { position: absolute; bottom: -6px; left: 24px; width: 12px; height: 12px; z-index: 2; stroke-width: 3; color: var(--muted) }
.tile {
  display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; color: white;
  background: linear-gradient(145deg, color-mix(in srgb, var(--tone) 66%, white), var(--tone) 85%);
  box-shadow: inset 0 1px 2px #ffffff66, 0 4px 9px color-mix(in srgb, var(--tone) 20%, transparent);
}
.tile svg { width: 22px; height: 22px }
.details { display: grid; gap: 1px; min-width: 0 }
.caption, .value, .logos { display: flex; align-items: center; min-width: 0; gap: 6px }
.caption, .details small, .routes small { color: var(--muted); font-size: 12px; line-height: 18px }
.caption svg { width: 13px; height: 13px; color: var(--teal); stroke-width: 2.75 }
.pending-text { color: var(--action) }
.value b { font-size: 15px; line-height: 23px }
.value small { flex-shrink: 0; font-size: 11px; font-weight: 650 }
.value svg { color: var(--teal) }
.details > small, .value b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.edit { width: 16px; height: 16px; color: var(--muted) }
.hop:hover .edit { color: var(--action) }
.logos { margin-top: 3px; gap: 4px }
.logos span { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 8px; background: #fff; border: 1px solid #e8ebf2; color: #4a5472 }
.logos img, .logos svg { width: 16px; height: 16px }
.routes { border-top: 1px solid var(--border); padding: 11px var(--inset) 19px }
.routes button { width: 100% }
.routes button:not(.btn) { padding: 7px 0; justify-content: flex-start; color: var(--secondary); font-size: 13px }
.routes button:not(.btn):hover { color: var(--action) }
.routes small { margin-left: auto; text-align: right }
.mapped b { flex-shrink: 0; color: var(--teal) }
.mapped small { overflow-wrap: anywhere }
.routes .mapped { border-bottom: 1px solid var(--border) }
.routes svg { width: 17px; height: 17px }
.readiness { margin-top: 10px; font-size: 12px; color: var(--muted) }
.readiness .line { border-top: 1px solid var(--border); padding-top: 12px }
.readiness button.link { width: auto; padding: 1px 0; gap: 2px; color: var(--action) }
</style>
