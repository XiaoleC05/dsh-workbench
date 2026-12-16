// Fused-entry integration: one plugin, four modules, one registration surface.
//
// Runs the real root entry with a service double, so a restructured tree that
// loses a module, a tool, a route or the runtime skill fails here first.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

import * as plugin from '../index.js'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

// Keep every integration write (metrics, audit, persona, model status) inside a disposable home.
const testHome = mkdtempSync(join(tmpdir(), 'assist-plugin-home-'))
process.env.DSH_HOME = testHome
after(async () => {
  // Let fire-and-forget counter writes settle before removing their directory.
  await new Promise(resolve => setTimeout(resolve, 100))
  rmSync(testHome, { recursive: true, force: true })
})

function fakeContext(serviceOverrides = {}) {
  const tools = new Map()
  const skills = []
  const events = []
  const handlers = new Map()
  const routes = new Map()
  const sections = []
  const contexts = []
  const services = {
    tools: {
      register(definition) {
        const name = definition.name ?? definition.id ?? 'tool-' + String(tools.size)
        tools.set(name, definition)
        return () => tools.delete(name)
      },
    },
    webServer: {
      getOrigin: () => 'http://127.0.0.1:1',
      register(route) {
        routes.set(route.path, route)
        return () => routes.delete(route.path)
      },
    },
    skills: {
      register(definition) {
        skills.push(definition)
        return () => {}
      },
    },
    connection: { requestRejection: () => undefined },
    systemPrompt: {
      section(definition) {
        sections.push(definition)
        return () => {}
      },
      context(definition) {
        contexts.push(definition)
        return () => {}
      },
    },
    ...serviceOverrides,
  }
  // A real Cordis context exposes services both as properties and through get().
  const ctx = {
    ...services,
    get: (name) => services[name],
    on(event, handler) {
      events.push(event)
      if (typeof handler === 'function') {
        if (!handlers.has(event)) handlers.set(event, [])
        handlers.get(event).push(handler)
      }
      return () => {}
    },
    effect: (fn) => fn(),
    logger: { info() {}, warn() {}, error() {} },
    fiber: { entry: { id: 'assist-core' } },
  }
  return { ctx, tools, skills, events, handlers, routes, sections, contexts, services }
}

test('the fused entry registers profile and style-card context without model memory tools', async () => {
  const harness = fakeContext()
  await plugin.apply(harness.ctx, { persona: {}, proPrompt: {} })

  assert.equal(harness.tools.size, 0, 'no model-facing memory tools remain: ' + [...harness.tools.keys()].join(', '))
  assert.deepEqual(harness.contexts.map(item => item.name), ['assist:persona-profile', 'assist:persona-style-cards'])
  assert.equal(harness.contexts[0].order, 1400)
  assert.equal(harness.contexts[1].order, 1420)
  assert.equal(typeof harness.contexts[0].text, 'function')
  assert.equal(harness.contexts[0].text({}), '', 'an empty profile injects nothing')

  for (const path of [
    '/assist-suite/persona',
    '/pro-prompt/status',
    '/pro-prompt/optimize',
    '/pro-prompt/voice/process',
    '/pro-prompt/default-mode',
    '/pro-prompt/voice-settings',
    '/pro-prompt/local-asr/prepare',
    '/assist-suite/style',
    '/assist-suite/answer-mode',
    '/assist-suite/features',
    '/assist-suite/control',
    '/assist-suite/metrics',
  ]) {
    assert.ok(harness.routes.has(path), 'missing route ' + path)
  }

  assert.equal(harness.routes.has('/assist-suite/restart'), false)
  assert.equal(harness.routes.has('/assist-suite/restart/status'), false)

  const styleSection = harness.sections.find(section => section.name === 'assist-style')
  assert.ok(styleSection !== undefined, 'the style section must be mounted')
  assert.match(styleSection.text, /DeepSeek Harness/)
  assert.ok(styleSection.text.length <= 1600)

  assert.deepEqual(harness.skills.map(skill => skill.name), ['grilling', 'grill-me'])
  const grilling = harness.skills.find(skill => skill.name === 'grilling')
  assert.match(grilling.content, /设计树/)
  assert.match(grilling.content, /前沿/)
  assert.match(grilling.content, /ask_user_question/)
  assert.match(grilling.content, /推荐答案/)
  const wrapper = harness.skills.find(skill => skill.name === 'grill-me')
  assert.equal(wrapper.invocation.modelInvocable, false, 'the wrapper is user-invoked only')
  assert.match(wrapper.content, /grilling/)
  assert.equal(harness.events.includes('llm/stream'), false, 'no model-stream hook is registered')
})

