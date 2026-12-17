// Shared feature store: quickPrompts is the only switch it reads or writes.
import assert from 'node:assert/strict'
import { test } from 'node:test'

let captured = null
globalThis.window = { __ModuleLoader__: { load(definition) { captured = definition } } }
await import('../src/client/features.js')
const plugin = captured.factory(() => ({ useSyncExternalStore: (_subscribe, snapshot) => snapshot() }))
const { createFeatureStore, SHARED_KEY, PATH, featureStore } = plugin.__test

function reply(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
}

test('the feature store loads and flips quickPrompts through /input-studio/features', async () => {
  const calls = []
  const store = createFeatureStore(async (url, options) => {
    calls.push([url, options.method, options.credentials, options.cache])
    if (options.method === 'GET') return reply(200, { ok: true, data: { features: [{ id: 'quickPrompts', enabled: true, locked: false }], catalog: [{ id: 'quickPrompts' }], persisted: true } })
    return reply(200, { ok: true, data: { features: [{ id: 'quickPrompts', enabled: false, locked: false }], catalog: [{ id: 'quickPrompts' }], persisted: true } })
  })
  assert.equal(PATH, '/input-studio/features')
  assert.equal(SHARED_KEY, '__INPUT_STUDIO_FEATURES__')
  await store.ensureLoaded()
  assert.equal(store.getSnapshot().status, 'ready')
  assert.equal(store.isEnabled('quickPrompts'), true)
  assert.equal(store.isLocked('quickPrompts'), false)
  const result = await store.toggle('quickPrompts', false)
  assert.equal(result.ok, true)
  assert.equal(store.isEnabled('quickPrompts'), false)
  assert.deepEqual(calls[0], [PATH, 'GET', 'same-origin', 'no-store'])
  assert.deepEqual(calls[1], [PATH, 'POST', 'same-origin', 'no-store'])
  assert.equal(calls.length, 2)
})

test('a failed toggle rolls back and a locked switch never sends', async () => {
  let gets = 0
  let posts = 0
  const store = createFeatureStore(async (_url, options) => {
    if (options.method === 'GET') {
      gets += 1
      return reply(200, { ok: true, data: { features: [{ id: 'quickPrompts', enabled: true, locked: false }], catalog: [], persisted: true } })
    }
    posts += 1
    return reply(500, { ok: false, error: { message: '保存失败', code: 'INTERNAL' } })
  })
  await store.ensureLoaded()
  const failed = await store.toggle('quickPrompts', false)
  assert.equal(failed.ok, false)
  assert.equal(failed.error, '保存失败')
  assert.equal(store.isEnabled('quickPrompts'), true)
  assert.equal(store.getSnapshot().error, '保存失败')
  assert.equal(posts, 1)

  const locked = createFeatureStore(async () => reply(200, { ok: true, data: { features: [{ id: 'quickPrompts', enabled: false, locked: true }], catalog: [], persisted: true } }))
  await locked.ensureLoaded()
  const refused = await locked.toggle('quickPrompts', true)
  assert.equal(refused.ok, false)
  assert.equal(gets, 1)
})

test('the module creates the shared store under its own window key and exposes an apply hook', () => {
  assert.equal(window[SHARED_KEY] !== undefined, true)
  assert.equal(typeof featureStore().getSnapshot, 'function')
  assert.deepEqual(plugin.inject, [])
  assert.equal(plugin.apply(), undefined)
})
