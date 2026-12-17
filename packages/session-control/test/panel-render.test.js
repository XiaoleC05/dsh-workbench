import assert from 'node:assert/strict'
import { test } from 'node:test'

const hooks = { values: [], index: 0 }
const effectCapture = { current: null }
const React = {
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) {
    const index = hooks.index++
    if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? initial() : initial
    return [hooks.values[index], value => { hooks.values[index] = typeof value === 'function' ? value(hooks.values[index]) : value }]
  },
  useEffect(effect, deps) { if (effectCapture.current) effectCapture.current.push({ effect, deps }) },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
}
let registration
globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
await import('../src/client/panel.js')
const plugin = registration.factory(name => { assert.equal(name, 'react'); return React })
const { SessionControlPage, makeT, STRINGS, createNavigationStore, createValueBridge, createDefaultsStore } = plugin.__test
const t = makeT(STRINGS.zh)

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (typeof node === "string" || typeof node === "number") { visit(node); return }
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return }
  if (typeof node !== "object") return
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}
function textOf(node) {
  let text = ""
  walk(node, value => { if (typeof value === "string" || typeof value === "number") text += String(value) + " " })
  return text
}
function findAll(node, predicate) {
  const found = []
  walk(node, value => { if (typeof value === "object" && value !== null && !Array.isArray(value) && predicate(value)) found.push(value) })
  return found
}
function findButton(tree, label) {
  return findAll(tree, node => node.type === "button" && textOf(node).includes(label))[0]
}
function render(props, reset = false) {
  if (reset) hooks.values = []
  hooks.index = 0
  return SessionControlPage(props)
}
function renderCollect(props) {
  const collected = []
  effectCapture.current = collected
  try { return { tree: render(props, true), effects: collected } } finally { effectCapture.current = null }
}

const MODES = [
  { id: 'chat', label: '讨论', description: '只读：阅读、搜索与提问，不改文件、不执行命令。' },
  { id: 'agent', label: '执行', description: '保留智能体的全部工具。' },
]

function fixture() {
  const list = {
    ids: ['s1'],
    byId: {
      s1: { id: 's1', displayTitle: '演示会话', running: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'standard' } },
    },
    projectionsBySession: { s1: { values: { agentPreset: 'standard', agentTeam: { enabled: true, tasks: [] }, modelSelectionLock: null } } },
  }
  let modeState = { status: 'ready', mode: 'agent', modes: MODES, canSwitch: true, reason: '', error: null, saving: false }
  const selected = []
  const loadCalls = []
  const setModeState = patch => { modeState = { ...modeState, ...patch } }
  const session = {
    getSnapshot: () => modeState,
    subscribe: () => () => {},
    load: async (...args) => { loadCalls.push(args); return true },
    select: async mode => { selected.push(mode); modeState = { ...modeState, mode }; return true },
  }
  const store = { forSession: () => session }
  const teamCalls = []
  const teamService = { setEnabled: async (id, enabled) => { teamCalls.push([id, enabled]); return { ok: true } } }
  const teamBridge = createValueBridge()
  teamBridge.set(teamService)
  const presetBridge = createValueBridge()
  const panelCalls = []
  const sessions = { list: { getSnapshot: () => list, subscribe: () => () => {} }, subagentAddress: () => undefined }
  const api = {
    sessions, teamBridge, presetBridge, getListSnapshot: () => list,
    openPanel: id => { panelCalls.push(id); return { ok: true } },
    setTeamMode: async (id, enabled) => { teamCalls.push([id, enabled]); return { ok: true } },
  }
  const rpcCalls = []
  let revision = 3
  let collaboration = false
  const doc = () => ({ engines: [], revision, providers: [], canOpenSwitch: false, sessionDefaults: { selection: { provider: 'deepseek', model: 'deepseek-flash', reasoningEffort: 'high' }, collaboration } })
  const connection = { rpc: { async call(channel, method, data) {
    rpcCalls.push({ channel, method, data })
    if (method === 'load') return { ok: true, value: doc() }
    if (method === 'save-session-defaults') { revision = data.revision + 1; collaboration = data.sessionDefaults.collaboration === true; return { ok: true, value: doc() } }
    return { ok: false, error: { code: 'unexpected', message: 'unexpected' } }
  } } }
  const defaults = createDefaultsStore(connection)
  const navigation = createNavigationStore()
  return { list, selected, loadCalls, store, teamCalls, teamBridge, presetBridge, panelCalls, api, rpcCalls, defaults, navigation, setModeState }
}

