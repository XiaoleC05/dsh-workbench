/**
 * 概览数据流的 scope 校验：显式 root/sessionId、切换立即重取、
 * AbortController + 序号丢弃迟到响应、warnings 渲染与无会话时不冒充本会话。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client-sources', 'hub-rd.js'), 'utf8')

function staticDispatcher() {
  return {
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useCallback: (fn) => fn,
    useRef: (value) => ({ current: value }),
    useEffect: () => {},
  }
}

function createEnvironment() {
  let dispatcher = null
  const React = {
    createElement: (type, props, ...children) => ({
      type,
      props: props ?? {},
      children: children.flat(Infinity),
    }),
    useState: (...args) => dispatcher.useState(...args),
    useCallback: (...args) => dispatcher.useCallback(...args),
    useRef: (...args) => dispatcher.useRef(...args),
    useEffect: (...args) => dispatcher.useEffect(...args),
    Fragment: 'Fragment',
  }
  let captured = null
  new Function('window', source)({
    __ModuleLoader__: { load: (entry) => { captured = entry } },
  })
  assert.ok(captured)
  const dictionaries = []
  const registrations = []
  const cleanups = []
  const slots = {
    inject(key, callback) {
      const effect = callback()
      if (effect && typeof effect[Symbol.iterator] === 'function') for (const _ of effect) void _
      return () => {}
    },
    register(config, component) {
      registrations.push({ config, component })
      return () => {}
    },
  }
  const locale = {
    register(namespace, dicts) {
      dictionaries.push({ namespace, dicts })
      return () => {}
    },
    bind(namespace) {
      const entry = dictionaries.find((item) => item.namespace === namespace)
      return (key) => (entry ? entry.dicts.zh[key] : key)
    },
  }
  const ctx = {
    slots,
    locale,
    layout: {},
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
  }
  const plugin = captured.factory((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  }, [])
  plugin.apply(ctx)
  const main = registrations.find((item) => item.config.name === 'main')
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts.zh
  return {
    main,
    dict,
    setDispatcher(next) { dispatcher = next },
  }
}

function sameDeps(left, right) {
  if (left === undefined || right === undefined) return false
  if (left.length !== right.length) return false
  return left.every((value, index) => Object.is(value, right[index]))
}

/** 只驱动 HubPage 的最小 hooks 运行时：useState/useEffect/useRef/useCallback。 */
function mount(env, component, initialProps) {
  let props = { ...initialProps }
  const cells = []
  let pendingEffects = []
  const applied = new Map()
  let scheduled = false
  let unmounted = false
  let tree
  const dispatcher = {
    index: 0,
    useState(initial) {
      const index = dispatcher.index++
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial
      const setState = (next) => {
        const value = typeof next === 'function' ? next(cells[index]) : next
        if (Object.is(cells[index], value)) return
        cells[index] = value
        schedule()
      }
      return [cells[index], setState]
    },
    useRef(initial) {
      const index = dispatcher.index++
      if (!(index in cells)) cells[index] = { current: initial }
      return cells[index]
    },
    useCallback(fn, deps) {
      const index = dispatcher.index++
      const previous = cells[index]
      if (previous !== undefined && sameDeps(previous.deps, deps)) return previous.fn
      cells[index] = { fn, deps }
      return fn
    },
    useEffect(fn, deps) {
      const index = dispatcher.index++
      pendingEffects.push({ index, fn, deps })
    },
  }
  function schedule() {
    if (scheduled || unmounted) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!unmounted) render()
    })
  }
  function runEffects() {
    for (const effect of pendingEffects) {
      const previous = applied.get(effect.index)
      if (previous !== undefined && effect.deps !== undefined && sameDeps(previous.deps, effect.deps)) continue
      if (previous !== undefined && typeof previous.cleanup === 'function') previous.cleanup()
      const cleanup = effect.fn()
      applied.set(effect.index, { deps: effect.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined })
    }
  }
  function render() {
    dispatcher.index = 0
    pendingEffects = []
    env.setDispatcher(dispatcher)
    tree = component({ ...props })
    runEffects()
  }
  render()
  return {
    get tree() { return tree },
    update(nextProps) {
      props = { ...props, ...nextProps }
      render()
    },
    unmount() {
      unmounted = true
      for (const entry of applied.values()) if (typeof entry.cleanup === 'function') entry.cleanup()
      applied.clear()
    },
  }
}

