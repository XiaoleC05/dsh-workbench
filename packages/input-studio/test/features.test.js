// Feature route: quickPrompts is the only remaining switch.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { FEATURES, FEATURES_PATH, createFeatureGate, lockedFeatures, mountFeatureRoutes } from '../src/features.js'

function mockResponse() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
    json() { return JSON.parse(this.body) },
  }
}

function harness({ locked = {}, config = {}, editor = true } = {}) {
  const routes = new Map()
  const edits = []
  const original = { optimize: false, voice: true, style: false }
  const services = {
    webServer: { register(route) { routes.set(route.path, route.handler); return () => routes.delete(route.path) } },
    ...(editor ? {
      configEditor: {
        async edit(entry, update) {
          edits.push({ entry, next: update({ features: original, proPrompt: { defaultMode: 'structure', localAsr: { threads: 2 }, apiKey: 'sk-never-read' } }) });
        },
      },
    } : {}),
  }
  const ctx = {
    get: name => services[name],
    effect: fn => fn(),
    logger: { info() {}, warn() {}, error() {} },
    ...(editor ? { fiber: { entry: { id: 'input-studio' } } } : {}),
  }
  const gate = createFeatureGate(config, { locked })
  mountFeatureRoutes(ctx, gate)
  const call = async (method, body, peer = { signal: new AbortController().signal }) => {
    const response = mockResponse()
    await routes.get(FEATURES_PATH)({
      method, url: FEATURES_PATH, headers: {},
      async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) },
    }, response, peer)
    return response
  }
  return { gate, call, edits, routes }
}

test('quickPrompts is the only switch; optimize, voice and unknown ids gate false', () => {
  const gate = createFeatureGate({ optimize: false, voice: false, style: false })
  assert.deepEqual(FEATURES.map(feature => feature.id), ['quickPrompts'])
  for (const id of ['optimize', 'voice', 'style', 'nope']) {
    assert.equal(gate(id), false, id + ' gates false')
    assert.equal(gate.has(id), false, id + ' is not a switch')
  }
  assert.equal(gate('quickPrompts'), true)
  const seen = []
  const off = gate.subscribe((id, enabled) => seen.push([id, enabled]))
  assert.equal(gate.set('optimize', true), false, 'the retired switch cannot be set')
  assert.equal(gate.set('quickPrompts', false), true)
  assert.equal(gate.set('quickPrompts', false), false, 'an unchanged switch notifies nobody')
  off()
  gate.set('quickPrompts', true)
  assert.deepEqual(seen, [['quickPrompts', false]])
  assert.equal(gate.snapshot().length, 1)
  assert.deepEqual(gate.snapshot()[0], { id: 'quickPrompts', group: 'input', enabled: true, locked: false })
  assert.equal(FEATURES_PATH, '/input-studio/features')
})

test('proPrompt.enabled=false locks quickPrompts and ignores legacy feature locks', () => {
  const locked = lockedFeatures({ proPrompt: { enabled: false }, enabled: true })
  assert.deepEqual(locked, { quickPrompts: true })
  const gate = createFeatureGate({ optimize: true, voice: true, quickPrompts: true }, { locked })
  assert.equal(gate('quickPrompts'), false)
  assert.equal(gate.isLocked('quickPrompts'), true)
  assert.equal(gate('optimize'), false)
  assert.equal(gate('voice'), false)
  assert.deepEqual(gate.snapshot(), [{ id: 'quickPrompts', group: 'input', enabled: false, locked: true }])
  assert.deepEqual(lockedFeatures({}), { quickPrompts: false })
  assert.deepEqual(lockedFeatures({ proPrompt: { enabled: true } }), { quickPrompts: false })
  assert.deepEqual(lockedFeatures({ enabled: false }), { quickPrompts: true })
})