test('the main panel shows the three blocks, current session, preset, mode and team states from live snapshots', async () => {
  const f = fixture()
  await f.defaults.ensureLoaded()
  const featureState = {
    status: 'ready', error: '', pending: {},
    features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
  }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {},
    isEnabled: id => { const found = featureState.features.find(entry => entry.id === id); return found ? found.enabled : true },
    isLocked: () => false, toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  const tree = render(props, true)
  const text = textOf(tree)
  assert.match(text, /工作预设/)
  assert.match(text, /回答模式/)
  assert.match(text, /协作方式/)
  assert.match(text, /新会话默认/)
  assert.match(text, /演示会话/)
  assert.match(text, /当前 preset：standard/)
  assert.match(text, /deepseek\/deepseek-flash · high/)
  assert.match(text, /Harness/)

  const radios = findAll(tree, node => node.props?.role === 'radio')
  assert.equal(radios.length, 4, 'two mode choices plus two collaboration choices')
  const chat = radios.find(node => textOf(node).startsWith('讨论'))
  const agent = radios.find(node => textOf(node).startsWith('执行'))
  assert.equal(chat.props['aria-checked'], false)
  assert.equal(agent.props['aria-checked'], true)
  chat.props.onClick()
  await Promise.resolve()
  assert.deepEqual(f.selected, ['chat'])
  const again = render(props)
  assert.equal(findAll(again, node => node.props?.role === 'radio' && textOf(node).includes('讨论'))[0].props['aria-checked'], true)
})

test('mode choices disable while the session runs, and a child or missing team API is explained read-only', async () => {
  const f = fixture()
  await f.defaults.ensureLoaded()
  const featureState = {
    status: 'ready', error: '', pending: {},
    features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
  }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {}, isEnabled: () => true, isLocked: () => false,
    toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  f.list.byId.s1.running = true
  let tree = render(props, true)
  let radios = findAll(tree, node => node.props?.role === 'radio')
  assert.ok(radios.filter(node => ['讨论', '执行'].some(label => textOf(node).startsWith(label) || textOf(node).includes(label))).every(node => node.props.disabled === true))
  assert.match(textOf(tree), /等待本轮及子任务完成或停止回答后再切换模式/)
  f.list.byId.s1.running = false

  const checks = fixture()
  await checks.defaults.ensureLoaded()
  checks.api.sessions = { list: { getSnapshot: () => checks.list }, subagentAddress: () => ({ parentSessionId: 'root' }) }
  tree = render({ api: checks.api, store: checks.store, navigation: checks.navigation, defaults: checks.defaults, fallbackT: t, t, useSessions: select => select(checks.list) }, true)
  radios = findAll(tree, node => node.props?.role === 'radio')
  const childTeamRadios = radios.filter(node => /单智能体|团队协作/.test(textOf(node)))
  assert.equal(childTeamRadios.length, 2)
  assert.ok(childTeamRadios.every(node => node.props.disabled === true))
  assert.match(textOf(tree), /子代理/)

  const noApi = fixture()
  await noApi.defaults.ensureLoaded()
  noApi.teamBridge.set(null)
  tree = render({ api: noApi.api, store: noApi.store, navigation: noApi.navigation, defaults: noApi.defaults, fallbackT: t, t, useSessions: select => select(noApi.list) }, true)
  radios = findAll(tree, node => node.props?.role === 'radio')
  const teamSingle = radios.find(node => textOf(node).includes('单智能体'))
  assert.equal(teamSingle.props.disabled, true)
  assert.match(textOf(tree), /remote\.agentTeams/)
})

