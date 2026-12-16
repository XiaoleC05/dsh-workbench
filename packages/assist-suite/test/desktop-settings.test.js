import assert from 'node:assert/strict'
import { test } from 'node:test'

const styles = []
globalThis.document = {
  head: { appendChild(node) { styles.push(node) } },
  createElement(tag) { return { tag, id: '', textContent: '' } },
  getElementById(id) { return styles.find(node => node.id === id) ?? null },
}

let hookStates = []
let hookCursor = 0
const React = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) }
    if (children.length > 0) merged.children = children.length === 1 ? children[0] : children
    return { type, props: merged }
  },
  useState(initial) {
    const index = hookCursor++
    if (!(index in hookStates)) hookStates[index] = typeof initial === 'function' ? initial() : initial
    return [hookStates[index], update => {
      hookStates[index] = typeof update === 'function' ? update(hookStates[index]) : update
    }]
  },
}

let registration
globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
await import('../src/client/desktop-settings.js')
const plugin = registration.factory(() => React)
const { RestartRow, UpdateCheckRow, requestRestart, requestUpdateCheck, hasRestart, hasUpdateCheck, STRINGS, CSS, STYLE_ID } = plugin.__test
const t = key => STRINGS.zh[key] ?? key
const h = React.createElement

function expand(node, depth = 0) {
  if (node === null || node === undefined || typeof node === 'boolean') return null
  assert.ok(depth < 40, 'component tree must terminate')
  if (typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map(item => expand(item, depth + 1))
  if (typeof node.type === 'function') {
    hookCursor = 0
    return expand(node.type(node.props), depth + 1)
  }
  const props = { ...node.props }
  if ('children' in props) props.children = expand(props.children, depth + 1)
  return { ...node, props }
}
function render(type, props) {
  hookStates = []
  hookCursor = 0
  return expand(h(type, props))
}
function rerender(type, props) {
  hookCursor = 0
  return expand(h(type, props))
}
function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) { for (const item of node) walk(item, visit); return }
  if (typeof node !== 'object') return
  visit(node)
  walk(node.props?.children, visit)
}
function find(tree, predicate) {
  let match
  walk(tree, node => { if (match === undefined && predicate(node)) match = node })
  return match
}
function textOf(tree) {
  const parts = []
  walk(tree, node => {
    if (typeof node === 'string' || typeof node === 'number') parts.push(String(node))
    else if (typeof node.type === 'string' && node.type !== 'button') collectText(node, parts)
  })
  return parts.join('')
}
function collectText(node, parts) {
  if (typeof node === 'string' || typeof node === 'number') { parts.push(String(node)); return }
  if (Array.isArray(node)) { for (const item of node) collectText(item, parts); return }
  if (node && typeof node === 'object') collectText(node.props?.children, parts)
}
async function flush() { await new Promise(resolve => setImmediate(resolve)) }

test('registers both rows in General Settings, injects styles once, and reads the live desktop bridge', () => {
  const items = []
  const dictionary = {}
  const ctx = {
    effect(setup) { return setup() },
    locale: {
      register(ns, strings) { dictionary[ns] = strings },
      bind() { return t },
    },
    slots: {
      inject(name, draw) { assert.equal(name, 'settings.general.item'); draw() },
      register(options, component) {
        if (items.some(item => item.id === options.id)) throw new Error('already has ' + options.id)
        items.push({ ...options, component })
        return () => {}
      },
    },
  }
  plugin.apply(ctx)
  plugin.apply(ctx)
  assert.deepEqual(items.map(item => [item.name, item.id, item.order]), [
    ['settings.general.item', 'assist-desktop-restart', 28],
    ['settings.general.item', 'assist-desktop-check-updates', 29],
  ])
  assert.equal(dictionary.assistDesktopSettings, STRINGS)
  assert.equal(styles.filter(node => node.id === STYLE_ID).length, 1)
  assert.match(CSS, /@media \(max-width:640px\)/)
  assert.match(CSS, /prefers-reduced-motion/)

  globalThis.dshDesktop = { updates: { open: async () => {} } }
  try {
    const restartTree = expand(h(items[0].component, {}))
    assert.equal(find(restartTree, node => node.type === 'button').props.disabled, true)
    assert.ok(textOf(restartTree).includes(STRINGS.zh.restartMissing))
    const updateTree = expand(h(items[1].component, {}))
    assert.equal(find(updateTree, node => node.type === 'button').props.disabled, false)
  } finally {
    delete globalThis.dshDesktop
  }
})

test('maps explicit restart outcomes without claiming success on cancel, block or failure', async () => {
  const reply = result => ({ lifecycle: { restart: async () => typeof result === 'function' ? result() : result } })
  assert.deepEqual(await requestRestart(reply('restarting')), { busy: true, tone: 'ok', key: 'restarting' })
  assert.deepEqual(await requestRestart(reply('cancelled')), { busy: false, tone: 'info', key: 'restartCancelled' })
  assert.deepEqual(await requestRestart(reply('blocked')), { busy: false, tone: 'warn', key: 'restartBlocked' })
  assert.deepEqual(await requestRestart(reply(() => { throw new Error('ipc down') })), { busy: false, tone: 'error', key: 'failed' })
  assert.deepEqual(await requestRestart(reply('unexpected')), { busy: false, tone: 'error', key: 'failed' })
  assert.deepEqual(await requestRestart(null), { busy: false, tone: 'warn', key: 'restartMissing' })
  assert.equal(hasRestart({ updates: { open() {} } }), false)
  assert.equal(hasRestart(reply('restarting')), true)
})

