import assert from 'node:assert/strict'
import { test } from 'node:test'

// The new bundle must not share the assist-suite window key. Keep an old-looking
// store around and prove the new store neither reads nor mutates it.
const oldStore = { getSnapshot: () => ({ features: [{ id: 'answerMode', enabled: false }], pending: {} }), subscribe: () => () => {}, isEnabled: () => false }
globalThis.window = {
  __ModuleLoader__: { load(value) { registration = value } },
  __ASSIST_SUITE_FEATURES__: oldStore,
}
let registration
await import('../src/client/features.js')
const plugin = registration.factory(() => ({}))
const { createFeatureStore, featureStore, SHARED_KEY, PATH } = plugin.__test

const SNAPSHOT = {
  features: [
    { id: 'answerMode', group: 'mode', enabled: true, locked: false },
    { id: 'grilling', group: 'skills', enabled: true, locked: false },
  ],
  catalog: [
    { id: 'answerMode', group: 'mode', zh: '回答模式', en: 'Answer mode' },
    { id: 'grilling', group: 'skills', zh: '拷问技能', en: 'Grilling skills' },
  ],
  persisted: true,
}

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

test('the new client feature store uses a new shared key and route, not the assist-suite key', () => {
  assert.equal(SHARED_KEY, '__SESSION_CONTROL_FEATURES__')
  assert.equal(PATH, '/session-control/features')
  assert.notEqual(SHARED_KEY, '__ASSIST_SUITE_FEATURES__')
  assert.notEqual(globalThis.window[SHARED_KEY], oldStore)
  assert.equal(globalThis.window.__ASSIST_SUITE_FEATURES__, oldStore)
  featureStore().isEnabled('answerMode')
  assert.equal(oldStore.isEnabled('answerMode'), false, 'old store is not consulted')
})

test('a successful flip clears its pending marker and posts to the new route', async () => {
  const fetchStub = fakeFetch([okBody(), okBody({ features: SNAPSHOT.features.map(entry => (entry.id === 'answerMode' ? { ...entry, enabled: false } : entry)) })])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const result = await store.toggle('answerMode', false)
  assert.deepEqual(result, { ok: true, warning: '' })
  assert.deepEqual(store.getSnapshot().pending, {})
  assert.equal(store.isEnabled('answerMode'), false)
  assert.deepEqual(fetchStub.calls[0], { path: '/session-control/features', method: 'GET', body: null })
  assert.deepEqual(fetchStub.calls.at(-1), { path: '/session-control/features', method: 'POST', body: { id: 'answerMode', enabled: false } })
})

test('a failed flip restores the previous value and drops the marker', async () => {
  const fetchStub = fakeFetch([okBody(), { status: 500, payload: { ok: false, error: { code: 'HTTP_500', message: '写入配置失败' } } }])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const result = await store.toggle('grilling', false)
  assert.equal(result.ok, false)
  assert.equal(result.error, '写入配置失败')
  assert.equal(store.isEnabled('grilling'), true)
  assert.deepEqual(store.getSnapshot().pending, {})
})

test('a locked feature is refused before any request and an unreadable read leaves switches on', async () => {
  const locked = { ...SNAPSHOT, features: [{ id: 'grilling', enabled: true, locked: true }] }
  const fetchStub = fakeFetch([{ payload: { ok: true, data: locked } }])
  const store = createFeatureStore(fetchStub.run)
  await store.refresh()
  const refused = await store.toggle('grilling', false)
  assert.equal(refused.ok, false)
  assert.equal(fetchStub.calls.length, 1)
  const offline = createFeatureStore(fakeFetch([new Error('offline')]).run)
  await offline.refresh()
  assert.equal(offline.getSnapshot().status, 'error')
  assert.equal(offline.isEnabled('grilling'), true)
})
