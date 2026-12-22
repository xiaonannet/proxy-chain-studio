import { checkSource } from './progress'
import { mihomoCandidates } from './engine/mihomo'
import { parseNodeList } from './engine/nodeList'
import { checkNodeName } from './engine/shadowrocket'
import { active, client } from './studio'
import type { Client } from './engine/model'

type ImportData =
  | { key: 'yaml' | 'conf'; text: string }
  | { key: 'names'; names: string[] }

// Resolve and validate the whole response before touching a working configuration.
export function prepareImport(target: Client, decoded: string) {
  const config = target === 'shadowrocket' && /^\s*\[(?:general|rule|proxy|proxy group|host)\]/im.test(decoded)
  const list = config ? undefined : parseNodeList(decoded, true)
  const text = list?.yaml ?? decoded
  const summary = checkSource(config ? 'shadowrocket' : 'mihomo', text)
  if (summary.error) throw new Error(summary.error)
  let data: ImportData
  let skipped = list?.skipped ?? 0
  if (target === 'shadowrocket' && !config) {
    // The app owns these nodes. Only offer usable remarks in the relay picker.
    const pool = mihomoCandidates({ exit: { server: '' }, relayNames: [], providerNames: [], includeNotices: true }, text)
    const names = pool.nodes.filter(name => {
      try { checkNodeName(name); return !name.includes('://') && !name.includes('，') }
      catch { return false }
    })
    if (!names.length) throw new Error('未找到可选的中转备注，请在小火箭中添加订阅，再手动填写首页节点备注。')
    skipped += summary.nodeCount - names.length
    data = { key: 'names', names: [...new Set(names)] }
  } else {
    data = { key: config ? 'conf' : 'yaml', text }
  }
  return { data, fromList: !!list, skipped, notices: list?.notices ?? 0 }
}

export function applyImport(decoded: string, url = '', fileName = '') {
  const { data, fromList, skipped, notices } = prepareImport(client.value, decoded)
  const workspace = active.value
  if (data.key === 'names') workspace.rocketCandidates = data.names
  else workspace[data.key] = data.text
  workspace.sources[data.key] = { url, fileName, importedAt: Date.now(), fromList, skipped, notices }
  return data.key
}

export function removeImport(key: 'yaml' | 'conf' | 'names') {
  if (key === 'names') active.value.rocketCandidates = []
  else active.value[key] = ''
  delete active.value.sources[key]
}
