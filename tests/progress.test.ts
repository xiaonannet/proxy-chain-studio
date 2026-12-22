import { beforeEach, describe, expect, it } from 'vitest'
import { readTransfer, secureTransferLink } from '../src/engine/transfer'
import { shadowrocketSelections } from '../src/engine/shadowrocket'
import { active, blankWorkspace, clearSession, current, generate, newWorkspace, panel, sessionId, workspaces } from '../src/studio'
import { checkSource, exportStep, goTo, missingStep, relayMissing, routeSummary, selectedRelays,
  sourceInfo, step, stepErrors } from '../src/progress'

beforeEach(() => {
  current.value = 0
  workspaces.splice(0, workspaces.length, blankWorkspace('测试'))
})

describe('guided configuration', () => {
  it('clears default and copied credentials and forces a clean draft editor', () => {
    active.value.yaml = 'sensitive profile'
    active.value.plan.exit.password = 'fixture'
    newWorkspace('copy')
    active.value.conf = 'private config'
    panel.value = 'privacy'
    const before = sessionId.value
    clearSession()
    expect(current.value).toBe(0)
    expect(workspaces).toEqual([blankWorkspace('默认方案')])
    expect(sessionId.value).toBe(before + 1)
    expect(panel.value).toBeUndefined()
  })

  it('leads a blank Verge plan to the missing field and rechecks earlier edits', () => {
    goTo(exportStep)
    expect(step.value).toBe(2)
    active.value.plan.exit.server = '203.0.113.10'
    goTo(exportStep)
    expect(step.value).toBe(exportStep)
    expect(generate().text).toContain('function main')
    goTo(2)
    active.value.plan.exit.username = 'demo'
    goTo(exportStep)
    expect(step.value).toBe(2)
    expect(stepErrors.value[2]).toContain('密码')
  })

  it('recomputes relay eligibility after changing the source and the landing server', () => {
    active.value.client = 'mihomo'
    goTo(exportStep)
    expect(step.value).toBe(0)
    active.value.yaml = 'proxies: [{ name: test, type: socks5, server: 192.0.2.10, port: 1080 }]\nrules: [ "MATCH,DIRECT" ]'
    expect(sourceInfo.value).toMatchObject({ nodeCount: 1, providerCount: 0, ruleCount: 1 })
    expect(selectedRelays.value.nodes).toEqual(['test'])
    active.value.plan.exit.server = '192.0.2.10'
    expect(relayMissing.value).toBe(true)
    expect(generate().warning).toContain('阻断')
    active.value.yaml = 'rules: bad'
    expect(missingStep.value).toBe(0)
  })

  it('uses a separate .conf and on-device relay and exit when switching to Shadowrocket', () => {
    active.value.yaml = 'bad'
    active.value.client = 'shadowrocket'
    active.value.conf = '[Rule]\nFINAL,PROXY'
    goTo(exportStep)
    expect(step.value).toBe(1)
    active.value.manualNames = 'Tokyo'
    active.value.rocketExit = 'Tokyo'
    goTo(exportStep)
    expect(step.value).toBe(2)
    active.value.rocketExit = 'Residential'
    expect(missingStep.value).toBe(-1)
    expect(generate().text).toContain('PCS-Relay')
    active.value.client = 'mihomo'
    expect(missingStep.value).toBe(0)
  })

  it('keeps the Shadowrocket preselection local to one export, including the QR payload', async () => {
    active.value.client = 'shadowrocket'
    newWorkspace('sample')
    const normal = generate()
    const chosen = generate([active.value.additional[0].rocketName])
    expect(chosen.compact).toBe(chosen.text)
    expect(chosen.text).toContain('select=1, policy-select-name=美国住宅 B')
    expect(chosen.text).toContain('美国住宅 A, select=0, policy-select-name=REJECT')
    const packet = await secureTransferLink({ client: chosen.client, text: chosen.compact }, 'https://studio.example/')
    const received = await readTransfer(new URL(packet.link).hash, packet.code)
    expect(received.text).toBe(chosen.text)
    expect(shadowrocketSelections(received.text).map(entry => entry.preselected)).toEqual([false, true])
    expect(generate()).toEqual(normal)
    active.value.client = 'mihomo'
    expect(generate(['美国住宅 B'])).toEqual(generate())
  })

  it('updates normalized domain counts, flags overlaps and restores each plan’s progress', () => {
    goTo(3)
    const count = routeSummary.value!.aiDomains.length
    active.value.customDomains = 'TEST.example\nhttps://test.example/path'
    expect(routeSummary.value!.aiDomains).toHaveLength(count + 1)
    active.value.privateDomains = 'vpn.test.example'
    expect(stepErrors.value[3]).toMatch(/重叠/)
    newWorkspace('sample')
    expect(step.value).toBe(0)
    expect(missingStep.value).toBe(-1)
    current.value = active.value.sampleOrigin
    expect(step.value).toBe(3)
    expect(active.value.privateDomains).toBe('vpn.test.example')
  })

  it('keeps missing mandatory data distinct from optional source imports', () => {
    expect(checkSource('verge', '').error).toBe('')
    expect(checkSource('shadowrocket', '').error).toBe('')
    expect(checkSource('mihomo', '').error).toMatch(/YAML/)
    expect(checkSource('mihomo', 'unrelated: ok').error).toBeTruthy()
    expect(checkSource('shadowrocket', 'proxies: []').error).toBeTruthy()
  })

  it('enables both probe sites by default and allows disabling them per workspace', () => {
    newWorkspace('sample')
    for (const target of ['verge', 'mihomo', 'shadowrocket'] as const) {
      active.value.client = target
      active.value.testEgress = true
      expect(generate().text).toContain('api64.ipify.org')
      expect(generate().text).toContain('ip-api.com')
      expect(generate().text).toContain('ip.net.coffee')
      expect(routeSummary.value?.aiDomains).toContain('api64.ipify.org')
      active.value.testEgress = false
      expect(generate().text).not.toContain('api64.ipify.org')
      expect(generate().text).not.toContain('ip.net.coffee')
    }
    active.value.testEgress = false
    current.value = 0
    expect(active.value.testEgress).toBe(true)
  })
})
