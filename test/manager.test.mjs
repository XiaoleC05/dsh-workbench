import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { WorkbenchManager, pluginIdFromBundle } from '../lib/manager.js'
import { MANAGED_PLUGINS } from '../lib/catalog.js'

const existing = (await import('node:fs')).existsSync

function asset(name, url, overrides = {}) {
  const bytes = Buffer.from('fake-tgz-' + url)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  return { name, browser_download_url: url, size: bytes.length, digest: 'sha256:' + sha256, state: 'uploaded', ...overrides }
}

function release(tag, assetName, url) {
  return releaseWithAssets(tag, [asset(assetName, url)])
}

function releaseWithAssets(tag, assets) {
  return { tag_name: tag, draft: false, assets }
}

function engineAssets(version) {
  return ['dsh-harness-bundle', 'dsh-harness', 'dsh-harness-engine-acp', 'dsh-harness-engine-claude', 'dsh-harness-engine-codex', 'dsh-harness-engine-pi']
    .map(packageName => asset(`${packageName}-${version}.tgz`, `https://example.test/engines/${version}/${packageName}.tgz`))
}

class FakePluginManager {
  constructor() {
    this.bundles = [
      { name: 'dsh-session-control', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-rd-suite', installed: true, enabled: true, version: '2.0.3', source: 'link:x' },
      { name: 'dsh-github-workflow', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: '@local/dsh-game-sim', installed: true, enabled: true, version: '0.10.0', source: 'https://github.com/x' },
      { name: 'dsh-work-pets', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: '@local/dsh-skills-console', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-harness-bundle', installed: true, enabled: true, version: '0.3.0-alpha.2', source: 'file:x' },
    ]
    this.installs = []
    this.toggles = []
    this.plugins = []
  }
  async listBundles({ names }) {
    return this.bundles.filter(bundle => !names || names.includes(bundle.name)).map(bundle => ({ ...bundle }))
  }
  async listPlugins() { return this.plugins.map(entry => ({ ...entry })) }
  async installBundle(path, options) {
    this.installs.push({ path, options })
    let bundle = this.bundles.find(item => item.name === options.expected.name)
    if (!bundle) {
      bundle = { name: options.expected.name, installed: true, enabled: true, version: options.expected.version, source: 'file:' + path }
      this.bundles.push(bundle)
    }
    bundle.version = options.expected.version
    if (typeof options.enabled === 'boolean') bundle.enabled = options.enabled
    return { application: 'applied' }
  }
  async setBundleEnabled(name, enabled) {
    this.toggles.push({ name, enabled })
    const bundle = this.bundles.find(item => item.name === name)
    bundle.enabled = enabled
    return { application: 'applied' }
  }
}

function releaseList() {
  return [
    release('session-control-v0.2.0', 'dsh-session-control-0.2.0.tgz', 'https://example.test/session-0.2.0.tgz'),
    release('rd-v2.1.0', 'dsh-rd-suite-2.1.0.tgz', 'https://example.test/rd.tgz'),
    release('github-workflow-v0.1.0', 'dsh-github-workflow-0.1.0.tgz', 'https://example.test/github.tgz'),
    release('game-sim-v0.10.0', 'local-dsh-game-sim-0.10.0.tgz', 'https://example.test/game.tgz'),
    release('work-pets-v0.1.0', 'dsh-work-pets-0.1.0.tgz', 'https://example.test/pets.tgz'),
    release('skills-v0.1.0', 'local-dsh-skills-console-0.1.0.tgz', 'https://example.test/skills.tgz'),
    releaseWithAssets('engines-v0.3.0-alpha.2', engineAssets('0.3.0-alpha.2')),
  ]
}

function fakeFetch({ fail = false } = {}) {
  const calls = []
  const impl = async (url) => {
    calls.push(url)
    if (fail) throw new Error('offline')
    if (url.includes('/releases?')) return new Response(JSON.stringify(releaseList()), { status: 200 })
    return new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
  }
  return { calls, impl }
}

test('check downloads outdated assets and update applies current version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const fetch = fakeFetch()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fetch.impl, repository: 'X/test', timeoutMs: 1000 })
    const checked = await manager.check()
    assert.equal(checked.checkedAt !== null, true)
    assert.equal(checked.error, null)
    const input = checked.items.find(item => item.id === 'session-control')
    assert.equal(input.needsUpdate, true)
    assert.equal(input.downloaded, true)
    assert.equal(input.status, 'ready')
    assert.equal(Number.isSafeInteger(input.assetSize) && input.assetSize > 0, true)
    assert.match(input.assetSha256, /^[0-9a-f]{64}$/)
    assert.equal(checked.items.find(item => item.id === 'github-workflow').action, 'conversation')
    assert.equal(existing(join(dir, 'downloads', 'session-control', '0.2.0.tgz')), true)
    const out = await manager.update('session-control')
    assert.equal(out.results[0].ok, true)
    assert.equal(pm.installs.length, 1)
    assert.equal(pm.installs[0].options.expected.version, '0.2.0')
    assert.equal(out.state.items.find(item => item.id === 'session-control').version, '0.2.0')
    assert.equal(out.state.items.find(item => item.id === 'session-control').needsUpdate, false)
    assert.equal(out.state.items.find(item => item.id === 'rd').needsUpdate, true)
    const all = await manager.updateAll()
    assert.equal(all.results.every(result => result.ok), true)
    assert.equal(all.state.items.every(item => !item.needsUpdate), true)
    assert.equal(pm.installs.length, 2)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('toggle calls pluginManager and reports disabled state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    const out = await manager.toggle('work-pets', false)
    assert.equal(out.ok, true)
    assert.equal(out.state.items.find(item => item.id === 'work-pets').enabled, false)
    assert.deepEqual(pm.toggles, [{ name: 'dsh-work-pets', enabled: false }])
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('state joins bundle rows with live plugin entries and reports partial activation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles[0].rows = [
      { rowId: 'row-a', moduleName: 'pkg/a', entryId: 'entry-a' },
      { rowId: 'row-b', moduleName: 'pkg/b', entryId: 'entry-b' },
    ]
    pm.plugins = [
      { entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'active' },
      { entryId: 'entry-b', moduleName: 'pkg/b', enabled: false, fiberPhase: null },
    ]
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    let item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.rowCount, 2)
    assert.equal(item.enabledRowCount, 1)
    assert.equal(item.activeRowCount, 1)
    assert.equal(item.partial, true)
    assert.equal(item.health, 'partial')
    assert.equal(item.rows[0].enabled, true)
    assert.equal(item.rows[0].active, true)
    assert.equal(item.rows[1].enabled, false)
    assert.equal(item.rows[1].active, false)
    assert.equal(item.error, null)

    pm.plugins[1] = { ...pm.plugins[1], diagnostic: 'row failed to start' }
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.health, 'error')
    assert.equal(item.error, 'row failed to start')
    assert.equal(item.rows[1].error, 'row failed to start')

    pm.bundles[0].error = { code: 'incompatible-version', diagnostic: 'host version rejected' }
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.error, 'host version rejected')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('enabled rows distinguish pending, loading, failed and active fibers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles[0].rows = [{ rowId: 'row-a', moduleName: 'pkg/a', entryId: 'entry-a' }]
    pm.plugins = [{ entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'pending' }]
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    let item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.enabledRowCount, 1)
    assert.equal(item.activeRowCount, 0)
    assert.equal(item.rows[0].enabled, true)
    assert.equal(item.rows[0].active, false)
    assert.equal(item.rows[0].state, 'pending')
    assert.equal(item.activationPhase, 'pending')
    assert.equal(item.partial, false, 'a pending fiber is not a partially enabled bundle')
    assert.equal(item.health, 'pending')

