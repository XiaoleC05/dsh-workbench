// Feature switches: the gate every module reads, and the one route behind the page.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { FEATURES, FEATURES_PATH, createFeatureGate, lockedFeatures, mountFeatureRoutes } from '../src/features.js'

function mockResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
    json() { return JSON.parse(this.body) },
  }
}

function harness({ locked = {}, config = {}, editor = true } = {}) {
  const routes = new Map()
  const edits = []
  const services = {
    webServer: {
      register(route) {
        routes.set(route.path, route.handler)
        return () => routes.delete(route.path)
      },
    },
    ...(editor
      ? {
          configEditor: {
            async edit(entry, update) {
              edits.push({ entry, next: update({ features: { voice: false } }) })
            },
          },
        }
      : {}),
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
      method,
      url: FEATURES_PATH,
      headers: {},
      async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) },
    }, response, peer)
    return response
  }
  return { gate, call, edits, routes }
}

test('every switch defaults to on, old ids are ignored, and a flip reaches subscribers once', () => {
  const gate = createFeatureGate({ style: false, profile: false, voice: false })
  assert.equal(gate('voice'), false)
  assert.equal(gate.has('voice'), false, 'the retired voice id is not a switch')
  assert.equal(gate('optimize'), true)
  assert.equal(gate('quickPrompts'), true)
  assert.equal(gate.has('style'), false, 'features from the old assistant row are ignored')
  assert.equal(gate.has('profile'), false)
  assert.equal(gate.has('nope'), false)
  const seen = []
  const off = gate.subscribe((id, enabled) => seen.push([id, enabled]))
  assert.equal(gate.set('voice', true), false, 'the retired switch cannot be set')
  assert.equal(gate.set('optimize', false), true)
  assert.equal(gate.set('optimize', false), false, 'an unchanged switch notifies nobody')
  assert.equal(gate.set('nope', true), false, 'an unknown switch is refused')
  off()
  gate.set('quickPrompts', false)
  assert.deepEqual(seen, [['optimize', false]])
  assert.deepEqual(FEATURES.map(feature => feature.id), ['optimize', 'quickPrompts'])
  assert.equal(gate.snapshot().find(feature => feature.id === 'optimize').enabled, false)
  assert.equal(gate.snapshot().length, FEATURES.length)
  assert.equal(FEATURES_PATH, '/input-studio/features')
})

test('proPrompt.enabled=false locks both switches off', () => {
  const locked = lockedFeatures({ proPrompt: { enabled: false } })
  const gate = createFeatureGate({ voice: true, optimize: true, quickPrompts: true }, { locked })
  assert.equal(gate('voice'), false, 'the retired voice id stays gate-false')
  assert.equal(gate.has('voice'), false)
  assert.equal(gate('optimize'), false)
  assert.equal(gate('quickPrompts'), false)
  assert.equal(gate.isLocked('optimize'), true)
  assert.equal(gate.isLocked('quickPrompts'), true)
  assert.equal(gate.snapshot().every(feature => feature.enabled === false && feature.locked === true), true)
  assert.equal(Object.values(lockedFeatures({})).some(Boolean), false, 'an empty profile locks nothing')
  assert.equal(Object.values(lockedFeatures({ proPrompt: { enabled: true } })).some(Boolean), false)
  assert.deepEqual(lockedFeatures({ enabled: false }), { optimize: true, quickPrompts: true })
})

test('the route reads the catalog, flips one switch, and keeps legacy feature keys in place', async () => {
  const h = harness()
  const read = await h.call('GET')
  assert.equal(read.statusCode, 200)
  assert.equal(read.headers['cache-control'], 'no-store')
  const data = read.json().data
  assert.equal(data.features.length, 2)
  assert.equal(data.catalog.length, 2)
  assert.deepEqual(data.catalog.map(entry => entry.id), ['optimize', 'quickPrompts'])
  assert.ok(data.features.every(feature => feature.enabled === true && feature.locked === false))

  const flipped = await h.call('POST', { id: 'optimize', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('optimize'), false)
  assert.equal(flipped.json().data.persisted, true)
  assert.equal(flipped.json().data.features.find(feature => feature.id === 'optimize').enabled, false)
  assert.equal(h.edits.length, 1)
  assert.equal(h.edits[0].entry.id, 'input-studio')
  assert.deepEqual(h.edits[0].next.features, { voice: false, optimize: false, quickPrompts: true }, 'legacy feature keys are preserved, not invented')
})

test('the route refuses a locked, unknown or malformed switch and an aborted peer', async () => {
  const h = harness({ locked: { optimize: true } })
  const locked = await h.call('POST', { id: 'optimize', enabled: true })
  assert.equal(locked.statusCode, 409)
  assert.equal(locked.json().error.code, 'FEATURE_LOCKED')
  assert.equal(h.gate('optimize'), false)

  const unknown = await h.call('POST', { id: 'style', enabled: true })
  assert.equal(unknown.statusCode, 400)
  assert.equal(unknown.json().error.code, 'UNKNOWN_FEATURE')

  const malformed = await h.call('POST', { id: 'quickPrompts', enabled: 'yes' })
  assert.equal(malformed.statusCode, 400)
  assert.equal(malformed.json().error.code, 'INVALID_BODY')

  const voice = await h.call('POST', { id: 'voice', enabled: true })
  assert.equal(voice.statusCode, 400)
  assert.equal(voice.json().error.code, 'UNKNOWN_FEATURE')

  const invalidJson = mockResponse()
  await h.routes.get(FEATURES_PATH)({
    method: 'POST',
    url: FEATURES_PATH,
    headers: {},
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
  const flipped = await h.call('POST', { id: 'optimize', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('optimize'), false)
  assert.equal(flipped.json().data.persisted, false)
  assert.equal(typeof flipped.json().data.warning, 'string')
})

test('a module without a web server keeps a readable state', () => {
  const gate = createFeatureGate({})
  const handle = mountFeatureRoutes({ get: () => undefined, effect: fn => fn(), logger: { info() {}, warn() {}, error() {} } }, gate)
  assert.equal(handle.getState().features.length, 2)
  assert.equal(handle.getState().catalog.length, 2)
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

test('the quick prompt catalog copy describes every-answer confirmation and draft-safe insert', () => {
  const quick = FEATURES.find(feature => feature.id === 'quickPrompts')
  assert.ok(quick)
  assert.match(quick.zhDesc, /草稿/)
  assert.match(quick.zhDesc, /发送/)
  assert.match(quick.zhDesc, /每条已完成回答/)
  assert.match(quick.zhDesc, /确认/)
  assert.match(quick.enDesc, /draft/)
  assert.match(quick.enDesc, /every completed answer/)
  assert.match(quick.enDesc, /confirm/)
  assert.equal(quick.zhDesc.includes('输入框为空时出现'), false)
  assert.equal(quick.enDesc.includes('while the composer is empty'), false)
})
