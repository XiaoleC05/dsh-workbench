import test from 'node:test'
import assert from 'node:assert/strict'
import { createOverviewRegistry } from '../lib/overview.js'

test('collects optional plugin summaries in stable order and unregisters', async () => {
  const registry = createOverviewRegistry({ timeoutMs: 1000 })
  const offB = registry.register('b', async () => ({ count: 2 }))
  registry.register('a', () => ({ headline: 'ready' }))
  let rows = await registry.collect()
  assert.deepEqual(rows.map(row => row.id), ['a', 'b'])
  assert.deepEqual(rows[0], { id: 'a', ok: true, data: { headline: 'ready' } })
  offB()
  rows = await registry.collect()
  assert.deepEqual(rows.map(row => row.id), ['a'])
})

test('one failing or slow provider does not hide the others', async () => {
  const registry = createOverviewRegistry({ timeoutMs: 20 })
  registry.register('good', () => ({ ok: true }))
  registry.register('throws', () => { throw new Error('broken') })
  registry.register('slow', () => new Promise(() => {}))
  const rows = await registry.collect()
  const byId = Object.fromEntries(rows.map(row => [row.id, row]))
  assert.equal(byId.good.ok, true)
  assert.equal(byId.throws.ok, false)
  assert.match(byId.throws.error, /broken/)
  assert.deepEqual(byId.slow, { id: 'slow', ok: false, error: 'timeout' })
})

test('rejects invalid providers', () => {
  const registry = createOverviewRegistry()
  assert.throws(() => registry.register('', () => {}), /requires an id and a read function/)
  assert.throws(() => registry.register('x', null), /requires an id and a read function/)
})
