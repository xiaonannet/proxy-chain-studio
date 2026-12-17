import { beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { resolveRoute } from '../src/engine/inputs'
import { filterPresets, serviceCategories } from '../src/servicePresets'
import {
  active, addExit, blankWorkspace, current, generate, newWorkspace, plan, services, toggleService, toggleServices, workspaces,
} from '../src/studio'

const presets = [
  { name: 'Google', exit: 2, domains: ['google.com', 'google.com.hk'] },
  { name: 'YouTube', exit: 1, domains: [
    'youtube.com', 'youtu.be', 'googlevideo.com', 'ytimg.com', 'youtube-nocookie.com', 'youtubei.googleapis.com',
  ] },
  { name: 'Gemini', exit: 3, domains: [
    'gemini.google.com', 'aistudio.google.com', 'ai.google.dev', 'generativelanguage.googleapis.com',
  ] },
]

beforeEach(() => {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('测试'))
  newWorkspace('sample')
})

function selectPresets() {
  addExit()
  const w = active.value
  w.additional[1].node.server = '203.0.113.30'
  w.additional[1].rocketName = '住宅 C'
  w.selected = presets.map(item => item.name)
  for (const { name, exit } of presets) w.serviceTargets[name] = exit
  return w
}

describe('service categories', () => {
  it('only toggles the requested category and remembers assignments after reselection', () => {
    const common = serviceCategories.find(category => category.name === '常用服务')!.items.map(item => item.name)
    const initial = [...active.value.selected]
    toggleService('Google')
    active.value.serviceTargets.Google = 2
    toggleServices(common)
    expect(new Set(active.value.selected)).toEqual(new Set([...initial, ...common]))
    toggleServices(common)
    expect(active.value.selected).toEqual(initial)
    toggleServices(common)
    expect(resolveRoute('www.google.com', plan.value)).toBe(2)
    expect(resolveRoute('claude.ai', plan.value)).toBe(2)
    expect(resolveRoute('www.reddit.com', plan.value)).toBe('original')
  })

  it('finds local aliases, domain fragments and subdomains without changing the plan', () => {
    const names = (query: string) => filterPresets(query).flatMap(group => group.items.map(item => item.name))
    expect(names(' 谷歌 ')).toEqual(['Google'])
    expect(names('油管')).toEqual(['YouTube'])
    expect(names('YTIMG')).toEqual(['YouTube'])
    expect(names('r1.googlevideo.com')).toEqual(['YouTube'])
    expect(names('unmatched.invalid')).toEqual([])
    expect(names('')).toEqual(services.map(item => item.name))
    expect(active.value.selected).toEqual(['OpenAI', 'Claude', 'Gemini'])
  })

  it('allows all presets on independent exits without duplicating or overmatching shared domains', () => {
    const names = services.map(item => item.name)
    const domains = services.flatMap(item => item.domains)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set(domains).size).toBe(domains.length)
    toggleServices(names)
    active.value.serviceTargets.Google = 2
    active.value.serviceTargets.GitHub = 2
    expect(resolveRoute('github.com', plan.value)).toBe(2)
    expect(resolveRoute('copilot.github.com', plan.value)).toBe(1)
    expect(resolveRoute('other.googleapis.com', plan.value)).toBe('original')
    expect(resolveRoute('other.googleusercontent.com', plan.value)).toBe('original')
    expect(resolveRoute('other.github.io', plan.value)).toBe('original')
    for (const client of ['mihomo', 'verge', 'shadowrocket'] as const) {
      active.value.client = client
      expect(generate().warning).toBe('')
    }
    toggleServices(names)
    expect(active.value.selected).toEqual([])
  })
})

