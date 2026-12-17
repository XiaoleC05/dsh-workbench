// Integration: the new standalone loader row, preserved routes and prompt sections,
// shared confluence storage, in-memory-only quality counters, and optional summary hook.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

import * as plugin from '../index.js'
import { createFeatureGate, lockedFeatures, FEATURES_PATH } from '../src/features.js'
import { PREVIEW_PATH } from '../src/preview.js'

const originalHome = process.env.DSH_HOME
const homes = []
function useHome() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-personalization-'))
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

function fakeContext(options = {}) {
  const routes = new Map()
  const contexts = []
  const sections = []
  const handlers = new Map()
  const cleanups = []
  const services = {
    webServer: {
      register(route) { routes.set(route.path, route); return () => routes.delete(route.path) },
    },
    systemPrompt: {
      section(definition) { sections.push(definition); return () => {} },
      context(definition) { contexts.push(definition); return () => {} },
    },
    connection: { requestRejection: () => undefined },
    ...(options.services ?? {}),
  }
  const ctx = {
    ...services,
    get: (name) => services[name],
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, [])
      handlers.get(event).push(handler)
      return () => {}
    },
    effect(fn) {
      const out = fn()
      if (typeof out === 'function') cleanups.push(out)
      return typeof out === 'function' ? out : () => {}
    },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'personalization' } },
  }
  if (typeof options.inject === 'function') ctx.inject = options.inject
  const dispose = () => {
    for (const fn of cleanups.splice(0).reverse()) { try { fn() } catch { /* already disposed */ } }
  }
  return { ctx, routes, contexts, sections, handlers, services, cleanups, dispose }
}

function response() {
  return {
    statusCode: 0, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
  }
}

function request(method, body) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  return {
    method, headers: {},
    async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk },
  }
}

async function call(route, method, body) {
  const out = response()
  await route.handler(request(method, body), out)
  let payload = null
  try { payload = JSON.parse(out.body) } catch { payload = null }
  return { status: out.statusCode, payload, headers: out.headers, raw: out.body }
}

function walkFiles(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walkFiles(full))
    else out.push(full)
  }
  return out
}

test('the package manifest and loader row describe dsh-personalization 0.1.0', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, 'dsh-personalization')
  assert.equal(pkg.version, '0.1.0')
  assert.equal(pkg.dsh.manifestVersion, 1)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.icon, 'icon.svg')
  for (const field of ['index.js', 'client.js', 'cordis.patch.yml', 'src', 'scripts', 'locale/*.json', 'docs', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(field), 'files is missing ' + field)
  }
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /- id: personalization/)
  assert.match(patch, /name: 'dsh-personalization'/)
  assert.match(patch, /features:/)
  assert.match(patch, /profile: true/)
  assert.match(patch, /styleCards: true/)
  assert.equal(patch.includes('assist-core'), true, 'the migration comment names the old row')
  assert.doesNotMatch(patch, /^\s*- id: assist-core/m)
  const zh = JSON.parse(readFileSync(new URL('../locale/zh.json', import.meta.url), 'utf8'))
  const en = JSON.parse(readFileSync(new URL('../locale/en.json', import.meta.url), 'utf8'))
  assert.equal(zh.meta.title, '个性化')
  assert.equal(en.meta.title, 'Personalization')
  assert.equal(zh.meta.detail, 'docs/DETAIL.md')
  assert.ok(existsSync(new URL('../docs/DETAIL.md', import.meta.url)))
  const icon = readFileSync(new URL('../icon.svg', import.meta.url), 'utf8')
  assert.match(icon, /^<svg[^>]+viewBox="0 0 64 64"/)
})

