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
              edits.push(update({ features: { voice: false } }))
            },
          },
        }
      : {}),
  }
  const ctx = {
    get: name => services[name],
    effect: fn => fn(),
    logger: { info() {}, warn() {}, error() {} },
    ...(editor ? { fiber: { entry: { id: 'assist-core' } } } : {}),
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

test('every switch defaults to on and a flip reaches the subscribers once', () => {
  const gate = createFeatureGate({ profile: false })
  assert.equal(gate('profile'), false)
  assert.equal(gate('voice'), true)
  assert.equal(gate.has('nope'), false)
  const seen = []
  const off = gate.subscribe((id, enabled) => seen.push([id, enabled]))
  assert.equal(gate.set('profile', true), true)
  assert.equal(gate.set('profile', true), false, 'an unchanged switch notifies nobody')
  assert.equal(gate.set('nope', true), false, 'an unknown switch is refused')
  off()
  gate.set('voice', false)
  assert.deepEqual(seen, [['profile', true]])
  assert.deepEqual(FEATURES.map(feature => feature.id), ['profile', 'styleCards', 'voice', 'optimize', 'quickPrompts', 'style', 'answerMode', 'grilling'])
  for (const retired of ['memory', 'bus', 'qualitySkill']) assert.equal(gate.has(retired), false)
  assert.equal(gate.snapshot().find(feature => feature.id === 'voice').enabled, false)
  assert.equal(gate.snapshot().length, FEATURES.length)
})

test('a feature the profile config turned off stays off and locked', () => {
  const locked = lockedFeatures({
    persona: { profile: { enabled: false } },
    proPrompt: { enabled: false },
    style: { enabled: false },
  })
  const gate = createFeatureGate({ profile: true, voice: true }, { locked })
  assert.equal(gate('profile'), false, 'the switch cannot re-enable a config-disabled feature')
  assert.equal(gate.isLocked('profile'), true)
  assert.equal(gate('voice'), false)
  assert.equal(gate('style'), false)
  assert.equal(gate('answerMode'), true)
  assert.equal(gate('styleCards'), true, 'only the disabled profile section is locked')
  assert.equal(gate.snapshot().find(feature => feature.id === 'profile').locked, true)
  assert.equal(Object.values(lockedFeatures({})).some(Boolean), false, 'an empty profile locks nothing')
  assert.equal(lockedFeatures({ persona: { enabled: false } }).styleCards, true)
  assert.deepEqual(FEATURES.filter(feature => feature.group === 'persona').map(feature => feature.id), ['profile', 'styleCards'])
})

test('the route reads the catalog, flips one switch, and persists it', async () => {
  const h = harness()
  const read = await h.call('GET')
  assert.equal(read.statusCode, 200)
  assert.equal(read.headers['cache-control'], 'no-store')
  const data = read.json().data
  assert.equal(data.features.length, FEATURES.length)
  assert.equal(data.catalog.length, FEATURES.length)
  assert.ok(data.features.every(feature => feature.enabled === true && feature.locked === false))

  const flipped = await h.call('POST', { id: 'voice', enabled: false })
  assert.equal(flipped.statusCode, 200)
  assert.equal(h.gate('voice'), false)
  assert.equal(flipped.json().data.persisted, true)
  assert.equal(flipped.json().data.features.find(feature => feature.id === 'voice').enabled, false)
  assert.equal(h.edits.length, 1)
  assert.equal(h.edits[0].features.voice, false)
  assert.equal(h.edits[0].features.profile, true, 'the other switches are written too')
})

test('the route refuses a locked, unknown or malformed switch and an aborted peer', async () => {
  const h = harness({ locked: { style: true } })
  const locked = await h.call('POST', { id: 'style', enabled: true })
  assert.equal(locked.statusCode, 409)
  assert.equal(locked.json().error.code, 'FEATURE_LOCKED')
  assert.equal(h.gate('style'), false)

  const unknown = await h.call('POST', { id: 'nope', enabled: true })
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
  assert.equal(handle.getState().features.length, FEATURES.length)
})
