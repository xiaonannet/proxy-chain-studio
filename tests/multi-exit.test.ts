import { beforeEach, describe, expect, it } from 'vitest'
import { egressHost } from '../src/engine/egress'
import { resolveRoute, validatePlan } from '../src/engine/inputs'
import { stepErrors } from '../src/progress'
import { active, addExit, blankWorkspace, current, exitLabel, generate, newWorkspace, plan, removeExit, workspaces } from '../src/studio'

beforeEach(() => {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('测试'))
  newWorkspace('sample')
})

describe('multi-exit workspaces', () => {
  it('preserves the surviving node name when removing the middle exit', () => {
    current.value = 0
    addExit()
    addExit()
    expect(active.value.additional.map(item => item.node.name)).toEqual(['落地 2', '落地 3'])
    expect(removeExit(active.value.additional[0].id)).toBe(true)
    expect(active.value.additional[0].node.name).toBe('落地 3')
  })

  it('shows the current node name even when it contains the server address', () => {
    const w = active.value
    w.plan.exit.name = ' 新加坡-' + w.plan.exit.server + ' '
    expect(exitLabel(1)).toBe('新加坡-203.0.113.10')
    expect(exitLabel(2)).toBe('美国住宅 B')
    w.client = 'shadowrocket'
    w.additional[0].rocketName = '东京住宅'
    expect(exitLabel(2)).toBe('东京住宅')
    w.additional[0].rocketName = '  '
    expect(exitLabel(2)).toBe('未命名落地 2')
    expect(resolveRoute('claude.ai', plan.value)).toBe(2)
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
    active.value.serviceTargets.Claude = 'missing-id'
    expect(generate).toThrow(/有效的落地/)
    active.value.serviceTargets.Claude = active.value.additional[0].id
    active.value.additional[0].node.name = active.value.plan.exit.name.toLowerCase()
    expect(stepErrors.value[2]).toMatch(/美国住宅 a.*名称/)
    expect(generate).toThrow(/名称/)
  })

  it('protects bound exits and keeps service and probe targets attached after removing a middle exit in a copy', () => {
    expect(removeExit(active.value.primaryId)).toBe(false)
    expect(removeExit(active.value.additional[0].id)).toBe(false)
    newWorkspace('copy')
    addExit()
    const w = active.value
    const [middle, target] = w.additional
    target.node.server = '203.0.113.30'
    w.serviceTargets.Claude = target.id
    w.testEgress = true
    w.testExit = target.id
    target.node.name = '香港住宅'
    target.domains = 'custom-target.example'
    w.additional[0].domains = 'custom.example'
    expect(removeExit(middle.id)).toBe(false)
    w.additional[0].domains = ''
    expect(removeExit(middle.id)).toBe(true)
    expect(resolveRoute('claude.ai', plan.value)).toBe(2)
    expect(resolveRoute(egressHost, plan.value)).toBe(2)
    expect(plan.value.extraExits?.[0].server).toBe('203.0.113.30')
    addExit()
    const added = w.additional[1]
    added.node.server = '203.0.113.40'
    expect(new Set([w.primaryId, middle.id, target.id, added.id]).size).toBe(4)
    expect(w.serviceTargets.Claude).toBe(target.id)
    expect(w.testExit).toBe(target.id)
    expect(exitLabel(2)).toBe('香港住宅')
    const decoded = validatePlan(JSON.parse(generate().compact), 'verge')
    expect(decoded.extraExits?.[0].name).toBe('香港住宅')
    for (const host of ['claude.ai', egressHost, 'custom-target.example']) {
      expect(resolveRoute(host, decoded)).toBe(2)
    }
    current.value = 1
    expect(plan.value.extraExits?.[0].server).toBe('203.0.113.20')
    expect(resolveRoute(egressHost, plan.value)).toBe(1)
  })

  it('maps the single verification site to any selected exit', () => {
    current.value = 0
    expect(resolveRoute(egressHost, plan.value)).toBe(1)
    current.value = 1
    addExit()
    active.value.additional[1].node.server = '203.0.113.30'
    active.value.testExit = active.value.additional[1].id
    expect(resolveRoute(egressHost, plan.value)).toBe(3)
    expect(resolveRoute('api.anthropic.com', plan.value)).toBe(2)
    expect(resolveRoute('ip-api.com', plan.value)).toBe('original')
    active.value.testExit = active.value.primaryId
    expect(resolveRoute(egressHost, plan.value)).toBe(1)
    active.value.testEgress = false
    expect(resolveRoute(egressHost, plan.value)).toBe('original')
  })
})