    for (const [fiberPhase, phase, health] of [['loading', 'starting', 'starting'], ['unloading', 'starting', 'starting'], ['failed', 'failed', 'failed'], ['active', 'active', 'ok']]) {
      pm.plugins[0] = { ...pm.plugins[0], fiberPhase }
      item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
      assert.equal(item.rows[0].fiberPhase, fiberPhase)
      assert.equal(item.rows[0].state, phase)
      assert.equal(item.activationPhase, phase)
      assert.equal(item.health, health)
      assert.equal(item.partial, false)
    }

    pm.plugins[0] = { ...pm.plugins[0], fiberPhase: 'failed', diagnostic: 'startup failed' }
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.health, 'error')
    assert.equal(item.error, 'startup failed')
    assert.equal(item.activationPhase, 'failed')

    pm.plugins[0] = { entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'active' }
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.activeRowCount, 1)
    assert.equal(item.partial, false)
    assert.equal(item.health, 'ok')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('listPlugins failures mark activation unknown instead of a partial bundle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles[0].rows = [{ rowId: 'row-a', moduleName: 'pkg/a', entryId: 'entry-a' }]
    pm.plugins = [{ entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'active' }]
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    const original = pm.listPlugins.bind(pm)
    pm.listPlugins = async () => { throw new Error('loader unavailable') }
    let item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.stateUnknown, true)
    assert.equal(item.partial, false)
    assert.equal(item.health, 'unknown')
    assert.equal(item.activationPhase, null)
    assert.equal(item.rowCount, 1)
    assert.equal(item.enabledRowCount, null)
    assert.equal(item.activeRowCount, null)
    assert.equal(item.rows[0].enabled, null)
    assert.equal(item.rows[0].active, null)
    assert.equal(item.rows[0].fiberPhase, null)
    assert.equal(item.rows[0].state, null)

    pm.listPlugins = async () => null
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.stateUnknown, true, 'a non-array listPlugins result is unknown, not an empty plugin list')
    assert.equal(item.partial, false)

    pm.listPlugins = original
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.stateUnknown, false)
    assert.equal(item.health, 'ok')
    assert.equal(item.activeRowCount, 1)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('bundle readOnlyReason is exposed on the managed item', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    pm.bundles[0].readOnlyReason = 'management-required'
    let item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.readOnlyReason, 'management-required')
    pm.bundles[0].readOnlyReason = 'unaddressable'
    item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.readOnlyReason, 'unaddressable')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('toggle preserves applied, restart-required, overridden, cancelled and failed applications', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    let next = null
    pm.setBundleEnabled = async (name, enabled) => {
      pm.toggles.push({ name, enabled })
      const bundle = pm.bundles.find(entry => entry.name === name)
      if (next.application === 'applied' || next.application === 'restart-required') bundle.enabled = enabled
      return next
    }
    const cases = [
      { enabled: false, result: { application: 'applied' }, application: 'applied', ok: true, message: '已切换' },
      { enabled: false, result: { application: 'overridden' }, application: 'overridden', ok: false, message: '切换被 profile 中的更高层设置覆盖，未生效' },
      { enabled: false, result: { application: 'cancelled' }, application: 'cancelled', ok: false, message: '切换已取消，未生效' },
      { enabled: false, result: { application: 'failed', error: { code: 'operation-error', diagnostic: 'disk full' } }, application: 'failed', ok: false, message: 'disk full' },
      { enabled: true, result: { application: 'restart-required', restartReason: 'no-hmr' }, application: 'restart-required', ok: true, message: '已切换，重启 DSH 生效' },
      { enabled: true, result: { application: 'applied' }, application: 'applied', ok: true, message: '已切换' },
    ]
    for (const entry of cases) {
      next = entry.result
      const out = await manager.toggle('work-pets', entry.enabled)
      assert.equal(out.application, entry.application)
      assert.equal(out.ok, entry.ok)
      assert.equal(out.message, entry.message)
      assert.equal(out.result.application, entry.application)
      assert.equal(pm.toggles.at(-1).name, 'dsh-work-pets')
      assert.equal(pm.toggles.at(-1).enabled, entry.enabled)
      if (entry.application === 'restart-required') {
        const item = out.state.items.find(candidate => candidate.id === 'work-pets')
        assert.equal(item.pendingRestart, true)
        assert.equal(item.restartReason, 'no-hmr')
      }
      if (entry === cases.at(-1)) {
        const item = out.state.items.find(candidate => candidate.id === 'work-pets')
        assert.equal(item.pendingRestart, false, 'a later applied toggle clears the old toggle restart notice')
      }
    }
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a version change invalidates an older cached download', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    let releases = releaseList()
    let failDownloads = false
    const fetchImpl = async (url) => {
      if (url.includes('/releases?')) return new Response(JSON.stringify(releases), { status: 200 })
      if (failDownloads) throw new Error('offline-download')
      return new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
    }
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl, repository: 'X/test', timeoutMs: 1000 })
    await manager.check()
    const oldTgz = join(dir, 'downloads', 'session-control', '0.2.0.tgz')
    assert.equal(existing(oldTgz), true)

    releases = [
      release('session-control-v0.3.0', 'dsh-session-control-0.3.0.tgz', 'https://example.test/session-0.3.0.tgz'),
      ...releaseList().filter(entry => !entry.tag_name.startsWith('session-control-v')),
    ]
    failDownloads = true
    const after = await manager.check()
    const input = after.items.find(item => item.id === 'session-control')
    assert.equal(input.latestVersion, '0.3.0')
    assert.equal(input.downloaded, false)
    assert.equal(input.canUpdate, false)
    assert.equal(input.status, 'download-error')
    assert.equal(input.error, 'offline-download')
    assert.equal(manager.runtime.get('session-control').downloadedPath, null)
    assert.equal(existing(oldTgz), true, 'the old file remains on disk but is not reusable for the new version')

    manager.runtime.get('session-control').downloadedPath = oldTgz
    const forged = (await manager.getState()).items.find(item => item.id === 'session-control')
    assert.equal(forged.downloaded, false, 'cache validation requires the exact path for latestVersion')
    assert.equal(forged.canUpdate, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('update and install restart requirements survive a later update check', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles = pm.bundles.filter(bundle => bundle.name !== 'dsh-work-pets')
    const original = pm.installBundle.bind(pm)
    pm.installBundle = async (path, options) => {
      await original(path, options)
      return { application: 'restart-required', restartReason: 'host-module' }
    }
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    await manager.check()

    const updated = await manager.update('session-control')
    assert.equal(updated.results[0].ok, true)
    let input = updated.state.items.find(item => item.id === 'session-control')
    assert.equal(input.pendingRestart, true)
    assert.equal(input.restartReason, 'host-module')

    const installed = await manager.install('work-pets')
    assert.equal(installed.results[0].ok, true)
    let pets = installed.state.items.find(item => item.id === 'work-pets')
    assert.equal(pets.pendingRestart, true)
    assert.equal(pets.restartReason, 'host-module')

    await manager.check()
    const state = await manager.getState()
    input = state.items.find(item => item.id === 'session-control')
    pets = state.items.find(item => item.id === 'work-pets')
    assert.equal(input.pendingRestart, true, 'a release check must not clear an update restart')
    assert.equal(input.restartReason, 'host-module')
    assert.equal(pets.pendingRestart, true, 'a release check must not clear an install restart')
    assert.equal(pets.restartReason, 'host-module')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a toggling restart requirement survives a later update check', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const original = pm.setBundleEnabled.bind(pm)
    pm.setBundleEnabled = async (name, enabled) => {
      await original(name, enabled)
      return { application: 'restart-required', restartReason: 'no-hmr' }
    }
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    const out = await manager.toggle('work-pets', false)
    assert.equal(out.ok, true)
    const toggled = out.state.items.find(item => item.id === 'work-pets')
    assert.equal(toggled.enabled, false)
    assert.equal(toggled.pendingRestart, true)
    assert.equal(toggled.restartReason, 'no-hmr')
    await manager.check()
    const after = (await manager.getState()).items.find(item => item.id === 'work-pets')
    assert.equal(after.pendingRestart, true, 'a release check must not clear a pending toggle restart')
    assert.equal(after.restartReason, 'no-hmr')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('offline check reports error without throwing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch({ fail: true }).impl, repository: 'X/test' })
    const state = await manager.check()
    assert.match(state.error, /offline/)
    assert.equal(state.checking, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('updating a disabled plugin keeps it disabled', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles.find(bundle => bundle.name === 'dsh-session-control').enabled = false
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    await manager.check()
    const before = (await manager.getState()).items.find(item => item.id === 'session-control')
    assert.equal(before.enabled, false)
    assert.equal((await manager.getState()).items.find(item => item.id === 'work-pets').rightbarTabKind, 'work-pets-office')
    const out = await manager.updateAll()
    assert.equal(out.results.every(result => result.ok), true)
    assert.equal(pm.installs.find(call => call.options.expected.name === 'dsh-session-control').options.enabled, false)
    assert.equal(out.state.items.find(item => item.id === 'session-control').enabled, false)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('an uninstalled managed plugin is downloaded and can be installed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles = pm.bundles.filter(bundle => bundle.name !== 'dsh-work-pets')
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    const checked = await manager.check()
    const item = checked.items.find(entry => entry.id === 'work-pets')
    assert.equal(item.installed, false)
    assert.equal(item.downloaded, true)
    assert.equal(item.status, 'ready-to-install')
    assert.equal(item.canInstall, true)
    assert.equal(existing(join(dir, 'downloads', 'work-pets', '0.1.0.tgz')), true)
    const out = await manager.install('work-pets')
    assert.equal(out.results[0].ok, true)
    assert.equal(pm.installs.length, 1)
    assert.deepEqual(pm.installs[0].options.expected, { name: 'dsh-work-pets', version: '0.1.0' })
    assert.equal(pm.installs[0].options.enabled, true)
    const installed = out.state.items.find(entry => entry.id === 'work-pets')
    assert.equal(installed.installed, true)
    assert.equal(installed.enabled, true)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a corrupt cached asset is removed and never installed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test', timeoutMs: 1000 })
    await manager.check()
    const dest = join(dir, 'downloads', 'session-control', '0.2.0.tgz')
    const original = await readFile(dest)
    const corrupt = Buffer.from(original)
    corrupt[0] ^= 0xff
    await writeFile(dest, corrupt)
    assert.equal(corrupt.length, original.length, 'the tampered cache keeps the expected byte size')

    const item = (await manager.getState()).items.find(entry => entry.id === 'session-control')
    assert.equal(item.downloaded, false)
    assert.equal(item.canUpdate, false)
    assert.match(item.error, /缓存校验失败/)
    assert.equal(existing(dest), false, 'the corrupt cache is removed')

    manager.fetchImpl = async () => { throw new Error('offline-after-corrupt') }
    const out = await manager.update('session-control')
    assert.equal(out.results[0].ok, false)
    assert.equal(pm.installs.length, 0, 'an invalid cache must never reach installBundle')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a downloaded asset with a mismatched SHA-256 digest is removed before install', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const releases = releaseList()
    releases.find(entry => entry.tag_name === 'session-control-v0.2.0').assets[0].digest = 'sha256:' + '0'.repeat(64)
    const fetchImpl = async (url) => url.includes('/releases?')
      ? new Response(JSON.stringify(releases), { status: 200 })
      : new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl, repository: 'X/test', timeoutMs: 1000 })
    const checked = await manager.check()
    const input = checked.items.find(entry => entry.id === 'session-control')
    assert.equal(input.downloaded, false)
    assert.equal(input.canUpdate, false)
    assert.equal(input.status, 'download-error')
    assert.match(input.error, /SHA-256 校验失败/)
    const dest = join(dir, 'downloads', 'session-control', '0.2.0.tgz')
    assert.equal(existing(dest), false)
    assert.equal(existing(dest + '.part'), false)

    const out = await manager.update('session-control')
    assert.equal(out.results[0].ok, false)
    assert.equal(pm.installs.length, 0, 'a failed digest check must never reach installBundle')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('a downloaded asset with a mismatched byte size is removed before install', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const releases = releaseList()
    releases.find(entry => entry.tag_name === 'session-control-v0.2.0').assets[0].size += 1
    const fetchImpl = async (url) => url.includes('/releases?')
      ? new Response(JSON.stringify(releases), { status: 200 })
      : new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl, repository: 'X/test', timeoutMs: 1000 })
    const checked = await manager.check()
    const input = checked.items.find(entry => entry.id === 'session-control')
    assert.equal(input.downloaded, false)
    assert.equal(input.canUpdate, false)
    assert.equal(input.status, 'download-error')
    assert.match(input.error, /大小校验失败/)
    const dest = join(dir, 'downloads', 'session-control', '0.2.0.tgz')
    assert.equal(existing(dest), false)
    assert.equal(existing(dest + '.part'), false)

    const out = await manager.update('session-control')
    assert.equal(out.results[0].ok, false)
    assert.equal(pm.installs.length, 0, 'a failed size check must never reach installBundle')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('assets without size or sha256 digest are rejected without fallback', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const releases = releaseList()
    delete releases.find(entry => entry.tag_name === 'session-control-v0.2.0').assets[0].digest
    releases.find(entry => entry.tag_name === 'rd-v2.1.0').assets[0].size = 0
    const calls = []
    const fetchImpl = async (url) => {
      calls.push(url)
      return url.includes('/releases?')
        ? new Response(JSON.stringify(releases), { status: 200 })
        : new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
    }
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl, repository: 'X/test', timeoutMs: 1000 })
    const checked = await manager.check()
    const input = checked.items.find(entry => entry.id === 'session-control')
    const rd = checked.items.find(entry => entry.id === 'rd')
    assert.match(input.error, /size 或 sha256 digest/)
    assert.match(rd.error, /size 或 sha256 digest/)
    assert.equal(input.downloaded, false)
    assert.equal(rd.downloaded, false)
    assert.equal(input.canUpdate, false)
    assert.equal(calls.includes('https://example.test/session-0.2.0.tgz'), false)
    assert.equal(calls.includes('https://example.test/rd.tgz'), false)

    const out = await manager.update('session-control')
    assert.equal(out.results[0].ok, false)
    assert.equal(pm.installs.length, 0, 'legacy assets without digest metadata are not installed')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('engine member assets require exact package-version names and verified hashes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const version = '0.3.0-alpha.3'
    const tag = `engines-v${version}`
    const brokenMembers = engineAssets(version)
    brokenMembers[brokenMembers.length - 1] = {
      ...brokenMembers[brokenMembers.length - 1],
      name: `dsh-harness-engine-pi-0.3.0-alpha.2.tgz`,
    }
    let releases = [
      ...releaseList().filter(entry => !entry.tag_name.startsWith('engines-v')),
      releaseWithAssets(tag, brokenMembers),
    ]
    const fetchImpl = async (url) => url.includes('/releases?')
      ? new Response(JSON.stringify(releases), { status: 200 })
      : new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl, repository: 'X/test', timeoutMs: 1000 })

    let checked = await manager.check()
    let engines = checked.items.find(entry => entry.id === 'engines')
    assert.equal(engines.error, `Release ${tag} 缺少依赖资产 dsh-harness-engine-pi-${version}.tgz`)
    assert.equal(engines.downloaded, false)
    assert.equal(engines.canUpdate, false)
    assert.equal(existing(join(dir, 'downloads', 'engines', version)), false)

    releases = [
      ...releaseList().filter(entry => !entry.tag_name.startsWith('engines-v')),
      releaseWithAssets(tag, engineAssets(version)),
    ]
    checked = await manager.check()
    engines = checked.items.find(entry => entry.id === 'engines')
    assert.equal(engines.error, null)
    assert.equal(engines.latestVersion, version)
    assert.equal(engines.status, 'ready')
    assert.equal(engines.downloaded, true)
    assert.equal(manager.runtime.get('engines').extraAssets.length, 5)
    for (const extra of manager.runtime.get('engines').extraAssets) {
      assert.match(extra.sha256, /^[0-9a-f]{64}$/)
      assert.equal(Number.isSafeInteger(extra.size) && extra.size > 0, true)
    }
    const versionDir = join(dir, 'downloads', 'engines', version)
    for (const item of engineAssets(version)) assert.equal(existing(join(versionDir, item.name)), true)

    const victim = join(versionDir, `dsh-harness-engine-pi-${version}.tgz`)
    const original = await readFile(victim)
    const corrupt = Buffer.from(original)
    corrupt[0] ^= 0xff
    await writeFile(victim, corrupt)
    const after = (await manager.getState()).items.find(entry => entry.id === 'engines')
    assert.equal(after.downloaded, false)
    assert.equal(after.canUpdate, false)
    assert.match(after.error, /缓存校验失败/)
    for (const item of engineAssets(version)) assert.equal(existing(join(versionDir, item.name)), false)

    manager.fetchImpl = async () => { throw new Error('offline-after-member-corrupt') }
    const out = await manager.update('engines')
    assert.equal(out.results[0].ok, false)
    assert.equal(pm.installs.length, 0, 'a bad engine member must never reach installBundle')
  } finally { await rm(dir, { recursive: true, force: true }) }
})


