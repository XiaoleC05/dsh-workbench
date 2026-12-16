import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkbenchManager } from '../lib/manager.js'
import { MANAGED_PLUGINS } from '../lib/catalog.js'

const existing = (await import('node:fs')).existsSync

function release(tag, asset, url) {
  return { tag_name: tag, draft: false, assets: [{ name: asset, browser_download_url: url }] }
}

class FakePluginManager {
  constructor() {
    this.bundles = [
      { name: 'dsh-input-studio', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-personalization', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-session-control', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-rd-suite', installed: true, enabled: true, version: '2.0.3', source: 'link:x' },
      { name: 'dsh-github-workflow', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: '@local/dsh-game-sim', installed: true, enabled: true, version: '0.10.0', source: 'https://github.com/x' },
      { name: 'dsh-work-pets', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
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
    release('input-studio-v0.2.0', 'dsh-input-studio-0.2.0.tgz', 'https://example.test/input.tgz'),
    release('personalization-v0.1.0', 'dsh-personalization-0.1.0.tgz', 'https://example.test/personal.tgz'),
    release('session-control-v0.1.0', 'dsh-session-control-0.1.0.tgz', 'https://example.test/session.tgz'),
    release('rd-v2.1.0', 'dsh-rd-suite-2.1.0.tgz', 'https://example.test/rd.tgz'),
    release('github-workflow-v0.1.0', 'dsh-github-workflow-0.1.0.tgz', 'https://example.test/github.tgz'),
    release('game-sim-v0.10.0', 'local-dsh-game-sim-0.10.0.tgz', 'https://example.test/game.tgz'),
    release('work-pets-v0.1.0', 'dsh-work-pets-0.1.0.tgz', 'https://example.test/pets.tgz'),
    release('engines-v0.3.0-alpha.2', 'dsh-harness-bundle-0.3.0-alpha.2.tgz', 'https://example.test/engines.tgz'),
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
    const input = checked.items.find(item => item.id === 'input-studio')
    assert.equal(input.needsUpdate, true)
    assert.equal(input.downloaded, true)
    assert.equal(input.status, 'ready')
    assert.equal(checked.items.find(item => item.id === 'github-workflow').action, 'conversation')
    assert.equal(existing(join(dir, 'downloads', 'input-studio', '0.2.0.tgz')), true)
    const out = await manager.update('input-studio')
    assert.equal(out.results[0].ok, true)
    assert.equal(pm.installs.length, 1)
    assert.equal(pm.installs[0].options.expected.version, '0.2.0')
    assert.equal(out.state.items.find(item => item.id === 'input-studio').version, '0.2.0')
    assert.equal(out.state.items.find(item => item.id === 'input-studio').needsUpdate, false)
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
    let item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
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
    item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.health, 'error')
    assert.equal(item.error, 'row failed to start')
    assert.equal(item.rows[1].error, 'row failed to start')

    pm.bundles[0].error = { code: 'incompatible-version', diagnostic: 'host version rejected' }
    item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.error, 'host version rejected')
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('enabled rows without an active fiber are not reported healthy', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-test-'))
  try {
    const pm = new FakePluginManager()
    pm.bundles[0].rows = [{ rowId: 'row-a', moduleName: 'pkg/a', entryId: 'entry-a' }]
    pm.plugins = [{ entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'pending' }]
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    let item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.enabledRowCount, 1)
    assert.equal(item.activeRowCount, 0)
    assert.equal(item.rows[0].enabled, true)
    assert.equal(item.rows[0].active, false)
    assert.equal(item.partial, true)
    assert.equal(item.health, 'partial')

    pm.plugins[0] = { ...pm.plugins[0], fiberPhase: 'failed' }
    item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.health, 'partial', 'a failed fiber without a diagnostic is still not healthy')
    assert.equal(item.activeRowCount, 0)

    pm.plugins[0] = { ...pm.plugins[0], fiberPhase: 'failed', diagnostic: 'startup failed' }
    item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.health, 'error')
    assert.equal(item.error, 'startup failed')

    pm.plugins[0] = { entryId: 'entry-a', moduleName: 'pkg/a', enabled: true, fiberPhase: 'active' }
    item = (await manager.getState()).items.find(entry => entry.id === 'input-studio')
    assert.equal(item.activeRowCount, 1)
    assert.equal(item.partial, false)
    assert.equal(item.health, 'ok')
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
    const oldTgz = join(dir, 'downloads', 'input-studio', '0.2.0.tgz')
    assert.equal(existing(oldTgz), true)

    releases = [
      release('input-studio-v0.3.0', 'dsh-input-studio-0.3.0.tgz', 'https://example.test/input-0.3.0.tgz'),
      ...releaseList().filter(entry => !entry.tag_name.startsWith('input-studio-v')),
    ]
    failDownloads = true
    const after = await manager.check()
    const input = after.items.find(item => item.id === 'input-studio')
    assert.equal(input.latestVersion, '0.3.0')
    assert.equal(input.downloaded, false)
    assert.equal(input.canUpdate, false)
    assert.equal(input.status, 'download-error')
    assert.equal(input.error, 'offline-download')
    assert.equal(manager.runtime.get('input-studio').downloadedPath, null)
    assert.equal(existing(oldTgz), true, 'the old file remains on disk but is not reusable for the new version')

    manager.runtime.get('input-studio').downloadedPath = oldTgz
    const forged = (await manager.getState()).items.find(item => item.id === 'input-studio')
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

    const updated = await manager.update('input-studio')
    assert.equal(updated.results[0].ok, true)
    let input = updated.state.items.find(item => item.id === 'input-studio')
    assert.equal(input.pendingRestart, true)
    assert.equal(input.restartReason, 'host-module')

    const installed = await manager.install('work-pets')
    assert.equal(installed.results[0].ok, true)
    let pets = installed.state.items.find(item => item.id === 'work-pets')
    assert.equal(pets.pendingRestart, true)
    assert.equal(pets.restartReason, 'host-module')

    await manager.check()
    const state = await manager.getState()
    input = state.items.find(item => item.id === 'input-studio')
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
    pm.bundles.find(bundle => bundle.name === 'dsh-input-studio').enabled = false
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    await manager.check()
    const before = (await manager.getState()).items.find(item => item.id === 'input-studio')
    assert.equal(before.enabled, false)
    assert.equal((await manager.getState()).items.find(item => item.id === 'work-pets').rightbarTabKind, 'work-pets-office')
    const out = await manager.updateAll()
    assert.equal(out.results.every(result => result.ok), true)
    assert.equal(pm.installs.find(call => call.options.expected.name === 'dsh-input-studio').options.enabled, false)
    assert.equal(out.state.items.find(item => item.id === 'input-studio').enabled, false)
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

test('the workbench catalog follows the nine-package architecture', () => {
  assert.deepEqual(MANAGED_PLUGINS.map(item => item.id), [
    'input-studio', 'personalization', 'session-control', 'rd', 'github-workflow', 'game-sim', 'work-pets', 'engines',
  ])
  assert.equal(MANAGED_PLUGINS.some(item => item.id === 'assist'), false)
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'github-workflow').panelId, null)
  assert.equal(MANAGED_PLUGINS.find(item => item.id === 'github-workflow').action, 'conversation')
})
