import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTooltip } from '../../../shared/ui/tooltip/tooltip.js'

const hooks = { values: [], index: 0 }
const effectCapture = { current: null }
const React = {
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) {
    const index = hooks.index++
    if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
    return [hooks.values[index], value => { hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value }]
  },
  useRef(value) { const index = hooks.index++; return hooks.values[index] ?? (hooks.values[index] = { current: value }) },
  useEffect(effect, deps) { if (effectCapture.current) effectCapture.current.push({ effect, deps }) },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
  Fragment: 'fragment',
  cloneElement(element, props) { return { ...element, props: { ...element.props, ...props } } },
}
let registration
globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
globalThis.document = { activeElement: null }
await import('../src/client/answer-mode.js')
const plugin = registration.factory(name => { assert.equal(name, 'react'); return React }, { tooltip: createTooltip(React) })
const { createStore, ModeButton } = plugin.__test
const success = (mode = 'agent', extra = {}) => new Response(JSON.stringify({ ok: true, data: { mode, canSwitch: true, ...extra } }), { status: 200 })
const failure = message => new Response(JSON.stringify({ ok: false, error: { message } }), { status: 503 })
const deferred = () => { let resolve; const promise = new Promise(value => { resolve = value }); return { promise, resolve } }
function render(props, reset = false) { if (reset) hooks.values = []; hooks.index = 0; return ModeButton(props) }
function renderCollect(props) {
  const collected = []
  effectCapture.current = collected
  try { return { tree: render(props, true), collected } } finally { effectCapture.current = null }
}
async function commitEffects(collected) {
  const cleanups = []
  for (const { effect } of collected) {
    const cleanup = effect()
    if (typeof cleanup === 'function') cleanups.push(cleanup)
  }
  return () => { for (const cleanup of cleanups.splice(0)) cleanup() }
}
function find(node, predicate) {
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  for (const child of node.children ?? []) {
    for (const value of Array.isArray(child) ? child : [child]) { const match = find(value, predicate); if (match) return match }
  }
  return null
}

test('mode state is loaded and saved through the authenticated session route', async () => {
  const calls = []
  const store = createStore(async (url, options) => { calls.push({ url, options }); return success(calls.length === 1 ? 'agent' : 'chat') })
  const session = store.forSession('session-a')
  assert.equal(session.getSnapshot().mode, null)
  await session.load()
  assert.equal(session.getSnapshot().mode, 'agent')
  assert.equal(await session.select('chat'), true)
  assert.equal(session.getSnapshot().mode, 'chat')
  assert.equal(calls[0].url, '/assist-suite/answer-mode?sessionId=session-a')
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.equal(calls[0].options.cache, 'no-store')
  assert.deepEqual(JSON.parse(calls[1].options.body), { sessionId: 'session-a', mode: 'chat' })
  assert.equal(calls[1].options.headers['content-type'], 'application/json')
})

test('the session store evicts idle entries when the last listener leaves', async () => {
  const store = createStore(async () => success('agent'))
  const session = store.forSession('ephemeral')
  await session.load()
  const unsubscribe = session.subscribe(() => {})
  unsubscribe()
  // Evicted: a later visit builds a fresh idle entry instead of growing forever.
  const again = store.forSession('ephemeral')
  assert.notEqual(again, session)
  assert.equal(again.getSnapshot().mode, null)

  const kept = store.forSession('kept')
  const first = kept.subscribe(() => {})
  const second = kept.subscribe(() => {})
  first()
  assert.equal(store.forSession('kept'), kept, 'one listener still holds the entry')
  second()
  assert.notEqual(store.forSession('kept'), kept)
})

test('saving does not change the displayed mode before Host confirmation and failures retain it', async () => {
  const pending = deferred()
  const store = createStore(async (_url, options) => options.method === 'POST' ? pending.promise : success('agent'))
  const session = store.forSession('a')
  await session.load()
  const save = session.select('chat')
  assert.equal(session.getSnapshot().mode, 'agent')
  assert.equal(session.getSnapshot().saving, true)
  assert.equal(await session.select('plan'), false)
  pending.resolve(failure('磁盘保存失败'))
  assert.equal(await save, false)
  assert.equal(session.getSnapshot().mode, 'agent')
  assert.equal(session.getSnapshot().saving, false)
  assert.match(session.getSnapshot().error, /磁盘/)
  assert.equal(session.getSnapshot().canSwitch, false)
  await session.load()
  assert.equal(session.getSnapshot().status, 'ready')
})

