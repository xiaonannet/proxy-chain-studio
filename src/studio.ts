import { computed, reactive, ref, toRaw } from 'vue'
import { presetDomains, services } from './servicePresets'
import { validatePlan } from './engine/inputs'
import { egressHost, egressUrl } from './engine/egress'
import { mihomoCandidates, mihomoYaml, parseConfig, vergeScript } from './engine/mihomo'
import type { Client, Plan } from './engine/model'
import { shadowrocketConf } from './engine/shadowrocket'

export const clients = {
  verge: { label: 'Clash Verge Rev', format: '扩展脚本', extension: 'js' },
  mihomo: { label: 'Mihomo / Clash', format: '完整配置', extension: 'yaml' },
  shadowrocket: { label: 'Shadowrocket', format: '小火箭配置', extension: 'conf' },
}
export const modes = { auto: '自动优选', manual: '手动选择', fallback: '故障切换' }
export { services } from './servicePresets'
export const lanRanges = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']

export interface ImportInfo {
  url: string
  fileName: string
  importedAt: number
  skipped: number
  notices: number
  fromList: boolean
}

export function newExit(name: string): Plan['exit'] {
  return { type: 'socks5', name, server: '', port: 1080, username: '', password: '' }
}

export function blankWorkspace(name: string) {
  const primaryId = 'exit-1'
  return {
    name, client: 'verge' as Client, yaml: '', conf: '', manualNames: '', rocketExit: '',
    primaryId, nextExitId: 2,
    additional: [] as { id: string; node: Plan['exit']; rocketName: string; domains: string }[],
    serviceTargets: {} as Record<string, string>,
    testExit: primaryId,
    // Import metadata stays outside Plan. Neither scripts nor transfer codes serialize it.
    sources: {} as Partial<Record<'yaml' | 'conf' | 'names', ImportInfo>>,
    rocketCandidates: [] as string[],
    step: 0, visited: [] as number[], sample: false, sampleOrigin: 0, testEgress: true,
    // OpenAI and Claude sign-in pages may require a Cloudflare challenge.
    selected: ['OpenAI', 'Claude', 'Gemini', 'Cloudflare 验证'],
    customDomains: '', privateDomains: '', ranges: lanRanges.join('\n'), publicIps: '',
    privateDnsServers: 'system',
    additionalDnsPolicies: [] as { id: number; domains: string; servers: string }[],
    privateFakeIpDomains: '',
    privateHosts: '',
    plan: {
      exit: newExit('住宅出口'),
      relayMode: 'auto', manualNode: '', relayNames: [], providerNames: [],
      aiDns: 'https://1.1.1.1/dns-query', intranetDns: 'system',
    } as Omit<Plan, 'aiDomains' | 'intranetDomains' | 'intranetCidrs' | 'directIps'>,
  }
}

export const workspaces = reactive([blankWorkspace('默认方案')])
export const current = ref(0)
export const sessionId = ref(0)
export const active = computed(() => workspaces[current.value])
export const client = computed(() => active.value.client)
export const rocket = computed(() => client.value === 'shadowrocket')
export const original = computed(() => rocket.value ? active.value.conf : active.value.yaml)
export const sourceKey = computed(() => rocket.value ? 'conf' : 'yaml')
export const fields = computed(() => active.value.plan)
export const exit = computed(() => fields.value.exit)
export const exits = computed(() => {
  const w = active.value
  if (rocket.value) return [newExit(w.rocketExit), ...w.additional.map(item => newExit(item.rocketName))]
  return [w.plan.exit, ...w.additional.map(item => item.node)]
})
// Workspace IDs survive edits, imports and removals. Only the exported Plan uses positions.
export const exitIds = computed(() => [active.value.primaryId, ...active.value.additional.map(item => item.id)])
const exitPositions = computed(() => new Map(exitIds.value.map((id, index) => [id, index + 1])))
export const egressAssignment = computed(() => ({
  host: egressHost, url: egressUrl, exit: exitPositions.value.get(active.value.testExit) ?? -1,
}))
export function exitLabel(index: number) {
  const node = exits.value[index - 1]
  if (!node) return '请选择落地'
  return node.name.trim() || '未命名落地 ' + index
}
export function addExit() {
  const w = active.value
  let suffix = w.additional.length + 2
  while (exits.value.some(item => item.name === '落地 ' + suffix)) suffix++
  w.additional.push({ id: 'exit-' + w.nextExitId++, node: newExit('落地 ' + suffix), rocketName: '', domains: '' })
}
export function removeExit(id: string) {
  const w = active.value
  const index = w.additional.findIndex(item => item.id === id)
  const item = w.additional[index]
  if (!item || item.domains.trim() || w.selected.some(service => w.serviceTargets[service] === id)) return false
  w.additional.splice(index, 1)
  for (const [name, target] of Object.entries(w.serviceTargets)) {
    if (target === id) delete w.serviceTargets[name]
  }
  if (w.testExit === id) w.testExit = w.primaryId
  return true
}
export const splitList = (value: string) => value.split(/[\s,，;；]+/).filter(Boolean)
export const lines = (value: string) => [...new Set(value.split(/[\n,，]+/).map(n => n.trim()).filter(Boolean))]

