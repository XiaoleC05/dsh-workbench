import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installModeRegistry } from '../src/answer-mode/registry.js'

function fixture({ ptc = false, legacy = false, conflict = false, oldNames = false } = {}) {
  let mode = 'agent'
  let root
  let installations = 0
  const definitions = new Map(['read', 'write', 'ask_user_question'].map(name => [name, { name }]))
  const program = { name: 'run_code', execute() {} }
  const tools = {
    [oldNames ? 'definitions' : 'getAll']() { return root ? root.getAll(agent) : ptc ? [program] : [...definitions.values()] },
    ...legacy ? {} : {
      setRoot(value) {
        installations += 1
        if (conflict) throw new Error('scope already has a root')
        value.include({ getAll: () => [...definitions.values()], get: name => definitions.get(name) })
        value.getAll(agent)
        root = value
        return () => { throw new Error('root must not be removed') }
      },
    },
  }
  const agent = { session: { id: 'registry-fixture', header: {} }, ctx: { tools } }
  return {
    agent, definitions, program, tools,
    install: () => installModeRegistry(agent, () => mode),
    get root() { return root }, get installations() { return installations },
    setMode(value) { mode = value },
    names: () => root.getAll(agent).map(definition => definition.name),
  }
}

test('PTC root exposes only read-only native bindings in restricted modes and preserves the original program identity', () => {
  const h = fixture({ ptc: true })
  h.install()
  assert.strictEqual(h.root.get('run_code'), h.program)
  for (const mode of ['chat', 'plan']) {
    h.setMode(mode)
    assert.deepEqual(h.names(), ['read', 'ask_user_question'])
    assert.equal(h.root.get('run_code'), undefined)
    assert.equal(h.root.get('write'), undefined)
    assert.strictEqual(h.root.get('read'), h.definitions.get('read'))
  }
  for (const mode of ['debug', 'agent']) {
    h.setMode(mode)
    assert.deepEqual(h.names(), ['run_code'])
    assert.strictEqual(h.root.get('run_code'), h.program)
  }
})

test('native root reflects registrations added and removed after installation', () => {
  const h = fixture()
  h.install()
  h.definitions.set('glob', { name: 'glob' })
  h.definitions.set('new_plugin', { name: 'new_plugin' })
  assert.deepEqual(h.names(), ['read', 'write', 'ask_user_question', 'glob', 'new_plugin'])
  h.setMode('chat')
  assert.deepEqual(h.names(), ['read', 'ask_user_question', 'glob'])
  h.definitions.delete('read')
  assert.deepEqual(h.names(), ['ask_user_question', 'glob'])
  h.setMode('agent')
  assert.equal(h.names().includes('read'), false)
})

test('reinstallation replaces the provider and does not install a second scoped root', () => {
  const h = fixture({ ptc: true })
  const first = h.install()
  const second = installModeRegistry(h.agent, () => 'plan')
  assert.strictEqual(first, second)
  assert.equal(h.installations, 1)
  assert.deepEqual(h.names(), ['read', 'ask_user_question'])
  second.dispose()
  assert.strictEqual(h.root.get('run_code'), h.program)
  assert.equal(h.installations, 1)
})

test('invalid or unreadable mode state hides every tool rather than restoring agent permissions', () => {
  const h = fixture({ ptc: true })
  installModeRegistry(h.agent, () => { throw new Error('state corrupt') })
  assert.deepEqual(h.names(), [])
  installModeRegistry(h.agent, () => 'invalid')
  assert.deepEqual(h.names(), [])
  installModeRegistry(h.agent, () => 'agent')
  assert.strictEqual(h.root.get('run_code'), h.program)
})

test('legacy native hosts retain their tools under the execution guard', () => {
  const h = fixture({ legacy: true })
  assert.equal(h.install().native, true)
  assert.equal(h.installations, 0)
  assert.throws(() => fixture({ legacy: true, oldNames: true }).install(), { code: 'MODE_UNAVAILABLE' })
})

test('a legacy PTC-only host and a root conflict refuse a misleading read-only mode', () => {
  for (const options of [{ legacy: true, ptc: true }, { conflict: true, ptc: true }]) {
    const h = fixture(options)
    assert.throws(() => h.install(), { code: 'MODE_UNAVAILABLE' })
  }
  assert.throws(() => installModeRegistry({ ctx: {} }, () => 'chat'), { code: 'MODE_UNAVAILABLE' })
})

test('registry-local contributions obey the same visibility filter', () => {
  const h = fixture()
  h.install()
  const dispose = h.root.register({ name: 'grep' })
  h.root.register({ name: 'delete' })
  h.setMode('plan')
  assert.deepEqual(h.names(), ['read', 'ask_user_question', 'grep'])
  dispose()
  assert.deepEqual(h.names(), ['read', 'ask_user_question'])
})
