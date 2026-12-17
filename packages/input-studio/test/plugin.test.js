// Host wrapper: quick-prompts-only routes, legacy config compatibility and summary.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { apply, VERSION, name, inject, Config } from '../index.js'
import { FEATURES_PATH } from '../src/features.js'
import { QUICK_PROMPTS_PATH } from '../src/quick-prompts.js'

const QUICK_PROMPTS = [
  { label: '给个例子', text: '给一个具体例子，说明它怎么用。' },
  { label: '先说结论', text: '先给结论，再给理由。' },
]

function mockRequest(method, body) {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  return { method, url: '/', headers: {}, async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk } }
}
function mockResponse() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
    json() { return JSON.parse(this.body) },
  }
}

function harness(options = {}) {
  const registered = new Map()
  const edits = []
  const logs = []
  const gets = []
  const providers = new Map()
  const injectedDeps = []
  const webServer = { register(entry) { registered.set(entry.path, entry.handler); return () => registered.delete(entry.path) } }
  const summaryService = { register(id, read) { providers.set(id, read); return () => providers.delete(id) } }
  const services = {
    webServer,
    ...(options.editor === false ? {} : {
      configEditor: {
        async edit(entry, change) {
          edits.push({ entry, next: change({ other: 'keep', features: { optimize: false, voice: true, style: false }, proPrompt: { defaultMode: 'faithful', localAsr: { dataDir: 'C:/legacy/models' }, apiKey: 'sk-legacy-secret-123456', quickPrompts: [{ label: 'old', text: 'old' }], optimizeTimeoutMs: 10 } }) });
        },
      },
    }),
    // Old optimize/voice code read these services; the new host must never request them.
    llm: new Proxy({}, { get() { throw new Error('llm must not be read') } }),
    agentDefaultModel: new Proxy({}, { get() { throw new Error('agentDefaultModel must not be read') } }),
  }
  const ctx = {
    fiber: { entry: { id: 'input-studio' } },
    get(service) { gets.push(service); return services[service] },
    effect(fn) { return fn() },
    logger: { info(text) { logs.push(text) }, warn(text) { logs.push(text) }, error(text) { logs.push(text) } },
  }
  if (options.summary !== false) {
    ctx.inject = (deps, callback) => { injectedDeps.push(deps); return callback(options.summaryScope || { dshWorkbenchSummaries: summaryService }) }
  }
  const config = options.config === undefined
    ? { proPrompt: { enabled: true, quickPrompts: QUICK_PROMPTS, localAsr: { dataDir: 'C:/legacy/models' }, language: 'ja', maxSeconds: 5, polish: false, defaultMode: 'faithful', apiKey: 'sk-legacy-secret-123456', optimizeTimeoutMs: 10 }, features: { optimize: false, voice: true, quickPrompts: true } }
    : options.config
  const returned = apply(ctx, config)
  async function call(method, pathname, body, peer = { signal: new AbortController().signal }) {
    const handler = registered.get(pathname)
    assert.ok(handler, 'route not registered: ' + pathname)
    const response = mockResponse()
    await handler(mockRequest(method, body), response, peer)
    return response
  }
  return { registered, call, edits, logs, gets, providers, injectedDeps, returned, ctx }
}

test('the package still exports the stable manifest shape and version', () => {
  assert.equal(name, 'input-studio')
  assert.equal(VERSION, '0.3.0')
  assert.deepEqual(inject, ['webServer'])
  assert.equal(typeof Config, 'function')
  assert.equal(typeof Config({ proPrompt: {}, features: {} }), 'object')
})

test('apply registers only quick-prompts and features routes, serves quick prompts and never touches old profile fields', async () => {
  const h = harness()
  assert.deepEqual([...h.registered.keys()].sort(), [FEATURES_PATH, QUICK_PROMPTS_PATH].sort())
  for (const retired of ['/pro-prompt/status', '/pro-prompt/optimize', '/pro-prompt/default-mode', '/pro-prompt/voice/process', '/pro-prompt/voice-settings', '/pro-prompt/local-asr/prepare']) {
    assert.equal(h.registered.has(retired), false, retired + ' is gone')
  }
  assert.equal(h.registered.has('/assist-suite/features'), false)
  const response = await h.call('GET', QUICK_PROMPTS_PATH)
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { ok: true, data: { quickPrompts: QUICK_PROMPTS, version: '0.3.0' } })
  assert.equal(response.headers['cache-control'], 'no-store')
  const bodyText = JSON.stringify(response.body)
  for (const retired of ['sk-legacy-secret', 'localAsr', 'defaultMode', 'optimizeTimeoutMs', 'polish', 'maxSeconds']) {
    assert.equal(bodyText.includes(retired), false, 'quick-prompts response never exposes ' + retired)
  }
  assert.equal(h.edits.length, 0, 'apply and reads never write the profile')
  assert.equal(h.logs.join('\n').includes('sk-legacy-secret'), false)
  assert.ok(h.gets.length > 0 && h.gets.every(service => service === 'webServer'), 'old optimize/voice services are never looked up')
  assert.deepEqual(h.injectedDeps, [['dshWorkbenchSummaries']])

  const summary = h.providers.get('input-studio')()
  assert.deepEqual(summary, {
    id: 'input-studio',
    title: '快捷提问',
    version: '0.3.0',
    headline: '快捷提问开 · 2 条',
    quickPrompts: true,
    quickPromptCount: 2,
    features: { quickPrompts: true },
    text: '每条已完成回答下方显示 2 条快捷提问',
  })
})

