import type { Plan } from './model'

const begin = '# >>> ProxyChain Studio'
const end = '# <<< ProxyChain Studio'
const relay = 'PCS-Relay'
const gate = 'PCS-Exit'

interface Landing {
  name: string
  group: string
}

interface Section {
  heading: string
  lines: string[]
}

// Preserve unknown sections, comments, and original order. Only regenerate our own blocks.
export function parseSections(source: string) {
  const preamble: Section = { heading: '', lines: [] }
  const sections = new Map([['', preamble]])
  let section = preamble
  let managed = false
  for (const line of source.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const clean = line.trim()
    const heading = /^\[([^\]]+)\]\s*(?:[#;].*)?$/.exec(clean)
    if (clean === begin || clean === end) {
      if ((clean === begin) === managed) throw new Error('小火箭配置的生成标记异常，请导入原始配置。')
      managed = !managed
      continue
    }
    if (managed) {
      if (heading) throw new Error('小火箭配置缺少生成区块结束标记。')
      continue
    }
    if (heading) {
      const key = heading[1]!.trim().toLowerCase()
      if (sections.has(key)) throw new Error('小火箭配置中有重复的区段，请先合并。')
      section = { heading: line, lines: [] }
      sections.set(key, section)
    } else {
      section.lines.push(line)
    }
  }
  if (managed) throw new Error('小火箭配置缺少生成区块结束标记。')
  if (source.trim() && !['general', 'proxy', 'proxy group', 'rule', 'host'].some(k => sections.has(k))) {
    throw new Error('请导入小火箭 .conf 配置文件，或留空以生成新配置。')
  }
  return sections
}

export function checkNodeName(name: string) {
  const reserved = /^(?:direct|proxy|reject(?:-.*)?|tailscale|pcs-relay|pcs-exit(?:-\d+)?)$/i
  if (!name.trim() || name.trim() !== name || /[,;#=\r\n\u2028\u2029]/.test(name) || reserved.test(name)) {
    throw new Error('请使用唯一的小火箭节点备注，避开内置策略名、换行及 , ; # = 等分隔符。')
  }
}

function groupLines(plan: Plan, names: string[], landings: Landing[]) {
  const chosen = plan.manualNode || names[0]
  const index = names.findIndex(name => name === chosen)
  if (plan.relayMode === 'manual' && index < 0) throw new Error('手动指定的中转节点已不在选择范围内。')
  const list = names.join(', ')
  const mode = plan.relayMode === 'auto' ? 'url-test' : plan.relayMode
  const policy = mode === 'manual'
    ? `select, ${list}, select=${index}`
    : `${mode}, ${list}, url=https://www.gstatic.com/generate_204, interval=300, timeout=5`

  // The device owns the chain binding. Require explicit activation after binding.
  return [
    `${relay} = ${policy}`,
    ...landings.map(({ group, name }) => `${group} = select, REJECT, ${name}, select=0`),
  ]
}

function protectedRules(plan: Plan, landings: Landing[]) {
  // A more specific domain may be bound to a different exit than its parent.
  const domains = [...plan.aiDomains].sort((a, b) => b.split('.').length - a.split('.').length)
  const mapping = plan.domainExits ?? {}
  return domains.flatMap(domain => {
    const number = Object.hasOwn(mapping, domain) ? mapping[domain] : 1
    const landing = Number.isInteger(number) ? landings[number - 1] : undefined
    return [
      `AND,((PROTOCOL,UDP),(DOMAIN-SUFFIX,${domain})),REJECT`,
      `DOMAIN-SUFFIX,${domain},${landing?.group ?? 'REJECT'}`,
    ]
  })
}

export function shadowrocketConf(plan: Plan, original: string): string {
  const sections = parseSections(original)
  const names = [...new Set(plan.relayNames)]
  const landings = [plan.exit, ...(plan.extraExits ?? [])].map(({ name }, index) => ({
    name,
    group: index === 0 ? gate : `${gate}-${index + 1}`,
  }))
  for (const name of names) checkNodeName(name)
  const relays = new Set(names.map(name => name.toLowerCase()))
  const reserved = new Set([relay.toLowerCase()])
  for (const { name, group } of landings) {
    checkNodeName(name)
    const key = name.toLowerCase()
    if (relays.has(key)) throw new Error('落地节点与中转节点需要不同的小火箭备注。')
    if (reserved.has(key)) throw new Error('小火箭的每个落地节点需要不同的备注。')
    reserved.add(key)
    reserved.add(group.toLowerCase())
  }
  if (plan.providerNames.length) {
    throw new Error('小火箭使用首页节点备注，请将代理提供器替换为中转节点名称。')
  }
  for (const id of ['proxy', 'proxy group']) {
    for (const line of sections.get(id)?.lines ?? []) {
      const entry = /^\s*([^#;=]+?)\s*=\s*([^,]*)/.exec(line)
      if (!entry) continue
      const key = entry[1]!.trim().toLowerCase()
      if (reserved.has(key)) throw new Error('原配置占用了落地节点名或 PCS 分组名，请使用唯一的首页落地节点备注。')
      if (relays.has(key) && (id === 'proxy group' || /^(direct|reject|proxy)$/i.test(entry[2]!.trim()))) {
        throw new Error('中转名称与原配置的策略冲突，请选择实际节点。')
      }
    }
  }

  const insert = (title: string, lines: string[]) => {
    const key = title.toLowerCase()
    const section = sections.get(key) ?? { heading: `[${title}]`, lines: [] }
    section.lines.unshift(begin, ...lines, end)
    sections.set(key, section)
  }
  const general = sections.get('general')
  if (general) {
    general.lines = general.lines.filter(line => !/^\s*close-if-proxy-chain-missing\s*=/i.test(line))
  }
  const notes = names.length
    ? [
        '# 在首页为每个落地节点设置唯一备注，凭据保存在手机上。',
        `# 导入并选用配置后，将每个落地节点的「代理通过」绑定到 ${relay}。`,
        '# 全局路由选「配置」，关闭「启用回退」。核对绑定后逐一启用对应落地。',
        ...landings.map(({ group, name }) => `# 将 ${group} 从 REJECT 切至「${name}」。`),
        '# 受保护域名依赖代理远端解析。更换配置或更新订阅后请重新检查绑定。',
      ]
    : ['# 缺少中转节点，所有受保护域名均已阻断。添加中转后重新生成。']
  if (plan.intranetDomains.length) {
    notes.push('# 内网 DNS 返回私有地址时，请检查「私有 IP 应答」并关闭「直连域名解析失败后使用代理」。')
  }
  insert('General', [...notes, 'close-if-proxy-chain-missing = true'])
  if (names.length) insert('Proxy Group', groupLines(plan, names, landings))

  const rules = protectedRules(plan, names.length ? landings : [])
  rules.push(...plan.intranetDomains.map(domain => `DOMAIN-SUFFIX,${domain},DIRECT`))
  rules.push(...plan.intranetCidrs.map(cidr => `IP-CIDR,${cidr},DIRECT,no-resolve`))
  insert('Rule', rules)
  const originalRules = sections.get('rule')!.lines
  if (!originalRules.some(line => /^\s*FINAL\s*,/i.test(line))) originalRules.push('FINAL,PROXY')

  if (plan.intranetDns && plan.intranetDomains.length) {
    const hosts = plan.intranetDomains.flatMap(domain => [domain, `*.${domain}`])
    const existing = sections.get('host')?.lines ?? []
    if (existing.some(line => hosts.includes(line.split('=', 1)[0]!.trim().toLowerCase()))) {
      throw new Error('原配置中有相同内网域名的 Host 记录，请保留原 DNS 或先移除冲突项。')
    }
    insert('Host', hosts.map(host => `${host} = server:${plan.intranetDns}`))
  }
  const blocks = [...sections.values()].map(({ heading, lines }) =>
    [heading, ...lines].join('\n').trim()
  )
  return blocks.filter(Boolean).join('\n\n') + '\n'
}