test('a late refresh cannot overwrite a subsequently saved mode', async () => {
  const pending = deferred()
  let gets = 0
  const store = createStore(async (_url, options) => options.method === 'POST' ? success('chat') : ++gets === 1 ? success('agent') : pending.promise)
  const session = store.forSession('a')
  await session.load()
  const refresh = session.load()
  assert.equal(await session.select('chat'), true)
  pending.resolve(success('agent'))
  await refresh
  assert.equal(session.getSnapshot().mode, 'chat')
})

test('a forced refresh supersedes a stale in-flight poll and publishes the newer state', async () => {
  const stale = deferred()
  let gets = 0
  const store = createStore(async (_url, options) => {
    if (options.method === 'POST') return success('chat')
    gets += 1
    if (gets === 1) return success('agent')
    if (gets === 2) return stale.promise
    return success('chat', { canSwitch: true })
  })
  const session = store.forSession('a')
  await session.load()
  const poll = session.load()
  assert.equal(gets, 2)
  const refresh = session.load(true)
  assert.equal(gets, 3, 'a forced load does not reuse the older in-flight request')
  stale.resolve(success('agent', { canSwitch: false, reason: '请等待回答完成后再切换。' }))
  await poll
  await refresh
  assert.equal(session.getSnapshot().mode, 'chat')
  assert.equal(session.getSnapshot().canSwitch, true)
  assert.equal(session.getSnapshot().error, null)
})

test('session state and delayed requests never cross between conversations', async () => {
  const pending = deferred()
  const store = createStore(async url => url.endsWith('a') ? pending.promise : success('plan'))
  const a = store.forSession('a')
  const b = store.forSession('b')
  assert.equal(a, store.forSession('a'))
  const loading = a.load()
  await b.load()
  pending.resolve(success('debug'))
  await loading
  assert.equal(a.getSnapshot().mode, 'agent')
  assert.equal(b.getSnapshot().mode, 'chat')
})

test('invalid sessions and malformed responses remain disabled with a retryable error', async () => {
  let calls = 0
  const store = createStore(async () => { calls++; return success('unknown') })
  assert.equal(await store.forSession('new').load(), false)
  assert.equal(await store.forSession('../escape').load(), false)
  assert.equal(calls, 0)
  const session = store.forSession('a')
  await session.load()
  assert.equal(session.getSnapshot().status, 'error')
  assert.equal(session.getSnapshot().mode, null)
  assert.equal(session.getSnapshot().canSwitch, false)
})

test('the component opens the two mode choices and disables while the session is running', async () => {
  const store = createStore(async () => success('agent'))
  await store.forSession('a').load()
  const props = { store, sessionId: 'a', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }
  let tree = render(props, true)
  const trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  assert.equal(trigger.props.disabled, false)
  trigger.props.onClick()
  tree = render(props)
  const menu = find(tree, node => node.props.role === 'menu')
  assert.ok(menu)
  const options = menu.children[0]
  assert.equal(options.length, 2)
  assert.deepEqual(options.map(option => option.props['aria-checked']), [false, true])
  menu.props.onKeyDown({ key: 'Escape', preventDefault() {} })
  tree = render(props)
  assert.equal(find(tree, node => node.props.role === 'menu'), null)
  tree = render({ ...props, useSession: select => select({ running: true }) }, true)
  assert.equal(find(tree, node => node.props['aria-haspopup'] === 'menu').props.disabled, true)
  tree = render({ ...props, useInput: select => select({ phase: 'sending' }) }, true)
  assert.equal(find(tree, node => node.props['aria-haspopup'] === 'menu').props.disabled, true)
})

test('the trigger shows the two localized mode labels with an icon and keeps disabled contrast', async () => {
  const store = createStore(async () => success('agent'))
  await store.forSession('a').load()
  const props = { store, sessionId: 'a', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }
  const tree = render(props, true)
  const trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  assert.match(trigger.props['aria-label'], /回答模式：执行/)
  const label = find(tree, node => node.props.className === 'am-label')
  assert.equal(label.children[0], '执行')
  assert.ok(find(trigger, node => node.props.className === 'am-glyph'))
  const disabledRule = plugin.__test.CSS.match(/\.am-trigger:disabled\{[^}]*\}/)
  assert.ok(disabledRule)
  assert.equal(disabledRule[0].includes('opacity'), false, 'disabled trigger text stays at full opacity')
  assert.equal(plugin.__test.CSS.includes('.am-prefix'), false, 'the redundant 模式 prefix is gone')
  trigger.props.onClick()
  const open = render(props)
  const menu = find(open, node => node.props.role === 'menu')
  assert.ok(menu)
  const labels = []
  const collect = node => {
    if (!node || typeof node !== 'object') return
    if (node.props?.className === 'am-option-label') labels.push(node.children[0])
    for (const child of node.children ?? []) for (const value of Array.isArray(child) ? child : [child]) collect(value)
  }
  collect(menu)
  assert.deepEqual(labels, ['讨论', '执行'])
})

