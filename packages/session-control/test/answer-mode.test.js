import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, createModeController, MODE_PATH } from '../src/answer-mode/index.js'
import { createModeStore } from '../src/answer-mode/store.js'

function harness(options = {}) {
  const selections = new Map()
  const guards = []
  const sections = []
  const events = new Map()
  const routes = new Map()
  const agents = new Map()
  const disposers = []
  const provided = new Map()
  const toolDefinitions = ['run_code', 'read', 'write', 'ask_user_question'].map(name => ({ name }))
  const tools = {
    getAll: () => [toolDefinitions[0]],
    guard(fn) { guards.push(fn); return () => {} },
    setRoot(root) { root.include({ getAll: () => toolDefinitions.slice(1), get: name => toolDefinitions.find(tool => tool.name === name) }); return () => {} },
  }
  const services = {
    tools,
    systemPrompt: { section(value) { sections.push(value); return () => {} } },
    agents: { get: id => agents.get(id), list: () => [...agents.values()] },
    webServer: { register(route) { routes.set(route.path, route); return () => {} } },
    connection: { requestRejection: () => options.rejection },
    ...options.services,
  }
  const ctx = {
    get: name => services[name],
    provide(name, value) {
      provided.set(name, value)
      return () => { if (provided.get(name) === value) provided.delete(name) }
    },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
    on(name, fn) { events.set(name, fn); return () => {} },
    logger: { info() {}, warn() {}, error() {} },
  }
  const store = options.store ?? {
    read(id) { return selections.get(id) ?? null },
    write(id, mode) { selections.set(id, mode) },
  }
  const deps = { store, ...(options.gate ? { gate: options.gate } : {}) }
  const controller = options.routes ? apply(ctx, deps) : createModeController(ctx, deps)
  function emit(name, payload) { events.get(name)?.(payload) }
  function addAgent(id, extra = {}) {
    const agent = { id, session: { id, header: {} }, status: 'idle', ctx: { tools }, ...extra }
    agents.set(id, agent)
    events.get('agent/created')?.({ agent })
    return agent
  }
  return { controller, addAgent, guards, sections, events, selections, routes, disposers, agents, provided, emit, ctx }
}

test('mode defaults and tool guards are scoped to the calling session without prompt injection', async () => {
  const h = harness()
  const a = h.addAgent('session-a')
  const b = h.addAgent('session-b')
  assert.equal(h.controller.view(a).mode, 'agent')
  assert.deepEqual(h.controller.view(a).modes.map(mode => [mode.id, mode.label]), [['chat', '讨论'], ['agent', '执行']])
  await h.controller.select(a, 'chat')
  assert.equal(h.controller.view(a).mode, 'chat')
  assert.equal(h.controller.view(b).mode, 'agent')
  assert.equal(h.sections.length, 0)
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /禁止/)
  assert.equal(h.guards[0]({ agent: b, name: 'write', arguments: {} }), undefined)
  assert.equal(h.guards[0]({ agent: a, name: 'read', arguments: { file_path: 'a.txt' } }), undefined)
  assert.match(h.guards[0]({ agent: a, name: 'run_code', arguments: { code: 'import("node:fs")' } }), /禁止/)
})

test('host answerMode service exposes only a read-only effective mode reader', async () => {
  const h = harness({ routes: true })
  const service = h.provided.get('answerMode')
  assert.ok(service)
  assert.equal(Object.isFrozen(service), true)
  assert.deepEqual(Object.keys(service), ['effectiveMode'])
  assert.equal('select' in service, false)
  assert.equal('view' in service, false)
  const a = h.addAgent('service-session')
  const child = h.addAgent('service-child', { session: { id: 'service-child', header: { parentSession: a.id } } })
  assert.equal(service.effectiveMode(a), 'agent')
  for (const [input, expected] of [['chat', 'chat'], ['plan', 'chat'], ['debug', 'agent'], ['agent', 'agent']]) {
    await h.controller.select(a, input)
    assert.equal(service.effectiveMode(a), expected)
    assert.equal(h.controller.view(a).mode, expected)
  }
  await h.controller.select(a, 'plan')
  assert.equal(service.effectiveMode(a), 'chat')
  assert.equal(service.effectiveMode(child), 'chat')
})