test('disabled mode radios use default cursor while enabled radios stay clickable', async () => {
  const f = fixture()
  await f.defaults.ensureLoaded()
  const featureState = {
    status: 'ready', error: '', pending: {},
    features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
  }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {}, isEnabled: () => true, isLocked: () => false,
    toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  const modeLabels = ['讨论', '执行']
  const modeRadios = tree => findAll(tree, node => node.props?.role === 'radio'
    && modeLabels.some(label => textOf(node).includes(label)))
  const assertCursors = (tree, disabled) => {
    const radios = modeRadios(tree)
    assert.equal(radios.length, 2)
    assert.ok(radios.every(node => node.props.disabled === disabled))
    if (disabled) {
      assert.ok(radios.every(node => node.props.style?.cursor === 'default'))
      assert.ok(radios.every(node => node.props.style?.cursor !== 'not-allowed'))
    } else {
      assert.ok(radios.every(node => node.props.style?.cursor === 'pointer'))
    }
  }

  assertCursors(render(props, true), false)

  f.list.byId.s1.running = true
  assertCursors(render(props, true), true)

  f.list.byId.s1.running = false
  f.setModeState({ canSwitch: false, reason: '请等待本轮及子任务完成或停止回答后再切换模式。' })
  const blocked = render(props, true)
  assertCursors(blocked, true)
  assert.match(textOf(blocked), /请等待本轮及子任务完成或停止回答后再切换模式/)

  const css = plugin.__test.CSS
  const optionRule = css.match(/\.sc-option:disabled\{[^}]*\}/)
  assert.ok(optionRule)
  assert.match(optionRule[0], /cursor:default/)
  assert.equal(optionRule[0].includes('not-allowed'), false)
  const otherRule = css.match(/\.sc-btn:disabled,\.sc-switch:disabled\{[^}]*\}/)
  assert.ok(otherRule)
  assert.match(otherRule[0], /cursor:not-allowed/)
})
test('team, panel opening, defaults saving and feature switches call the real client APIs', async () => {
  const f = fixture()
  await f.defaults.ensureLoaded()
  const featureState = {
    status: 'ready', error: '', pending: {},
    features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
  }
  const featureCalls = []
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {},
    isEnabled: id => { const found = featureState.features.find(entry => entry.id === id); return found ? found.enabled : true },
    isLocked: () => false,
    toggle: async (id, enabled) => { featureCalls.push([id, enabled]); featureState.features = featureState.features.map(entry => entry.id === id ? { ...entry, enabled } : entry); return { ok: true } },
    ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  const tree = render(props, true)

  findButton(tree, '打开研发面板').props.onClick()
  assert.deepEqual(f.panelCalls, ['rd-hub'])

  const teamSingle = findAll(tree, node => node.props?.role === 'radio' && textOf(node).includes('单智能体'))[0]
  teamSingle.props.onClick()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(f.teamCalls, [['s1', false]])

  const defaultsToggle = findAll(tree, node => node.props?.role === 'switch' && textOf(node).includes('新会话默认开启团队协作'))[0]
  defaultsToggle.props.onClick()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(f.rpcCalls.at(-1), {
    channel: '/harness-settings', method: 'save-session-defaults',
    data: { revision: 3, sessionDefaults: { selection: { provider: 'deepseek', model: 'deepseek-flash', reasoningEffort: 'high' }, collaboration: true } },
  })
  assert.equal(f.defaults.getSnapshot().doc.revision, 4)
  const afterSave = render(props)
  assert.match(textOf(afterSave), /新会话默认已保存/)

  const grilling = findButton(tree, '拷问技能')
  grilling.props.onClick()
  await Promise.resolve()
  assert.deepEqual(featureCalls, [['grilling', false]])
})

test('no current session renders the empty-state copy without enabling actions', async () => {
  const f = fixture()
  await f.defaults.ensureLoaded()
  f.list.byId = {}
  f.list.ids = []
  f.list.projectionsBySession = {}
  const featureState = { status: 'ready', error: '', pending: {}, features: [], catalog: [] }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {}, isEnabled: () => true, isLocked: () => false,
    toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const tree = render({ api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }, true)
  assert.match(textOf(tree), /没有当前会话/)
  assert.ok(findAll(tree, node => node.props?.role === 'radio').every(node => node.props.disabled === true))
  assert.match(textOf(tree), /缺少预设|没有可读的 preset 记录/)
})

test('the panel force-loads answer mode when running or feature state changes and refreshes defaults on mount', async () => {
  const f = fixture()
  const featureState = {
    status: 'ready', error: '', pending: {},
    features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
  }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {},
    isEnabled: id => { const found = featureState.features.find(entry => entry.id === id); return found ? found.enabled !== false : true },
    isLocked: () => false, toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  let refreshCalls = 0
  const defaults = { ...f.defaults, refresh: () => { refreshCalls += 1; return Promise.resolve() } }
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  let rendered = renderCollect(props)
  const findModeEffect = effects => effects.find(entry => Array.isArray(entry.deps) && entry.deps.length === 4 && entry.deps[1] === 's1')
  const modeEffect = findModeEffect(rendered.effects)
  assert.ok(modeEffect, 'answer-mode load effect is present')
  assert.deepEqual(modeEffect.deps.slice(1), ['s1', false, true])
  const cleanup = modeEffect.effect()
  assert.deepEqual(f.loadCalls.at(-1), [true], 'panel answer-mode load is forced')
  cleanup()
  const defaultsEffect = rendered.effects.find(entry => Array.isArray(entry.deps) && entry.deps.length === 1 && entry.deps[0] === defaults)
  assert.ok(defaultsEffect, 'defaults refresh effect is present')
  await defaultsEffect.effect()
  assert.equal(refreshCalls, 1, 'mounting the panel refreshes new-session defaults')

  f.list.byId.s1.running = true
  rendered = renderCollect(props)
  assert.equal(findModeEffect(rendered.effects).deps[2], true, 'running is an effect dependency')
  featureState.features = [{ id: 'answerMode', enabled: false }, { id: 'grilling', enabled: true }]
  rendered = renderCollect(props)
  assert.equal(findModeEffect(rendered.effects).deps[3], false, 'featureOn is an effect dependency')
})