test('prefers a forced desktop check, falls back to opening updates, and reports rejected requests', async () => {
  const calls = []
  const host = { updates: { check: async () => { calls.push('check') }, open: async () => { calls.push('open') } } }
  assert.deepEqual(await requestUpdateCheck(host), { busy: false, tone: 'ok', key: 'checkRequested' })
  assert.deepEqual(calls, ['check'])
  assert.deepEqual(await requestUpdateCheck({ updates: { open: async () => { calls.push('open') } } }), { busy: false, tone: 'ok', key: 'updatesOpened' })
  assert.deepEqual(calls, ['check', 'open'])
  assert.deepEqual(await requestUpdateCheck({ updates: { check: async () => { throw new Error('offline') } } }), { busy: false, tone: 'error', key: 'failed' })
  assert.deepEqual(await requestUpdateCheck({}), { busy: false, tone: 'warn', key: 'updatesMissing' })
  assert.equal(hasUpdateCheck({}), false)
  assert.equal(hasUpdateCheck({ updates: { open() {} } }), true)
})

test('renders honest unavailable states for browsers and older desktop bridges', () => {
  const missing = textOf(render(RestartRow, { t, host: null }))
  assert.ok(missing.includes(STRINGS.zh.restartDescription))
  assert.ok(missing.includes(STRINGS.zh.restartWebOnly))
  assert.equal(find(render(RestartRow, { t, host: null }), node => node.type === 'button').props.disabled, true)

  const oldDesktop = { updates: { open() {} } }
  const restartTree = render(RestartRow, { t, host: oldDesktop })
  assert.ok(textOf(restartTree).includes(STRINGS.zh.restartMissing))
  const checkTree = render(UpdateCheckRow, { t, host: oldDesktop })
  assert.equal(find(checkTree, node => node.type === 'button').props.disabled, false)
  assert.equal(find(checkTree, node => node.type === 'button').props.onClick instanceof Function, true)

  const webCheck = render(UpdateCheckRow, { t, host: null })
  assert.ok(textOf(webCheck).includes(STRINGS.zh.updatesMissing))
  assert.equal(find(webCheck, node => node.type === 'button').props.disabled, true)
})

test('waits for restart confirmation result and disables duplicate clicks while pending', async () => {
  let settle
  let calls = 0
  const host = { lifecycle: { restart: () => { calls++; return new Promise(resolve => { settle = resolve }) } } }
  let tree = render(RestartRow, { t, host })
  let button = find(tree, node => node.type === 'button')
  assert.equal(button.props.disabled, false)
  button.props.onClick()
  await flush()
  tree = rerender(RestartRow, { t, host })
  button = find(tree, node => node.type === 'button')
  assert.equal(button.props.disabled, true)
  assert.equal(button.props['aria-busy'], true)
  assert.ok(textOf(tree).includes(STRINGS.zh.restartBusy))
  button.props.onClick()
  assert.equal(calls, 1)
  settle('cancelled')
  await flush()
  tree = rerender(RestartRow, { t, host })
  button = find(tree, node => node.type === 'button')
  assert.equal(button.props.disabled, false)
  assert.ok(textOf(tree).includes(STRINGS.zh.restartCancelled))
  assert.ok(!textOf(tree).includes(STRINGS.zh.restartRequested))
})

test('keeps an accepted restart disabled with restarting copy instead of waiting for confirmation', async () => {
  let settle
  let calls = 0
  const host = { lifecycle: { restart: () => { calls++; return new Promise(resolve => { settle = resolve }) } } }
  let tree = render(RestartRow, { t, host })
  find(tree, node => node.type === 'button').props.onClick()
  await flush()
  tree = rerender(RestartRow, { t, host })
  assert.ok(textOf(tree).includes(STRINGS.zh.restartBusy))
  settle('restarting')
  await flush()
  tree = rerender(RestartRow, { t, host })
  const button = find(tree, node => node.type === 'button')
  assert.equal(button.props.disabled, true)
  assert.equal(button.props['aria-busy'], true)
  assert.equal(button.props.children, STRINGS.zh.restarting)
  assert.equal(find(tree, node => node.props?.role === 'status').props.children, STRINGS.zh.restarting)
  assert.ok(textOf(tree).includes(STRINGS.zh.restarting))
  assert.ok(!textOf(tree).includes(STRINGS.zh.restartBusy))
  button.props.onClick()
  assert.equal(calls, 1)
})

test('shows update-check progress, restores the button and reports rejection as an alert', async () => {
  let settle
  const host = { updates: { check: () => new Promise((resolve, reject) => { settle = { resolve, reject } }) } }
  let tree = render(UpdateCheckRow, { t, host })
  find(tree, node => node.type === 'button').props.onClick()
  await flush()
  tree = rerender(UpdateCheckRow, { t, host })
  assert.equal(find(tree, node => node.type === 'button').props.disabled, true)
  assert.ok(textOf(tree).includes(STRINGS.zh.checking))
  settle.reject(new Error('bridge lost'))
  await flush()
  tree = rerender(UpdateCheckRow, { t, host })
  const alert = find(tree, node => node.props?.role === 'alert')
  assert.equal(alert.props.children, STRINGS.zh.failed)
  assert.equal(find(tree, node => node.type === 'button').props.disabled, false)

  hookStates = []
  let successTree = render(UpdateCheckRow, { t, host: { updates: { check: async () => {} } } })
  find(successTree, node => node.type === 'button').props.onClick()
  await flush()
  successTree = rerender(UpdateCheckRow, { t, host: { updates: { check: async () => {} } } })
  assert.ok(textOf(successTree).includes(STRINGS.zh.checkRequested))
  assert.equal(find(successTree, node => node.type === 'button').props.disabled, false)
})