test('host answerMode service reports agent when the answer-mode feature is off', () => {
  let enabled = true
  const h = harness({ routes: true, gate: id => id === 'answerMode' ? enabled : true })
  h.selections.set('gate-service', 'plan')
  const a = h.addAgent('gate-service')
  const service = h.provided.get('answerMode')
  assert.equal(service.effectiveMode(a), 'chat')
  enabled = false
  assert.equal(service.effectiveMode(a), 'agent')
})

test('host answerMode service surfaces unreadable state to fail-closed consumers', () => {
  const h = harness({ routes: true, store: {
    read() { throw Object.assign(new Error('corrupt state'), { code: 'MODE_STATE_UNAVAILABLE' }) },
    write() {},
  } })
  const a = h.addAgent('corrupt-service')
  assert.throws(() => h.provided.get('answerMode').effectiveMode(a), { code: 'MODE_STATE_UNAVAILABLE' })
})

test('a completed discussion turn stays read-only and never auto-switches to execution', async () => {
  const h = harness()
  const a = h.addAgent('plan-stays')
  await h.controller.select(a, 'plan')
  h.emit('turn/end', { agent: a, reason: { kind: 'completed' } })
  h.emit('agent/status', { agent: a, status: 'idle' })
  assert.equal(h.controller.effectiveMode(a), 'chat')
  assert.equal(h.controller.view(a).mode, 'chat')
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /禁止/)
  assert.match(h.guards[0]({ agent: a, name: 'exit_plan_mode', arguments: { plan: '# Plan' } }), /禁止/)
  assert.equal(h.selections.get(a.id), 'chat')
  await h.controller.select(a, 'agent')
  assert.equal(h.controller.effectiveMode(a), 'agent')
})

test('mode switches refuse active turns and in-flight calls without changing the selection', async () => {
  const h = harness()
  const a = h.addAgent('busy')
  a.status = 'running'
  assert.equal(h.controller.view(a).canSwitch, false)
  await assert.rejects(h.controller.select(a, 'chat'), { code: 'SESSION_BUSY' })
  a.status = 'idle'
  let finish
  const work = h.events.get('tools/execute')({ agent: a }, () => new Promise(resolve => { finish = resolve }))
  await assert.rejects(h.controller.select(a, 'chat'), { code: 'SESSION_BUSY' })
  finish('done')
  await work
  assert.equal(h.controller.view(a).canSwitch, true)
  assert.equal((await h.controller.select(a, 'chat')).mode, 'chat')
})

test('a failed durable commit preserves the previous policy', async () => {
  let fail = false
  let saved = null
  const h = harness({ store: {
    read: () => saved,
    write(_id, mode) { if (fail) throw new Error('disk error'); saved = mode },
  } })
  const a = h.addAgent('disk-error')
  await h.controller.select(a, 'chat')
  fail = true
  await assert.rejects(h.controller.select(a, 'agent'), /disk error/)
  assert.equal(h.controller.view(a).mode, 'chat')
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /禁止/)
})

test('live policies observe durable changes from another host controller', async () => {
  const selected = new Map()
  const store = { read: id => selected.get(id) ?? null, write(id, mode) { selected.set(id, mode) } }
  const first = harness({ store })
  const second = harness({ store })
  const a = first.addAgent('shared-host-session')
  const b = second.addAgent('shared-host-session')
  await first.controller.select(a, 'debug')
  await second.controller.select(b, 'chat')
  assert.equal(first.controller.view(a).mode, 'chat')
  assert.match(first.guards[0]({ agent: a, name: 'write', arguments: {} }), /禁止/)
})

test('unreadable state fails closed while the user can explicitly recover a mode', async () => {
  let saved
  const h = harness({ store: {
    read() { if (!saved) throw new Error('corrupt state'); return saved },
    write(_id, mode) { saved = mode },
  } })
  const a = h.addAgent('broken')
  assert.equal(h.controller.view(a).mode, null)
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /暂停/)
  assert.equal((await h.controller.select(a, 'agent')).mode, 'agent')
})

