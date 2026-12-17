import assert from 'node:assert/strict'
import { test } from 'node:test'

let registration
globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
const ReactStub = { createElement() { return null } }
await import('../src/client/panel.js')
const plugin = registration.factory(name => { assert.equal(name, 'react'); return ReactStub })
const {
  normalizeView, createNavigationStore, currentSessionId, presetOf, teamEnabledOf, teamLockedOf, isSubagentSession, resumeStateOf,
  normalizeHarnessDoc, composeDefaults, modelOf, summaryModelOf, collaborationOf, harnessErrorText, createDefaultsStore, makeT, STRINGS,
} = plugin.__test
const t = makeT(STRINGS.zh)

const DOC = {
  engines: [],
  sessionDefaults: { selection: { provider: 'deepseek', model: 'deepseek-flash', reasoningEffort: 'high' }, collaboration: false },
  revision: 3, providers: [], canOpenSwitch: false,
}

function connectionFor(handler) {
  const calls = []
  return {
    calls,
    rpc: {
      async call(channel, method, data, signal) {
        calls.push({ channel, method, data, signal })
        return handler(method, data, calls)
      },
    },
  }
}

function listFixture(overrides = {}) {
  const list = {
    ids: ['s1'],
    byId: {
      s1: { id: 's1', displayTitle: 'Demo', running: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'standard' } },
    },
    projectionsBySession: { s1: { values: { agentPreset: 'standard', agentTeam: { enabled: true, tasks: [] }, modelSelectionLock: null } } },
    ...overrides,
  }
  return list
}

test('view names are limited to the documented navigation targets', () => {
  for (const view of ['overview', 'answer-mode', 'team', 'defaults']) assert.equal(normalizeView(view), view)
  assert.equal(normalizeView('presets'), 'overview')
  assert.equal(normalizeView(undefined), 'overview')
  const nav = createNavigationStore()
  assert.equal(nav.getSnapshot().view, 'overview')
  let calls = 0
  const off = nav.subscribe(() => { calls += 1 })
  assert.equal(nav.show('team'), 'team')
  assert.equal(nav.getSnapshot().view, 'team')
  assert.equal(nav.getSnapshot().nonce, 1)
  off()
  nav.show('defaults')
  assert.equal(calls, 1)
})

test('current session comes from mainView retention and its projections are read-only helpers', () => {
  const list = listFixture()
  assert.equal(currentSessionId(list), 's1')
  assert.equal(presetOf(list, 's1'), 'standard')
  assert.equal(teamEnabledOf(list, 's1'), true)
  assert.equal(resumeStateOf(list, 's1'), false)
  assert.equal(isSubagentSession(undefined, list, 's1'), false)
  assert.equal(isSubagentSession({ subagentAddress: () => ({ parentSessionId: 'p' }) }, list, 's1'), true)
  for (const origin of ['side', 'rewind', undefined]) {
    const related = listFixture({ byId: { s1: { ...list.byId.s1, origin, parentId: 'root' } } })
    assert.equal(isSubagentSession(undefined, related, 's1'), false, 'parentId alone is not a subagent: ' + String(origin))
  }
  assert.equal(teamLockedOf(list, 's1'), false)
  const locked = listFixture({ projectionsBySession: { s1: { values: { agentPreset: 'standard', agentTeam: { enabled: true, tasks: [] }, modelSelectionLock: { selection: { provider: 'deepseek', model: 'deepseek-flash' } } } } } })
  assert.equal(teamLockedOf(locked, 's1'), true)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: { values: { modelSelectionLock: null } } } }, 's1'), false)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: { values: { modelSelectionLock: { selection: null } } } } }, 's1'), false)
  assert.equal(teamLockedOf({}, 's1'), null)
  const unknownLock = listFixture({ projectionsBySession: { s1: { values: { agentPreset: 'standard', agentTeam: { enabled: true, tasks: [] } } } } })
  assert.equal(teamLockedOf(unknownLock, 's1'), null)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: { values: { modelSelectionLock: undefined } } } }, 's1'), null)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: { values: { modelSelectionLock: 'broken' } } } }, 's1'), null)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: { values: { modelSelectionLock: [] } } } }, 's1'), null)
  assert.equal(teamLockedOf({ projectionsBySession: { s1: {} } }, 's1'), null)
  assert.equal(teamLockedOf({}, undefined), false)
  const noView = listFixture({ byId: { s1: { ...list.byId.s1, retainedBy: {} } } })
  assert.equal(currentSessionId(noView), undefined)
  const fallback = listFixture({ byId: { s1: { id: 's1', displayTitle: 'Demo', retainedBy: { mainView: 1 } } } })
  assert.equal(presetOf(fallback, 's1'), 'standard')
  assert.equal(teamEnabledOf(fallback, 's1'), true)
  const child = listFixture({ byId: { s1: { ...list.byId.s1, origin: 'subagent' } } })
  assert.equal(isSubagentSession(undefined, child, 's1'), true)
  assert.equal(presetOf({}, 's1'), null)
  assert.equal(teamEnabledOf({}, 's1'), null)
})

