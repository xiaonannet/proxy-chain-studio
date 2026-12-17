<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted, onUnmounted } from 'vue'
import { AlertCircle, ArrowLeft, ArrowRight, BookOpen, Boxes, Check, ChevronDown, CircleHelp,
  FolderOpen, Github, Moon, Activity, ShieldCheck, Sun, Waypoints } from 'lucide-vue-next'
import { active, current, newWorkspace, notice, panel, rocket, original, plan, sessionId } from './studio'
import { step, steps, stepErrors, goTo, missingStep, exportStep, relayMissing } from './progress'
import FlowMap from './components/FlowMap.vue'
import SourceStep from './components/SourceStep.vue'
import RelaySettings from './components/RelaySettings.vue'
import ExitForm from './components/ExitForm.vue'
import ServiceList from './components/ServiceList.vue'
import EditPanel from './components/EditPanel.vue'
import ExportPanel from './components/ExportPanel.vue'
import TestCenter from './components/TestCenter.vue'

const dark = ref(false)
const incoming = ref(0)
const sourceBusy = ref(false)
const exitBusy = ref(false)
const previewOpen = ref(false)
const attempted = ref(false)
const heading = ref<HTMLElement>()
const message = ref<HTMLElement>()
const rules = ref<InstanceType<typeof ServiceList>>()
const isFinal = computed(() => step.value === exportStep)
const showProblem = computed(() => {
  const problem = stepErrors.value[step.value]
  if (sourceBusy.value || exitBusy.value || !problem || step.value === 0 && original.value.trim()) return ''
  const hasInput = step.value === 2 && (rocket.value ? plan.value.exit.name : plan.value.exit.server)
  return attempted.value || hasInput || step.value === 3 ? problem : ''
})
const shortcuts = computed(() => steps.map((item, index) => {
  const seen = active.value.visited.includes(index)
  const currentStep = index === step.value
  const problem = !!stepErrors.value[index] && (seen || currentStep && attempted.value)
  const ready = index < exportStep && !problem && !currentStep && (seen || active.value.sample)
  return { ...item, currentStep, problem, ready }
}))

function focusHeading() {
  nextTick(() => {
    window.scrollTo({ top: 0 })
    heading.value?.focus({ preventScroll: true })
  })
}
function jump(index: number, section?: 'intranet') {
  if (sourceBusy.value || index < 0 || index > exportStep) return
  if (exitBusy.value && index >= step.value) return
  const blocked = index === exportStep && missingStep.value !== -1
  goTo(index)
  exitBusy.value = false
  previewOpen.value = false
  attempted.value = blocked
  focusHeading()
  if (blocked) nextTick(focusError)
  else if (section === 'intranet') nextTick(() => rules.value?.openIntranet())
}
function focusError() {
  const input = document.querySelector<HTMLElement>('.step-body [aria-invalid=true], .step-body input:invalid')
  const group = input?.closest('details')
  if (group) group.open = true
  input?.focus()
  message.value?.scrollIntoView({ block: 'nearest' })
}
function next() {
  if (stepErrors.value[step.value]) {
    attempted.value = true
    nextTick(focusError)
    return
  }
  jump(step.value + 1)
}
watch(active, () => {
  sourceBusy.value = exitBusy.value = previewOpen.value = attempted.value = false
  focusHeading()
})
function receive() {
  if (location.hash.startsWith('#pcs')) {
    incoming.value++
    panel.value = 'export'
  }
}
onMounted(() => {
  receive()
  window.addEventListener('hashchange', receive)
})
onUnmounted(() => window.removeEventListener('hashchange', receive))
</script>