test('the feature route reads one catalog entry and persists a flip while preserving legacy keys', async () => {
  const h = harness()
  const read = await h.call('GET')
  assert.equal(read.statusCode, 200)
  assert.equal(read.headers['cache-control'], 'no-store')
  const data = read.json().data
  assert.deepEqual(data.features, [{ id: 'quickPrompts', group: 'input', enabled: true, locked: false }])
  assert.equal(data.catalog.length, 1)
  assert.deepEqual(data.catalog.map(entry => entry.id), ['quickPrompts'])
  assert.match(data.catalog[0].zhDesc, /每条已完成回答/)
  assert.match(data.catalog[0].enDesc, /every completed answer/)

  const flipped = await h.call('POST', { id: 'quickPrompts', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('quickPrompts'), false)
  assert.equal(flipped.json().data.persisted, true)
  assert.equal(flipped.json().data.features[0].enabled, false)
  assert.equal(h.edits.length, 1)
  assert.equal(h.edits[0].entry.id, 'input-studio')
  assert.deepEqual(h.edits[0].next.features, { optimize: false, voice: true, style: false, quickPrompts: false }, 'old feature keys stay untouched')
  assert.deepEqual(h.edits[0].next.proPrompt, { defaultMode: 'structure', localAsr: { threads: 2 }, apiKey: 'sk-never-read' }, 'old proPrompt fields are neither migrated nor cleaned')
})

test('retired, unknown, malformed and locked switches are refused', async () => {
  const locked = harness({ locked: { quickPrompts: true } })
  const refused = await locked.call('POST', { id: 'quickPrompts', enabled: true })
  assert.equal(refused.statusCode, 409)
  assert.equal(refused.json().error.code, 'FEATURE_LOCKED')
  assert.equal(locked.edits.length, 0)

  const h = harness()
  for (const id of ['optimize', 'voice', 'style']) {
    const unknown = await h.call('POST', { id, enabled: true })
    assert.equal(unknown.statusCode, 400, id + ' is unknown')
    assert.equal(unknown.json().error.code, 'UNKNOWN_FEATURE')
  }
  const malformed = await h.call('POST', { id: 'quickPrompts', enabled: 'yes' })
  assert.equal(malformed.statusCode, 400)
  assert.equal(malformed.json().error.code, 'INVALID_BODY')
  const invalidJson = mockResponse()
  await h.routes.get(FEATURES_PATH)({
    method: 'POST', url: FEATURES_PATH, headers: {},
    async *[Symbol.asyncIterator]() { yield Buffer.from('{not json') },
  }, invalidJson, { signal: new AbortController().signal })
  assert.equal(invalidJson.statusCode, 400)
  assert.equal(invalidJson.json().error.code, 'INVALID_BODY')
  const aborted = await h.call('GET', undefined, { signal: AbortSignal.abort() })
  assert.equal(aborted.statusCode, 401)
  const wrongMethod = await h.call('DELETE')
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'GET, HEAD, POST')
  assert.equal(h.edits.length, 0)
})

test('a profile without a config editor still applies the switch for this run', async () => {
  const h = harness({ editor: false })
  const flipped = await h.call('POST', { id: 'quickPrompts', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('quickPrompts'), false)
  assert.equal(flipped.json().data.persisted, false)
  assert.equal(typeof flipped.json().data.warning, 'string')
})

test('a module without a web server keeps a readable single-switch state', () => {
  const gate = createFeatureGate({})
  const handle = mountFeatureRoutes({ get: () => undefined, effect: fn => fn(), logger: { info() {}, warn() {}, error() {} } }, gate)
  assert.equal(handle.getState().features.length, 1)
  assert.equal(handle.getState().catalog.length, 1)
  assert.equal(handle.getState().catalog[0].id, 'quickPrompts')
})

test('a missing connection service refuses the route until a peer was admitted by the host', async () => {
  const gate = createFeatureGate({})
  const routes = new Map()
  const ctx = {
    get(name) { return name === 'webServer' ? { register(route) { routes.set(route.path, route.handler); return () => {} } } : undefined },
    effect: fn => fn(),
    logger: { info() {}, warn() {}, error() {} },
  }
  mountFeatureRoutes(ctx, gate)
  const response = mockResponse()
  await routes.get(FEATURES_PATH)({ method: 'GET', url: FEATURES_PATH, headers: {} }, response)
  assert.equal(response.statusCode, 503)
  assert.equal(response.json().error.code, 'guard-unavailable')
})

test('the catalog copy describes every-answer confirmation and draft-safe insert', () => {
  const quick = FEATURES.find(feature => feature.id === 'quickPrompts')
  assert.ok(quick)
  assert.match(quick.zhDesc, /每条已完成回答/)
  assert.match(quick.zhDesc, /确认/)
  assert.match(quick.zhDesc, /草稿/)
  assert.match(quick.enDesc, /every completed answer/)
  assert.match(quick.enDesc, /confirm/)
  assert.match(quick.enDesc, /draft/)
  assert.equal(FEATURES.some(feature => feature.id === 'optimize' || feature.id === 'voice'), false)
})
