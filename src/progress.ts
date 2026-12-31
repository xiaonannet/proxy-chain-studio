import { computed } from 'vue'
import type { Client } from './engine/model'
import { routes, validateDnsSettings, validateExits, validateRelays } from './engine/inputs'
import { mihomoCandidates, parseConfig } from './engine/mihomo'
import { parseSections, checkNodeName, shadowrocketConf } from './engine/shadowrocket'
import { active, candidates, client, original, plan, rocket } from './studio'

export function checkSource(target: Client, source: string) {
  const empty = { error: '', nodeCount: 0, providerCount: 0, ruleCount: 0 }
  if (source.length > 4 * 1024 * 1024) return { ...empty, error: '文件超过 4 MB，请精简后导入。' }
  if (!source.trim()) return { ...empty, error: target === 'mihomo' ? '请先导入用于合并的 YAML 文件。' : '' }
  try {
    if (target === 'shadowrocket') {
      const sections = parseSections(source)
      const count = (key: string) => sections.get(key)?.lines.filter(l => /^\s*[^#;\s]/.test(l)).length ?? 0
      return { ...empty, nodeCount: count('proxy'), ruleCount: count('rule') }
    }
    const data = parseConfig(source)
    if (!['proxies', 'proxy-providers', 'rules', 'proxy-groups'].some(key => key in data)) {
      throw new Error('请导入含节点或规则的 Clash / Mihomo YAML 文件。')
    }
    const providers = data['proxy-providers'] ?? {}
    if (typeof providers !== 'object' || Array.isArray(providers)) throw new Error('节点提供器需要使用 YAML 映射。')
    for (const key of ['proxies', 'rules', 'proxy-groups']) {
      if (key in data && !Array.isArray(data[key])) throw new Error(key + ' 需要使用 YAML 列表。')
    }
    const list = (key: string) => Array.isArray(data[key]) ? data[key].length : 0
    return { error: '', nodeCount: list('proxies'), providerCount: Object.keys(providers).length, ruleCount: list('rules') }
  } catch (err) {
    return { ...empty, error: (err as Error).message }
  }
}

export const sourceInfo = computed(() => checkSource(client.value, original.value))
export const routeSummary = computed(() => {
  try { return routes({ ...plan.value }) }
  catch { return undefined }
})
export const selectedRelays = computed(() => {
  const { relayNames, providerNames } = plan.value
  if (rocket.value || !original.value.trim()) return { nodes: relayNames, providers: providerNames }
  const all = candidates.value
  if (!relayNames.length && !providerNames.length) {
    try { return mihomoCandidates(plan.value, original.value) }
    catch { return { nodes: [], providers: [] } }
  }
  return {
    nodes: all.nodes.filter(name => relayNames.includes(name)),
    providers: all.providers.filter(name => providerNames.includes(name)),
  }
})

export const relayMissing = computed(() => {
  if (sourceInfo.value.error || (client.value === 'verge' && !original.value.trim())) return false
  return !selectedRelays.value.nodes.length && !selectedRelays.value.providers.length
})

function validationMessage(check: () => void) {
  try { check(); return '' }
  catch (error) { return (error as Error).message }
}

export const stepErrors = computed(() => {
  const data = plan.value
  const relay = validationMessage(() => {
    validateRelays({ ...data })
    if (rocket.value) {
      data.relayNames.forEach(checkNodeName)
      if (!data.relayNames.length) throw new Error('请填写至少一个小火箭首页的中转节点备注。')
    }
    if (data.manualNode && data.relayMode === 'manual' && original.value.trim() && !selectedRelays.value.providers.length
      && !selectedRelays.value.nodes.includes(data.manualNode)) throw new Error('手动首选节点已失效，请重新选择。')
  })
  const exit = validationMessage(() => {
    if (rocket.value && !data.exit.name.trim()) throw new Error('请填写小火箭首页的落地节点备注。')
    const landings = validateExits({ ...data }, client.value)
    if (!rocket.value) return
    for (const node of landings) {
      checkNodeName(node.name)
      if (data.relayNames.some(name => name.toLowerCase() === node.name.toLowerCase())) {
        throw new Error('中转和落地不能是同一个节点，请检查备注。')
      }
    }
  })
  const rules = validationMessage(() => {
    validateDnsSettings({ ...data }, client.value)
  })
  const errors = [sourceInfo.value.error, relay, exit, rules, '']
  if (rocket.value && !errors.some(Boolean)) {
    const reason = validationMessage(() => { shadowrocketConf(data, original.value) })
    if (reason) errors[/DNS|Host/.test(reason) ? 3 : /落地/.test(reason) ? 2 : 1] = reason
  }
  return errors
})

export const step = computed(() => active.value.step)
export const steps = [
  { label: '客户端与订阅', short: '客户端', title: '选择客户端与订阅' },
  { label: '中转节点', short: '中转', title: '选择中转节点' },
  { label: '落地节点', short: '落地', title: '配置落地节点' },
  { label: '分流规则', short: '分流', title: '设置分流规则' },
  { label: '生成与导出', short: '导出', title: '生成与导出' },
]
export const exportStep = steps.length - 1
export const missingStep = computed(() => stepErrors.value.findIndex(Boolean))

// Revisiting a step preserves edits. Export always leads to the first unresolved field.
export function goTo(requested: number) {
  const workspace = active.value
  const next = requested === exportStep && missingStep.value >= 0 ? missingStep.value : requested
  if (!workspace.visited.includes(step.value)) workspace.visited.push(step.value)
  workspace.step = next
}