test('a child session cannot escape a restricted parent, including an existing child', async () => {
  const h = harness()
  const a = h.addAgent('parent')
  const child = h.addAgent('child', { session: { id: 'child', header: { parentSession: a.id } } })
  await h.controller.select(child, 'agent')
  await h.controller.select(a, 'chat')
  assert.equal(h.controller.view(child).mode, 'chat')
  assert.match(h.guards[0]({ agent: child, name: 'write', arguments: {} }), /禁止/)
  await assert.rejects(h.controller.select(child, 'agent'), { code: 'PARENT_MODE_RESTRICTED' })
})

test('a cold descendant with an unresolvable lineage fails closed instead of full access', async () => {
  const h = harness()
  // The intermediate ancestor inherited its mode (never persisted) and is not
  // live: the descendant cannot prove its lineage and must not fall back to agent.
  const child = h.addAgent('cold-child', { session: { id: 'cold-child', header: { parentSession: 'ghost-parent' } } })
  assert.equal(h.controller.view(child).mode, null)
  assert.equal(h.controller.view(child).canSwitch, false)
  assert.match(h.guards[0]({ agent: child, name: 'write', arguments: {} }), /暂停/)
  await assert.rejects(h.controller.select(child, 'agent'), { code: 'MODE_STATE_UNAVAILABLE' })
})

test('a persisted ancestor restriction still binds a cold descendant', () => {
  const h = harness()
  h.selections.set('stored-root', 'chat')
  const cold = h.addAgent('cold-ok', { session: { id: 'cold-ok', header: { parentSession: 'stored-root' } } })
  assert.equal(h.controller.view(cold).mode, 'chat')
  assert.match(h.guards[0]({ agent: cold, name: 'write', arguments: {} }), /禁止/)
})

test('unsupported hosts refuse a misleading read-only mode', async () => {
  const h = harness({ services: { tools: {} } })
  const a = h.addAgent('unsupported')
  assert.equal(h.controller.view(a).canSwitch, false)
  await assert.rejects(h.controller.select(a, 'chat'), { code: 'MODE_UNAVAILABLE' })
  assert.equal(h.selections.size, 0)
})

test('a saved restricted mode cannot execute when the host loses its guard', async () => {
  const h = harness({ store: { read: () => 'chat', write() {} }, services: { tools: { getAll: () => [{ name: 'read' }] } } })
  const a = h.addAgent('lost-guard')
  assert.equal(h.controller.view(a).canSwitch, false)
  assert.equal(h.sections.length, 0)
  let executed = false
  const result = await h.events.get('tools/execute')({ agent: a, name: 'read', arguments: { file_path: 'x' } }, async () => { executed = true })
  assert.equal(result.isError, true)
  assert.equal(executed, false)
})

test('a host without systemPrompt can still switch modes and enforce tool permissions', async () => {
  const h = harness({ services: { systemPrompt: undefined } })
  const a = h.addAgent('no-prompt-service')
  assert.equal(h.sections.length, 0)
  assert.equal(h.controller.view(a).canSwitch, true)
  await h.controller.select(a, 'chat')
  assert.equal(h.controller.view(a).mode, 'chat')
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /讨论模式/)
  assert.equal(h.guards[0]({ agent: a, name: 'read', arguments: { file_path: 'a.txt' } }), undefined)
  await h.controller.select(a, 'agent')
  assert.equal(h.guards[0]({ agent: a, name: 'write', arguments: {} }), undefined)
})

test('switching to read-only drains retained code and blocks calls until the commit', async () => {
  let release
  const h = harness({ services: { ptcRuntime: {
    retainsState: true,
    release() { return new Promise(resolve => { release = resolve }) },
  } } })
  const a = h.addAgent('retained')
  const switching = h.controller.select(a, 'chat')
  assert.equal(h.controller.view(a).mode, 'agent')
  assert.equal(h.controller.view(a).canSwitch, false)
  assert.match(h.guards[0]({ agent: a, name: 'write', arguments: {} }), /正在切换/)
  await assert.rejects(h.controller.select(a, 'agent'), { code: 'SESSION_BUSY' })
  release()
  assert.equal((await switching).mode, 'chat')
})

