import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, endKind, init, stateSchema, view, viewSchema, MAX_OPEN_CALLS } from '../src/host/office-projection.js'
import { leadingCategory, toolCategory } from '../src/host/tool-category.js'

const ev = (type, data, time = 1000) => ({ type, seq: 1, time, data })
const fold = events => events.reduce(apply, init())
const call = (callId, name, time) => ev('tool/call', { turn: 1, step: 1, callId, name, arguments: { command: 'rm -rf /secret/path' } }, time)
const result = (toolCallId, time) => ev('tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId, content: 'secret body', isError: true } }, time)

test('tool categories', () => {
  assert.equal(toolCategory('pwsh'), 'terminal')
  assert.equal(toolCategory('execute_bash'), 'terminal')
  assert.equal(toolCategory('mcp__terminal__terminal_exec'), 'terminal')
  assert.equal(toolCategory('edit'), 'write')
  assert.equal(toolCategory('grep'), 'read')
  assert.equal(toolCategory('web_fetch'), 'net')
  assert.equal(toolCategory('timeline_tasks'), 'work')
  assert.equal(toolCategory(undefined), 'work')
  assert.equal(leadingCategory(['net', 'read', 'write']), 'write')
  assert.equal(leadingCategory(['read', 'terminal']), 'terminal')
  assert.equal(leadingCategory([]), null)
})

test('unrelated events keep the state reference', () => {
  const state = fold([ev('turn/start', { turn: 1 })])
  assert.equal(apply(state, ev('assistant/delta', { text: 'x' })), state)
  assert.equal(apply(state, result('missing')), state)
})

test('parallel calls pair by toolCallId and pick the leading category', () => {
  let state = fold([ev('turn/start', { turn: 1 }, 10), call('a', 'read', 20), call('b', 'pwsh', 30)])
  assert.deepEqual(view(state), { active: true, since: 10, tool: 'terminal', parallel: 2, ended: null, endedAt: null })
  state = apply(state, result('b', 40))
  assert.equal(view(state).tool, 'read')
  assert.equal(apply(state, call('a', 'write', 50)), state, 'duplicate call id ignored')
  state = apply(state, result('a', 60))
  assert.equal(view(state).tool, null)
  assert.equal(view(state).parallel, 0)
})

test('turn end kinds', () => {
  const cases = { completed: 'done', forked: 'done', error: 'failed', 'max-tokens': 'failed', aborted: 'cancelled', interrupted: 'cancelled', blocked: 'blocked', unknown: 'failed' }
  for (const [kind, expected] of Object.entries(cases)) assert.equal(endKind({ kind }), expected)
  const state = fold([ev('turn/start', {}, 1), call('a', 'read', 2), ev('turn/end', { turn: 1, reason: { kind: 'aborted' } }, 3)])
  assert.deepEqual(view(state), { active: false, since: 1, tool: null, parallel: 0, ended: 'cancelled', endedAt: 3 })
})

test('missing result is cleared by the next turn', () => {
  const state = fold([ev('turn/start', {}, 1), call('a', 'read', 2), ev('turn/start', {}, 5)])
  assert.deepEqual(state.calls, {})
})

test('state and view hold no payloads and pass the schemas', () => {
  const state = fold([ev('turn/start', {}, 1), call('a', 'pwsh', 2)])
  const text = JSON.stringify([state, view(state)])
  for (const secret of ['rm -rf', 'secret', 'pwsh', 'command']) assert.ok(!text.includes(secret), secret)
  assert.equal(stateSchema.parse(JSON.parse(JSON.stringify(state))).turn, true)
  assert.equal(viewSchema.parse(view(state)).tool, 'terminal')
  assert.equal(view(state), view(state), 'view reference is stable')
})

test('schemas reject extra or malformed fields', () => {
  const good = { turn: false, since: null, calls: {}, ended: null, endedAt: null }
  assert.throws(() => stateSchema.parse({ ...good, command: 'x' }))
  assert.throws(() => stateSchema.parse({ ...good, toString: 'x' }), 'prototype keys are not fields')
  assert.throws(() => stateSchema.parse({ ...good, calls: { a: 'shell' } }))
  assert.throws(() => stateSchema.parse({ ...good, ended: 'weird' }))
  assert.throws(() => viewSchema.parse({ active: true, since: 1, tool: 'read', parallel: 1, ended: null, endedAt: null, path: '/x' }))
})

test('open call table is bounded', () => {
  let state = fold([ev('turn/start', {}, 1)])
  for (let i = 0; i < MAX_OPEN_CALLS + 5; i++) state = apply(state, call(`c${i}`, 'read', 2))
  assert.equal(Object.keys(state.calls).length, MAX_OPEN_CALLS)
  stateSchema.parse(state)
})

test('calls outside a turn are ignored', () => {
  const state = init()
  assert.equal(apply(state, call('a', 'read', 1)), state)
})