test('a locked session disables team changes with a reason, while a side conversation remains switchable', async () => {
  const featureState = { status: 'ready', error: '', pending: {}, features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [] }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {}, isEnabled: () => true, isLocked: () => false,
    toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const f = fixture()
  await f.defaults.ensureLoaded()
  f.list.projectionsBySession.s1.values.modelSelectionLock = { selection: { provider: 'deepseek', model: 'deepseek-flash' } }
  let tree = render({ api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }, true)
  let teamRadios = findAll(tree, node => node.props?.role === 'radio' && /单智能体|团队协作/.test(textOf(node)))
  assert.equal(teamRadios.length, 2)
  assert.ok(teamRadios.every(node => node.props.disabled === true), 'locked session disables both team options')
  assert.match(textOf(tree), /已锁定引擎与模型/)

  const side = fixture()
  await side.defaults.ensureLoaded()
  side.list.byId.s1 = { ...side.list.byId.s1, origin: 'side', parentId: 'root' }
  tree = render({ api: side.api, store: side.store, navigation: side.navigation, defaults: side.defaults, fallbackT: t, t, useSessions: select => select(side.list) }, true)
  teamRadios = findAll(tree, node => node.props?.role === 'radio' && /单智能体|团队协作/.test(textOf(node)))
  assert.equal(teamRadios.length, 2)
  assert.ok(teamRadios.every(node => node.props.disabled === false), 'side conversation is not treated as a subagent')
  assert.doesNotMatch(textOf(tree), /当前会话是子代理/)
  teamRadios.find(node => textOf(node).includes('单智能体')).props.onClick()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(side.teamCalls, [['s1', false]])
})

test('team choices wait while the lock projection is unknown and unlock only after an explicit unlocked value', async () => {
  const featureState = { status: 'ready', error: '', pending: {}, features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [] }
  globalThis.window.__SESSION_CONTROL_FEATURES__ = {
    getSnapshot: () => featureState, subscribe: () => () => {}, isEnabled: () => true, isLocked: () => false,
    toggle: async () => ({ ok: true }), ensureLoaded: () => Promise.resolve(), refresh: () => Promise.resolve(),
  }
  const f = fixture()
  await f.defaults.ensureLoaded()
  const props = { api: f.api, store: f.store, navigation: f.navigation, defaults: f.defaults, fallbackT: t, t, useSessions: select => select(f.list) }
  const teamRadiosOf = tree => findAll(tree, node => node.props?.role === 'radio' && /单智能体|团队协作/.test(textOf(node)))

  delete f.list.projectionsBySession.s1.values.modelSelectionLock
  let tree = render(props, true)
  let teamRadios = teamRadiosOf(tree)
  assert.equal(teamRadios.length, 2)
  assert.ok(teamRadios.every(node => node.props.disabled === true), 'missing lock projection disables both team options')
  assert.match(textOf(tree), /正在等待当前会话的引擎与模型锁定状态/)
  teamRadios.find(node => textOf(node).includes('单智能体')).props.onClick()
  await Promise.resolve()
  assert.deepEqual(f.teamCalls, [], 'an unknown lock state never calls setEnabled')

  f.list.projectionsBySession.s1.values.modelSelectionLock = null
  tree = render(props, true)
  teamRadios = teamRadiosOf(tree)
  assert.ok(teamRadios.every(node => node.props.disabled === false), 'an explicitly loaded unlocked projection enables both team options')
  assert.doesNotMatch(textOf(tree), /正在等待当前会话的引擎与模型锁定状态/)
  teamRadios.find(node => textOf(node).includes('单智能体')).props.onClick()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(f.teamCalls, [['s1', false]])

  f.list.projectionsBySession.s1.values.modelSelectionLock = 'broken'
  tree = render(props, true)
  teamRadios = teamRadiosOf(tree)
  assert.ok(teamRadios.every(node => node.props.disabled === true), 'a malformed lock value stays disabled')
  assert.match(textOf(tree), /正在等待当前会话的引擎与模型锁定状态/)

  f.list.projectionsBySession.s1.values.modelSelectionLock = { selection: { provider: 'deepseek', model: 'deepseek-flash' } }
  tree = render(props, true)
  teamRadios = teamRadiosOf(tree)
  assert.ok(teamRadios.every(node => node.props.disabled === true), 'an explicit selection keeps both team options locked')
  assert.match(textOf(tree), /已锁定引擎与模型/)
  assert.deepEqual(f.teamCalls, [['s1', false]])
})
