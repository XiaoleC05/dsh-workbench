// Preview edge cases: per-section limits, character budgets, and config-driven
// statuses (inject:false, enabled:false) beyond the happy path.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

import * as plugin from '../index.js'

const originalHome = process.env.DSH_HOME
const homes = []
function useHome() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-personalization-preview-'))
  homes.push(dir)
  process.env.DSH_HOME = dir
  return dir
}
after(async () => {
  await new Promise(resolve => setTimeout(resolve, 50))
  for (const dir of homes) rmSync(dir, { recursive: true, force: true })
  if (originalHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = originalHome
})

function fakeContext() {
  const routes = new Map()
  const contexts = []
  const sections = []
  const cleanups = []
  const services = {
    webServer: { register(route) { routes.set(route.path, route); return () => routes.delete(route.path) } },
    systemPrompt: { section(definition) { sections.push(definition); return () => {} }, context(definition) { contexts.push(definition); return () => {} } },
    connection: { requestRejection: () => undefined },
  }
  const ctx = {
    ...services,
    get: name => services[name],
    on: () => () => {},
    effect(fn) {
      const out = fn()
      if (typeof out === 'function') cleanups.push(out)
      return typeof out === 'function' ? out : () => {}
    },
    logger: { info() {}, warn() {}, error() {}, debug() {} }, fiber: { entry: { id: 'personalization' } },
  }
  const dispose = () => {
    for (const fn of cleanups.splice(0).reverse()) { try { fn() } catch { /* already disposed */ } }
  }
  return { ctx, routes, contexts, sections, cleanups, dispose }
}
function response() {
  return { statusCode: 0, headers: {}, body: '', setHeader(n, v) { this.headers[n.toLowerCase()] = v }, end(t) { if (typeof t === 'string') this.body += t } }
}
function request(method, body) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  return { method, headers: {}, async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk } }
}
async function call(route, method, body) {
  const out = response()
  await route.handler(request(method, body), out)
  return { status: out.statusCode, payload: JSON.parse(out.body) }
}

test('preview reports per-section, profile budget and channel budget truncation', async () => {
  useHome()
  const harness = fakeContext()
  assert.equal(plugin.apply(harness.ctx, { persona: { profile: { maxInjectChars: 200, minConfidence: 0.3 }, style: { maxInjectCharsChat: 100, maxInjectCharsEngineering: 100 } } }), undefined)
  const persona = harness.routes.get('/assist-suite/persona')
  const longValue = '很长的画像事实内容'.repeat(3)
  for (const section of ['identity', 'personality', 'communication', 'habits', 'boundaries', 'taste']) {
    for (let index = 0; index < 4; index += 1) {
      const confidences = [0.9, 0.8, 0.7, 0.6]
      const result = await call(persona, 'POST', { action: 'set', section, key: 'k' + index, value: longValue + section + index, confidence: confidences[index] })
      assert.equal(result.status, 200, JSON.stringify(result.payload))
    }
  }
  await call(persona, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'a-short', title: '短规则', rule: '先给结论。', priority: 90, enabled: true })
  await call(persona, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'b-long', title: '长规则', rule: '很长的规则内容'.repeat(30), priority: 10, enabled: true })

  const preview = await call(harness.routes.get('/personalization/preview'), 'GET')
  assert.equal(preview.status, 200)
  const data = preview.payload.data
  const codes = data.conflicts.map(item => item.code)
  assert.ok(codes.includes('profile-section-limit'), JSON.stringify(codes))
  assert.ok(codes.includes('profile-budget'), JSON.stringify(codes))
  assert.ok(codes.includes('cards-budget'), JSON.stringify(codes))
  const limited = data.conflicts.find(item => item.code === 'profile-section-limit')
  assert.equal(limited.count, 3, 'one fact per always-on core section (communication, taste, boundaries) exceeds the 3-per-section limit')
  assert.equal(limited.limit, 3)
  assert.ok(data.effective.facts.filter(fact => fact.reason === 'non-core').length > 0, 'identity/personality/habits-other facts stay stored but do not enter the core prompt')
  const budget = data.conflicts.find(item => item.code === 'profile-budget')
  assert.ok(budget.count > 0)
  assert.equal(budget.budget, 200)
  assert.ok(data.effective.counts.factsIncluded > 0)
  assert.ok(data.effective.counts.factsIncluded < data.effective.counts.facts)
  assert.equal(data.effective.facts.filter(fact => fact.included).length, data.effective.counts.factsIncluded)
  assert.equal(data.effective.facts.filter(fact => fact.reason === 'budget').length, budget.count)
  assert.equal(data.effective.facts.filter(fact => fact.reason === 'section-limit').length, limited.count)
  const shortCard = data.effective.cards.find(card => card.key === 'a-short')
  const longCard = data.effective.cards.find(card => card.key === 'b-long')
  assert.equal(shortCard.included, true)
  assert.equal(longCard.included, false)
  assert.equal(longCard.reason, 'budget')
  assert.equal(data.conflicts.find(item => item.code === 'cards-budget').count, 1)
  assert.equal(data.sections.find(section => section.id === 'profile').text.includes(longValue.slice(0, 10)), true)
  assert.ok(data.sections.find(section => section.id === 'profile').text.length <= 210)
  harness.dispose()
})

