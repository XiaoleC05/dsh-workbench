import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { TARGET_RC2, TARGET_RC3, applyRestartBridge, inspectInstallation, patchMain, patchPreload, restoreDesktop, sha256 } from '../scripts/patch-desktop-restart.mjs'

const ASAR_BLOCK_SIZE = 4 * 1024 * 1024

const FIXTURE_MAIN = [
  'const DESKTOP_IPC = {',
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
  '};',
  'var DesktopQuitConfirmation = class {',
  '\tconstructor(options) { this.options = options; }',
  '\tconfirm() {',
  '\t\tif (this.disposed) return Promise.resolve(false);',
  '\t\tif (this.pending !== void 0) {',
  '\t\t\tthis.options.focus();',
  '\t\t\treturn this.pending;',
  '\t\t}',
  '\t\tconst pending = this.decide().finally(() => {',
  '\t\t\tif (this.pending === pending) this.pending = void 0;',
  '\t\t});',
  '\t\tthis.pending = pending;',
  '\t\treturn pending;',
  '\t}',
  '\tasync decide() {',
  '\t\tconst inspection = this.options.inspect();',
  '\t\tif (inspection === void 0) return true;',
  '\t\tconst prompt = resolveDesktopQuitPrompt(inspection);',
  '\t\tif (prompt === void 0) return true;',
  '\t\tconst { messages } = this.options.locale();',
  '\t\tconst windows = (this.options.platform ?? process.platform) === "win32";',
  '\t\tconst result = await this.options.show({',
  '\t\t\ttype: windows ? "none" : "warning",',
  '\t\t\t...windows && this.options.icon !== void 0 ? { icon: this.options.icon } : {},',
  '\t\t\ttitle: messages.aboutProduct,',
  '\t\t\tmessage: messages.quitTitle,',
  '\t\t\tdetail: messages[prompt],',
  '\t\t\tbuttons: [messages.quit, messages.cancel],',
  '\t\t\tcancelId: 1',
  '\t\t});',
  '\t\treturn result.response === 0;',
  '\t}',
  '};',
  'function start() {',
  '\tconst quitConfirmation = new DesktopQuitConfirmation({',
  '\t\t...process.platform === "win32" ? { icon: nativeImage.createFromPath(trayIconPath) } : {}',
  '\t});',
  '\tif (process.platform === "win32") {',
  '\t\tinstallWindowsMenu();',
  '\t}',
  '}',
].join('\n')

const FIXTURE_PRELOAD = [
  'let electron = require("electron");',
  'const DESKTOP_IPC = {',
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
  '};',
  'function createProductApi() {',
  '\treturn {',
  '\t\ttextures: createSharedTextureClientExport(electron.ipcRenderer),',
  '\t\tupdates: {',
  '\t\t\topen: () => electron.ipcRenderer.invoke(DESKTOP_IPC.updatesOpen)',
  '\t\t}',
  '\t};',
  '}',
  'electron.contextBridge.exposeInMainWorld("dshDesktop", createProductApi());',
].join('\n')

const directories = []
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }) })

function makeIntegrity(data) {
  const blocks = []
  if (data.length === 0) blocks.push(sha256(data))
  else for (let offset = 0; offset < data.length; offset += ASAR_BLOCK_SIZE) blocks.push(sha256(data.subarray(offset, offset + ASAR_BLOCK_SIZE)))
  return { algorithm: 'SHA256', hash: sha256(data), blockSize: ASAR_BLOCK_SIZE, blocks }
}