test('failed retained-runtime cleanup leaves the original mode intact', async () => {
  const h = harness({ services: { ptcRuntime: {
    retainsState: true, async release() { throw new Error('cleanup failed') },
  } } })
  const a = h.addAgent('cleanup-error')
  await assert.rejects(h.controller.select(a, 'chat'), /cleanup failed/)
  assert.equal(h.controller.view(a).mode, 'agent')
  assert.equal(h.selections.size, 0)
})

test('a prepared call is rechecked if the mode changed before dispatch', async () => {
  const h = harness()
  const a = h.addAgent('prepared')
  const call = { agent: a, name: 'write', arguments: {} }
  assert.equal(h.guards[0](call), undefined)
  await h.controller.select(a, 'chat')
  let executed = false
  const result = await h.events.get('tools/execute')(call, async () => { executed = true })
  assert.equal(result.isError, true)
  assert.equal(executed, false)
})

test('a running child prevents a parent from changing permissions mid-task', async () => {
  const h = harness()
  const a = h.addAgent('tree-parent')
  h.addAgent('tree-child', { status: 'running', session: { id: 'tree-child', header: { parentSession: a.id } } })
  assert.equal(h.controller.view(a).canSwitch, false)
  await assert.rejects(h.controller.select(a, 'chat'), { code: 'SESSION_BUSY' })
})

