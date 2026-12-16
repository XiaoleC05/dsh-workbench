import assert from 'node:assert/strict'
import { test } from 'node:test'

/**
 * The overview page flips switches optimistically. A successful write must leave
 * nothing pending, or the page keeps its buttons disabled for good; a failed one
 * must put the previous value back so the page never shows a state the host refused.
 */

globalThis.window = { __ModuleLoader__: { load(value) { registration = value } }, localStorage: { getItem() { return null }, setItem() {}, removeItem() {} } }
let registration
await import('../src/client/features.js')
const { createFeatureStore } = registration.factory(() => ({})).__test

const SNAPSHOT = {
  features: [
    { id: 'memory', group: 'memory', enabled: true, locked: false },
    { id: 'voice', group: 'input', enabled: true, locked: true },
  ],
  catalog: [{ id: 'memory', group: 'memory', zh: '长期记忆', en: 'Long-term memory' }],
  persisted: true,
}

/** A fetch stub: `steps` are consumed in order, each one a response or a throw. */
function fakeFetch(steps) {
  const calls = []
  const run = async (path, init) => {
    calls.push({ path, method: init.method, body: init.body ? JSON.parse(init.body) : null })
    const step = steps.shift()
    if (step instanceof Error) throw step
    return { ok: step.status === undefined || step.status < 400, status: step.status ?? 200, json: async () => step.payload }
  }
  return { run, calls }
}

const okBody = (overrides = {}) => ({ payload: { ok: true, data: { ...SNAPSHOT, ...overrides } } })

test('a successful flip clears its pending marker', async () => {
  const fetchStub = fakeFetch([okBody(), okBody({ features: SNAPSHOT.features.map(entry => (entry.id === 'memory' ? { ...entry, enabled: false } : entry)) })])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const result = await store.toggle('memory', false)
  assert.deepEqual(result, { ok: true, warning: '' })
  assert.deepEqual(store.getSnapshot().pending, {}, 'nothing may stay pending after success')
  assert.equal(store.isEnabled('memory'), false)
  assert.deepEqual(fetchStub.calls.at(-1), { path: '/assist-suite/features', method: 'POST', body: { id: 'memory', enabled: false } })
})

test('a failed flip restores the previous value and drops the marker', async () => {
  const fetchStub = fakeFetch([okBody(), { status: 500, payload: { ok: false, error: { code: 'HTTP_500', message: '写入配置失败' } } }])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const result = await store.toggle('memory', false)
  assert.equal(result.ok, false)
  assert.equal(result.error, '写入配置失败')
  assert.equal(store.isEnabled('memory'), true, 'the switch must fall back to the value the host still holds')
  assert.deepEqual(store.getSnapshot().pending, {})
})

test('a locked feature is refused before any request', async () => {
  const fetchStub = fakeFetch([okBody()])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const result = await store.toggle('voice', false)
  assert.equal(result.ok, false)
  assert.equal(fetchStub.calls.length, 1, 'only the initial read reaches the host')
})

test('an unreadable read leaves every switch on', async () => {
  const fetchStub = fakeFetch([new Error('offline')])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  assert.equal(store.getSnapshot().status, 'error')
  assert.equal(store.isEnabled('memory'), true, 'an unknown switch must not hide a working button')
})