test('preview reports inject:false and style.enabled:false as disabled sources without losing data', async () => {
  useHome()
  const seedHarness = fakeContext()
  plugin.apply(seedHarness.ctx, { persona: { store: { watch: false, pollMs: 1000 } } })
  const seedPersona = seedHarness.routes.get('/assist-suite/persona')
  await call(seedPersona, 'POST', { action: 'set', section: 'identity', key: 'role', value: '工程师' })
  await call(seedPersona, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完。', enabled: true })
  seedHarness.dispose()
  await new Promise(resolve => setTimeout(resolve, 30))

  const noInjectHarness = fakeContext()
  plugin.apply(noInjectHarness.ctx, { persona: { profile: { inject: false }, style: { inject: false } } })
  const preview = await call(noInjectHarness.routes.get('/personalization/preview'), 'GET')
  assert.equal(preview.status, 200)
  const data = preview.payload.data
  assert.equal(data.sections.find(section => section.id === 'profile').status, 'not-injected')
  assert.equal(data.sections.find(section => section.id === 'profile').text, '')
  assert.equal(data.sections.find(section => section.id === 'styleCards').status, 'not-injected')
  assert.equal(data.sections.find(section => section.id === 'styleCards').text, '')
  assert.ok(data.conflicts.some(item => item.code === 'source-not-injected' && item.source === 'profile'))
  assert.ok(data.conflicts.some(item => item.code === 'source-not-injected' && item.source === 'styleCards'))
  assert.equal(data.effective.facts.every(fact => fact.included === false && fact.reason === 'not-injected'), true)
  const listed = await call(noInjectHarness.routes.get('/assist-suite/persona'), 'GET')
  assert.equal(listed.payload.data.stats.facts, 1, 'data remains in the store when injection is off')
  noInjectHarness.dispose()

  const styleOffHarness = fakeContext()
  plugin.apply(styleOffHarness.ctx, { style: { enabled: false } })
  const styleFlags = await call(styleOffHarness.routes.get('/personalization/features'), 'GET')
  const styleFlag = styleFlags.payload.data.features.find(item => item.id === 'style')
  assert.equal(styleFlag.enabled, false)
  assert.equal(styleFlag.locked, true)
  const offPreview = await call(styleOffHarness.routes.get('/personalization/preview'), 'GET')
  const offData = offPreview.payload.data
  assert.equal(offData.sections.find(section => section.id === 'style').status, 'locked')
  assert.equal(offData.sections.find(section => section.id === 'style').text, '')
  assert.ok(offData.conflicts.some(item => item.code === 'source-locked' && item.source === 'style'))
  assert.equal(offData.effective.presets.every(preset => preset.enabled === false), true)
  styleOffHarness.dispose()
})

test('preview still responds when the persona module is disabled entirely', async () => {
  useHome()
  const harness = fakeContext()
  assert.equal(plugin.apply(harness.ctx, { persona: { enabled: false } }), undefined)
  assert.equal(harness.routes.has('/assist-suite/persona'), false)
  assert.equal(harness.routes.has('/personalization/preview'), true)
  const preview = await call(harness.routes.get('/personalization/preview'), 'GET')
  assert.equal(preview.status, 200)
  const data = preview.payload.data
  assert.equal(data.sections.find(section => section.id === 'profile').status, 'locked')
  assert.equal(data.sections.find(section => section.id === 'styleCards').status, 'locked')
  assert.deepEqual(data.effective.facts, [])
  assert.deepEqual(data.effective.cards, [])
  assert.equal(data.sections.find(section => section.id === 'style').status, 'active')
  harness.dispose()
})