function writeAsar(file, files) {
  const root = { files: {} }
  const packed = []
  for (const [relative, input] of Object.entries(files)) {
    const value = Buffer.isBuffer(input) || typeof input === 'string' ? { data: input } : input
    const data = Buffer.isBuffer(value.data) ? value.data : Buffer.from(value.data, 'utf8')
    const parts = relative.split('/')
    let node = root
    for (let index = 0; index < parts.length - 1; index++) {
      node.files[parts[index]] ??= { files: {} }
      node = node.files[parts[index]]
    }
    if (node.files[parts.at(-1)] !== undefined) throw new Error(`duplicate fixture file: ${relative}`)
    if (value.unpacked) {
      node.files[parts.at(-1)] = { size: data.length, unpacked: true }
    } else {
      const leaf = { size: data.length, offset: '0', integrity: makeIntegrity(data) }
      node.files[parts.at(-1)] = leaf
      packed.push({ leaf, data })
    }
  }
  let cursor = 0
  for (const item of packed) {
    item.leaf.offset = String(cursor)
    cursor += item.data.length
  }
  const json = Buffer.from(JSON.stringify(root), 'utf8')
  const padding = (4 - (json.length % 4)) % 4
  const headerSize = 8 + json.length + padding
  const prefix = Buffer.alloc(16)
  prefix.writeUInt32LE(4, 0)
  prefix.writeUInt32LE(headerSize, 4)
  prefix.writeUInt32LE(headerSize - 4, 8)
  prefix.writeUInt32LE(json.length, 12)
  writeFileSync(file, Buffer.concat([prefix, json, Buffer.alloc(padding), ...packed.map(item => item.data)]))
}

function readAsar(file) {
  const bytes = readFileSync(file)
  const headerSize = bytes.readUInt32LE(4)
  const jsonSize = bytes.readUInt32LE(12)
  const header = JSON.parse(bytes.subarray(16, 16 + jsonSize).toString('utf8'))
  const base = 8 + headerSize
  const entries = new Map()
  const walk = (node, prefix = '') => {
    for (const [name, child] of Object.entries(node.files)) {
      const relative = prefix === '' ? name : `${prefix}/${name}`
      if (child.files !== undefined) walk(child, relative)
      else entries.set(relative, child)
    }
  }
  walk(header)
  const dataOf = relative => {
    const entry = entries.get(relative)
    if (entry === undefined || entry.files !== undefined || entry.unpacked === true) throw new Error(`not packed: ${relative}`)
    return bytes.subarray(base + Number(entry.offset), base + Number(entry.offset) + Number(entry.size))
  }
  return { bytes, header, base, entries, dataOf }
}

function verifyIntegrity(file) {
  const archive = readAsar(file)
  const packed = [...archive.entries.entries()]
    .filter(([, entry]) => entry.files === undefined && entry.unpacked !== true)
    .map(([relative, entry]) => ({ relative, offset: Number(entry.offset), size: Number(entry.size), entry }))
    .sort((left, right) => left.offset - right.offset)
  let cursor = 0
  for (const item of packed) {
    assert.equal(item.offset, cursor, `contiguous ASAR offset at ${item.relative}`)
    assert.equal(item.size, item.entry.size)
    cursor += item.size
    if (item.entry.integrity === undefined) continue
    const data = archive.dataOf(item.relative)
    const blocks = []
    if (data.length === 0) blocks.push(sha256(data))
    else for (let offset = 0; offset < data.length; offset += item.entry.integrity.blockSize) {
      blocks.push(sha256(data.subarray(offset, offset + item.entry.integrity.blockSize)))
    }
    assert.equal(sha256(data), item.entry.integrity.hash, `whole-file integrity at ${item.relative}`)
    assert.deepEqual(blocks, item.entry.integrity.blocks, `block integrity at ${item.relative}`)
  }
  assert.equal(cursor, archive.bytes.length - archive.base, 'ASAR content length')
  return archive
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-restart-asar-'))
  directories.push(root)
  const resources = join(root, 'resources')
  mkdirSync(resources)
  const archive = join(resources, 'app.asar')
  const pkg = { name: '@deepseek-ai/dsh-desktop', version: '0.3.0-rc.3', dshBuildCommit: 'fixture-build' }
  const files = {
    'package.json': `${JSON.stringify(pkg, null, 2)}\n`,
    'lib/main.js': FIXTURE_MAIN,
    'lib/preload-app.cjs': FIXTURE_PRELOAD,
    'lib/other.txt': 'untouched',
    'assets/large.bin': Buffer.alloc(ASAR_BLOCK_SIZE + 137, 7),
    'native/addon.node': { data: 'unpacked-binary', unpacked: true },
  }
  writeAsar(archive, files)
  const target = {
    packageName: pkg.name,
    version: pkg.version,
    build: 'fixture-build',
    format: 'asar',
    files: {
      'lib/main.js': { original: sha256(FIXTURE_MAIN), patched: sha256(patchMain(FIXTURE_MAIN)) },
      'lib/preload-app.cjs': { original: sha256(FIXTURE_PRELOAD), patched: sha256(patchPreload(FIXTURE_PRELOAD)) },
    },
  }
  return { root, resources, archive, pkg, files, target }
}

