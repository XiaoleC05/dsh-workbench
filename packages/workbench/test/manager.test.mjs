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
      { name: 'dsh-assist-suite', installed: true, enabled: true, version: '0.6.0', source: 'link:x' },
      { name: 'dsh-rd-suite', installed: true, enabled: true, version: '2.0.3', source: 'link:x' },
      { name: '@local/dsh-game-sim', installed: true, enabled: true, version: '0.10.0', source: 'https://github.com/x' },
      { name: 'dsh-work-pets', installed: true, enabled: true, version: '0.1.0', source: 'link:x' },
      { name: 'dsh-harness-bundle', installed: true, enabled: true, version: '0.3.0-alpha.2', source: 'file:x' },
    ]
    this.installs = []
    this.toggles = []
  }
  async listBundles({ names }) {
    return this.bundles.filter(bundle => !names || names.includes(bundle.name)).map(bundle => ({ ...bundle }))
  }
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
    release('assist-v0.7.0', 'dsh-assist-suite-0.7.0.tgz', 'https://example.test/assist.tgz'),
    release('rd-v2.1.0', 'dsh-rd-suite-2.1.0.tgz', 'https://example.test/rd.tgz'),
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
    const assist = checked.items.find(item => item.id === 'assist')
    assert.equal(assist.needsUpdate, true)
    assert.equal(assist.downloaded, true)
    assert.equal(assist.status, 'ready')
    assert.equal(existing(join(dir, 'downloads', 'assist', '0.7.0.tgz')), true)
    const out = await manager.update('assist')
    assert.equal(out.results[0].ok, true)
    assert.equal(pm.installs.length, 1)
    assert.equal(pm.installs[0].options.expected.version, '0.7.0')
    assert.equal(out.state.items.find(item => item.id === 'assist').version, '0.7.0')
    assert.equal(out.state.items.find(item => item.id === 'assist').needsUpdate, false)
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
    pm.bundles.find(bundle => bundle.name === 'dsh-assist-suite').enabled = false
    const manager = new WorkbenchManager({ pluginManager: pm, storageDir: dir, fetchImpl: fakeFetch().impl, repository: 'X/test' })
    await manager.check()
    const before = (await manager.getState()).items.find(item => item.id === 'assist')
    assert.equal(before.enabled, false)
    assert.equal((await manager.getState()).items.find(item => item.id === 'work-pets').rightbarTabKind, 'work-pets-office')
    const out = await manager.updateAll()
    assert.equal(out.results.every(result => result.ok), true)
    assert.equal(pm.installs.find(call => call.options.expected.name === 'dsh-assist-suite').options.enabled, false)
    assert.equal(out.state.items.find(item => item.id === 'assist').enabled, false)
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