<template>
  <div class="studio" :class="{ dark }">
    <header class="header">
      <div class="frame topbar">
        <div class="brand"><img src="/mark.svg" alt=""><span>ProxyChain <strong>Studio</strong></span></div>
        <span class="divider"></span>
        <button class="plain project" aria-label="管理方案" @click="panel = 'plans'">
          <FolderOpen/><span>{{ active.name || '未命名方案' }}</span><ChevronDown/>
        </button>
        <span class="grow"></span>
        <button class="plain privacy-link" aria-label="数据与隐私" @click="panel = 'privacy'"><ShieldCheck/><span>数据与隐私</span></button>
        <button class="plain help" aria-label="使用指南" @click="panel = 'guide'"><CircleHelp/><span>使用指南</span></button>
        <a class="icon" href="https://github.com/xiaonannet/proxy-chain-studio" target="_blank" rel="noopener noreferrer" aria-label="GitHub 仓库"><Github/></a>
        <button class="icon" :aria-label="dark ? '切换浅色' : '切换深色'" @click="dark = !dark"><Sun v-if="dark"/><Moon v-else/></button>
      </div>
    </header>
    <main class="frame">
      <div class="page-heading">
        <h1>创建代理链</h1>
        <div class="actions">
          <button class="plain sample" @click="newWorkspace('sample')"><Boxes/>载入示例</button>
          <button class="btn inspect" @click="panel = 'testing'"><Activity/>测试中心</button>
        </div>
      </div>
      <nav class="steps" aria-label="配置步骤">
        <template v-for="(entry,i) in shortcuts" :key="entry.label">
          <span v-if="i" class="step-track" :class="{ complete: shortcuts[i-1].ready }"></span>
          <button :class="{ here:entry.currentStep, ready:entry.ready, invalid:entry.problem }"
            :aria-current="entry.currentStep ? 'step' : undefined" :disabled="sourceBusy || (exitBusy && i > step)"
            :aria-label="entry.label + (entry.problem ? '，待完善' : entry.ready ? '，已完成' : '')" @click="jump(i)">
            <span class="step-icon"><Check v-if="entry.ready"/><AlertCircle v-else-if="entry.problem && !entry.currentStep"/><template v-else>{{ i + 1 }}</template></span>
            <span class="long">{{ entry.label }}</span><span class="short">{{ entry.short }}</span>
          </button>
        </template>
      </nav>

      <div v-if="active.sample" class="example-banner">
        <BookOpen/>示例使用保留地址，仅供体验。
        <button class="link" @click="current = active.sampleOrigin">返回我的方案</button>
      </div>
      <div class="layout">
        <section class="card editor" aria-labelledby="step-heading">
          <div class="section-title">
            <h2 id="step-heading" tabindex="-1" ref="heading">{{ steps[step].title }}</h2>
            <span class="step-index" aria-live="polite">第 {{ step + 1 }} / {{ steps.length }} 步</span>
          </div>
          <div class="step-body" :key="sessionId + '-' + current + '-' + step">
            <SourceStep v-if="step === 0" @busy="sourceBusy = $event"/>
            <RelaySettings v-else-if="step === 1" @source="jump(0)"/>
            <ExitForm v-else-if="step === 2" @busy="exitBusy = $event"/>
            <ServiceList ref="rules" v-else-if="step === 3"/>
            <ExportPanel v-else inline @jump="jump"/>
          </div>
          <p v-if="showProblem" class="error" ref="message" role="alert">{{ showProblem }}</p>
          <p v-else-if="relayMissing && (step === 1 || step === 2) && !rocket" class="warning">
            <AlertCircle/>当前没有合格中转，按此配置生成将阻断受保护的请求。
          </p>
          <footer class="step-actions" :class="{ pinned: !isFinal }">
            <button v-if="step" class="btn back" @click="jump(step-1)"><ArrowLeft/>上一步</button>
            <span v-else class="local"><ShieldCheck/>配置在本机生成</span>
            <button v-if="!isFinal && !exitBusy && !sourceBusy" class="btn primary next-step" @click="next">
              {{ step === exportStep - 1 ? '生成配置' : '下一步' }}
              <span v-if="step < exportStep - 1"> · {{ steps[step + 1].label }}</span><ArrowRight/>
            </button>
            <button v-else-if="isFinal" class="link" @click="jump(0)">返回第一步</button>
          </footer>
        </section>
        <aside class="live">
          <button class="preview-toggle" :aria-expanded="previewOpen" @click="previewOpen = !previewOpen">
            <Waypoints/>{{ previewOpen ? '收起链路预览' : '查看链路预览' }}<ChevronDown/>
          </button>
          <div :class="{ expanded: previewOpen }" class="preview-content">
            <FlowMap :step="step" :busy="sourceBusy || exitBusy" @jump="jump"/>
          </div>
        </aside>
      </div>
    </main>
    <ExportPanel v-if="panel === 'export'" :key="incoming"/>
    <TestCenter v-else-if="panel === 'testing'" :busy="sourceBusy || exitBusy" @jump="jump"/>
    <EditPanel v-else-if="panel" :key="panel" :section="panel"/>
    <div v-if="notice" role="status" class="toast">{{ notice }}</div>
  </div>
</template>