test('the rc.3 ASAR target is pinned to the installed 0.3.0-rc.3 build', () => {
  assert.equal(TARGET_RC3.packageName, '@deepseek-ai/dsh-desktop')
  assert.equal(TARGET_RC3.version, '0.3.0-rc.3')
  assert.equal(TARGET_RC3.build, '4dc8703c334f03becd46d65654a70ca4303424be')
  assert.equal(TARGET_RC3.format, 'asar')
  assert.equal(TARGET_RC2.format, 'directory')
  assert.equal(TARGET_RC3.files['lib/preload-app.cjs'].original, TARGET_RC2.files['lib/preload-app.cjs'].original)
  for (const file of Object.values(TARGET_RC3.files)) {
    assert.match(file.original, /^[a-f0-9]{64}$/u)
    assert.match(file.patched, /^[a-f0-9]{64}$/u)
    assert.notEqual(file.original, file.patched)
  }
})

test('ASAR apply patches only the two bridge entries and preserves archive integrity', () => {
  const { resources, archive, target } = fixture()
  const before = verifyIntegrity(archive)
  const beforeHashes = new Map([...before.entries.keys()].map(relative => {
    const entry = before.entries.get(relative)
    return [relative, entry.unpacked === true ? `unpacked:${entry.size}` : sha256(before.dataOf(relative))]
  }))
  const loaded = inspectInstallation(resources, target)
  assert.equal(loaded.format, 'asar')
  assert.equal(loaded.state, 'original')
  assert.equal(loaded.app, archive)
  assert.equal(loaded.backup, 'missing')
  const first = applyRestartBridge(resources, target)
  assert.equal(first.changed, true)
  assert.equal(first.info.state, 'patched')
  assert.equal(first.info.backup, 'verified')
  const after = verifyIntegrity(archive)
  assert.deepEqual([...after.entries.keys()], [...before.entries.keys()])
  assert.equal(after.dataOf('lib/main.js').toString('utf8'), patchMain(FIXTURE_MAIN))
  assert.equal(after.dataOf('lib/preload-app.cjs').toString('utf8'), patchPreload(FIXTURE_PRELOAD))
  for (const [relative, hash] of beforeHashes) {
    if (relative === 'lib/main.js' || relative === 'lib/preload-app.cjs') continue
    const entry = after.entries.get(relative)
    assert.equal(entry.unpacked === true ? `unpacked:${entry.size}` : sha256(after.dataOf(relative)), hash, relative)
  }
  const backup = join(resources, 'app.asar.assist-suite-restart-backup')
  assert.equal(readFileSync(join(backup, 'main.js.original'), 'utf8'), FIXTURE_MAIN)
  assert.equal(readFileSync(join(backup, 'preload-app.cjs.original'), 'utf8'), FIXTURE_PRELOAD)
  const second = applyRestartBridge(archive, target)
  assert.equal(second.changed, false)
  assert.equal(second.info.state, 'patched')
})

