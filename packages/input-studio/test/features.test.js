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
  assert.equal(gate('optimize'), true)
  assert.equal(gate('quickPrompts'), true)
  assert.equal(gate.has('style'), false, 'features from the old assistant row are ignored')
  assert.equal(gate.has('profile'), false)
  assert.equal(gate.has('nope'), false)
  const seen = []
  const off = gate.subscribe((id, enabled) => seen.push([id, enabled]))
  assert.equal(gate.set('voice', true), true)
  assert.equal(gate.set('voice', true), false, 'an unchanged switch notifies nobody')
  assert.equal(gate.set('nope', true), false, 'an unknown switch is refused')
  off()
  gate.set('optimize', false)
  assert.deepEqual(seen, [['voice', true]])
  assert.deepEqual(FEATURES.map(feature => feature.id), ['voice', 'optimize', 'quickPrompts'])
  assert.equal(gate.snapshot().find(feature => feature.id === 'optimize').enabled, false)
  assert.equal(gate.snapshot().length, FEATURES.length)
  assert.equal(FEATURES_PATH, '/input-studio/features')
})

test('proPrompt.enabled=false locks all three switches off', () => {
  const locked = lockedFeatures({ proPrompt: { enabled: false } })
  const gate = createFeatureGate({ voice: true, optimize: true, quickPrompts: true }, { locked })
  assert.equal(gate('voice'), false, 'a locked switch cannot be enabled from the page')
  assert.equal(gate('optimize'), false)
  assert.equal(gate('quickPrompts'), false)
  assert.equal(gate.isLocked('voice'), true)
  assert.equal(gate.isLocked('optimize'), true)
  assert.equal(gate.isLocked('quickPrompts'), true)
  assert.equal(gate.snapshot().every(feature => feature.enabled === false && feature.locked === true), true)
  assert.equal(Object.values(lockedFeatures({})).some(Boolean), false, 'an empty profile locks nothing')
  assert.equal(Object.values(lockedFeatures({ proPrompt: { enabled: true } })).some(Boolean), false)
  assert.deepEqual(lockedFeatures({ enabled: false }), { voice: true, optimize: true, quickPrompts: true })
})

test('the route reads the catalog, flips one switch, and persists only its three ids', async () => {
  const h = harness()
  const read = await h.call('GET')
  assert.equal(read.statusCode, 200)
  assert.equal(read.headers['cache-control'], 'no-store')
  const data = read.json().data
  assert.equal(data.features.length, 3)
  assert.equal(data.catalog.length, 3)
  assert.deepEqual(data.catalog.map(entry => entry.id), ['voice', 'optimize', 'quickPrompts'])
  assert.ok(data.features.every(feature => feature.enabled === true && feature.locked === false))

  const flipped = await h.call('POST', { id: 'voice', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('voice'), false)
  assert.equal(flipped.json().data.persisted, true)
  assert.equal(flipped.json().data.features.find(feature => feature.id === 'voice').enabled, false)
  assert.equal(h.edits.length, 1)
  assert.equal(h.edits[0].entry.id, 'input-studio')
  assert.deepEqual(h.edits[0].next.features, { voice: false, optimize: true, quickPrompts: true }, 'other keys of the old fused row are not invented')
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

  const malformed = await h.call('POST', { id: 'voice', enabled: 'yes' })
  assert.equal(malformed.statusCode, 400)
  assert.equal(malformed.json().error.code, 'INVALID_BODY')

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
  assert.equal(handle.getState().features.length, 3)
  assert.equal(handle.getState().catalog.length, 3)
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

test('the quick prompt catalog copy describes insert-or-send behaviour', () => {
  const quick = FEATURES.find(feature => feature.id === 'quickPrompts')
  assert.ok(quick)
  assert.match(quick.zhDesc, /草稿/)
  assert.match(quick.zhDesc, /发送/)
  assert.match(quick.enDesc, /draft/)
  assert.equal(quick.zhDesc.includes('输入框为空时出现'), false)
  assert.equal(quick.enDesc.includes('while the composer is empty'), false)
})