test('legacy host responses normalize plan and debug to the two canonical modes', async () => {
  const calls = []
  const legacyModes = [
    { id: 'chat', label: 'Chat', description: '旧聊天' },
    { id: 'plan', label: 'Plan', description: '旧计划' },
    { id: 'debug', label: 'Debug', description: '旧调试' },
    { id: 'agent', label: 'Agent', description: '旧代理' },
  ]
  const store = createStore(async (_url, options) => {
    calls.push(options)
    if (options.method === 'POST') return success('debug', { modes: legacyModes })
    return success('plan', { modes: legacyModes })
  })
  const session = store.forSession('legacy')
  assert.equal(await session.load(), true)
  assert.equal(session.getSnapshot().mode, 'chat')
  assert.deepEqual(session.getSnapshot().modes.map(mode => [mode.id, mode.label]), [['chat', '讨论'], ['agent', '执行']])
  const props = { store, sessionId: 'legacy', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }
  const tree = render(props, true)
  assert.equal(find(tree, node => node.props.className === 'am-label').children[0], '讨论')
  assert.equal(await session.select('debug'), true)
  assert.deepEqual(JSON.parse(calls.at(-1).body), { sessionId: 'legacy', mode: 'agent' })
  assert.equal(session.getSnapshot().mode, 'agent')
})

test('null mode permits explicit recovery and uses an honest abnormal-state label', async () => {
  const store = createStore(async () => success(null))
  await store.forSession('a').load()
  const tree = render({ store, sessionId: 'a' }, true)
  const button = find(tree, node => node.props['aria-haspopup'] === 'menu')
  assert.equal(button.props['aria-label'], '回答模式：模式异常')
  assert.equal(button.props.disabled, false)
})

test('switchable mode uses pointer cursor while disabled mode keeps native semantics with a hoverable reason wrapper', async () => {
  const store = createStore(async () => success('agent'))
  await store.forSession('a').load()
  const props = { store, sessionId: 'a', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }
  const findWrap = tree => find(tree, node => typeof node.props?.className === 'string' && node.props.className.startsWith('am-trigger-wrap'))
  const findTooltip = tree => find(tree, node => node.type === plugin.__test.Tooltip)
  let tree = render(props, true)
  let trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  let wrap = findWrap(tree)
  assert.ok(wrap)
  assert.equal(wrap.children[0], trigger, 'the hoverable wrapper wraps the trigger button')
  assert.equal(trigger.props.disabled, false)
  assert.equal(wrap.props.title, undefined)
  assert.equal(trigger.props.title, undefined)
  assert.equal(findTooltip(tree).props.label, '保留智能体的全部工具。', 'the shared tooltip carries the mode description')
  assert.match(wrap.props.className, /am-trigger-wrap/)
  const baseRule = plugin.__test.CSS.match(/\.am-trigger\{[^}]*\}/)
  assert.ok(baseRule)
  assert.match(baseRule[0], /cursor:pointer/)
  assert.equal(plugin.__test.CSS.includes('not-allowed'), false)
  const disabledRule = plugin.__test.CSS.match(/\.am-trigger:disabled\{[^}]*\}/)
  assert.ok(disabledRule)
  assert.equal(disabledRule[0].includes('not-allowed'), false)
  assert.match(disabledRule[0], /pointer-events:none/)

  // Local running state disables even while the cached host view says it can switch.
  tree = render({ ...props, useSession: select => select({ running: true }) }, true)
  trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  wrap = findWrap(tree)
  assert.equal(trigger.props.disabled, true)
  assert.equal(wrap.props.title, undefined)
  assert.equal(trigger.props.title, undefined)
  assert.equal(findTooltip(tree).props.label, '请等待回答完成或停止后切换模式。')
  assert.match(wrap.props.className, /is-disabled/)

  // Host-side busy refusal explains itself on the outer wrapper instead of showing a forbidden cursor.
  const reason = '请等待本轮及子任务完成或停止回答后再切换模式。'
  const blocked = createStore(async () => success('agent', { canSwitch: false, reason }))
  await blocked.forSession('b').load()
  tree = render({ store: blocked, sessionId: 'b', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }, true)
  trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  wrap = findWrap(tree)
  assert.equal(trigger.props.disabled, true)
  assert.equal(wrap.props.title, undefined)
  assert.equal(trigger.props.title, undefined)
  assert.equal(findTooltip(tree).props.label, reason)
  assert.match(wrap.props.className, /is-disabled/)
})