test('a switched-off feature stops its prompt sections, routes and skills', async () => {
  const harness = fakeContext()
  await plugin.apply(harness.ctx, {
    persona: {},
    proPrompt: {},
    features: { profile: false, styleCards: false, style: false, optimize: false, grilling: false },
  })

  for (const contribution of harness.contexts) assert.equal(contribution.text({}), '', contribution.name + ' injects nothing while switched off')
  assert.equal(harness.sections.find(section => section.name === 'assist-style'), undefined, 'no style section is mounted while the switch is off')
  assert.deepEqual(harness.skills.map(skill => skill.name), [], 'the grilling skills are not registered')

  const optimize = harness.routes.get('/pro-prompt/optimize')
  const response = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
  }
  await optimize.handler(
    { method: 'POST', headers: {}, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ text: 'hello' })) } },
    response,
    { signal: new AbortController().signal },
  )
  assert.equal(response.statusCode, 503)
  assert.equal(JSON.parse(response.body).error.code, 'FEATURE_DISABLED')
})

test('the shipped client mounts the sidebar, composer and two desktop entries in General Settings', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let registration
  const window = { __ModuleLoader__: { load(value) { registration = value } } }
  const fetch = async () => Response.json({ ok: true, data: {} })
  new Function('window', 'fetch', source)(window, fetch)
  const slots = []
  registration.factory(() => ({})).apply({
    effect: setup => setup(),
    slots: { inject(name) { slots.push(name) }, register() {} },
  })
  assert.ok(slots.includes('sidebar.panellist'))
  assert.ok(slots.includes('conversation.input.left'))
  assert.ok(slots.includes('conversation.input.right'))
  assert.ok(slots.includes('conversation.chat.turnTail'))
  assert.ok(slots.includes('settings.general.item'))
})

test('the input-enhancement status route reports the local engine without credential fields', async () => {
  const harness = fakeContext()
  await plugin.apply(harness.ctx, { persona: {}, proPrompt: {} })
  const route = harness.routes.get('/pro-prompt/status')
  const request = { method: 'GET', headers: {} }
  const response = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
  }
  await route.handler(request, response)
  assert.equal(response.statusCode, 200)
  const payload = JSON.parse(response.body)
  assert.equal(payload.ok, true)
  assert.equal(payload.data.version, version)
  assert.equal(payload.data.quickPrompts.length, 5, 'the composer gets the preset prompts')
  assert.equal(typeof payload.data.quickPrompts[0].text, 'string')
  assert.equal(payload.data.offlineRecognition, true)
  assert.equal(payload.data.asrProvider, 'local-sensevoice')
  assert.equal(payload.data.asr.engine, 'sensevoice-local')
  assert.equal(payload.data.asr.provider, 'local')
  assert.equal(payload.data.asr.model, 'sensevoice-small-int8')
  assert.equal(typeof payload.data.asr.ready, 'boolean')
  for (const field of ['key', 'configured', 'asrConfigured', 'asrModels', 'apiKey', 'source']) {
    assert.equal(field in payload.data, false, 'retired field leaked: ' + field)
  }
  assert.equal(JSON.stringify(payload).includes('sk-'), false, 'the status must never carry a key')
})

