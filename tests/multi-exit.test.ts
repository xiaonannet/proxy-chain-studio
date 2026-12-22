import { beforeEach, describe, expect, it } from 'vitest'
import { egressHost, secondaryEgressHost } from '../src/engine/egress'
import { resolveRoute, validatePlan } from '../src/engine/inputs'
import { stepErrors } from '../src/progress'
import { active, addExit, blankWorkspace, current, generate, newWorkspace, plan, removeExit, workspaces } from '../src/studio'

beforeEach(() => {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('测试'))
  newWorkspace('sample')
})

describe('multi-exit workspaces', () => {
  it('numbers additional exits consistently when adding or removing the middle one', () => {
    current.value = 0
    addExit()
    addExit()
    expect(active.value.additional.map(item => item.node.name)).toEqual(['落地 2', '落地 3'])
    expect(removeExit(2)).toBe(true)
    expect(active.value.additional[0].node.name).toBe('落地 2')
  })

  it('keeps the example bindings through a relay change and a script plan round trip', () => {
    active.value.plan.relayMode = 'manual'
    active.value.plan.manualNode = '东京 02'
    const decoded = validatePlan(JSON.parse(generate().compact), 'verge')
    expect(resolveRoute('api.openai.com', decoded)).toBe(1)
    expect(resolveRoute('api.anthropic.com', decoded)).toBe(2)
    expect(resolveRoute('claude.ai', decoded)).toBe(2)
    expect(resolveRoute('gemini.google.com', decoded)).toBe(1)
    expect(resolveRoute('git.corp.example', decoded)).toBe('direct')
    expect(resolveRoute('mail.google.com', decoded)).toBe('original')
  })

  it('allows a child override but blocks conflicting bindings for the same normalized suffix', () => {
    const second = active.value.additional[0]
    second.domains = 'https://API.OpenAI.com/v1'
    expect(resolveRoute('api.openai.com', plan.value)).toBe(2)
    expect(resolveRoute('openai.com', plan.value)).toBe(1)
    for (const value of ['openai.com', '*.OPENAI.COM', 'https://OpenAI.com/']) {
      second.domains = value
      expect(stepErrors.value[3]).toMatch(/同一域名/)
      expect(generate).toThrow(/同一域名/)
    }
  })

  it('prevents export with an invalid target or a duplicate landing name', () => {
    active.value.serviceTargets.Claude = 3
    expect(generate).toThrow(/有效的落地/)
    active.value.serviceTargets.Claude = 2
    active.value.additional[0].node.name = active.value.plan.exit.name.toLowerCase()
    expect(stepErrors.value[2]).toMatch(/落地 2.*名称/)
    expect(generate).toThrow(/名称/)
  })

  it('protects bound exits and keeps service and probe targets attached when renumbering a copy', () => {
    expect(removeExit(1)).toBe(false)
    expect(removeExit(2)).toBe(false)
    newWorkspace('copy')
    addExit()
    const w = active.value
    w.additional[1].node.server = '203.0.113.30'
    w.serviceTargets.Claude = 3
    w.testEgress = true
    w.testPrimary = 3
    w.testExit = 3
    w.additional[0].domains = 'custom.example'
    expect(removeExit(2)).toBe(false)
    w.additional[0].domains = ''
    expect(removeExit(2)).toBe(true)
    expect(resolveRoute('claude.ai', plan.value)).toBe(2)
    expect(resolveRoute(egressHost, plan.value)).toBe(2)
    expect(resolveRoute('ip-api.com', plan.value)).toBe(2)
    expect(resolveRoute(secondaryEgressHost, plan.value)).toBe(2)
    expect(resolveRoute('ip.net.coffee', plan.value)).toBe(2)
    expect(plan.value.extraExits?.[0].server).toBe('203.0.113.30')
    current.value = 1
    expect(plan.value.extraExits?.[0].server).toBe('203.0.113.20')
    expect(resolveRoute(secondaryEgressHost, plan.value)).toBe(2)
    expect(resolveRoute(egressHost, plan.value)).toBe(1)
  })

  it('maps both websites and their automated probes independently across all available exits', () => {
    current.value = 0
    expect(resolveRoute('ip-api.com', plan.value)).toBe(1)
    expect(resolveRoute('ip.net.coffee', plan.value)).toBe(1)
    current.value = 1
    addExit()
    active.value.additional[1].node.server = '203.0.113.30'
    active.value.testPrimary = 3
    active.value.testExit = 1
    expect(resolveRoute('demo.ip-api.com', plan.value)).toBe(3)
    expect(resolveRoute(egressHost, plan.value)).toBe(3)
    expect(resolveRoute('ip.net.coffee', plan.value)).toBe(1)
    expect(resolveRoute(secondaryEgressHost, plan.value)).toBe(1)
    expect(resolveRoute('api.anthropic.com', plan.value)).toBe(2)
    active.value.testEgress = false
    expect(resolveRoute('ip-api.com', plan.value)).toBe('original')
    expect(resolveRoute('ip.net.coffee', plan.value)).toBe('original')
  })
})