test('apply mounts only the personalization surfaces and preserves prompt names, orders and routes', async () => {
  useHome()
  const harness = fakeContext()
  const result = plugin.apply(harness.ctx, {})
  assert.equal(result, undefined, 'Cordis 4.2 treats a returned object as an invalid effect')
  assert.equal(plugin.name, 'personalization')
  assert.equal(plugin.VERSION, '0.1.0')
  assert.deepEqual([...harness.routes.keys()].sort(), [
    '/assist-suite/persona',
    '/assist-suite/style',
    '/personalization/features',
    '/personalization/preview',
  ])
  assert.equal(harness.routes.has('/assist-suite/control'), false)
  assert.equal(harness.routes.has('/assist-suite/metrics'), false)
  assert.equal(harness.routes.has('/pro-prompt/optimize'), false)
  assert.deepEqual(harness.contexts.map(item => item.name), ['assist:persona-profile', 'assist:persona-style-cards'])
  assert.deepEqual(harness.contexts.map(item => item.order), [1400, 1420])
  assert.equal(harness.contexts[0].text({}), '')
  const styleSection = harness.sections.find(section => section.name === 'assist-style')
  assert.ok(styleSection, 'assist-style prompt section is still mounted')
  assert.equal(styleSection.name, 'assist-style')
  assert.equal(styleSection.order, 900)
  assert.equal(styleSection.interpolate, false)
  assert.match(styleSection.text, /按产物取风格/)
  assert.equal(styleSection.text.includes('DeepSeek'), false)
  assert.equal(styleSection.text.includes('硬规则：'), false)
  assert.equal(styleSection.text.length, 194)
  assert.equal(harness.sections.some(section => section.name === 'assist-style' && /output-quality/.test(section.name)), false)
  harness.dispose()
})

test('feature switches cover only profile/styleCards/style and persist to the personalization row', async () => {
  useHome()
  const edits = []
  const harness = fakeContext({
    services: {
      configEditor: {
        async edit(entry, change) {
          edits.push({ entry, next: change({ id: 'personalization', persona: { profile: { maxFacts: 12 } }, style: { selections: { reply: 'im-peer' } }, features: { profile: true } }) })
        },
      },
    },
  })
  assert.equal(plugin.apply(harness.ctx, { features: { profile: false, voice: false, legacy: true } }), undefined)

  const featuresRoute = harness.routes.get(FEATURES_PATH)
  const initial = await call(featuresRoute, 'GET')
  assert.equal(initial.status, 200)
  assert.deepEqual(initial.payload.data.features.map(item => item.id), ['profile', 'styleCards', 'style'])
  assert.equal(initial.payload.data.features.some(item => item.id === 'voice'), false, 'old assist-suite switch ids are ignored')
  assert.equal(initial.payload.data.features.find(item => item.id === 'profile').enabled, false)
  assert.equal(initial.payload.data.features.find(item => item.id === 'styleCards').enabled, true)

  const unknown = await call(featuresRoute, 'POST', { id: 'voice', enabled: false })
  assert.equal(unknown.status, 400)
  assert.equal(unknown.payload.error.code, 'UNKNOWN_FEATURE')

  const toggled = await call(featuresRoute, 'POST', { id: 'styleCards', enabled: false })
  assert.equal(toggled.status, 200)
  assert.equal(toggled.payload.data.features.find(item => item.id === 'styleCards').enabled, false)
  assert.equal(toggled.payload.data.persisted, true)
  assert.equal(edits.length, 1)
  assert.equal(edits[0].entry.id, 'personalization', 'writes go through ctx.fiber.entry (the new row)')
  assert.equal(edits[0].next.features.styleCards, false)
  assert.equal(edits[0].next.features.profile, false, 'the full current gate snapshot is written')
  assert.equal(edits[0].next.persona.profile.maxFacts, 12)

  const lockedHarness = fakeContext()
  assert.equal(plugin.apply(lockedHarness.ctx, { persona: { profile: { enabled: false } }, features: { profile: true } }), undefined)
  const lockedRoute = lockedHarness.routes.get(FEATURES_PATH)
  const lockedInitial = await call(lockedRoute, 'GET')
  const lockedProfile = lockedInitial.payload.data.features.find(item => item.id === 'profile')
  assert.equal(lockedProfile.enabled, false)
  assert.equal(lockedProfile.locked, true)
  const rejected = await call(lockedRoute, 'POST', { id: 'profile', enabled: true })
  assert.equal(rejected.status, 409)
  assert.equal(rejected.payload.error.code, 'FEATURE_LOCKED')
  harness.dispose()
  lockedHarness.dispose()
})

