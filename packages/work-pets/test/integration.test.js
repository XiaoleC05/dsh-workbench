import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { activityOf, planSeats } from '../src/client/seat-plan.js'
import { collectAgents, pendingRefresh } from '../src/client/agent-tree.js'

test('DSH idle projections request a load, loading and failed entries do not', () => {
  const states = { root: { state: 'idle', values: {} } }
  assert.deepEqual(pendingRefresh('root', id => states[id], () => undefined), ['root'])
  for (const state of ['loading', 'migration-required', 'error']) {
    states.root.state = state
    assert.deepEqual(pendingRefresh('root', id => states[id], () => undefined), [])
  }
})

test('a nested one-shot agent keeps its native address', () => {
  const root = { state: 'ready', values: { subagentCatalog: [{ id: 'worker', mode: 'one-shot' }] } }
  const child = collectAgents('root', id => id === 'root' ? root : undefined)[1]
  assert.equal(child.mode, 'one-shot')
})

test('late or stale views never start a fake thinking timer', () => {
  for (const view of [undefined, { active: false, since: 1, ended: 'done' }]) {
    const activity = activityOf({ running: true }, view)
    assert.equal(activity.action, 'preparing')
    assert.equal(activity.since, null)
  }
})

test('an overflow id appears once even with duplicate catalog entries', () => {
  assert.deepEqual(planSeats({}, ['a','b','c','d','e','f','f']).overflow, ['f'])
})

test('the shipped factory waits for a session and handles native tab close', () => {
  const effects = []
  const slots = new Map()
  let opened = 0
  let close
  const sidebarRight = {
    mounted: { getSnapshot: () => undefined },
    openTabs: { getSnapshot: () => [], subscribe: () => () => {} },
    openTab() { opened++ },
    registerCloseHandler(kind, fn) {
      assert.equal(kind, 'work-pets-office')
      close = fn
      return () => { close = undefined }
    },
  }
  let plugin
  const window = { innerWidth: 1440, __ModuleLoader__: { load: mod => { plugin = mod } } }
  runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), { window })
  assert.equal(plugin.id, 'dsh-work-pets')
  const instance = plugin.factory(name => { assert.equal(name, 'react'); return {} })
  const noop = () => {}
  instance.apply({
    effect(fn) { effects.push(fn()) },
    locale: { register: () => noop, bind: () => key => key },
    sidebarRight, sidebarRightTabs: { register: () => noop },
    slots: { inject: (name, fn) => fn(), register: (options, component) => {
      slots.set(options.name, { options, component })
      return () => slots.delete(options.name)
    } },
  })
  assert.equal(opened, 0)
  assert.equal(typeof close, 'function')
  assert.equal(slots.get('sidebar.right.pane.tab').options.key, plugin.id)
  assert.equal(typeof slots.get('conversation.session.header.utilities').component, 'function')
  effects.reverse().forEach(fn => fn())
  assert.equal(slots.size, 0)
  assert.equal(close, undefined)
})
