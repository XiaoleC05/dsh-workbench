import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/client/detail-card.js', import.meta.url), 'utf8')
  .replace(/^import\s.*$/gmu, '')
  .replace(/^export\s+(const|function|class)\s/gmu, '$1 ')

const React = {
  createElement(type, props, ...children) {
    return { type, props: props ?? {}, children: children.flat(Infinity) }
  },
  useEffect() {},
  useRef(current) { return { current } },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
}
const manifest = {
  actions: { think: { row: 0 }, terminal: { row: 1 } },
  animals: { capybara: { sheet: 'capybara.png' } },
  frame: { width: 32, height: 32 },
}
const createDetailComponents = new Function(
  'React', 'MANIFEST', 'ASSET_IMAGES', 'formatDuration',
  `${source}\nreturn createDetailComponents`,
)(React, manifest, { 'capybara.png': 'data:image/png;base64,test' }, () => '00:00:01')
const mod = createDetailComponents(React, manifest, { 'capybara.png': 'data:image/png;base64,test' }, () => '00:00:01')
const t = (key, vars) => (vars ? `${key}:${JSON.stringify(vars)}` : key)

function findElement(node, type) {
  if (!node || typeof node !== 'object') return undefined
  if (node.type === type) return node
  for (const child of node.children ?? []) {
    const match = findElement(child, type)
    if (match) return match
  }
  return undefined
}

function findElementWithProp(node, key, value) {
  if (!node || typeof node !== 'object') return undefined
  if (node.props?.[key] === value) return node
  for (const child of node.children ?? []) {
    const match = findElementWithProp(child, key, value)
    if (match) return match
  }
  return undefined
}

function containsNode(node, target) {
  if (!node || typeof node !== 'object') return false
  if (node === target) return true
  return (node.children ?? []).some(child => containsNode(child, target))
}

test('status keys follow real state only', () => {
  assert.equal(mod.statusOf({ active: true, waiting: true, action: 'wait' }).key, 'wait')
  assert.equal(mod.statusOf({ active: true, waiting: false, action: 'terminal' }).key, 'terminal')
  assert.equal(mod.statusOf({ active: false, ended: 'done' }).key, 'endedDone')
  assert.equal(mod.statusOf({ active: false, ended: 'failed' }).key, 'endedFailed')
  assert.equal(mod.statusOf({ active: false, ended: 'cancelled' }).key, 'endedCancelled')
  assert.equal(mod.statusOf({ active: false, ended: 'blocked' }).key, 'endedBlocked')
  assert.equal(mod.statusOf(undefined).key, 'idle')
})

test('agent names prefer catalog name, then label', () => {
  assert.equal(mod.agentName({ id: 'abcdef123456', depth: 1, name: 'reviewer' }, t), 'reviewer')
  assert.equal(mod.agentName({ id: 'abcdef123456', depth: 1, label: 'Fix tests' }, t), 'Fix tests')
  assert.equal(mod.agentName({ id: 'root', depth: 0 }, t), 'mainAgent')
  assert.equal(mod.agentName({ id: 'abcdef123456', depth: 2 }, t), 'abcdef12')
})

test('detail card renders with its supplied React bindings', () => {
  const card = mod.DetailCard({
    agent: { id: 'root', depth: 0 },
    activity: { active: true, action: 'think', since: 1, parallel: 1 },
    seat: null, t, onClose() {}, visible: false,
  })
  assert.equal(card.type, 'div')
  assert.equal(card.props.role, 'dialog')
})

test('duration updates stay outside the live status region', () => {
  const card = mod.DetailCard({
    agent: { id: 'root', depth: 0 },
    activity: { active: true, action: 'think', since: 1, parallel: 1 },
    seat: null, t, onClose() {}, visible: false,
  })
  const live = findElementWithProp(card, 'aria-live', 'polite')
  const duration = findElementWithProp(card, 'aria-live', 'off')

  assert.ok(live)
  assert.ok(duration)
  assert.equal(containsNode(live, duration), false)
})

test('Escape closes the detail card outside its subtree and restores the latest trigger', () => {
  const effects = []
  const cleanups = []
  const listeners = new Map()
  let focusCalls = 0
  let closeCalls = 0
  const trigger = { isConnected: true, focus() { focusCalls++ } }
  const dialog = { focus() {}, isConnected: true }
  const previousDocument = globalThis.document
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener(type, listener) { listeners.set(type, listener) },
    removeEventListener(type) { listeners.delete(type) },
  }
  const focusReact = {
    createElement(type, props, ...children) {
      if (props?.className === 'wp-detail-card' && props.ref) props.ref.current = dialog
      return { type, props: props ?? {}, children: children.flat(Infinity) }
    },
    useEffect(effect) { effects.push(effect) },
    useRef(current) { return { current } },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  }
  const focusMod = createDetailComponents(
    focusReact, manifest, { 'capybara.png': 'data:image/png;base64,test' }, () => '00:00:01',
  )

  try {
    focusMod.DetailCard({
      agent: { id: 'child', depth: 1 },
      activity: { active: true, action: 'think', since: 1, parallel: 1 },
      seat: null, t, onClose() { closeCalls++ }, visible: true,
      returnFocusRef: { current: trigger }, fallbackFocusRef: { current: null },
    })
    for (const effect of effects) {
      const cleanup = effect()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    }
    let prevented = false
    let stopped = false
    listeners.get('keydown')({
      key: 'Escape', preventDefault() { prevented = true }, stopPropagation() { stopped = true },
    })
    assert.equal(closeCalls, 1)
    assert.equal(prevented, true)
    assert.equal(stopped, true)
    for (const cleanup of cleanups) cleanup()
    assert.equal(focusCalls, 1)
    assert.equal(listeners.has('keydown'), false)
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('a hidden office tab does not capture Escape', () => {
  const effects = []
  const listeners = new Map()
  const previousDocument = globalThis.document
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener(type, listener) { listeners.set(type, listener) },
    removeEventListener(type) { listeners.delete(type) },
  }
  const hiddenReact = {
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat(Infinity) }
    },
    useEffect(effect) { effects.push(effect) },
    useRef(current) { return { current } },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  }
  const hiddenMod = createDetailComponents(
    hiddenReact, manifest, { 'capybara.png': 'data:image/png;base64,test' }, () => '00:00:01',
  )

  try {
    hiddenMod.DetailCard({
      agent: { id: 'child', depth: 1 },
      activity: { active: true, action: 'think', since: 1, parallel: 1 },
      seat: null, t, onClose() {}, visible: false,
    })
    for (const effect of effects) effect()
    assert.equal(listeners.has('keydown'), false)
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
  }
})

test('overflow list renders an accessible button', () => {
  assert.equal(mod.OverflowList({ items: [], t, onSelect() {} }), null)
  const list = mod.OverflowList({
    items: [{ id: 'child', name: 'reviewer', activity: { active: true, action: 'think' } }],
    t, onSelect() {},
  })
  const button = findElement(list, 'button')
  assert.equal(button?.props.type, 'button')
  assert.equal(button?.props.className, 'wp-overflow-button')
  assert.equal(button?.props.style.minHeight, 44)
})
