import { computed, reactive, ref, toRaw } from 'vue'
import { validatePlan } from './engine/inputs'
import { egressHost } from './engine/egress'
import { mihomoCandidates, mihomoYaml, parseConfig, vergeScript } from './engine/mihomo'
import type { Client, Plan } from './engine/model'
import { shadowrocketConf } from './engine/shadowrocket'

export const clients = {
  verge: { label: 'Clash Verge Rev', format: '扩展脚本', extension: 'js' },
  mihomo: { label: 'Mihomo / Clash', format: '完整配置', extension: 'yaml' },
  shadowrocket: { label: 'Shadowrocket', format: '小火箭配置', extension: 'conf' },
}
export const modes = { auto: '自动优选', manual: '手动选择', fallback: '故障切换' }
export const services = [
  { name: 'OpenAI', sub: 'ChatGPT · Codex · Sora', domains: ['openai.com', 'chatgpt.com', 'oaistatic.com', 'oaiusercontent.com', 'sora.com'] },
  { name: 'Claude', sub: 'Claude Code · Anthropic', domains: [
    'claude.ai', 'claude.com', 'clau.de', 'anthropic.com', 'claudeusercontent.com', 'claude.app',
    'claudemcpclient.com', 'claudemcpcontent.com', 'anthropic.auth0.com', 'anthropic.com.cdn.cloudflare.net',
    'servd-anthropic-website.b-cdn.net', 'anthropic-com.ghost.io',
  ] },
  { name: 'Gemini', sub: 'Google AI Studio', domains: ['gemini.google.com', 'aistudio.google.com', 'ai.google.dev', 'generativelanguage.googleapis.com'] },
  { name: 'GitHub Copilot', sub: 'Copilot Chat · API', domains: ['githubcopilot.com', 'copilot.github.com', 'copilot.githubusercontent.com', 'copilot-proxy.githubusercontent.com'] },
  { name: 'Cursor', sub: 'Anysphere', domains: ['cursor.com', 'cursor.sh', 'anysphere.co'] },
  { name: 'Grok', sub: 'xAI', domains: ['grok.com', 'x.ai'] },
  { name: 'Kiro', sub: 'Amazon Q', domains: ['kiro.dev', 'amazonq.aws.dev'] },
  { name: 'Perplexity', sub: 'Search · API', domains: ['perplexity.ai', 'pplx.ai'] },
  { name: 'OpenRouter', sub: 'API', domains: ['openrouter.ai'] },
  { name: 'Hugging Face', sub: 'Hub · Inference', domains: ['huggingface.co', 'hf.co'] },
  { name: 'DeepSeek', sub: 'Chat · API', domains: ['deepseek.com'] },
  { name: 'hCaptcha', sub: '共享验证码服务', domains: ['hcaptcha.com'] },
]
export const lanRanges = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']

export interface ImportInfo {
  url: string
  fileName: string
  importedAt: number
  skipped: number
  fromList: boolean
}

export function blankWorkspace(name: string) {
  return {
    name, client: 'verge' as Client, yaml: '', conf: '', manualNames: '', rocketExit: '',
    // Import metadata stays outside Plan. Neither scripts nor transfer codes serialize it.
    sources: {} as Partial<Record<'yaml' | 'conf' | 'names', ImportInfo>>,
    rocketCandidates: [] as string[],
    step: 0, visited: [] as number[], sample: false, sampleOrigin: 0, testEgress: false,
    selected: services.slice(0, 3).map(service => service.name),
    customDomains: '', privateDomains: '', ranges: lanRanges.join('\n'),
    plan: {
      exit: { type: 'socks5', name: '住宅出口', server: '', port: 1080, username: '', password: '' },
      relayMode: 'auto', manualNode: '', relayNames: [], providerNames: [],
      aiDns: 'https://1.1.1.1/dns-query', intranetDns: 'system',
    } as Omit<Plan, 'aiDomains' | 'intranetDomains' | 'intranetCidrs'>,
  }
}

export const workspaces = reactive([blankWorkspace('默认方案')])
export const current = ref(0)
export const active = computed(() => workspaces[current.value])
export const client = computed(() => active.value.client)
export const rocket = computed(() => client.value === 'shadowrocket')
export const original = computed(() => rocket.value ? active.value.conf : active.value.yaml)
export const sourceKey = computed(() => rocket.value ? 'conf' : 'yaml')
export const fields = computed(() => active.value.plan)
export const exit = computed(() => fields.value.exit)
export const splitList = (value: string) => value.split(/[\s,，;；]+/).filter(Boolean)
export const lines = (value: string) => [...new Set(value.split(/[\n,，]+/).map(n => n.trim()).filter(Boolean))]

export const plan = computed<Plan>(() => {
  const w = active.value
  const domains = services.filter(s => w.selected.includes(s.name)).flatMap(s => s.domains)
  if (w.testEgress) domains.push(egressHost)
  const shared = {
    ...w.plan,
    aiDomains: [...new Set([...domains, ...splitList(w.customDomains)])],
    intranetDomains: splitList(w.privateDomains),
    intranetCidrs: splitList(w.ranges),
  }
  if (!rocket.value) return shared
  return {
    ...shared, exit: { ...shared.exit, name: w.rocketExit }, aiDns: '',
    relayNames: lines(w.manualNames), providerNames: [], manualNode: '',
  }
})