async function flush(times = 12) {
  for (let index = 0; index < times; index += 1) await Promise.resolve()
}

/** 渲染函数组件为文本（子组件每次用无状态替身）。 */
function staticText(env, node) {
  if (node === null || node === undefined || node === false) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((child) => staticText(env, child)).join(' ')
  if (typeof node.type === 'function') {
    env.setDispatcher(staticDispatcher())
    const child = node.type({ ...node.props, children: node.children })
    return staticText(env, child)
  }
  return (node.children ?? []).map((child) => staticText(env, child)).join(' ')
}

function findOverview(node) {
  if (node === null || node === undefined || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findOverview(child)
      if (found !== undefined) return found
    }
    return undefined
  }
  if (
    typeof node.type === 'function' &&
    node.props !== undefined &&
    Object.hasOwn(node.props, 'status') &&
    Object.hasOwn(node.props, 'feed')
  )
    return node
  for (const child of node.children ?? []) {
    const found = findOverview(child)
    if (found !== undefined) return found
  }
  return undefined
}

function sessionSnapshot(sessionId, cwd) {
  if (sessionId === undefined)
    return {
      ids: ['candidate'],
      byId: { candidate: { id: 'candidate', cwd: '/stale-root', retainedBy: { mainView: 0 } } },
      phase: 'ready',
      projectionsBySession: {},
    }
  return {
    ids: [sessionId],
    byId: { [sessionId]: { id: sessionId, cwd, retainedBy: { mainView: 1 } } },
    phase: 'ready',
    projectionsBySession: {},
  }
}

function workspaceSnapshot(items) {
  return { items, archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }
}

function responseOf(payload) {
  return { ok: true, status: 200, json: async () => payload }
}

test('显式按当前会话所在工作区请求；切换会话/工作区立即重取并丢弃迟到响应', async () => {
  const env = createEnvironment()
  const dict = env.dict
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (url, options) => {
    const deferred = Promise.withResolvers()
    calls.push({ url: String(url), options, deferred, signal: options?.signal })
    return deferred.promise.then((payload) => responseOf(payload))
  }
  const props = (sessionId, cwd, root, updatedAt) => ({
    pageTabs: [],
    t: (key) => dict[key],
    useSessions: (selector) => selector(sessionSnapshot(sessionId, cwd)),
    useWorkspaces: (selector) =>
      selector(
        workspaceSnapshot([{ workspaceId: 'w-' + sessionId, path: root, title: 'demo', sessionIds: [sessionId], updatedAt }]),
      ),
  })
  let harness
  try {
    harness = mount(env, env.main.component, props('s1', '/repo-a', '/repo-a', '2026-01-01T00:00:00Z'))
    assert.equal(calls.length, 1, '挂载后立即请求')
    let url = new URL(calls[0].url, 'http://localhost')
    assert.equal(url.pathname, '/dsh-code-pipeline/api/status')
    assert.equal(url.searchParams.get('root'), '/repo-a')
    assert.equal(url.searchParams.get('sessionId'), 's1')
    assert.ok(calls[0].signal instanceof AbortSignal, '每次请求都带 AbortSignal')
    assert.equal(calls[0].signal.aborted, false)

    // 切到另一个会话与工作区：旧请求立即中止，新请求马上发出。
    harness.update(props('s2', '/repo-b', '/repo-b', '2026-02-01T00:00:00Z'))
    await flush()
    assert.equal(calls.length, 2, '会话切换立即重取')
    assert.equal(calls[0].signal.aborted, true, '旧会话请求被 AbortController 中止')
    url = new URL(calls[1].url, 'http://localhost')
    assert.equal(url.searchParams.get('root'), '/repo-b')
    assert.equal(url.searchParams.get('sessionId'), 's2')

    // 只换工作区（同一会话）：同样立即重取。
    harness.update({
      useWorkspaces: (selector) =>
        selector(
          workspaceSnapshot([{ workspaceId: 'w-c', path: '/repo-c', title: 'demo', sessionIds: ['s2'], updatedAt: '2026-03-01T00:00:00Z' }]),
        ),
    })
    await flush()
    assert.equal(calls.length, 3, '工作区切换立即重取')
    assert.equal(calls[1].signal.aborted, true, '旧工作区请求被 AbortController 中止')
    url = new URL(calls[2].url, 'http://localhost')
    assert.equal(url.searchParams.get('root'), '/repo-c')
    assert.equal(url.searchParams.get('sessionId'), 's2')

    calls[2].deferred.resolve({
      ok: true,
      pluginVersion: '2.0.3',
      root: '/repo-c',
      rounds: { rows: 107, lastRound: 107 },
      changelogVersion: '2.0.3',
      warnings: [],
      toolTiming: [{ tool: 'read_file', calls: 2, meanMs: 10, maxMs: 20, failures: 0 }],
    })
    await flush()
    assert.equal(findOverview(harness.tree).props.status.rounds.lastRound, 107)

    // 旧请求迟到：即使供应商忽略 abort，也要按序号丢弃。
    calls[1].deferred.resolve({ ok: true, pluginVersion: '2.0.3', rounds: { rows: 5, lastRound: 5 }, warnings: [] })
    calls[0].deferred.resolve({ ok: true, pluginVersion: '2.0.3', rounds: { rows: 1, lastRound: 1 }, warnings: [] })
    await flush()
    assert.equal(findOverview(harness.tree).props.status.rounds.lastRound, 107, '迟到响应不能覆盖新作用域数据')
  } finally {
    harness?.unmount()
    globalThis.fetch = originalFetch
  }
})