test('a retired online credential in profile config is ignored and never echoed by status', async () => {
  const harness = fakeContext()
  const sentinel = 'sk-legacy-sentinel-never-echo'
  await plugin.apply(harness.ctx, { persona: {}, proPrompt: { apiKey: sentinel, apiBase: 'https://example.invalid', asrProvider: 'siliconflow', asrModel: 'legacy/model' } })
  const response = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
  }
  await harness.routes.get('/pro-prompt/status').handler({ method: 'GET', headers: {} }, response)
  const payload = JSON.parse(response.body)
  assert.equal(response.statusCode, 200)
  assert.equal(payload.data.offlineRecognition, true)
  assert.equal(payload.data.asrProvider, 'local-sensevoice')
  assert.equal(response.body.includes(sentinel), false, 'the retired key must not be echoed')
  assert.equal(response.body.includes('example.invalid'), false)
})

test('the style checker listens to committed messages and counts banned words', async () => {
  const harness = fakeContext()
  await plugin.apply(harness.ctx, { persona: {}, proPrompt: {} })
  assert.ok(harness.events.includes('session/event'), 'the style check must subscribe to session events')
  assert.equal(harness.events.includes('llm/stream'), false, 'no model-stream rewriting remains')

  const handlers = harness.handlers.get('session/event') ?? []
  assert.ok(handlers.length > 0)
  const settle = text => ({
    type: 'assistant/message',
    data: { turn: 1, step: 1, stream: [{ type: 'text-delta', index: 0, text }] },
  })
  for (const handler of handlers) {
    handler({}, settle('这套方案可以赋能团队，形成闭环。'))
    handler({}, settle('先改配置，再跑一次测试。'))
    handler({}, settle('示例：`赋能` 出现在代码里不算。'))
  }

  const response = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
  }
  await harness.routes.get('/assist-suite/style').handler({ method: 'GET', headers: {} }, response)
  const payload = JSON.parse(response.body)
  assert.equal(payload.data.check.checked, 3, 'three settled messages were inspected')
  assert.equal(payload.data.check.hits, 1, 'only the prose with two banned words counts')
  assert.equal(payload.data.check.byWord['赋能'], 1)
  assert.equal(payload.data.check.byWord['闭环'], 1)
})