test('persona and style cards persist into the shared confluence v1 directory and a fresh mount reads them back', async () => {
  const home = useHome()
  const first = fakeContext()
  plugin.apply(first.ctx, { persona: { store: { watch: false, pollMs: 1000 } } })
  const personaRoute = first.routes.get('/assist-suite/persona')
  const empty = await call(personaRoute, 'GET')
  assert.equal(empty.status, 200)
  assert.equal(empty.payload.data.stats.facts, 0)

  const fact = await call(personaRoute, 'POST', { action: 'set', section: 'communication', key: 'answer.language', value: '中文', confidence: 0.9 })
  assert.equal(fact.status, 200)
  assert.equal(fact.payload.data.stats.facts, 1)
  const card = await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完，再给证据', tags: ['语气'] })
  assert.equal(card.status, 200)
  assert.equal(card.payload.data.stats.activeStyles, 1)

  const confluenceRoot = join(home, 'storages', 'confluence', 'v1')
  const files = walkFiles(confluenceRoot)
  assert.ok(files.some(file => /journal\.[0-9]{1,10}-[0-9a-f]{8}\.v1\.jsonl$/.test(file)), 'journal shard format must stay confluence.store/v1')
  const journal = files.filter(file => file.endsWith('.jsonl')).map(file => readFileSync(file, 'utf8')).join('\n')
  assert.match(journal, /"v":1/)
  assert.match(journal, /"type":"profile"/)
  assert.match(journal, /"type":"style"/)
  assert.match(journal, /answer\.language/)
  assert.match(journal, /一句话说完，再给证据/)

  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'engineering', area: 'comment', key: 'why', title: '注释', rule: '注释只写为什么' })
  first.dispose()
  await new Promise(resolve => setTimeout(resolve, 30))

  // A fresh context with no store.dir reads the same directory and records without migration.
  const second = fakeContext()
  plugin.apply(second.ctx, { persona: { store: { watch: false, pollMs: 1000 } } })
  const listed = await call(second.routes.get('/assist-suite/persona'), 'GET')
  assert.equal(listed.status, 200)
  assert.equal(listed.payload.data.stats.facts, 1)
  assert.equal(listed.payload.data.facts.find(item => item.key === 'answer.language').value, '中文')
  assert.equal(listed.payload.data.stats.styles, 2)
  assert.equal(listed.payload.data.stats.activeStyles, 2)
  const profileBlock = second.contexts[0].text({})
  assert.equal(profileBlock, '语言：中文')
  assert.equal(listed.payload.data.stats.facts, 1, 'only compact core language is injected; the stored fact list is unchanged')
  const cardsBlock = second.contexts[1].text({})
  assert.match(cardsBlock, /^<persona-style-cards/u)
  assert.match(cardsBlock, /一句话说完/)
  assert.equal(existsSync(join(home, 'storages', 'assist-suite')), false, 'no assist-suite metrics or audit directory may be created')
  second.dispose()
})

test('style checks stay in memory on session events and never create assist-suite metrics.json', async () => {
  const home = useHome()
  const harness = fakeContext()
  plugin.apply(harness.ctx, {})
  assert.ok(harness.handlers.has('session/event'), 'style checker subscribes to committed messages')
  const settle = text => ({ type: 'assistant/message', data: { turn: 1, step: 1, stream: [{ type: 'text-delta', index: 0, text }] } })
  for (const handler of harness.handlers.get('session/event')) {
    handler({}, settle('这套方案可以赋能团队，形成闭环。'))
    handler({}, settle('先改配置，再跑一次测试。'))
    handler({}, settle('示例：\u0060赋能\u0060 出现在代码里不算。'))
  }
  const styleRoute = harness.routes.get('/assist-suite/style')
  const got = await call(styleRoute, 'GET')
  assert.equal(got.status, 200)
  assert.equal(got.payload.data.check.checked, 3)
  assert.equal(got.payload.data.check.hits, 1)
  assert.equal(got.payload.data.check.byWord['赋能'], 1)
  assert.equal(got.payload.data.check.byWord['闭环'], 1)
  assert.equal(got.payload.data.check.commentHits, 0)
  const saved = await call(styleRoute, 'POST', { selections: { docs: 'feynman' } })
  assert.equal(saved.status, 200)
  assert.equal(saved.payload.data.selections.docs, 'feynman')
  assert.equal(saved.payload.data.persisted, false, 'no config editor -> run-only selection')
  assert.equal(existsSync(join(home, 'storages', 'assist-suite', 'metrics.json')), false)
  assert.equal(existsSync(join(home, 'storages', 'assist-suite')), false)
  harness.dispose()

  const again = fakeContext()
  plugin.apply(again.ctx, {})
  const fresh = await call(again.routes.get('/assist-suite/style'), 'GET')
  assert.equal(fresh.payload.data.check.checked, 0, 'in-memory counters reset with the process/plugin mount')
  assert.equal(fresh.payload.data.check.hits, 0)
  assert.equal(fresh.payload.data.selections.docs, 'manual', 'selections revert to the documented default without config editor')
  again.dispose()
})