test('ASAR restore returns a byte-identical original archive and can be applied again', () => {
  const { resources, archive, target } = fixture()
  const originalHash = sha256(readFileSync(archive))
  applyRestartBridge(resources, target)
  assert.notEqual(sha256(readFileSync(archive)), originalHash)
  const restored = restoreDesktop(resources, target)
  assert.equal(restored.changed, true)
  assert.equal(restored.info.state, 'original')
  assert.equal(restored.info.backup, 'verified')
  assert.equal(sha256(readFileSync(archive)), originalHash)
  assert.equal(restoreDesktop(archive, target).changed, false)
  assert.equal(applyRestartBridge(resources, target).info.state, 'patched')
})

test('ASAR apply refuses unknown fingerprints and leaves the archive untouched', () => {
  const { resources, archive, files, target } = fixture()
  writeAsar(archive, { ...files, 'lib/main.js': `${FIXTURE_MAIN}\n// local change` })
  const altered = sha256(readFileSync(archive))
  assert.equal(inspectInstallation(resources, target).state, 'unknown')
  assert.throws(() => applyRestartBridge(resources, target), /指纹不匹配/)
  assert.equal(sha256(readFileSync(archive)), altered)
  assert.equal(existsSync(join(resources, 'app.asar.assist-suite-restart-backup')), false)
})

test('ASAR apply completes a half-applied archive only with a verified backup', () => {
  const { resources, archive, pkg, files, target } = fixture()
  applyRestartBridge(resources, target)
  writeAsar(archive, {
    ...files,
    'package.json': `${JSON.stringify(pkg, null, 2)}\n`,
    'lib/main.js': patchMain(FIXTURE_MAIN),
    'lib/preload-app.cjs': FIXTURE_PRELOAD,
  })
  const partial = inspectInstallation(resources, target)
  assert.equal(partial.state, 'mixed')
  assert.equal(partial.backup, 'verified')
  const completed = applyRestartBridge(resources, target)
  assert.equal(completed.changed, true)
  assert.equal(completed.info.state, 'patched')
  assert.equal(verifyIntegrity(archive).dataOf('lib/preload-app.cjs').toString('utf8'), patchPreload(FIXTURE_PRELOAD))
})

test('ASAR restore refuses a corrupted backup and leaves the patched archive intact', () => {
  const { resources, archive, target } = fixture()
  applyRestartBridge(resources, target)
  const patched = sha256(readFileSync(archive))
  writeFileSync(join(resources, 'app.asar.assist-suite-restart-backup', 'preload-app.cjs.original'), 'corrupted')
  assert.throws(() => restoreDesktop(resources, target), /没有可验证的原件备份/)
  assert.equal(sha256(readFileSync(archive)), patched)
})

test('a stale backup for another build is replaced when the archive is original', () => {
  const { resources, archive, target } = fixture()
  const backup = join(resources, 'app.asar.assist-suite-restart-backup')
  mkdirSync(backup)
  writeFileSync(join(backup, 'manifest.json'), `${JSON.stringify({ schema: 1, version: '0.3.0-rc.2', build: 'old-build' })}\n`)
  writeFileSync(join(backup, 'main.js.original'), 'stale')
  writeFileSync(join(backup, 'preload-app.cjs.original'), 'stale')
  assert.equal(inspectInstallation(resources, target).backup, 'stale')
  const applied = applyRestartBridge(resources, target)
  assert.equal(applied.info.state, 'patched')
  assert.equal(applied.info.backup, 'verified')
  assert.equal(verifyIntegrity(archive).dataOf('lib/main.js').toString('utf8'), patchMain(FIXTURE_MAIN))
})

test('auto-detection reports an unknown desktop build as unsupported', () => {
  const { resources, archive } = fixture()
  const info = inspectInstallation(resources)
  assert.equal(info.format, 'asar')
  assert.equal(info.state, 'unsupported')
  assert.equal(info.supported, false)
  assert.equal(info.version, '0.3.0-rc.3')
  assert.equal(info.build, 'fixture-build')
  assert.deepEqual(info.files, [])
  const before = sha256(readFileSync(archive))
  assert.throws(() => applyRestartBridge(resources), /仅支持/)
  assert.equal(sha256(readFileSync(archive)), before)
})