export type Panel = 'testing' | 'export' | 'guide' | 'plans' | 'privacy'
export const panel = ref<Panel>()
export const notice = ref('')
let noticeTimer: ReturnType<typeof setTimeout>
export function notify(message: string) {
  notice.value = message
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 3300)
}

export function newWorkspace(kind: 'blank' | 'copy' | 'sample') {
  const w = kind === 'copy' ? structuredClone(toRaw(active.value)) : blankWorkspace('新方案')
  if (kind === 'copy') w.name += ' 副本'
  if (kind === 'sample') {
    w.sampleOrigin = active.value.sample ? active.value.sampleOrigin : current.value
    w.sample = true
    w.name = '示例方案'
    w.client = client.value
    w.plan.exit = { ...w.plan.exit, server: '203.0.113.10', name: '美国住宅 A' }
    w.yaml = [
      'mode: rule', 'mixed-port: 7890', 'proxies:',
      '  - { name: 香港 01, type: socks5, server: 192.0.2.11, port: 1080 }',
      '  - { name: 东京 02, type: socks5, server: 192.0.2.12, port: 1080 }',
      '  - { name: 新加坡 03, type: socks5, server: 192.0.2.13, port: 1080 }',
      'proxy-groups:', '  - { name: 原订阅, type: select, proxies: [香港 01, 东京 02, 新加坡 03] }',
      'rules:', '  - DOMAIN-SUFFIX,example.org,DIRECT', '  - MATCH,原订阅',
    ].join('\n')
    w.rocketExit = '美国住宅 A'
    w.manualNames = '香港 01\n东京 02\n新加坡 03'
    w.privateDomains = 'corp.example'
    w.conf = '[General]\n\n[Rule]\nFINAL,PROXY'
    notify('已在单独的方案中载入示例。示例地址仅用于演示。')
  }
  const base = w.name
  let i = 2
  while (workspaces.some(item => item.name === w.name)) w.name = base + ' ' + i++
  workspaces.push(w)
  current.value = workspaces.length - 1
  panel.value = undefined
}

export function toggleService(name: string) {
  const set = new Set(active.value.selected)
  if (set.has(name)) set.delete(name)
  else set.add(name)
  active.value.selected = [...set]
}

export function removeCurrentWorkspace() {
  const removed = current.value
  if (removed === 0) return
  // Synchronous watchers must always see a valid active workspace.
  current.value = 0
  workspaces.splice(removed, 1)
  for (const workspace of workspaces) {
    if (workspace.sampleOrigin === removed) workspace.sampleOrigin = 0
    if (workspace.sampleOrigin > removed) workspace.sampleOrigin--
  }
}

// Keep potentially large YAML parses independent of form edits and live previews.
const parsedYaml = computed(() => {
  try { return parseConfig(active.value.yaml) }
  catch { return undefined }
})
export const candidates = computed(() => {
  if (rocket.value) {
    const names = new Set(active.value.rocketCandidates)
    let inside = false
    for (const line of active.value.conf.split('\n')) {
      if (/^\s*\[/.test(line)) inside = /^\s*\[Proxy\]/i.test(line)
      const name = /^\s*([^#;=]+?)\s*=/.exec(line)?.[1]?.trim()
      if (inside && name) names.add(name)
    }
    return { nodes: [...names], providers: [] as string[] }
  }
  try {
    return mihomoCandidates({ exit: { server: exit.value.server }, relayNames: [], providerNames: [] }, parsedYaml.value || {})
  } catch {
    return { nodes: [] as string[], providers: [] as string[] }
  }
})

export interface Output {
  client: Client
  text: string
  compact: string
  warning: string
}

export function relayUnavailable(normalized: Plan) {
  if (rocket.value) return normalized.relayNames.length === 0
  if (!original.value.trim()) return client.value === 'mihomo'
  const { nodes, providers } = mihomoCandidates(normalized, original.value)
  return !nodes.length && !providers.length
}

export function generate(): Output {
  const normalized = validatePlan(plan.value, client.value)
  const source = original.value
  let warning = ''
  let text = ''
  if (rocket.value) {
    text = shadowrocketConf(normalized, source)
    if (relayUnavailable(normalized)) warning = '未设置中转名称，已阻断全部受保护域名。'
  } else {
    if (client.value === 'mihomo' && !source.trim()) throw new Error('请先导入原始 YAML，以保留原订阅的节点和规则。')
    if (relayUnavailable(normalized)) warning = '该配置没有符合条件的中转，受保护域名将被阻断。'
    text = client.value === 'verge' ? vergeScript(normalized) : mihomoYaml(normalized, source)
  }
  return { text, client: client.value, compact: client.value === 'verge' ? JSON.stringify(normalized) : text, warning }
}