test('preview combines the effective blocks, explains order, and reports conflicts', async () => {
  useHome()
  const harness = fakeContext()
  plugin.apply(harness.ctx, { persona: { profile: { minConfidence: 0.5 } }, style: {} })
  const personaRoute = harness.routes.get('/assist-suite/persona')
  await call(personaRoute, 'POST', { action: 'set', section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9 })
  await call(personaRoute, 'POST', { action: 'set', section: 'communication', key: 'style', value: '结论先行', confidence: 0.9 })
  await call(personaRoute, 'POST', { action: 'set', section: 'taste', key: 'output', value: '可执行步骤', confidence: 0.1 })
  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'a-first', title: '结论先行', rule: '先给结论。', priority: 60, enabled: true })
  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'b-second', title: '第二张', rule: '再补理由。', priority: 60, enabled: true })
  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'c-off', title: '停用卡', rule: '不注入。', priority: 90, enabled: false })
  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'engineering', area: 'comment', key: 'd-banned', title: '滥用', rule: '多用赋能这样的词。', priority: 50, enabled: true })

  const preview = await call(harness.routes.get(PREVIEW_PATH), 'GET')
  assert.equal(preview.status, 200)
  const data = preview.payload.data
  assert.deepEqual(data.sections.map(section => section.id), ['style', 'profile', 'styleCards'])
  assert.deepEqual(data.sections.map(section => section.order), [900, 1400, 1420])
  assert.deepEqual(data.sections.map(section => section.promptName), ['assist-style', 'assist:persona-profile', 'assist:persona-style-cards'])
  assert.deepEqual(data.sections.map(section => section.status), ['active', 'active', 'active'])
  assert.match(data.sections[0].text, /按产物取风格/u)
  assert.equal(data.sections[0].text.includes('DeepSeek'), false)
  assert.match(data.sections[1].text, /^偏好：结论先行$/mu)
  assert.equal(data.sections[1].text.includes('education'), false)
  assert.match(data.sections[2].text, /先给结论/)
  assert.equal(data.effective.counts.facts, 3)
  assert.equal(data.effective.counts.factsIncluded, 1)
  const low = data.effective.facts.find(fact => fact.key === 'output')
  assert.equal(low.included, false)
  assert.equal(low.reason, 'low-confidence')
  const nonCore = data.effective.facts.find(fact => fact.key === 'education')
  assert.equal(nonCore.included, false)
  assert.equal(nonCore.reason, 'non-core')
  assert.equal(data.effective.facts.find(fact => fact.key === 'style').included, true)
  assert.equal(data.effective.facts.filter(fact => fact.included).length, data.effective.counts.factsIncluded, 'preview included count must match the rendered core plan')
  assert.ok(Array.isArray(data.effective.presets[0].rules) && data.effective.presets[0].rules.length > 0, 'catalog rules stay available on demand')
  const disabled = data.effective.cards.find(card => card.key === 'c-off')
  assert.equal(disabled.included, false)
  assert.equal(disabled.reason, 'card-disabled')
  assert.equal(data.effective.cards.find(card => card.key === 'a-first').included, true)
  assert.equal(data.effective.cards.find(card => card.key === 'a-first').rank, 0)
  assert.equal(data.effective.cards.find(card => card.key === 'b-second').rank, 1)
  assert.equal(data.effective.counts.cardsIncluded, 3)
  assert.equal(data.effective.presets.length, 4)
  assert.equal(data.effective.presets.find(preset => preset.scenario === 'reply').styleId, 'im-peer')
  assert.equal(data.budgets.minConfidence, 0.5)
  assert.equal(data.budgets.profilePerSection, 3)
  assert.ok(data.budgets.chatMaxInjectChars > 0)
  const codes = data.conflicts.map(conflict => conflict.code)
  for (const code of ['profile-low-confidence', 'profile-non-core', 'cards-disabled', 'cards-priority-tie', 'card-uses-banned-word']) {
    assert.ok(codes.includes(code), 'missing conflict code ' + code + ' in ' + JSON.stringify(codes))
  }
  const banned = data.conflicts.find(conflict => conflict.code === 'card-uses-banned-word')
  assert.equal(banned.word, '赋能')
  assert.equal(banned.key, 'd-banned')

  // Turning a feature off removes its block and reports a source-off conflict, without losing data.
  const featuresRoute = harness.routes.get(FEATURES_PATH)
  const off = await call(featuresRoute, 'POST', { id: 'profile', enabled: false })
  assert.equal(off.status, 200)
  const afterOff = await call(harness.routes.get(PREVIEW_PATH), 'GET')
  const payload = afterOff.payload.data
  assert.equal(payload.sections.find(section => section.id === 'profile').status, 'off')
  assert.equal(payload.sections.find(section => section.id === 'profile').text, '')
  assert.ok(payload.conflicts.some(conflict => conflict.code === 'source-off' && conflict.source === 'profile'))
  assert.equal(payload.effective.facts.every(fact => fact.included === false), true)

  const rejected = await call(harness.routes.get(PREVIEW_PATH), 'POST')
  assert.equal(rejected.status, 405)
  harness.dispose()
})