test('default check reads releases from all seven managed plugin repositories', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    const fetch = fakeFetch()
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fetch.impl, timeoutMs: 1000 })
    const checked = await manager.check()
    assert.equal(checked.error, null)
    const releaseUrls = fetch.calls.filter(url => url.includes('/releases?'))
    const expected = new Set(MANAGED_PLUGINS.map(item => `https://api.github.com/repos/${item.repository}/releases?per_page=100&page=1`))
    assert.deepEqual(new Set(releaseUrls), expected)
    assert.equal(expected.size, 7)
    assert.equal(MANAGED_PLUGINS.every(item => item.repository.startsWith('XiaoleC05/dsh-') && item.repository !== 'XiaoleC05/dsh-workbench'), true)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('the workbench catalog follows the seven-module architecture', () => {
  assert.deepEqual(MANAGED_PLUGINS.map(item => item.id), [
    'session-control', 'rd', 'github-workflow', 'skills', 'game-sim', 'work-pets', 'engines',
  ])
  assert.equal(MANAGED_PLUGINS.some(item => item.id === 'assist'), false)
  assert.equal(MANAGED_PLUGINS.some(item => item.id === 'personalization'), false, 'retired personalization plugin is not managed')
  assert.equal(MANAGED_PLUGINS.some(item => item.bundleName === 'dsh-personalization'), false)
  assert.equal(MANAGED_PLUGINS.some(item => item.repository === 'XiaoleC05/dsh-personalization'), false)
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'github-workflow').panelId, null)
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'github-workflow').action, 'conversation')
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'skills').bundleName, '@local/dsh-skills-console')
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'skills').panelId, 'skills-console')
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'work-pets').title, '动物办公室')
  assert.equal(MANAGED_PLUGINS.some(item => item.id === 'input-studio'), false, 'retired quick-prompt plugin is not managed')
})

