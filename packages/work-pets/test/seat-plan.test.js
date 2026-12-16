import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectAgents, pendingRefresh } from '../src/client/agent-tree.js'
import { activityOf, planSeats, sameSeats } from '../src/client/seat-plan.js'

const ready = catalog => ({ state: 'ready', values: { subagentCatalog: catalog } })
const entry = (id, mode = 'one-shot') => ({ id, createdAt: 1, mode, name: id })

test('tree walks nested children, skips external and cycles', () => {
  const projections = {
    root: ready([entry('a'), entry('ext', 'external'), entry('b', 'continuable')]),
    a: ready([entry('a1'), entry('root')]),
    a1: ready([entry('a')]),
    b: { state: 'migration-required' },
  }
  const nodes = collectAgents('root', id => projections[id])
  assert.deepEqual(nodes.map(n => [n.id, n.depth, n.parentId]), [
    ['root', 0, null], ['a', 1, 'root'], ['a1', 2, 'a'], ['b', 1, 'root'],
  ])
  assert.equal(nodes.find(n => n.id === 'b').ready, false)
})

test('pending refresh lists unloaded children only', () => {
  const projections = { root: ready([entry('a'), entry('b'), entry('m')]), a: ready([entry('a1')]), b: { state: 'loading' } }
  const sessions = { m: { formatStatus: 'migration-required' } }
  assert.deepEqual(pendingRefresh('root', id => projections[id], id => sessions[id]).sort(), ['a1'])
})

test('activity: waiting beats tools, idle hides history', () => {
  const view = { active: true, tool: 'terminal', parallel: 2, ended: null, since: 5 }
  assert.equal(activityOf({ running: true }, view).action, 'terminal')
  assert.equal(activityOf({ running: true, pendingInteraction: { kind: 'approval' } }, view).action, 'wait')
  assert.equal(activityOf({ running: true }, { ...view, tool: null, parallel: 0 }).action, 'think')
  const idle = activityOf({ running: false }, { active: false, tool: null, parallel: 0, ended: 'done', since: 9 })
  assert.equal(idle.active, false)
  assert.equal(idle.action, 'idle')
  assert.equal(activityOf(undefined, undefined).active, false)
  assert.equal(activityOf({ running: false, pendingInteraction: { kind: 'q' } }, undefined).active, true)
})

test('seats stay stable and overflow past five', () => {
  let plan = planSeats({}, ['a', 'b', 'c'])
  assert.deepEqual(plan.seats, { sub1: 'a', sub2: 'b', sub3: 'c', sub4: null, sub5: null })
  plan = planSeats(plan.seats, ['c', 'd', 'e', 'f', 'g', 'h'])
  assert.equal(plan.seats.sub3, 'c', 'c keeps its desk')
  assert.deepEqual(plan.seats, { sub1: 'd', sub2: 'e', sub3: 'c', sub4: 'f', sub5: 'g' })
  assert.deepEqual(plan.overflow, ['h'])
  assert.ok(sameSeats(plan.seats, { ...plan.seats }))
  assert.ok(!sameSeats(plan.seats, {}))
})
