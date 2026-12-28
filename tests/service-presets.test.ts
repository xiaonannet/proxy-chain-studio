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
  const ids = [w.primaryId, ...w.additional.map(item => item.id)]
  for (const { name, exit } of presets) w.serviceTargets[name] = ids[exit - 1]
  return w
}

describe('service categories', () => {
  it('only toggles the requested category and remembers assignments after reselection', () => {
    const common = serviceCategories.find(category => category.name === '常用服务')!.items.map(item => item.name)
    const initial = [...active.value.selected]
    toggleService('Google')
    active.value.serviceTargets.Google = active.value.additional[0].id
    toggleServices(common)
    expect(new Set(active.value.selected)).toEqual(new Set([...initial, ...common]))
    toggleServices(common)
    expect(active.value.selected).toEqual(initial.filter(name => !common.includes(name)))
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
    expect(names('cf 人机验证')).toEqual(['Cloudflare 验证'])
    expect(names('challenges.cloudflare.com')).toEqual(['Cloudflare 验证'])
    expect(active.value.selected).toEqual(['OpenAI', 'Claude', 'Gemini', 'Cloudflare 验证'])
  })

  it('allows all presets on independent exits without duplicating or overmatching shared domains', () => {
    const names = services.map(item => item.name)
    const domains = services.flatMap(item => item.domains)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set(domains).size).toBe(domains.length)
    toggleServices(names)
    active.value.serviceTargets.Google = active.value.additional[0].id
    active.value.serviceTargets.GitHub = active.value.additional[0].id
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

describe('AI presets', () => {
  const owner = (host: string) => services.filter(service =>
    service.domains.some(domain => host === domain || host.endsWith('.' + domain))).map(service => service.name)

  it('covers every AI site in the Net.Coffee routing test', () => {
    for (const host of [
      'anthropic.com', 'claude.ai', 'chatgpt.com', 'openai.com', 'sora.com', 'grok.com', 'pixpix.com',
      'www.perplexity.ai', 'midjourney.com', 'mistral.ai', 'poe.com', 'deepl.com', 'notion.so',
    ]) expect(owner(host), host).toHaveLength(1)
  })

  it('keeps the companion domains of one product on the same exit', () => {
    const products = {
      'Meta AI / Muse': ['muse.ai', 'www.meta.ai', 'vibes.ai', 'x.metaaiusercontent.com', 'dev.meta.ai'],
      Gemini: ['gemini.google.com', 'aistudio.google.com', 'alkalimakersuite-pa.clients6.google.com', 'generativelanguage.googleapis.com'],
      Kling: ['kling.ai', 's16-kling.klingai.com'], Runway: ['runway.com', 'app.runwayml.com'], Suno: ['suno.com', 'cdn2.suno.ai'],
      PixPix: ['pixpix.com', 'static.pixpix.media'], 'Together AI': ['api.together.ai', 'api.together.xyz'],
    }
    const names = Object.keys(products)
    active.value.selected = ['Google', ...names]
    for (const name of names) active.value.serviceTargets[name] = active.value.additional[0].id
    for (const host of Object.values(products).flat()) expect(resolveRoute(host, plan.value), host).toBe(2)
    for (const host of ['www.google.com', 'mail.google.com']) expect(resolveRoute(host, plan.value)).toBe(1)
    for (const host of ['www.meta.com', 'x.com', 'storage.googleapis.com', 's3.amazonaws.com']) expect(resolveRoute(host, plan.value)).toBe('original')
  })

  it('finds Muse by name and keeps new AI presets opt-in', () => {
    const names = (query: string) => filterPresets(query).flatMap(group => group.items.map(item => item.name))
    for (const query of ['muse', 'Meta AI', 'www.muse.ai']) expect(names(query)).toEqual(['Meta AI / Muse'])
    expect(resolveRoute('muse.ai', plan.value)).toBe('original')
  })
})

describe('Cloudflare challenge preset', () => {
  it('sends only the challenge host through the selected exit by default', () => {
    expect(resolveRoute('challenges.cloudflare.com', plan.value)).toBe(1)
    active.value.serviceTargets['Cloudflare 验证'] = active.value.additional[0].id
    expect(resolveRoute('challenges.cloudflare.com', plan.value)).toBe(2)
    for (const host of ['cloudflare.com', 'dash.cloudflare.com', 'cdnjs.cloudflare.com', 'one.one.one.one']) {
      expect(resolveRoute(host, plan.value)).toBe('original')
    }
    toggleService('Cloudflare 验证')
    expect(resolveRoute('challenges.cloudflare.com', plan.value)).toBe('original')
  })
})

describe('reCAPTCHA preset', () => {
  it('stays off by default because it shares a host with Google Search', () => {
    expect(active.value.selected).not.toContain('reCAPTCHA')
    toggleService('reCAPTCHA')
    active.value.serviceTargets.reCAPTCHA = active.value.additional[0].id
    for (const host of ['www.google.com', 'recaptcha.google.com', 'www.recaptcha.net']) expect(resolveRoute(host, plan.value)).toBe(2)
    for (const host of ['mail.google.com', 'www.gstatic.com']) expect(resolveRoute(host, plan.value)).toBe('original')
  })

  it('never moves Google hosts away from the exit chosen for Google', () => {
    toggleServices(['Google', 'reCAPTCHA'])
    active.value.serviceTargets.Google = active.value.additional[0].id
    for (const host of ['www.google.com', 'recaptcha.google.com']) expect(resolveRoute(host, plan.value)).toBe(2)
    expect(resolveRoute('www.recaptcha.net', plan.value)).toBe(1)
    expect(generate().warning).toBe('')
  })
})

describe('Google, YouTube and Gemini presets', () => {
  it('keeps the default selection in blank and sample workspaces', () => {
    const defaults = ['OpenAI', 'Claude', 'Gemini', 'Cloudflare 验证']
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
