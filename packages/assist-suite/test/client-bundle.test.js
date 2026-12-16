import assert from 'node:assert/strict'
import { test } from 'node:test'

/**
 * The merged browser module must survive one broken surface: a throw inside a
 * single surface previously took the sidebar entry and every later composer
 * control down with it, which showed up as an empty plugin area in the app.
 */

function loadBundle() {
  let registration
  const style = () => ({ id: '', textContent: '', dataset: {}, setAttribute() {}, appendChild() {} })
  globalThis.window = { __ModuleLoader__: { load(value) { registration = value; return { factory: value.factory } } } }
  globalThis.document = {
    head: { appendChild() {} },
    querySelector() { return null },
    getElementById() { return null },
    querySelectorAll() { return [] },
    createElement() { return style() },
    activeElement: null,
  }
  return import(`../client.js?bundle=${Math.random()}`).then(() => registration)
}

const React = {
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
  useEffect() {},
  useRef(value) { return { current: value } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
  Fragment: 'fragment',
}

function makeContext(options = {}) {
  const entries = []
  const namespaces = new Map()
  const ctx = {
    locale: {
      // The production locale service rejects a second dictionary for one namespace.
      register(namespace) {
        if (namespaces.has(namespace)) throw new Error(`locale namespace "${namespace}" already has locale "zh"`)
        namespaces.set(namespace, true)
      },
      bind() { return key => key },
      subscribe() { return () => {} },
    },
    effect(callback) {
      const result = callback()
      if (result !== null && typeof result === 'object' && typeof result[Symbol.iterator] === 'function') {
        for (const _ of result) { /* drain generator effects */ }
      }
      return () => {}
    },
    layout: { hasPanel() { return true } },
    slots: {
      register(entryOptions, component) {
        if (options.failOn !== undefined && entryOptions.name === options.failOn) throw new Error(`slot "${entryOptions.name}" is not declared`)
        const duplicate = entries.some(entry => entry.name === entryOptions.name
          && entry.id === entryOptions.id && entry.key === entryOptions.key)
        if (duplicate) throw new Error(`slot "${entryOptions.name}" already has an entry with id "${entryOptions.id ?? entryOptions.key}"`)
        entries.push({ name: entryOptions.name, id: entryOptions.id, key: entryOptions.key, component })
        return () => {}
      },
      inject(name, callback) {
        if (!['main', 'sidebar.panellist', 'sidebar', 'conversation.input.left', 'conversation.input.right', 'conversation.chat.turnTail'].includes(name)) return () => {}
        const result = callback()
        if (result !== null && typeof result === 'object' && typeof result[Symbol.iterator] === 'function') {
          for (const _ of result) { /* drain generator effects */ }
        }
        return () => {}
      },
      entriesOfSlot(name) { return entries.filter(entry => entry.name === name).map(entry => ({ options: entry })) },
      subscribe() { return () => {} },
    },
  }
  return { ctx, entries }
}

test('a healthy context registers the single sidebar entry and its page', async () => {
  const registration = await loadBundle()
  const plugin = registration.factory(name => { assert.equal(name, 'react'); return React })
  const { ctx, entries } = makeContext()
  plugin.apply(ctx)
  const panel = entries.find(entry => entry.name === 'sidebar.panellist')
  assert.equal(panel?.id, 'assist-hub', 'sidebar entry must exist')
  const page = entries.find(entry => entry.name === 'main')
  assert.equal(page?.key, 'assist-hub', 'panel page must be registered under the same key')
  assert.equal(entries.some(entry => entry.id === 'assist-hub-diagnostics'), false, 'no diagnostics entry when every surface applies')
})

test('re-applying the module keeps every surface working', async () => {
  const registration = await loadBundle()
  const plugin = registration.factory(() => React)
  const { ctx, entries } = makeContext()
  plugin.apply(ctx)
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  try {
    // A service re-provide re-runs apply on the same module: dictionaries and slot
    // entries from the first run are still registered, so duplicates are not failures.
    assert.doesNotThrow(() => plugin.apply(ctx))
  } finally {
    console.error = original
  }
  assert.deepEqual(errors.filter(line => line.includes('dsh-assist-suite')), [], 'no surface may report a failure on re-apply')
  assert.equal(entries.filter(entry => entry.id === 'assist-hub').length, 1, 'the sidebar entry is not duplicated')
  assert.equal(entries.some(entry => entry.id === 'assist-hub-diagnostics'), false, 'no diagnostics entry on a clean re-apply')
})

test('one failing surface keeps the sidebar entry and reports a diagnostics panel', async () => {
  const registration = await loadBundle()
  const plugin = registration.factory(() => React)
  const { ctx, entries } = makeContext({ failOn: 'conversation.input.left' })
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args.join(' ')) }
  try {
    assert.doesNotThrow(() => plugin.apply(ctx))
  } finally {
    console.error = original
  }
  assert.equal(entries.some(entry => entry.name === 'sidebar.panellist' && entry.id === 'assist-hub'), true,
    'the sidebar entry survives a failing composer surface')
  const diagnostics = entries.find(entry => entry.name === 'sidebar.panellist' && entry.id === 'assist-hub-diagnostics')
  assert.ok(diagnostics !== undefined, 'a diagnostics entry names the failure instead of leaving a blank page')
  assert.equal(entries.some(entry => entry.name === 'main' && entry.key === 'assist-hub-diagnostics'), true)
  assert.ok(errors.some(line => line.includes('dsh-assist-suite') && line.includes('failed to apply')), 'the failure is logged')
})