test('没有当前会话时用最近工作区且不带 sessionId，也不把统计标成本会话', async () => {
  const env = createEnvironment()
  const dict = env.dict
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (url, options) => {
    const deferred = Promise.withResolvers()
    calls.push({ url: String(url), options, deferred })
    return deferred.promise.then((payload) => responseOf(payload))
  }
  const harness = mount(env, env.main.component, {
    pageTabs: [],
    t: (key) => dict[key],
    useSessions: (selector) => selector(sessionSnapshot(undefined)),
    useWorkspaces: (selector) =>
      selector(
        workspaceSnapshot([
          { workspaceId: 'old', path: '/old-root', title: 'old', sessionIds: [], updatedAt: '2026-01-01T00:00:00Z' },
          { workspaceId: 'new', path: '/recent-root', title: 'new', sessionIds: [], updatedAt: '2026-12-01T00:00:00Z' },
        ]),
      ),
  })
  try {
    assert.equal(calls.length, 1)
    const url = new URL(calls[0].url, 'http://localhost')
    assert.equal(url.searchParams.get('root'), '/recent-root', '无会话时取最近更新的工作区根')
    assert.equal(url.searchParams.has('sessionId'), false, '没有会话就不传 sessionId')

    calls[0].deferred.resolve({
      ok: true,
      pluginVersion: '2.0.3',
      root: '/recent-root',
      warnings: [],
      toolTiming: [{ tool: 'read_file', calls: 3, meanMs: 10, maxMs: 20, failures: 0 }],
    })
    await flush()
    const overview = findOverview(harness.tree)
    const text = staticText(env, harness.tree)
    assert.ok(text.includes(dict.timingHintNoSession), '无会话时显示专门的提示')
    assert.equal(text.includes(dict.timingHint), false, '不能把无会话状态描述成本会话统计')
    assert.ok(text.includes(dict.liveHintNoSession))
    assert.equal(text.includes(dict.liveHint), false)
    assert.equal(dict.timingHintNoSession.includes('本会话'), false)
    assert.equal(overview.props.timingScopeKnown, false)
    assert.equal(text.includes('read_file'), false, '没有 sessionId 时即使载荷带统计也不展示')
  } finally {
    harness.unmount()
    globalThis.fetch = originalFetch
  }
})

test('状态载荷里的 warnings 渲染成可读提示', () => {
  const env = createEnvironment()
  const dict = env.dict
  const warnings = ['未找到 dsh-rd-suite 元数据根：请检查 pnpm-workspace.yaml', '找到多个 dsh-rd-suite 元数据根（不唯一）：a、b']
  const harness = mount(env, env.main.component, {
    pageTabs: [],
    t: (key) => dict[key],
    status: { ok: true, pluginVersion: '2.0.3', root: '/repo', warnings },
  })
  try {
    const text = staticText(env, harness.tree)
    assert.ok(text.includes(dict.warningsTitle))
    for (const warning of warnings) assert.ok(text.includes(warning), 'warning 原文要显示出来')
  } finally {
    harness.unmount()
  }
})
