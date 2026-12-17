import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { TOOLTIP_CSS, createTooltip, placeTooltip } from './tooltip.js'

const anchorAt = (left, top, width = 22, height = 22) => ({ left, right: left + width, top, bottom: top + height })
const input = { anchor: anchorAt(400, 400), width: 118, height: 26, viewportWidth: 1280, viewportHeight: 900, side: 'right', align: 'center', gap: 8 }

function separated(options, result) {
  const a = options.anchor
  assert.ok(result.left >= 12 && result.top >= 12)
  assert.ok(result.left + result.width <= options.viewportWidth - 12)
  assert.ok(result.top + result.height <= options.viewportHeight - 12)
  assert.ok(result.left >= a.right || result.left + result.width <= a.left || result.top >= a.bottom || result.top + result.height <= a.top)
}

test('placeTooltip keeps the preferred side and default gaps', () => {
  for (const [side, left, top] of [['right', 432, 398], ['left', 272, 398], ['bottom', 352, 430], ['top', 352, 366]]) {
    const result = placeTooltip({ ...input, side })
    assert.deepEqual({ side: result.side, left: result.left, top: result.top, overflow: result.overflow }, { side, left, top, overflow: false })
    separated({ ...input, side }, result)
  }
})

test('placeTooltip flips to the opposite side at both edges', () => {
  const rightEdge = { ...input, anchor: anchorAt(1150.5, 736.08), side: 'right' }
  const leftResult = placeTooltip(rightEdge)
  assert.equal(leftResult.side, 'left')
  assert.equal(leftResult.overflow, false)
  separated(rightEdge, leftResult)
  const leftEdge = { ...input, anchor: anchorAt(20, 200), side: 'left' }
  const rightResult = placeTooltip(leftEdge)
  assert.equal(rightResult.side, 'right')
  assert.equal(rightResult.overflow, false)
  separated(leftEdge, rightResult)
})

test('placeTooltip uses perpendicular sides when neither parallel side fits', () => {
  const narrow = { ...input, side: 'right', viewportWidth: 390, width: 195, anchor: anchorAt(180, 400) }
  const bottom = placeTooltip(narrow)
  assert.equal(bottom.side, 'bottom')
  assert.equal(bottom.overflow, false)
  separated(narrow, bottom)
  const tall = { ...input, viewportWidth: 390, viewportHeight: 300, width: 118, height: 280, side: 'bottom', anchor: anchorAt(130, 120) }
  const horizontal = placeTooltip(tall)
  assert.ok(horizontal.side === 'right' || horizontal.side === 'left')
  assert.equal(horizontal.overflow, false)
  separated(tall, horizontal)
})

test('placeTooltip honours end alignment and custom gap', () => {
  for (const side of ['top', 'bottom']) {
    const result = placeTooltip({ ...input, side, align: 'end', gap: 17 })
    assert.equal(result.left, 304)
    assert.equal(result.top, side === 'top' ? 357 : 439)
    assert.equal(result.side, side)
  }
})

test('placeTooltip clamps extreme bubbles inside a 12px viewport margin and is repeatable', () => {
  const cramped = { ...input, viewportWidth: 180, viewportHeight: 120, width: 400, height: 400 }
  const result = placeTooltip(cramped)
  assert.equal(result.overflow, true)
  assert.equal(result.left, 12)
  assert.equal(result.top, 12)
  assert.equal(result.width, 156)
  assert.equal(result.height, 96)
  assert.deepEqual(placeTooltip(cramped), result)
})

test('CSS is self-contained, themed with fallbacks, and respects reduced motion', () => {
  assert.match(TOOLTIP_CSS, /\.dsh-tooltip\{[^}]*position:fixed/)
  assert.match(TOOLTIP_CSS, /\.dsh-tooltip\{[^}]*z-index:1100/)
  assert.match(TOOLTIP_CSS, /--dsw-alias-tooltip-bg, #1f2328/)
  assert.match(TOOLTIP_CSS, /--dsw-alias-tooltip-label, #ffffff/)
  assert.match(TOOLTIP_CSS, /max-width:min\(50vw, calc\(100vw - 24px\)\)/)
  assert.match(TOOLTIP_CSS, /max-height:calc\(100vh - 24px\)/)
  assert.match(TOOLTIP_CSS, /overflow-wrap:break-word/)
  assert.match(TOOLTIP_CSS, /prefers-reduced-motion: reduce/)
  const source = readFileSync(new URL('./tooltip.js', import.meta.url), 'utf8')
  assert.equal(/@deepseek-ai|createPortal|document\.body|appendChild/.test(source), false, 'no host UI import, portal, or body append')
})

// ---- a tiny hook runner: enough for the Tooltip state machine without jsdom ----
function makeDocument() {
  const docListeners = new Map()
  const winListeners = new Map()
  const add = (map, type, fn) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn) }
  const remove = (map, type, fn) => { map.get(type)?.delete(fn) }
  const document = {
    addEventListener(type, fn) { add(docListeners, type, fn) },
    removeEventListener(type, fn) { remove(docListeners, type, fn) },
  }
  const window = {
    innerWidth: 1024, innerHeight: 768,
    matchMedia: () => ({ matches: true }),
    addEventListener(type, fn) { add(winListeners, type, fn) },
    removeEventListener(type, fn) { remove(winListeners, type, fn) },
  }
  return { document, window, docListeners, winListeners }
}