describe('Google, YouTube and Gemini presets', () => {
  it('keeps the default selection in blank and sample workspaces', () => {
    const defaults = ['OpenAI', 'Claude', 'Gemini']
    expect(workspaces[0].selected).toEqual(defaults)
    expect(active.value.selected).toEqual(defaults)
    expect(resolveRoute('gemini.google.com', plan.value)).toBe(1)
    expect(resolveRoute('mail.google.com', plan.value)).toBe('original')
    expect(resolveRoute('www.youtube.com', plan.value)).toBe('original')
  })

  it('routes each preset and its subdomains to its own exit, with the most specific suffix first', () => {
    const w = selectPresets()
    for (const { name, domains, exit } of presets) {
      expect(services.find(service => service.name === name)?.domains).toEqual(expect.arrayContaining(domains))
      for (const domain of domains) {
        expect(resolveRoute(domain, plan.value)).toBe(exit)
        expect(resolveRoute('sub.' + domain, plan.value)).toBe(exit)
      }
    }
    w.customDomains = 'mail.google.com api.gemini.google.com'
    expect(resolveRoute('mail.google.com', plan.value)).toBe(1)
    expect(resolveRoute('api.gemini.google.com', plan.value)).toBe(1)
    expect(resolveRoute('gemini.google.com', plan.value)).toBe(3)
    expect(resolveRoute('www.google.com', plan.value)).toBe(2)
    expect(resolveRoute('notgoogle.com', plan.value)).toBe('original')
  })

  it('toggles each service independently and falls back to the next matching suffix', () => {
    selectPresets()
    toggleService('Google')
    expect(resolveRoute('mail.google.com', plan.value)).toBe('original')
    expect(resolveRoute('www.google.com.hk', plan.value)).toBe('original')
    expect(resolveRoute('aistudio.google.com', plan.value)).toBe(3)
    expect(resolveRoute('i.ytimg.com', plan.value)).toBe(1)
    toggleService('Google')
    toggleService('Gemini')
    expect(resolveRoute('gemini.google.com', plan.value)).toBe(2)
    expect(resolveRoute('www.youtube.com', plan.value)).toBe(1)
    toggleService('YouTube')
    expect(resolveRoute('www.youtube.com', plan.value)).toBe('original')
    expect(resolveRoute('mail.google.com', plan.value)).toBe(2)
  })

  it('blocks conflicting assignments of the same normalized preset domain', () => {
    const w = selectPresets()
    for (const domain of ['google.com', '*.GOOGLE.COM', 'https://Gemini.Google.com/app']) {
      w.customDomains = domain
      expect(generate).toThrow(/同一域名/)
    }
  })

  it('keeps TCP and DNS on the same exit and rejects UDP before original rules in Mihomo and Verge', () => {
    const w = selectPresets()
    w.client = 'mihomo'
    const config = parse(generate().text)
    w.client = 'verge'
    const run = new Function(generate().text + '\nreturn main')()
    expect(run(parse(w.yaml))).toEqual(config)
    expect(config.rules).toEqual([
      'SUB-RULE,(NETWORK,udp),PCS · UDP', 'SUB-RULE,(NETWORK,tcp),PCS · TCP', ...parse(w.yaml).rules,
    ])
    const tcp = config['sub-rules']['PCS · TCP']
    for (const { domains, exit } of presets) {
      const group = exit === 1 ? 'PCS · 固定出口' : 'PCS · 固定出口 ' + exit
      for (const domain of domains) {
        expect(tcp).toContain(`DOMAIN-SUFFIX,${domain},${group}`)
        expect(config['sub-rules']['PCS · UDP']).toContain(`DOMAIN-SUFFIX,${domain},REJECT`)
        expect(config.dns['nameserver-policy']['+.' + domain]).toBe(w.plan.aiDns + '#' + group)
      }
    }
    expect(tcp.indexOf('DOMAIN-SUFFIX,gemini.google.com,PCS · 固定出口 3'))
      .toBeLessThan(tcp.indexOf('DOMAIN-SUFFIX,google.com,PCS · 固定出口 2'))
  })

  it('orders Shadowrocket UDP blocks and exit rules ahead of the original rules and preserves DNS', () => {
    const w = selectPresets()
    w.client = 'shadowrocket'
    w.conf = '[General]\ndns-server = system\n[Rule]\nDOMAIN-SUFFIX,example.org,DIRECT\nFINAL,PROXY'
    const text = generate().text
    expect(text).toContain('dns-server = system')
    expect(text).not.toContain(w.plan.aiDns)
    expect(text).toContain('DOMAIN-SUFFIX,example.org,DIRECT\nFINAL,PROXY')
    for (const { domains, exit } of presets) {
      const group = exit === 1 ? 'PCS-Exit' : 'PCS-Exit-' + exit
      for (const domain of domains) {
        const rule = `DOMAIN-SUFFIX,${domain},${group}\n`
        expect(text).toContain(`AND,((PROTOCOL,UDP),(DOMAIN-SUFFIX,${domain})),REJECT\n` + rule)
        expect(text.indexOf(rule)).toBeLessThan(text.indexOf('DOMAIN-SUFFIX,example.org,DIRECT'))
      }
    }
    expect(text.indexOf('DOMAIN-SUFFIX,gemini.google.com,PCS-Exit-3'))
      .toBeLessThan(text.indexOf('DOMAIN-SUFFIX,google.com,PCS-Exit-2'))
  })
})
