import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createController } from '../src/client/office-controller.js'
import { PREF_KEY, TAB_KIND } from '../src/client/constants.js'

function setup(preference = null) {
  const storage = new Map(preference ? [[PREF_KEY, preference]] : [])
  const tabs = []
  const listeners = new Set()
  let closeHandler
  let mounted = 'root'
  let expanded = false
  const calls = { opened: 0, focused: [], closed: [] }
  const sidebar = {
    openTabs: { getSnapshot: () => tabs, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) } },
    mounted: { getSnapshot: () => mounted },
    registerCloseHandler(kind, handler) { closeHandler = handler; return () => { closeHandler = undefined } },
    openTab(kind) { calls.opened++; tabs.push({ sessionId: mounted, tabId: 'office-' + calls.opened, kind }); expanded = true; listeners.forEach(fn => fn()) },
    close(tabId) { calls.closed.push(tabId); closeHandler?.(mounted, tabs.find(tab => tab.tabId === tabId)); tabs.splice(tabs.findIndex(tab => tab.tabId === tabId), 1) },
    focus(tabId) { calls.focused.push(tabId) },
    isExpanded: () => expanded,
    toggleExpanded() { expanded = !expanded },
  }
  const controller = createController(sidebar, () => ({ getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }))
  return { controller, storage, tabs, calls, setMounted(value) { mounted = value }, isExpanded: () => expanded }
}

test('first use does not auto-open or steal focus without an open preference', () => {
  const app = setup()
  app.tabs.push({ sessionId: 'root', tabId: 'office-saved', kind: TAB_KIND })
  app.controller.autoOpen('root', true)
  assert.equal(app.calls.opened, 0)
  assert.deepEqual(app.calls.focused, [])
  assert.equal(app.isExpanded(), false)
  assert.equal(app.storage.has(PREF_KEY), false)
})

test('automatic opening restores only an explicit open preference on a mounted wide session', () => {
  const app = setup('open')
  app.setMounted(undefined)
  app.controller.autoOpen('root', true)
  assert.equal(app.calls.opened, 0)
  app.setMounted('root')
  app.controller.autoOpen('root', false)
  assert.equal(app.calls.opened, 0)
  app.controller.autoOpen('root', true)
  app.controller.autoOpen('root', true)
  assert.equal(app.calls.opened, 1)
  assert.deepEqual(app.calls.focused, ['office-1'])
  assert.equal(app.storage.get(PREF_KEY), 'open')
})

test('manual open records open so a later mounted session can restore', () => {
  const app = setup()
  app.controller.toggle('root')
  assert.equal(app.calls.opened, 1)
  assert.equal(app.storage.get(PREF_KEY), 'open')
  app.setMounted('next')
  app.controller.autoOpen('next', true)
  assert.equal(app.calls.opened, 2)
  assert.equal(app.storage.get(PREF_KEY), 'open')
})

test('the door focuses a hidden office tab and only closes the visible office tab', () => {
  const app = setup('open')
  app.controller.install()
  app.tabs.push({ sessionId: 'root', tabId: 'office-saved', kind: TAB_KIND })
  app.controller.toggle('root')
  assert.deepEqual(app.calls.focused, ['office-saved'])
  app.tabs.push({ sessionId: 'root', tabId: 'file-1', kind: 'files' })
  app.controller.report('root', 'office-saved', true)
  app.controller.toggle('root')
  assert.deepEqual(app.calls.closed, ['office-saved'])
  assert.deepEqual(app.tabs.map(tab => tab.kind), ['files'])
  assert.equal(app.storage.get(PREF_KEY), 'closed')
  app.controller.autoOpen('root', true)
  assert.equal(app.calls.opened, 0)
})