export const serviceGroups = computed(() => services.filter(service => active.value.selected.includes(service.name)))

export const plan = computed<Plan>(() => {
  const w = active.value
  const bindings = new Map<string, number>()
  let needsAssignments = w.additional.length > 0
  function bind(domains: string[], id: string) {
    // An unknown ID must fail validation even in a single-exit workspace.
    const index = exitPositions.value.get(id) ?? -1
    if (index < 0) needsAssignments = true
    for (const name of domains) {
      // Zero marks an ambiguity. Validation prevents export until it is resolved.
      bindings.set(name, bindings.has(name) && bindings.get(name) !== index ? 0 : index)
    }
  }
  for (const service of serviceGroups.value) bind(presetDomains(service, w.selected), w.serviceTargets[service.name] ?? w.primaryId)
  bind(splitList(w.customDomains), w.primaryId)
  for (const item of w.additional) bind(splitList(item.domains), item.id)
  if (w.testEgress) {
    bind([egressHost], w.testExit)
  }
  const [primary, ...extraExits] = exits.value
  const privateDnsServers = lines(w.privateDnsServers)
  const dnsPolicies = [
    ...(rocket.value
      ? w.plan.intranetDns && splitList(w.privateDomains).length
        ? [{ domains: splitList(w.privateDomains), servers: [w.plan.intranetDns] }] : []
      : privateDnsServers.length && splitList(w.privateDomains).length
        ? [{ domains: splitList(w.privateDomains), servers: privateDnsServers }] : []),
    ...w.additionalDnsPolicies.map(item => ({
      domains: splitList(item.domains),
      servers: lines(item.servers),
    })),
  ]
  const shared = {
    ...w.plan,
    exit: primary,
    ...(extraExits.length ? { extraExits } : {}),
    ...(needsAssignments ? { domainExits: Object.fromEntries(bindings) } : {}),
    aiDomains: [...bindings.keys()],
    intranetDomains: splitList(w.privateDomains),
    intranetCidrs: splitList(w.ranges),
    directIps: splitList(w.publicIps),
    intranetDns: rocket.value ? w.plan.intranetDns : '',
    dnsPolicies,
    fakeIpRealDomains: splitList(w.privateFakeIpDomains),
    hostMappingLines: w.privateHosts.split(/\r?\n/).map(line => line.trim()).filter(Boolean),
  }
  if (!rocket.value) return shared
  return {
    ...shared, aiDns: '',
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
    w.additional.push({
      id: 'exit-' + w.nextExitId++,
      node: { ...newExit('美国住宅 B'), server: '203.0.113.20' }, rocketName: '美国住宅 B', domains: '',
    })
    w.serviceTargets.Claude = w.additional[0].id
    w.manualNames = '香港 01\n东京 02\n新加坡 03'
    w.privateDomains = 'corp.example'
    w.conf = '[General]\n\n[Rule]\nFINAL,PROXY'
  }
  const base = w.name
  let i = 2
  while (workspaces.some(item => item.name === w.name)) w.name = base + ' ' + i++
  workspaces.push(w)
  current.value = workspaces.length - 1
  panel.value = undefined
}

export function toggleServices(names: string[]) {
  const set = new Set(active.value.selected)
  const clear = names.every(name => set.has(name))
  for (const name of names) {
    if (clear) set.delete(name)
    else set.add(name)
  }
  active.value.selected = [...set]
}

export function toggleService(name: string) {
  toggleServices([name])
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

export function clearSession() {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('默认方案'))
  // Remount draft editors so pending imports are cancelled and uncommitted secrets are dropped too.
  sessionId.value++
  panel.value = undefined
  notify('本页的方案和凭据已清空')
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
    return mihomoCandidates({
      exit: { server: exit.value.server },
      extraExits: active.value.additional.map(item => ({ server: item.node.server })),
      relayNames: [], providerNames: [], includeNotices: true,
    }, parsedYaml.value || {})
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

export function generate(confirmedRocketExits: readonly string[] = []): Output {
  const normalized = validatePlan(plan.value, client.value)
  const source = original.value
  let warning = ''
  let text = ''
  if (rocket.value) {
    text = shadowrocketConf(normalized, source, confirmedRocketExits)
    if (relayUnavailable(normalized)) warning = '未设置中转名称，已阻断全部受保护域名。'
  } else {
    if (client.value === 'mihomo' && !source.trim()) throw new Error('请先导入原始 YAML，以保留原订阅的节点和规则。')
    if (relayUnavailable(normalized)) warning = '该配置没有符合条件的中转，受保护域名将被阻断。'
    text = client.value === 'verge' ? vergeScript(normalized) : mihomoYaml(normalized, source)
  }
  return { text, client: client.value, compact: client.value === 'verge' ? JSON.stringify(normalized) : text, warning }
}