test('finishing an answer refreshes immediately and idle polling runs faster than three seconds', async () => {
  let hostBusy = true
  const calls = []
  const store = createStore(async () => {
    calls.push(1)
    return success('agent', hostBusy
      ? { canSwitch: false, reason: '请等待本轮及子任务完成或停止回答后再切换模式。' }
      : { canSwitch: true })
  })
  const session = store.forSession('a')
  await session.load()
  assert.equal(calls.length, 1)
  assert.equal(session.getSnapshot().canSwitch, false)

  const originalSetInterval = globalThis.setInterval
  const originalClearInterval = globalThis.clearInterval
  const intervals = []
  globalThis.setInterval = (callback, delay) => {
    const entry = { callback, delay, cleared: false }
    intervals.push(entry)
    return entry
  }
  globalThis.clearInterval = entry => { if (entry) entry.cleared = true }
  let cleanup = () => {}
  try {
    const busyProps = { store, sessionId: 'a', useSession: select => select({ running: true }), useInput: select => select({ phase: 'sending' }) }
    let rendered = renderCollect(busyProps)
    assert.equal(find(rendered.tree, node => node.props['aria-haspopup'] === 'menu').props.disabled, true)
    cleanup = await commitEffects(rendered.collected)
    await session.load()
    assert.equal(calls.length, 2, 'the mounted effect loads once')
    assert.equal(intervals.length, 1)
    assert.equal(intervals[0].delay, 1000)
    assert.ok(intervals[0].delay < 3000, 'idle polling is shorter than the old 3-second interval')
    assert.equal(intervals[0].cleared, false)

    // The live Session is now idle, but the store still holds the busy host response.
    hostBusy = false
    const before = calls.length
    cleanup()
    assert.equal(intervals[0].cleared, true)
    rendered = renderCollect({ ...busyProps, useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) })
    cleanup = await commitEffects(rendered.collected)
    assert.equal(calls.length, before + 1, 'busy -> idle triggers an immediate refresh without waiting for a timer')
    await session.load()
    assert.equal(session.getSnapshot().canSwitch, true)
    assert.equal(intervals.length, 2)
    assert.equal(intervals[1].delay, 1000)
    assert.equal(intervals[1].cleared, false)

    cleanup()
    cleanup = () => {}
    const settled = render({ ...busyProps, useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }, true)
    assert.equal(find(settled, node => node.props['aria-haspopup'] === 'menu').props.disabled, false)
  } finally {
    cleanup()
    globalThis.setInterval = originalSetInterval
    globalThis.clearInterval = originalClearInterval
  }
})

test('the plugin registers one composer control before the existing prompt controls', () => {
  let slot
  let component
  const previous = globalThis.document
  globalThis.document = { querySelector: () => true }
  try {
    plugin.apply({ effect: fn => fn(), slots: {
      inject(name, callback) { assert.equal(name, 'conversation.input.left'); return callback() },
      register(definition, view) { slot = definition; component = view; return () => {} },
    } })
    assert.equal(slot.order, 10)
    assert.equal(component, ModeButton)
    assert.equal(slot.inject('a').sessionId, 'a')
  } finally { globalThis.document = previous }
})
test('a Session still composing stays in loading instead of flashing 模式异常', async () => {
  let calls = 0
  const notReady = () => new Response(JSON.stringify({
    ok: false, error: { code: 'SESSION_NOT_FOUND', message: '当前会话尚未就绪，请稍后重试。' },
  }), { status: 404 })
  const store = createStore(async () => { calls += 1; return calls === 1 ? notReady() : success('agent') })
  const session = store.forSession('session-a')
  assert.equal(await session.load(), false)
  // Nobody sees an error for a Session that is one poll away from working.
  assert.equal(session.getSnapshot().status, 'loading')
  assert.equal(session.getSnapshot().error, null)
  await new Promise(resolve => setTimeout(resolve, 350))
  assert.equal(session.getSnapshot().status, 'ready')
  assert.equal(session.getSnapshot().mode, 'agent')
})

test('a mode read that keeps failing still surfaces the error with a retry', async () => {
  const store = createStore(async () => new Response(JSON.stringify({
    ok: false, error: { code: 'MODE_UNAVAILABLE', message: '当前宿主无法提供安全的回答模式，请刷新后重试。' },
  }), { status: 503 }))
  const session = store.forSession('session-b')
  await session.load()
  assert.equal(session.getSnapshot().status, 'error')
  assert.equal(session.getSnapshot().error, '当前宿主无法提供安全的回答模式，请刷新后重试。')
})
