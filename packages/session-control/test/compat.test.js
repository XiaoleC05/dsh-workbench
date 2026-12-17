import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { MODE_PATH } from '../src/answer-mode/index.js'
import { createModeStore, defaultModeDirectory } from '../src/answer-mode/store.js'
import { installModeRegistry } from '../src/answer-mode/registry.js'

test('the migrated answer-mode route and storage directory keep their assist-suite identities', () => {
  assert.equal(MODE_PATH, '/assist-suite/answer-mode')
  const dir = defaultModeDirectory({ DSH_HOME: 'C:\\dsh-home-fixture' })
  assert.equal(dir, join(resolve('C:\\dsh-home-fixture'), 'storages', 'assist-suite', 'answer-modes'))
  assert.equal(defaultModeDirectory({ DSH_HOME: '  ' }), defaultModeDirectory({ DSH_HOME: '' }))
  assert.match(defaultModeDirectory({ DSH_HOME: '' }), /storages[\\/]assist-suite[\\/]answer-modes$/)
})

test('mode state files remain sha256(sessionId).json with the version-1 payload', () => {
  const dir = mkdtempSync(join(tmpdir(), 'session-control-mode-store-'))
  try {
    const store = createModeStore(dir)
    store.write('abc:session', 'plan')
    const name = createHash('sha256').update('abc:session').digest('hex') + '.json'
    assert.deepEqual(readdirSync(dir), [name])
    assert.deepEqual(JSON.parse(readFileSync(join(dir, name), 'utf8')), { version: 1, sessionId: 'abc:session', mode: 'chat' })
    assert.equal(createModeStore(dir).read('abc:session'), 'chat')
    // A legacy file written by the four-mode version stays untouched and reads as its canonical mode.
    writeFileSync(join(dir, name), JSON.stringify({ version: 1, sessionId: 'abc:session', mode: 'plan' }))
    assert.equal(createModeStore(dir).read('abc:session'), 'chat')
    assert.deepEqual(JSON.parse(readFileSync(join(dir, name), 'utf8')), { version: 1, sessionId: 'abc:session', mode: 'plan' })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the tool registry cache key is still the assist-suite symbol so readonly roots are shared, not duplicated', () => {
  const key = Symbol.for('dsh-assist-suite.answer-mode.registries.v1')
  assert.ok(globalThis[key] instanceof WeakMap)
  const definitions = new Map([['read', { name: 'read' }], ['write', { name: 'write' }]])
  let root
  const tools = {
    getAll: () => [...definitions.values()],
    setRoot(value) { value.include({ getAll: () => [...definitions.values()], get: n => definitions.get(n) }); root = value; return () => {} },
  }
  const agent = { session: { id: 'cache-key-agent', header: {} }, ctx: { tools } }
  installModeRegistry(agent, () => 'chat')
  assert.deepEqual(root.getAll(agent).map(definition => definition.name), ['read'])
  assert.equal(globalThis[key].get(agent)?.handle.native, true)
})