function makeReact() {
  const slots = []
  const effectStates = []
  const pending = []
  const api = { index: 0 }
  const depsChanged = (previous, deps) => !previous || deps === undefined || !Array.isArray(previous.deps) || deps.length !== previous.deps.length || deps.some((value, index) => !Object.is(value, previous.deps[index]))
  const React = {
    Fragment: 'fragment',
    createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
    cloneElement(element, props) { return { ...element, props: { ...element.props, ...props }, children: element.children } },
    useState(initial) {
      const index = api.index++
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }]
    },
    useRef(initial) {
      const index = api.index++
      if (!(index in slots)) slots[index] = { current: initial }
      return slots[index]
    },
    useEffect(effect, deps) {
      const index = api.index++
      if (depsChanged(effectStates[index], deps)) pending.push({ index, effect, deps })
    },
  }
  function flush() {
    for (const item of pending.splice(0)) {
      const previous = effectStates[item.index]
      if (previous && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = item.effect()
      effectStates[item.index] = { deps: item.deps, cleanup: typeof cleanup === 'function' ? cleanup : null }
    }
  }
  function unmount() {
    for (const state of effectStates.splice(0)) if (state && typeof state.cleanup === 'function') state.cleanup()
    pending.length = 0
  }
  return { React, api, flush, unmount }
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (Array.isArray(node)) { for (const item of node) walk(item, visit); return }
  if (typeof node !== 'object') { visit(node); return }
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}
function findNode(node, predicate) { let found = null; walk(node, item => { if (found === null && predicate(item)) found = item }); return found }
function textOf(node) { const parts = []; walk(node, item => { if (typeof item === 'string' || typeof item === 'number') parts.push(String(item)) }); return parts.join('') }

function makeHarness(options = {}) {
  const dom = makeDocument()
  const previousWindow = globalThis.window
  const previousDocument = globalThis.document
  globalThis.window = dom.window
  globalThis.document = dom.document
  try {
    const fake = makeReact()
    const kit = createTooltip(fake.React)
    const anchorRect = options.anchor ?? { left: 100, right: 160, top: 700, bottom: 728, width: 60, height: 28 }
    const anchorNode = { scrollWidth: options.scrollWidth ?? 60, clientWidth: options.clientWidth ?? 60, querySelectorAll: () => [], getBoundingClientRect: () => anchorRect }
    const bubbleNode = { style: {}, dataset: {}, getBoundingClientRect: () => ({ width: 160, height: 28 }), setAttribute(name, value) { this.dataset[name.replace(/^data-/, '')] = value } }
    const h = fake.React.createElement
    const attachRefs = node => walk(node, item => {
      const target = item.props?.role === 'tooltip' ? bubbleNode : anchorNode
      if (typeof item.props?.ref === 'function') item.props.ref(target)
      else if (item.props?.ref && typeof item.props.ref === 'object') item.props.ref.current = target
    })
    const render = props => {
      fake.api.index = 0
      const tree = kit.Tooltip(props)
      attachRefs(tree)
      fake.flush()
      return tree
    }
    return { dom, fake, kit, h, anchorNode, bubbleNode, render, dispose() { fake.unmount(); globalThis.window = previousWindow; globalThis.document = previousDocument } }
  } catch (error) { globalThis.window = previousWindow; globalThis.document = previousDocument; throw error }
}

const tooltipProps = (overrides = {}) => ({
  label: 'mode reason',
  side: 'top',
  delayMs: 0,
  focusDelayMs: 0,
  children: { type: 'button', props: { 'aria-label': 'Mode' }, children: ['Agent'] },
  ...overrides,
})

