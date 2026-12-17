import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'

const events = new EventTarget()
const features = {
  status: 'ready', error: '', pending: {},
  features: [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }], catalog: [],
}
const featureStoreStub = {
  getSnapshot: () => features,
  subscribe: () => () => {},
  isEnabled(id) { const found = features.features.find(entry => entry.id === id); return found ? found.enabled !== false : true },
  isLocked: () => false,
  toggle: async () => ({ ok: true }),
  ensureLoaded: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
}
let registration
const win = {
  __ModuleLoader__: { load(value) { registration = value } },
  __SESSION_CONTROL_FEATURES__: featureStoreStub,
  __DSH_WORKBENCH_ACTIVE__: false,
  addEventListener: (...args) => events.addEventListener(...args),
  removeEventListener: (...args) => events.removeEventListener(...args),
  dispatchEvent: event => events.dispatchEvent(event),
}
globalThis.window = win

// Fake the browser fetch the answer-mode store uses; everything else stays untouched.
const originalFetch = globalThis.fetch
const fetchCalls = []
globalThis.fetch = async (url, options) => {
  fetchCalls.push(String(url))
  if (String(url).startsWith('/assist-suite/answer-mode')) {
    return new Response(JSON.stringify({ ok: true, data: { mode: 'plan', canSwitch: true, modes: [], reason: '' } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', message: 'not found' } }), { status: 404 })
}

const bundleText = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
await import('../client.js')

const ReactStub = { createElement() { return null } }
const plugin = registration.factory(moduleName => { assert.equal(moduleName, 'react'); return ReactStub })

function listFixture() {
  return {
    ids: ['s1'],
    byId: { s1: { id: 's1', displayTitle: 'Bundle session', running: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'standard' } } },
    projectionsBySession: { s1: { values: { agentPreset: 'standard', agentTeam: { enabled: true, tasks: [] } } } },
  }
}

function makeContext() {
  const list = listFixture()
  const registrations = []
  const layoutCalls = []
  const teamCalls = []
  const rpcCalls = []
  const summaryRegistrations = []
  const provided = {}
  const disposers = []
  let summariesOff = 0
  const remote = {
    agentTeams: { async setEnabled(sessionId, enabled) { teamCalls.push([sessionId, enabled]); return { ok: true } } },
    agentPresets: { async list() { return { ok: true, value: { presets: [{ id: 'standard', name: '标准' }] } } } },
  }
  const connection = {
    rpc: {
      async call(channel, method, data) {
        rpcCalls.push({ channel, method, data })
        if (method === 'load') return { ok: true, value: { engines: [], revision: 3, providers: [], canOpenSwitch: false, sessionDefaults: { selection: { provider: 'deepseek', model: 'deepseek-flash' }, collaboration: false } } }
        return { ok: true, value: null }
      },
    },
  }
  const services = {
    sessions: { list: { getSnapshot: () => list, subscribe: () => () => {} }, subagentAddress: () => undefined },
    layout: { selectPanel(id) { layoutCalls.push(id) } },
    connection,
    remote,
    dshWorkbenchSummaries: {
      register(id, read) { summaryRegistrations.push({ id, read }); return () => { summariesOff += 1 } },
    },
  }
  const ctx = {
    get: name => services[name],
    effect(fn) { const out = fn(); if (typeof out === 'function') disposers.push(out); return out },
    on() { return () => {} },
    provide(name, value) { provided[name] = value; return () => { delete provided[name] } },
    slots: {
      inject(name, callback) { const out = callback(); return typeof out === 'function' ? out : () => {} },
      register(definition, component) {
        const entry = { definition, component, active: true }
        registrations.push(entry)
        return () => { entry.active = false }
      },
    },
    inject(deps, callback) {
      const need = deps[deps.length - 1]
      if (need === 'dshWorkbenchSummaries') return callback({ ...ctx, dshWorkbenchSummaries: services.dshWorkbenchSummaries })
      if (need.startsWith('remote.')) return callback({ ...ctx, remote })
      if (need === 'skills') return callback(ctx)
      return undefined
    },
  }
  return { ctx, list, registrations, layoutCalls, teamCalls, rpcCalls, summaryRegistrations, provided, disposers, get summariesOff() { return summariesOff }, remote, connection }
}

test('the built client registers the composer control, the session-control main panel and the presence-aware sidebar', async () => {
  assert.equal(bundleText.includes('__ASSIST_SUITE_FEATURES__'), false, 'must not depend on the assist-suite feature key')
  assert.equal(bundleText.includes('__SESSION_CONTROL_FEATURES__'), true)
  assert.equal(bundleText.includes('function createTooltip(React)'), true, 'the shared Tooltip source is inlined')
  assert.equal(bundleText.includes('function placeTooltip(input)'), true)
  assert.equal(bundleText.includes('.dsh-tooltip{'), true, 'the shared Tooltip CSS travels with the bundle')
  assert.equal(bundleText.includes('shared.tooltip = createTooltip(require("react"))'), true)
  assert.equal(bundleText.includes("id: 'session-control-answer-mode'"), true)
  assert.equal(registration.id, 'dsh-session-control')
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout', 'sessions', 'connection'])
  assert.deepEqual(plugin.__test.sources, ['features', 'answer-mode', 'panel'])
  assert.equal(plugin.__test.FEATURE_STORE_KEY, '__SESSION_CONTROL_FEATURES__')

  const h = makeContext()
  plugin.apply(h.ctx)
  await new Promise(resolve => setTimeout(resolve, 0))

  const composer = h.registrations.find(entry => entry.definition.name === 'conversation.input.left' && entry.active)
  assert.ok(composer)
  assert.equal(composer.definition.id, 'session-control-answer-mode')
  assert.equal(composer.definition.order, 10)
  assert.equal(composer.definition.inject('s1').store, plugin.__test.shared.answerModeStore)

  const main = h.registrations.find(entry => entry.definition.name === 'main' && entry.definition.key === 'session-control')
  assert.ok(main)
  const mainProps = main.definition.inject()
  assert.equal(mainProps.store, plugin.__test.shared.answerModeStore)
  assert.equal(typeof mainProps.fallbackT, 'function')
  assert.equal(mainProps.api.teamBridge.getSnapshot(), h.remote.agentTeams)
  assert.equal(mainProps.api.getListSnapshot(), h.list)

  const sidebar = h.registrations.find(entry => entry.definition.name === 'sidebar.panellist' && entry.active)
  assert.ok(sidebar)
  assert.equal(sidebar.definition.id, 'session-control')
  window.__DSH_WORKBENCH_ACTIVE__ = true
  window.dispatchEvent(new Event('dsh-workbench:presence'))
  assert.equal(h.registrations.filter(entry => entry.definition.name === 'sidebar.panellist' && entry.active).length, 0)
  window.__DSH_WORKBENCH_ACTIVE__ = false
  window.dispatchEvent(new Event('dsh-workbench:presence'))
  assert.equal(h.registrations.filter(entry => entry.definition.name === 'sidebar.panellist' && entry.active).length, 1)
})

test('sessionControlNavigation selects the panel and opens every documented view', async () => {
  const h = makeContext()
  plugin.apply(h.ctx)
  const nav = h.provided.sessionControlNavigation
  assert.equal(typeof nav.open, 'function')
  assert.equal(nav.open('answer-mode'), true)
  assert.deepEqual(h.layoutCalls, ['session-control'])
  const main = h.registrations.find(entry => entry.definition.name === 'main')
  const mainProps = main.definition.inject()
  assert.equal(mainProps.navigation.getSnapshot().view, 'answer-mode')
  for (const view of ['overview', 'team', 'defaults', 'answer-mode']) {
    assert.equal(nav.open(view), true)
    assert.equal(mainProps.navigation.getSnapshot().view, view)
  }
  assert.equal(nav.open('not-a-view'), true)
  assert.equal(mainProps.navigation.getSnapshot().view, 'overview')
  assert.equal(h.layoutCalls.length, 6)
})

test('api.setTeamMode forwards to remote.agentTeams and reports refusals', async () => {
  const h = makeContext()
  plugin.apply(h.ctx)
  const main = h.registrations.find(entry => entry.definition.name === 'main')
  const props = main.definition.inject()
  assert.deepEqual(await props.api.setTeamMode('s1', true), { ok: true })
  assert.deepEqual(h.teamCalls, [['s1', true]])
  h.remote.agentTeams.setEnabled = async () => ({ ok: false, error: { code: 'TEAM_LEAD_REQUIRED', message: 'change Team mode from the root Session' } })
  const refused = await props.api.setTeamMode('s1', false)
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'TEAM_LEAD_REQUIRED')
  assert.match(refused.error, /root Session/)
})

test('the Workbench summary registers flat primitives and reflects mode, team and new-session defaults', async () => {
  const h = makeContext()
  plugin.apply(h.ctx)
  await new Promise(resolve => setTimeout(resolve, 0))
  const entry = h.summaryRegistrations.find(item => item.id === 'session-control')
  assert.ok(entry)
  const first = entry.read()
  assert.equal(typeof first.headline, 'string')
  assert.equal(first.answerModeAvailable, true)
  assert.equal(first.teamEnabled, true)
  assert.equal(first.defaultModel, 'deepseek/deepseek-flash')
  assert.equal(first.defaultCollaboration, 'single')
  for (const value of Object.values(first)) assert.ok(['string', 'number', 'boolean'].includes(typeof value))
  assert.ok(Object.keys(first).length <= 8)

  // The summary asks the shared answer-mode store to warm the current session.
  await new Promise(resolve => setTimeout(resolve, 10))
  const second = entry.read()
  assert.equal(second.answerModeCurrent, 'chat')
  assert.match(second.headline, /回答模式 讨论/)

  features.features = [{ id: 'answerMode', enabled: false }, { id: 'grilling', enabled: true }]
  const disabled = entry.read()
  assert.equal(disabled.answerModeAvailable, false)

  features.features = [{ id: 'answerMode', enabled: true }, { id: 'grilling', enabled: true }]
})

test('bundle source and feature store never read or write the old assist-suite window key', () => {
  assert.equal(bundleText.includes('__ASSIST_SUITE_FEATURES__'), false)
  const oldKey = '__ASSIST_SUITE_FEATURES__'
  assert.equal(win[oldKey], undefined)
})

test('the built client carries the panel lock and default-impact copy', () => {
  assert.equal(typeof plugin.__test.teamLockedOf, 'function')
  const zh = plugin.__test.makeT(plugin.__test.STRINGS.zh)
  const en = plugin.__test.makeT(plugin.__test.STRINGS.en)
  assert.match(zh('teamLocked'), /已锁定引擎与模型/)
  assert.match(zh('teamLockUnknown'), /正在等待当前会话的引擎与模型锁定状态/)
  assert.match(zh('defaultsIntro'), /仅应用到之后新建的空白根会话/)
  assert.doesNotMatch(zh('defaultsIntro'), /空白会话也会立即应用/)
  assert.match(en('teamLockUnknown'), /Waiting for the engine and model lock state/)
  assert.match(en('defaultsIntro'), /newly created blank root sessions/)
  assert.doesNotMatch(en('defaultsIntro'), /live unbound blank sessions update immediately/)
})

test.after(() => { globalThis.fetch = originalFetch })