test('mode state survives a new store, normalizes legacy files on read and writes canonical values', () => {
  const directory = mkdtempSync(join(tmpdir(), 'assist-mode-store-'))
  try {
    const store = createModeStore(directory)
    assert.equal(store.read('a'), null)
    store.write('a', 'chat')
    assert.equal(createModeStore(directory).read('a'), 'chat')
    assert.equal(createModeStore(directory).read('b'), null)
    store.write('a', 'plan')
    assert.equal(store.read('a'), 'chat')
    const files = readdirSync(directory)
    assert.equal(files.length, 1)
    assert.match(files[0], /^[a-f0-9]{64}\.json$/)
    assert.equal(JSON.parse(readFileSync(join(directory, files[0]), 'utf8')).mode, 'chat')
    store.write('b', 'debug')
    assert.equal(store.read('b'), 'agent')
    const bFile = join(directory, readdirSync(directory).find(name => name !== files[0]))
    assert.equal(JSON.parse(readFileSync(bFile, 'utf8')).mode, 'agent')
    // Old version-1 files stay untouched; only read results normalize.
    writeFileSync(join(directory, files[0]), JSON.stringify({ version: 1, sessionId: 'a', mode: 'plan' }))
    assert.equal(store.read('a'), 'chat')
    assert.equal(JSON.parse(readFileSync(join(directory, files[0]), 'utf8')).mode, 'plan')
    writeFileSync(bFile, JSON.stringify({ version: 1, sessionId: 'b', mode: 'debug' }))
    assert.equal(store.read('b'), 'agent')
    writeFileSync(join(directory, files[0]), '{broken')
    assert.throws(() => store.read('a'), { code: 'MODE_STATE_UNAVAILABLE' })
    writeFileSync(join(directory, files[0]), JSON.stringify({ version: 1, sessionId: 'a', mode: 'unknown' }))
    assert.throws(() => store.read('a'), { code: 'MODE_STATE_UNAVAILABLE' })
    store.write('a', 'agent')
    assert.equal(store.read('a'), 'agent')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

async function request(h, method, body, extra = {}, peer) {
  const response = { statusCode: 0, headers: {}, text: '', setHeader(k, v) { this.headers[k] = v }, end(value) { this.text = value ?? '' } }
  await h.routes.get(MODE_PATH).handler({ method, url: MODE_PATH + '?sessionId=http-session', headers: { 'content-type': 'application/json' }, body, ...extra }, response, peer)
  return { ...response, json: response.text ? JSON.parse(response.text) : undefined }
}

test('the authenticated route loads, changes and validates the current session mode', async () => {
  const h = harness({ routes: true })
  h.addAgent('http-session')
  const initial = await request(h, 'GET')
  assert.equal(initial.statusCode, 200)
  assert.equal(initial.json.data.mode, 'agent')
  assert.deepEqual(initial.json.data.modes.map(mode => [mode.id, mode.label]), [['chat', '讨论'], ['agent', '执行']])
  assert.equal(initial.headers['cache-control'], 'no-store')
  const saved = await request(h, 'POST', { sessionId: 'http-session', mode: 'plan' })
  assert.equal(saved.statusCode, 200)
  assert.equal(saved.json.data.mode, 'chat')
  const legacy = await request(h, 'POST', { sessionId: 'http-session', mode: 'debug' })
  assert.equal(legacy.statusCode, 200)
  assert.equal(legacy.json.data.mode, 'agent')
  assert.equal((await request(h, 'POST', { sessionId: 'http-session', mode: 'unknown' })).statusCode, 400)
  assert.equal((await request(h, 'POST', { sessionId: '../escape', mode: 'chat' })).statusCode, 400)
  assert.equal((await request(h, 'POST', { sessionId: 'missing', mode: 'chat' })).statusCode, 404)
  assert.equal((await request(h, 'POST', {}, { headers: {} })).statusCode, 415)
  assert.equal((await request(h, 'DELETE')).statusCode, 405)
  assert.equal((await request(h, 'HEAD')).text, '')
})

test('authentication rejects mode changes before reading or mutating session state', async () => {
  const h = harness({ routes: true, rejection: 403 })
  h.addAgent('http-session')
  const result = await request(h, 'POST', { sessionId: 'http-session', mode: 'chat' })
  assert.equal(result.statusCode, 403)
  assert.equal(h.selections.size, 0)
})

test('the mode route supports the current host admit API without the removed requestRejection method', async () => {
  const h = harness({ routes: true, services: { connection: { admit: () => ({ peer: {} }) } } })
  h.addAgent('http-session')
  assert.equal((await request(h, 'GET')).json.data.mode, 'agent')
  const result = await request(h, 'POST', { sessionId: 'http-session', mode: 'chat' })
  assert.equal(result.statusCode, 200)
  assert.equal(result.json.data.mode, 'chat')
})

test('the mode route consumes the Peer the host dispatch already admitted', async () => {
  // Current hosts enforce route auth before dispatch and pass the admitted Peer
  // as the third handler argument; re-admission through the connection service
  // proxy throws for a plugin scope that does not inject it.
  const h = harness({ routes: true, services: { connection: undefined } })
  h.addAgent('http-session')
  const peer = { signal: new AbortController().signal }
  assert.equal((await request(h, 'GET', undefined, {}, peer)).json.data.mode, 'agent')
  const result = await request(h, 'POST', { sessionId: 'http-session', mode: 'chat' }, {}, peer)
  assert.equal(result.statusCode, 200)
  assert.equal(result.json.data.mode, 'chat')
  const denied = await request(h, 'POST', { sessionId: 'http-session', mode: 'plan' }, {}, { signal: AbortSignal.abort() })
  assert.equal(denied.statusCode, 401)
  assert.equal(denied.json.error.message, '登录状态已失效，请刷新页面后重试。')
  assert.equal(h.selections.get('http-session'), 'chat')
})
test('a mode read waits for the Agent of a Session the page just opened', async () => {
  const h = harness({ routes: true })
  // The page asks for the mode as soon as the Session shows up; its Agent lands later.
  setTimeout(() => { h.addAgent('http-session') }, 120)
  const result = await request(h, 'GET')
  assert.equal(result.statusCode, 200)
  assert.equal(result.json.data.mode, 'agent')
})

test('a Session that never produces an Agent still answers 404', async () => {
  const h = harness({ routes: true })
  const result = await request(h, 'GET', undefined, { url: MODE_PATH + '?sessionId=never-composed' })
  assert.equal(result.statusCode, 404)
  assert.equal(result.json.error.code, 'SESSION_NOT_FOUND')
})