test('the control snapshot aggregates local health, usage and audit without prompt text', async () => {
  const harness = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'assist-control-'))
  try {
    await plugin.apply(harness.ctx, { persona: {}, proPrompt: {}, observability: { directory } })
    const response = (statusCode = 0, headers = {}, body = '') => ({
      statusCode, headers, body,
      setHeader(name, value) { this.headers[name.toLowerCase()] = value },
      end(text) { if (typeof text === 'string') this.body += text },
    })

    const features = harness.routes.get('/assist-suite/features')
    const toggle = response()
    await features.handler({ method: 'POST', headers: {}, body: { id: 'quickPrompts', enabled: false } }, toggle)
    assert.equal(toggle.statusCode, 200)

    const privateText = '这是不应该进入指标或审计的回复正文，赋能，闭环。'
    for (const handler of harness.handlers.get('session/event') ?? []) {
      handler({}, { type: 'assistant/message', data: { turn: 1, step: 1, stream: [{ type: 'text-delta', index: 0, text: privateText }] } })
    }

    const out = response()
    await harness.routes.get('/assist-suite/control').handler({ method: 'GET', headers: {} }, out)
    assert.equal(out.statusCode, 200)
    const data = JSON.parse(out.body).data
    assert.equal(data.version, version)
    assert.equal(data.features.length, 8)
    assert.deepEqual(data.features.map(item => item.id), ['profile', 'styleCards', 'voice', 'optimize', 'quickPrompts', 'style', 'answerMode', 'grilling'])
    assert.equal(data.features.find(item => item.id === 'quickPrompts').enabled, false)
    assert.equal(data.proPrompt.available, true)
    assert.equal(data.proPrompt.offlineRecognition, true)
    assert.equal(data.proPrompt.asr.model, 'sensevoice-small-int8')
    assert.equal('directory' in data.proPrompt.asr, false, 'absolute model paths stay out of the snapshot')
    assert.equal(data.style.checked, 1)
    assert.equal(data.style.words, 2)
    assert.equal(data.persona.ready, true)
    assert.equal(data.persona.stats.facts, 0)
    assert.equal(data.usage.rangeDays, 7)
    assert.equal(data.usage.today.featureToggles, 1)
    assert.equal(data.usage.today.styleInspected, 1)
    assert.equal(data.usage.today.styleWords, 2)
    assert.ok(data.usage.topBannedWords.some(item => item.word === '赋能' && item.count === 1))
    assert.equal(data.health.status, 'degraded', 'a missing local model is visible as a warning risk')
    assert.ok(data.health.risks.some(item => item.code === 'MODEL_MISSING'))
    assert.ok(data.audit.entries.some(entry => entry.action === 'feature.toggle' && entry.summary.includes('quickPrompts')))
    assert.equal(out.body.includes(privateText), false, 'reply prose never enters control data')
    assert.equal(out.body.includes(testHome), false, 'no harness home path is exposed')
    assert.equal(out.body.includes(directory), false, 'no observability directory is exposed')
    assert.equal(out.body.includes('sk-'), false)
    assert.equal(JSON.stringify(data).includes('quickPrompts'), true, 'catalog metadata is allowed')

    const usage30 = response()
    await harness.routes.get('/assist-suite/metrics').handler({ method: 'GET', url: '/assist-suite/metrics?days=30', headers: {} }, usage30)
    assert.equal(usage30.statusCode, 200)
    assert.equal(usage30.headers['cache-control'], 'no-store')
    const range30 = JSON.parse(usage30.body).data
    assert.equal(range30.rangeDays, 30)
    assert.equal(range30.series.length, 30)
    assert.ok(range30.totals.featureToggles >= 1)
    const usageFallback = response()
    await harness.routes.get('/assist-suite/metrics').handler({ method: 'GET', url: '/assist-suite/metrics?days=999', headers: {} }, usageFallback)
    assert.equal(JSON.parse(usageFallback.body).data.rangeDays, 7)
    const rejectedMetrics = response()
    await harness.routes.get('/assist-suite/metrics').handler({ method: 'POST', headers: {} }, rejectedMetrics)
    assert.equal(rejectedMetrics.statusCode, 405)

    const rejected = response()
    await harness.routes.get('/assist-suite/control').handler({ method: 'POST', headers: {} }, rejected)
    assert.equal(rejected.statusCode, 405)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('modules tolerate a profile without a web server, tools or skills service', () => {
  const ctx = { get: () => undefined, on: () => () => {}, effect: (fn) => fn(), logger: { info() {}, warn() {}, error() {} } }
  assert.doesNotThrow(() => plugin.apply(ctx, { persona: {}, proPrompt: {} }))
})

test('only the six local-ready pro-prompt routes are registered', async () => {
  const harness = fakeContext()
  await plugin.apply(harness.ctx, { persona: {}, proPrompt: {} })
  const paths = [...harness.routes.keys()].filter(path => path.startsWith('/pro-prompt/')).sort()
  assert.deepEqual(paths, [
    '/pro-prompt/default-mode',
    '/pro-prompt/local-asr/prepare',
    '/pro-prompt/optimize',
    '/pro-prompt/status',
    '/pro-prompt/voice-settings',
    '/pro-prompt/voice/process',
  ])
  for (const retired of ['/pro-prompt/key', '/pro-prompt/account', '/pro-prompt/key/verify']) {
    assert.equal(harness.routes.has(retired), false, 'retired route still registered: ' + retired)
  }
})