test('the feature route flips quickPrompts, preserves old feature/proPrompt keys and updates the summary', async () => {
  const h = harness()
  const read = await h.call('GET', FEATURES_PATH)
  assert.equal(read.statusCode, 200)
  assert.deepEqual(read.json().data.features, [{ id: 'quickPrompts', group: 'input', enabled: true, locked: false }])
  assert.equal(read.json().data.catalog.length, 1)
  const flipped = await h.call('POST', FEATURES_PATH, { id: 'quickPrompts', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(flipped.json().data.persisted, true)
  assert.equal(h.edits.length, 1)
  assert.equal(h.edits[0].entry.id, 'input-studio')
  assert.deepEqual(h.edits[0].next.features, { optimize: false, voice: true, style: false, quickPrompts: false }, 'legacy keys are preserved untouched')
  assert.deepEqual(h.edits[0].next.proPrompt, { defaultMode: 'faithful', localAsr: { dataDir: 'C:/legacy/models' }, apiKey: 'sk-legacy-secret-123456', quickPrompts: [{ label: 'old', text: 'old' }], optimizeTimeoutMs: 10 }, 'old proPrompt fields are not migrated or cleaned')
  assert.equal(h.edits[0].next.other, 'keep')
  const summary = h.providers.get('input-studio')()
  assert.equal(summary.quickPrompts, false)
  assert.equal(summary.headline, '快捷提问关 · 2 条')
  assert.equal('optimize' in summary, false)
  assert.equal('voice' in summary, false)
})

test('proPrompt.enabled=false keeps the feature route readable and locks quickPrompts without registering the catalog route', async () => {
  const h = harness({ config: { proPrompt: { enabled: false, quickPrompts: QUICK_PROMPTS }, features: { optimize: true, quickPrompts: true } } })
  assert.deepEqual([...h.registered.keys()], [FEATURES_PATH])
  assert.equal(h.registered.has(QUICK_PROMPTS_PATH), false)
  const read = await h.call('GET', FEATURES_PATH)
  assert.deepEqual(read.json().data.features, [{ id: 'quickPrompts', group: 'input', enabled: false, locked: true }])
  const refused = await h.call('POST', FEATURES_PATH, { id: 'quickPrompts', enabled: true })
  assert.equal(refused.statusCode, 409)
  assert.equal(refused.json().error.code, 'FEATURE_LOCKED')
  const summary = h.providers.get('input-studio')()
  assert.equal(summary.quickPrompts, false)
  assert.equal(summary.headline, '快捷提问关 · 2 条')
  assert.equal(h.edits.length, 0)
})

test('empty or invalid quickPrompts fall back to defaults without echoing retired config', async () => {
  for (const quickPrompts of [[], { label: 'x', text: 'y' }, [{ label: '空', text: '   ' }]]) {
    const h = harness({ config: { proPrompt: { quickPrompts, apiKey: 'sk-must-not-leak' }, features: {} } })
    const response = await h.call('GET', QUICK_PROMPTS_PATH)
    assert.equal(response.statusCode, 200)
    const data = response.json().data
    assert.equal(data.quickPrompts.length, 5)
    assert.equal(data.quickPrompts[0].label, '没看懂，重讲')
    assert.equal(h.logs.join('\n').includes('sk-must-not-leak'), false)
  }
})

test('the summary registration is optional and absence of the service stays silent', () => {
  const noInject = harness({ summary: false })
  assert.equal(noInject.providers.size, 0)
  assert.equal(noInject.registered.size, 2)
  const emptyScope = harness({ summaryScope: {} })
  assert.equal(emptyScope.providers.size, 0)
  assert.equal(emptyScope.registered.size, 2)
})