test('the optional dshWorkbenchSummaries registration exposes live stats and degrades when absent', async () => {
  useHome()
  const registered = new Map()
  const service = {
    register(id, getter) { registered.set(id, getter); return () => registered.delete(id) },
  }
  const harness = fakeContext({ inject(names, callback) {
    assert.deepEqual(names, ['dshWorkbenchSummaries'])
    const cleanup = callback({ dshWorkbenchSummaries: service })
    return cleanup
  } })
  plugin.apply(harness.ctx, {})
  assert.equal(registered.has('personalization'), true)
  const personaRoute = harness.routes.get('/assist-suite/persona')
  await call(personaRoute, 'POST', { action: 'set', section: 'identity', key: 'role', value: '工程师' })
  await call(personaRoute, 'POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完。', enabled: true })
  for (const handler of harness.handlers.get('session/event') ?? []) {
    handler({}, { type: 'assistant/message', data: { turn: 1, step: 1, stream: [{ type: 'text-delta', index: 0, text: '这里讲赋能。' }] } })
  }
  const summary = registered.get('personalization')()
  assert.equal(summary.id, 'personalization')
  assert.equal(summary.facts, 1)
  assert.equal(summary.cards, 1)
  assert.equal(summary.activeCards, 1)
  assert.deepEqual(summary.styleSelections, { reply: 'im-peer', code: 'senior-engineer', docs: 'manual', webCopy: 'plain-product' })
  assert.equal(summary.quality.checked, 1)
  assert.equal(summary.quality.hits, 1)
  assert.match(summary.text, /画像 1 条事实/)
  assert.match(summary.text, /命中 1 次/)
  assert.equal(summary.headline, summary.text)
  assert.equal(summary.qualityChecked, 1)
  assert.equal(summary.qualityHits, 1)
  assert.equal(summary.qualityCommentHits, 0)
  assert.match(summary.styleSummary, /reply=im-peer/)
  assert.deepEqual(Object.keys(summary.features).sort(), ['profile', 'style', 'styleCards'])
  harness.dispose()

  const plain = fakeContext()
  const plainResult = plugin.apply(plain.ctx, {})
  assert.equal(plainResult, undefined)
  plain.dispose()
})

test('the gate ignores old fused config values and locks only the three documented features', () => {
  assert.deepEqual(plugin.Config({ features: { profile: false } }).features, { profile: false })
  assert.throws(() => plugin.Config({ features: { profile: 'no' } }))
  const gate = createFeatureGate({ profile: false, styleCards: 'no', style: 'yes', voice: false, answerMode: false })
  assert.equal(gate('profile'), false)
  assert.equal(gate('styleCards'), false)
  assert.equal(gate('style'), true)
  assert.deepEqual(gate.values(), { profile: false, styleCards: false, style: true })
  assert.equal(typeof gate.subscribe, 'function')
  const locked = lockedFeatures({ persona: { style: { enabled: false } }, style: { enabled: false } })
  assert.deepEqual(locked, { profile: false, styleCards: true, style: true })
  const lockedOff = lockedFeatures({ persona: { enabled: false } })
  assert.deepEqual(lockedOff, { profile: true, styleCards: true, style: false })
})