test('a locally imported plugin is persisted, listed, and available in the import form', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-import-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles.push({
      name: 'dsh-demo', installed: true, enabled: true, version: '0.2.0', source: 'link:D:/demo', availability: 'profile',
      rows: [{ rowId: 'demo-row', moduleName: 'dsh-demo' }],
      meta: { title: { zh: '演示插件', en: 'Demo plugin' }, description: { zh: '演示说明', en: 'Demo description' } },
    })
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, timeoutMs: 1000 })
    assert.equal(pluginIdFromBundle('@local/dsh-skills-console'), 'skills-console')
    assert.equal(pluginIdFromBundle('dsh-work-pets'), 'work-pets')
    const before = await manager.getState()
    const candidate = before.importable.find(entry => entry.bundleName === 'dsh-demo')
    assert.ok(candidate, 'an installed unmanaged bundle is offered for import')
    assert.equal(candidate.title, '演示插件')
    assert.equal(candidate.suggestedId, 'demo')
    assert.equal(candidate.suggestedAssetPrefix, 'dsh-demo-')
    const out = await manager.importPlugin({
      bundleName: 'dsh-demo', repository: 'XiaoleC05/dsh-demo', title: '演示插件', description: '演示说明',
      panelId: 'demo-panel', tagPrefix: 'demo-v', assetPrefix: 'dsh-demo-',
    })
    const item = out.state.items.find(entry => entry.id === 'demo')
    assert.equal(item.imported, true)
    assert.equal(item.installed, true)
    assert.equal(item.panelId, 'demo-panel')
    assert.equal(out.state.importable.some(entry => entry.bundleName === 'dsh-demo'), false)
    const stored = JSON.parse(await readFile(join(dir, 'plugins.json'), 'utf8'))
    assert.equal(stored.version, 1)
    assert.equal(stored.plugins.length, 1)
    assert.equal(stored.plugins[0].id, 'demo')
    assert.equal(stored.plugins[0].imported, undefined)
    const restarted = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, timeoutMs: 1000 })
    const reloaded = await restarted.getState()
    assert.equal(reloaded.items.find(entry => entry.id === 'demo').imported, true)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('import validates the catalog fields and rejects duplicates', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-import-invalid-'))
  try {
    const manager = new WorkbenchManager({ pluginManager: new FakePluginManager(), storageDir: dir, fetchImpl: fakeFetch().impl, timeoutMs: 1000 })
    await assert.rejects(() => manager.importPlugin({ bundleName: 'dsh-new', repository: 'not-a-repository', title: 'New' }), /owner\/repo/)
    await assert.rejects(() => manager.importPlugin({ bundleName: 'dsh-new', repository: 'XiaoleC05/dsh-new', title: '' }), /显示名称/)
    const input = { id: 'new-plugin', bundleName: 'dsh-new', repository: 'XiaoleC05/dsh-new', title: 'New', tagPrefix: 'new-v', assetPrefix: 'dsh-new-' }
    await manager.importPlugin(input)
    await assert.rejects(() => manager.importPlugin(input), /已在受管目录|已存在/)
    const rejected = await manager.getState()
    assert.equal(rejected.items.filter(entry => entry.id === 'new-plugin').length, 1)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('private repository checks authenticate GitHub API and release asset downloads without exposing the token', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-auth-private-'))
  try {
    let assetId = 0
    const list = releaseList().map(rel => ({
      ...rel,
      assets: rel.assets.map(item => asset(item.name, `https://api.github.com/repos/X/private/releases/assets/${++assetId}`, {
        browser_download_url: `https://github.com/X/private/releases/download/${rel.tag_name}/${item.name}`,
        url: `https://api.github.com/repos/X/private/releases/assets/${assetId}`,
      })),
    }))
    const calls = []
    const fetchImpl = async (url, init = {}) => {
      const authorization = init.headers?.authorization ?? init.headers?.Authorization ?? null
      calls.push({ url: String(url), authorization, accept: init.headers?.accept ?? null })
      if (String(url).includes('/releases?')) return new Response(JSON.stringify(list), { status: 200 })
      if (String(url).startsWith('https://api.github.com/repos/X/private/releases/assets/')) {
        return new Response(Buffer.from('fake-tgz-' + url), { status: 200 })
      }
      return new Response('unexpected', { status: 404 })
    }
    const manager = new WorkbenchManager({
      pluginManager: new FakePluginManager(), storageDir: dir, fetchImpl, repository: 'X/private', timeoutMs: 1000,
      githubTokenProvider: async () => 'fixture-token',
    })
    const state = await manager.check()
    assert.equal(state.error, null)
    const apiCalls = calls.filter(call => call.url.startsWith('https://api.github.com/repos/X/private/releases?'))
    assert.ok(apiCalls.length > 0)
    assert.ok(apiCalls.every(call => call.authorization === 'Bearer fixture-token'))
    const downloadCalls = calls.filter(call => call.url.startsWith('https://api.github.com/repos/X/private/releases/assets/'))
    assert.ok(downloadCalls.length > 0, 'outdated assets are downloaded')
    assert.ok(downloadCalls.every(call => call.authorization === 'Bearer fixture-token'))
    assert.ok(downloadCalls.every(call => call.accept === 'application/octet-stream'))
    assert.equal(calls.some(call => call.url.includes('example.test')), false)
    const sessionControl = state.items.find(item => item.id === 'session-control')
    assert.equal(sessionControl.downloaded, true)
    assert.equal(sessionControl.needsUpdate, true)
    assert.equal(JSON.stringify(state).includes('fixture-token'), false, 'the token never reaches state')
  } finally { await rm(dir, { recursive: true, force: true }) }
})
