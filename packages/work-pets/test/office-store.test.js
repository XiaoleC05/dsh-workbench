import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createOfficeStore } from '../src/client/office-store.js'

function ready(values) { return { state: 'ready', values } }
function fixture() {
  return {
    byId: {
      root: { origin: 'main', running: false, projectionValues: {} },
      child: { origin: 'subagent', parentId: 'root', running: true, projectionValues: {} },
    },
    ids: ['root', 'child'],
    projectionsBySession: {
      root: ready({ subagentCatalog: [{ id: 'child', mode: 'one-shot', name: 'reader' }] }),
      child: ready({ workPets: { active: true, since: 10, tool: 'read', parallel: 1, ended: null } }),
    },
  }
}

test('the root tree includes active children in a stable snapshot', () => {
  const list = fixture()
  const status = new Map([['root', { running: false }], ['child', { running: true }]])
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const statusSource = { getSnapshot: () => status, subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, statusSource)
  const first = office.getSnapshot()
  assert.equal(first.seats.sub1, 'child')
  assert.equal(first.busy.get('child').activity.action, 'read')
  assert.equal(office.getSnapshot(), first)
})

test('snapshot reads stay pure and updates publish through subscriptions', () => {
  const list = fixture()
  let status = new Map([['root', { running: false }], ['child', { running: true }]])
  const listListeners = new Set()
  const statusListeners = new Set()
  let listReads = 0
  let statusReads = 0
  const sessions = {
    list: {
      getSnapshot() { listReads++; return list },
      subscribe(listener) { listListeners.add(listener); return () => listListeners.delete(listener) },
    },
    refreshProjections: async () => {},
  }
  const statusSource = {
    getSnapshot() { statusReads++; return status },
    subscribe(listener) { statusListeners.add(listener); return () => statusListeners.delete(listener) },
  }
  const office = createOfficeStore('root', sessions, statusSource)
  const first = office.getSnapshot()
  assert.equal(office.getSnapshot(), first)
  assert.equal(listReads, 1)
  assert.equal(statusReads, 1)
  let published = 0
  const unsubscribe = office.subscribe(() => { published++ })
  assert.equal(published, 0)
  status = new Map([['root', { running: false }], ['child', { running: false }]])
  for (const listener of statusListeners) listener()
  assert.equal(published, 1)
  assert.notEqual(office.getSnapshot(), first)
  assert.equal(office.getSnapshot().busy.has('child'), false)
  unsubscribe()
})

test('a selected nested session resolves to the main office root', () => {
  const list = fixture()
  list.byId.selected = { origin: 'subagent', parentId: 'child', running: false }
  list.ids.push('selected')
  list.projectionsBySession.selected = ready({})
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, refreshProjections: async () => {} }
  const status = { getSnapshot: () => new Map(), subscribe: () => () => {} }
  assert.equal(createOfficeStore('selected', sessions, status).getSnapshot().rootId, 'root')
})

test('a fresh ready projection clears a previous refresh error', async () => {
  const list = fixture()
  list.projectionsBySession.child = { state: 'idle', values: {} }
  const listListeners = new Set()
  const status = new Map([['root', { running: false }], ['child', { running: true }]])
  const sessions = {
    list: {
      getSnapshot: () => list,
      subscribe(listener) { listListeners.add(listener); return () => listListeners.delete(listener) },
    },
    refreshProjections: async () => { throw new Error('temporary failure') },
  }
  const statusSource = { getSnapshot: () => status, subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, statusSource)
  const unsubscribe = office.subscribe(() => {})
  await new Promise(resolve => setImmediate(resolve))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(office.getSnapshot().error, true)

  list.projectionsBySession.child = ready({
    workPets: { active: false, since: null, tool: null, parallel: 0, ended: null },
  })
  for (const listener of listListeners) listener()

  assert.equal(office.getSnapshot().error, false)
  unsubscribe()
})

test('projection refresh retries stop after the bounded attempt count', async () => {
  const list = fixture()
  list.projectionsBySession.child = { state: 'idle', values: {} }
  let calls = 0
  const sessions = {
    list: { getSnapshot: () => list, subscribe: () => () => {} },
    refreshProjections: async () => {
      calls++
      throw new Error('temporary failure')
    },
  }
  const status = { getSnapshot: () => new Map([['child', { running: true }]]), subscribe: () => () => {} }
  const office = createOfficeStore('root', sessions, status)
  const unsubscribe = office.subscribe(() => {})
  await new Promise(resolve => setTimeout(resolve, 1000))

  assert.equal(calls, 3)
  assert.equal(office.getSnapshot().error, true)
  unsubscribe()
})
