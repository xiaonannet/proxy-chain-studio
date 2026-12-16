<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { ArrowUpRight, BookOpen, Boxes, ChevronDown, CircleHelp, Download, FileUp, FolderOpen,
  Github, Globe2, LayoutDashboard, Menu, Moon, Network, PanelLeft, QrCode,
  Route, SearchCheck, Server, ShieldCheck, Shuffle, Sun, Waypoints, X } from 'lucide-vue-next'
import { active, clients, newWorkspace, notice, panel, plan, rocket, fields, modes, type Panel } from './studio'
import FlowMap from './components/FlowMap.vue'
import ExitForm from './components/ExitForm.vue'
import ServiceList from './components/ServiceList.vue'
import EditPanel from './components/EditPanel.vue'
import ExportPanel from './components/ExportPanel.vue'

const menu = [
  { label: '配置工作台', id: undefined, icon: LayoutDashboard },
  { label: '中转节点', id: 'relays', icon: Shuffle },
  { label: '落地节点', id: 'exit', icon: Server },
  { label: '分流规则', id: 'rules', icon: Route },
  { label: '内网直连', id: 'intranet', icon: Network },
  { label: 'DNS 设置', id: 'dns', icon: Globe2 },
  { label: '规则检测', id: 'detector', icon: SearchCheck },
  { label: '扫码与导出', id: 'export', icon: QrCode },
  { label: '使用指南', id: 'guide', icon: BookOpen },
] as const
const collapsed = ref(false)
const mobileMenu = ref(false)
const dark = ref(false)
const incoming = ref(0)
const exitTitle = computed(() => rocket.value ? '落地节点备注' : '落地节点')
function openPage(id?: Panel) {
  panel.value = id
  mobileMenu.value = false
  if (!id) window.scrollTo({top: 0, behavior: 'smooth'})
}
function hideMenu(event: KeyboardEvent) {
  if (event.key === 'Escape') mobileMenu.value = false
}
function receive() {
  if (location.hash.startsWith('#pcs')) {
    incoming.value++
    panel.value = 'export'
  }
}
onMounted(() => {
  receive()
  window.addEventListener('hashchange', receive)
  window.addEventListener('keydown', hideMenu)
})
onUnmounted(() => {
  window.removeEventListener('hashchange', receive)
  window.removeEventListener('keydown', hideMenu)
})
</script>

<template>
  <div class="studio" :class="{ collapsed, dark, 'mobile-open': mobileMenu }">
    <button v-if="mobileMenu" class="scrim" aria-label="关闭菜单" @click="mobileMenu = false"></button>
    <aside class="sidebar">
      <div class="brand">
        <img src="/mark.svg" alt="">
        <span>ProxyChain <strong>Studio</strong></span>
        <button class="icon mobile" aria-label="关闭导航" @click="mobileMenu = false"><X/></button>
      </div>
      <nav aria-label="工作台导航">
        <template v-for="(entry, index) in menu" :key="entry.label">
          <h3 v-if="index === 0 || index === 6">{{ index === 0 ? '工作空间' : '工具与帮助' }}</h3>
          <button :class="{ selected: entry.id === panel }" :title="entry.label" @click="openPage(entry.id)">
            <component :is="entry.icon"/><span>{{ entry.label }}</span>
          </button>
        </template>
      </nav>
      <div class="sidefoot">
        <button class="privacy" @click="panel = 'privacy'" title="本地隐私说明">
          <ShieldCheck/><span><b>本地处理</b><small>配置仅保存在当前页面</small></span>
        </button>
        <a class="repo" href="https://github.com/xiaonannet/proxy-chain-studio" target="_blank" rel="noopener noreferrer" title="GitHub">
          <Github/> <span>GitHub</span><small>v0.1.0</small><ArrowUpRight/>
        </a>
      </div>
    </aside>

    <div class="shell">
      <header class="topbar">
        <button class="icon desktop" aria-label="折叠或展开导航" @click="collapsed = !collapsed"><PanelLeft/></button>
        <button class="icon mobile" aria-label="展开导航" @click="mobileMenu = true"><Menu/></button>
        <span class="divider"></span>
        <button class="plain project" title="切换和管理方案" @click="panel = 'plans'">
          <FolderOpen/><span>{{ active.name }}</span><ChevronDown/>
        </button>
        <span class="grow"></span>
        <button class="plain demo" @click="newWorkspace('sample')"><Boxes/>载入示例</button>
        <span class="divider"></span>
        <button class="icon" :aria-label="dark ? '切换浅色' : '切换深色'" @click="dark = !dark"><Sun v-if="dark"/><Moon v-else/></button>
        <button class="icon" aria-label="使用指南" @click="panel = 'guide'"><CircleHelp/></button>
      </header>
      <main>
        <div class="page-heading">
          <h1>代理链工作台</h1>
          <div class="actions">
            <label class="client-picker">
              <Waypoints/><select v-model="active.client" aria-label="目标客户端">
                <option v-for="(item, key) in clients" :key="key" :value="key">{{ item.label }}</option>
              </select><ChevronDown/>
            </label>
            <button class="btn" @click="panel = 'source'"><FileUp/>导入配置</button>
            <button class="btn primary" @click="panel = 'export'"><Download/>生成配置</button>
          </div>
        </div>
        <FlowMap/>
        <div class="dashboard">
          <div class="card controls">
            <div class="section-title">
              <h2><Shuffle/>中转策略</h2>
              <button class="link" @click="panel = 'relays'">选择节点 <ChevronDown class="next"/></button>
            </div>
            <div class="mode-tabs">
              <button v-for="(title, mode) in modes" :key="mode" :aria-pressed="fields.relayMode === mode"
                @click="fields.relayMode = mode; if (mode === 'manual') panel = 'relays'">{{ title }}</button>
            </div>
            <p class="hint">
              {{ fields.relayMode === 'auto' ? '客户端定时测速，优先选择延迟较低的中转节点。' :
                fields.relayMode === 'manual' ? '在客户端手动切换中转节点，落地保持固定。' : '按节点顺序使用第一个可用中转，故障时自动切换。' }}
            </p>
            <hr>
            <div class="section-title">
              <h2><Server/>{{ exitTitle }}</h2>
              <button v-if="!rocket" class="link" @click="panel = 'url'"><Waypoints/>链接导入</button>
            </div>
            <ExitForm/>
          </div>
          <div class="card rules">
            <div class="section-title">
              <h2><Route/>分流规则</h2>
              <button class="link" @click="panel = 'rules'">管理规则 <ChevronDown class="next"/></button>
            </div>
            <div class="rule-sub"><span>经固定出口访问</span><span>{{ plan.aiDomains.length }} 个域名</span></div>
            <ServiceList compact/>
            <button class="route-row" @click="panel = 'intranet'">
              <Network/>内网直连<span>{{ plan.intranetDomains.length }} 个域名 · {{ plan.intranetCidrs.length }} 个网段</span><ChevronDown class="next"/>
            </button>
            <button class="route-row" @click="panel = 'source'">
              <Globe2/>其他流量<span>{{ rocket && !active.conf ? '默认代理' : '沿用原订阅规则' }}</span><ChevronDown class="next"/>
            </button>
          </div>
        </div>
        <button class="detector" @click="panel = 'detector'"><SearchCheck/> 试一试，输入域名检查分流去向 <ArrowUpRight/></button>
      </main>
    </div>
    <ExportPanel v-if="panel === 'export'" :key="incoming"/>
    <EditPanel v-else-if="panel" :key="panel"/>
    <div v-if="notice" role="status" class="toast">{{ notice }}</div>
  </div>
</template>
