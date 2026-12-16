import assert from 'node:assert/strict'
import { test } from 'node:test'

const hooks = { values: [], index: 0 }
const React = {
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) {
    const index = hooks.index++
    if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
    return [hooks.values[index], value => { hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value }]
  },
  useRef(value) { const index = hooks.index++; return hooks.values[index] ?? (hooks.values[index] = { current: value }) },
  useEffect() {},
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
}
let registration
globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
globalThis.document = { activeElement: null }
await import('../src/client/answer-mode.js')
const plugin = registration.factory(name => { assert.equal(name, 'react'); return React })
const { createStore, ModeButton } = plugin.__test
const success = (mode = 'agent', extra = {}) => new Response(JSON.stringify({ ok: true, data: { mode, canSwitch: true, ...extra } }), { status: 200 })
const failure = message => new Response(JSON.stringify({ ok: false, error: { message } }), { status: 503 })
const deferred = () => { let resolve; const promise = new Promise(value => { resolve = value }); return { promise, resolve } }
function render(props, reset = false) { if (reset) hooks.values = []; hooks.index = 0; return ModeButton(props) }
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
  assert.equal(a.getSnapshot().mode, 'debug')
  assert.equal(b.getSnapshot().mode, 'plan')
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

test('the component opens the four radio choices and disables while the session is running', async () => {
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
  assert.equal(options.length, 4)
  assert.deepEqual(options.map(option => option.props['aria-checked']), [false, false, false, true])
  menu.props.onKeyDown({ key: 'Escape', preventDefault() {} })
  tree = render(props)
  assert.equal(find(tree, node => node.props.role === 'menu'), null)
  tree = render({ ...props, useSession: select => select({ running: true }) }, true)
  assert.equal(find(tree, node => node.props['aria-haspopup'] === 'menu').props.disabled, true)
  tree = render({ ...props, useInput: select => select({ phase: 'sending' }) }, true)
  assert.equal(find(tree, node => node.props['aria-haspopup'] === 'menu').props.disabled, true)
})

test('the trigger shows one consistent English label with an icon and keeps disabled contrast', async () => {
  const store = createStore(async () => success('agent'))
  await store.forSession('a').load()
  const props = { store, sessionId: 'a', useSession: select => select({ running: false }), useInput: select => select({ phase: 'plain' }) }
  const tree = render(props, true)
  const trigger = find(tree, node => node.props['aria-haspopup'] === 'menu')
  assert.match(trigger.props['aria-label'], /回答模式：Agent/)
  const label = find(tree, node => node.props.className === 'am-label')
  assert.equal(label.children[0], 'Agent')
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
  assert.deepEqual(labels, ['Chat', 'Plan', 'Debug', 'Agent'])
})

test('null mode permits explicit recovery and uses an honest abnormal-state label', async () => {
  const store = createStore(async () => success(null))
  await store.forSession('a').load()
  const tree = render({ store, sessionId: 'a' }, true)
  const button = find(tree, node => node.props['aria-haspopup'] === 'menu')
  assert.equal(button.props['aria-label'], '回答模式：模式异常')
  assert.equal(button.props.disabled, false)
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