test('hover shows a fitted, fixed bubble and pointer leave removes it and its listeners', () => {
  const harness = makeHarness({ anchor: { left: 100, right: 160, top: 700, bottom: 728, width: 60, height: 28 } })
  try {
    let tree = harness.render(tooltipProps())
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null)
    let anchor = findNode(tree, node => node.type === 'button')
    assert.equal(anchor.props.title, undefined, 'the anchor is not given a native title')
    anchor.props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(tooltipProps())
    const bubble = findNode(tree, node => node.props?.role === 'tooltip')
    assert.ok(bubble)
    assert.equal(bubble.props.className, 'dsh-tooltip')
    assert.equal(textOf(bubble), 'mode reason')
    assert.equal(harness.bubbleNode.dataset.side, 'top')
    assert.equal(harness.bubbleNode.style.visibility, 'visible')
    assert.equal(harness.bubbleNode.style.left, '50px')
    assert.equal(harness.bubbleNode.style.top, '664px')
    assert.equal(harness.dom.docListeners.get('keydown')?.size ?? 0, 1)
    assert.equal(harness.dom.winListeners.get('resize')?.size ?? 0, 1)
    anchor = findNode(tree, node => node.type === 'button')
    anchor.props.onPointerLeave({ pointerType: 'mouse' })
    tree = harness.render(tooltipProps())
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null)
    assert.equal(harness.dom.docListeners.get('keydown')?.size ?? 0, 0)
    assert.equal(harness.dom.winListeners.get('resize')?.size ?? 0, 0)
  } finally { harness.dispose() }
})

test('a top bubble flips below when the anchor is near the top edge', () => {
  const harness = makeHarness({ anchor: { left: 100, right: 160, top: 20, bottom: 48, width: 60, height: 28 } })
  try {
    let tree = harness.render(tooltipProps())
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(tooltipProps())
    assert.equal(harness.bubbleNode.dataset.side, 'bottom')
    assert.equal(harness.bubbleNode.style.left, '50px')
    assert.equal(harness.bubbleNode.style.top, '56px')
    assert.ok(findNode(tree, node => node.props?.role === 'tooltip'))
  } finally { harness.dispose() }
})

test('keyboard focus shows the bubble, pointer focus stays silent, and Escape dismisses', async () => {
  const harness = makeHarness()
  try {
    const props = tooltipProps({ side: 'top' })
    let tree = harness.render(props)
    let anchor = findNode(tree, node => node.type === 'button')
    anchor.props.onPointerDown({ pointerType: 'mouse' })
    anchor.props.onFocus({})
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null, 'focus after a pointer press does not open the bubble')
    await new Promise(resolve => setTimeout(resolve, 5))
    anchor = findNode(tree, node => node.type === 'button')
    anchor.props.onFocus({})
    tree = harness.render(props)
    assert.ok(findNode(tree, node => node.props?.role === 'tooltip'))
    for (const listener of harness.dom.docListeners.get('keydown') ?? []) listener({ key: 'Escape' })
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null)
    assert.equal(harness.dom.docListeners.get('keydown')?.size ?? 0, 0)
  } finally { harness.dispose() }
})

test('touch, disabled, and clicks never leave a bubble mounted', () => {
  const harness = makeHarness()
  try {
    let props = tooltipProps()
    let tree = harness.render(props)
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'touch' })
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null, 'touch cannot hover')
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(props)
    assert.ok(findNode(tree, node => node.props?.role === 'tooltip'))
    findNode(tree, node => node.type === 'button').props.onClick({})
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null, 'a click dismisses the bubble')
    props = tooltipProps({ disabled: true })
    tree = harness.render(props)
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null, 'disabled suppresses the bubble')
  } finally { harness.dispose() }
})

test('onlyWhenClipped waits for real overflow and unmount clears listeners', () => {
  const harness = makeHarness({ scrollWidth: 60, clientWidth: 60 })
  try {
    let props = tooltipProps({ onlyWhenClipped: true })
    let tree = harness.render(props)
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(props)
    assert.equal(findNode(tree, node => node.props?.role === 'tooltip'), null, 'fits: no bubble')
    harness.anchorNode.scrollWidth = 120
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(props)
    assert.ok(findNode(tree, node => node.props?.role === 'tooltip'), 'overflow: bubble appears')
    assert.equal(harness.dom.docListeners.get('keydown')?.size ?? 0, 1)
    harness.fake.unmount()
    harness.fake.unmount()
    assert.equal(harness.dom.docListeners.get('keydown')?.size ?? 0, 0, 'cleanup is idempotent')
    assert.equal(harness.dom.winListeners.get('resize')?.size ?? 0, 0)
  } finally { harness.dispose() }
})

test('a visible bubble repositions when its label changes', () => {
  const harness = makeHarness({ anchor: { left: 100, right: 160, top: 700, bottom: 728, width: 60, height: 28 } })
  try {
    let tree = harness.render(tooltipProps())
    findNode(tree, node => node.type === 'button').props.onPointerEnter({ pointerType: 'mouse' })
    tree = harness.render(tooltipProps())
    assert.equal(harness.bubbleNode.style.left, '50px')
    harness.bubbleNode.getBoundingClientRect = () => ({ width: 300, height: 28 })
    tree = harness.render(tooltipProps({ label: '长一点的原因' }))
    assert.ok(findNode(tree, node => node.props?.role === 'tooltip'))
    assert.equal(harness.bubbleNode.style.left, '12px')
  } finally { harness.dispose() }
})