test('Harness documents are validated before any write and composeDefaults keeps only the allowed fields', () => {
  assert.deepEqual(normalizeHarnessDoc(DOC), { defaults: DOC.sessionDefaults, revision: 3 })
  assert.deepEqual(normalizeHarnessDoc({ ...DOC, revision: null }), { defaults: DOC.sessionDefaults, revision: null })
  for (const bad of [null, {}, { engines: [] }, { engines: [], sessionDefaults: null }, { engines: [], sessionDefaults: {}, revision: -1, other: true }]) {
    if (bad && bad.engines && bad.sessionDefaults && bad.revision === -1) {
      assert.deepEqual(normalizeHarnessDoc(bad), { defaults: {}, revision: null })
    } else assert.equal(normalizeHarnessDoc(bad), null)
  }
  const composed = composeDefaults({ ...DOC.sessionDefaults, extra: true, selection: { provider: 'p', model: 'm', unknown: 1 } }, { collaboration: true })
  assert.deepEqual(composed, { selection: { provider: 'p', model: 'm', unknown: 1 }, collaboration: true })
  const empty = composeDefaults(undefined, {})
  assert.deepEqual(empty, {})
  assert.equal(modelOf(DOC.sessionDefaults), 'deepseek/deepseek-flash · high')
  assert.equal(summaryModelOf(DOC.sessionDefaults), 'deepseek/deepseek-flash')
  assert.equal(modelOf({}), '')
  assert.equal(collaborationOf(DOC.sessionDefaults), false)
  assert.equal(collaborationOf({}), undefined)
})

test('loads /harness-settings once, sends the verified save payload and keeps the returned revision', async () => {
  let revision = 3
  let collaboration = false
  const conn = connectionFor((method, data) => {
    if (method === 'load') return { ok: true, value: { ...DOC, sessionDefaults: { ...DOC.sessionDefaults, collaboration } } }
    if (method === 'save-session-defaults') {
      assert.equal(data.revision, revision)
      revision = 4
      collaboration = data.sessionDefaults.collaboration === true
      return { ok: true, value: { ...DOC, revision, sessionDefaults: { ...DOC.sessionDefaults, collaboration } } }
    }
    return { ok: false, error: { code: 'unexpected', message: 'unexpected method' } }
  })
  const store = createDefaultsStore(conn)
  assert.equal(store.getSnapshot().status, 'idle')
  await store.ensureLoaded()
  assert.equal(store.getSnapshot().status, 'ready')
  assert.equal(store.getSnapshot().doc.revision, 3)
  await store.ensureLoaded()
  assert.equal(conn.calls.length, 1, 'a ready store is not reloaded')
  assert.deepEqual(conn.calls[0], { channel: '/harness-settings', method: 'load', data: null, signal: undefined })
  assert.equal(await store.setCollaboration(true), true)
  assert.equal(store.getSnapshot().doc.revision, 4)
  assert.equal(store.getSnapshot().notice, 'saved')
  assert.equal(store.getSnapshot().pending, false)
  assert.deepEqual(conn.calls[1].data, { revision: 3, sessionDefaults: { selection: DOC.sessionDefaults.selection, collaboration: true } })
  assert.equal(await store.setCollaboration('yes'), false)
})

test('a conflict fails the save and reloads the latest document; readonly and invalid responses never write', async () => {
  let loads = 0
  const conn = connectionFor((method) => {
    if (method === 'load') {
      loads += 1
      return { ok: true, value: { ...DOC, revision: loads === 1 ? 3 : 5, sessionDefaults: { ...DOC.sessionDefaults, collaboration: loads !== 1 } } }
    }
    return { ok: false, error: { code: 'conflict', message: 'conflict' } }
  })
  const store = createDefaultsStore(conn)
  await store.ensureLoaded()
  assert.equal(await store.setCollaboration(true), false)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(loads, 2)
  assert.equal(store.getSnapshot().doc.revision, 5)
  assert.equal(harnessErrorText({ errorCode: 'conflict' }, t), t('errConflict'))

  const readonlyCalls = []
  const readonly = connectionFor((method, data) => {
    readonlyCalls.push(method)
    if (method === 'load') return { ok: true, value: { ...DOC, revision: null } }
    return { ok: true, value: DOC }
  })
  const roStore = createDefaultsStore(readonly)
  await roStore.ensureLoaded()
  assert.equal(await roStore.setCollaboration(true), false)
  assert.deepEqual(readonlyCalls, ['load'])

  const invalid = createDefaultsStore(connectionFor(() => ({ ok: true, value: { unexpected: true } })))
  await invalid.ensureLoaded()
  assert.equal(invalid.getSnapshot().status, 'invalid')
  assert.equal(invalid.getSnapshot().errorCode, 'invalid')
  assert.equal(harnessErrorText(invalid.getSnapshot(), t), t('errInvalid'))

  const unavailable = createDefaultsStore(undefined)
  await unavailable.ensureLoaded()
  assert.equal(unavailable.getSnapshot().status, 'unavailable')
  assert.equal(harnessErrorText(unavailable.getSnapshot(), t), t('errUnavailable'))
})
