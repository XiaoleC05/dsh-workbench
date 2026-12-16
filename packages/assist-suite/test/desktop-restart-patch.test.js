import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { applyRestartBridge, inspectInstallation, patchMain, patchPreload, restoreDesktop, sha256 } from '../scripts/patch-desktop-restart.mjs'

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
  '\t\tlocale: () => locale,',
  '\t\tinspect: () => backend.host?.inspectQuit(),',
  '\t\tshow: (options) => dialog.showMessageBox(options),',
  '\t\tfocus: () => {},',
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

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-restart-patch-'))
  directories.push(root)
  mkdirSync(join(root, 'lib'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@test/desktop', version: '1.2.3', dshBuildCommit: 'fixture-build' }))
  writeFileSync(join(root, 'lib/main.js'), FIXTURE_MAIN)
  writeFileSync(join(root, 'lib/preload-app.cjs'), FIXTURE_PRELOAD)
  const target = {
    packageName: '@test/desktop',
    version: '1.2.3',
    build: 'fixture-build',
    files: {
      'lib/main.js': { original: sha256(FIXTURE_MAIN), patched: sha256(patchMain(FIXTURE_MAIN)) },
      'lib/preload-app.cjs': { original: sha256(FIXTURE_PRELOAD), patched: sha256(patchPreload(FIXTURE_PRELOAD)) },
    },
  }
  return { root, target }
}

test('main patch adds only the narrow restart IPC and a purpose-aware confirmation', () => {
  const patched = patchMain(FIXTURE_MAIN)
  assert.ok(patched.includes('appRestart: "dsh-desktop:app-restart"'))
  assert.ok(patched.includes('ipcMain.handle(DESKTOP_IPC.appRestart, (event) => {\n\t\tassertProductSender(event);\n\t\treturn requestAppRestart();\n\t});'))
  assert.ok(patched.includes('const approved = await quitConfirmation.confirm("restart");'))
  assert.ok(patched.includes('message: restart ? `${messages.restartApplication} ${messages.aboutProduct}?` : messages.quitTitle,'))
  assert.ok(patched.includes('buttons: [restart ? messages.restartApplication : messages.quit, messages.cancel],'))
  assert.ok(patched.includes('app.relaunch();\n\t\t\tquitWithoutConfirmation();\n\t\t\treturn "restarting";'))
  assert.ok(patched.includes('} finally {\n\t\t\trestartPending = false;'))
  assert.doesNotThrow(() => new Function(patched))
  assert.equal((patched.match(/dsh-desktop:app-restart/gu) ?? []).length, 1)
})

test('preload patch exposes lifecycle.restart without exposing ipcRenderer', () => {
  const patched = patchPreload(FIXTURE_PRELOAD)
  assert.ok(patched.includes('appRestart: "dsh-desktop:app-restart"'))
  assert.ok(patched.includes('\t\tlifecycle: {\n\t\t\trestart: () => electron.ipcRenderer.invoke(DESKTOP_IPC.appRestart)\n\t\t},'))
  assert.ok(patched.includes('exposeInMainWorld("dshDesktop", createProductApi())'))
  assert.doesNotThrow(() => new Function(patched))
  assert.equal((patched.match(/dsh-desktop:app-restart/gu) ?? []).length, 1)
})

test('apply verifies fingerprints, keeps usable backups, and is idempotent', () => {
  const { root, target } = fixture()
  assert.equal(inspectInstallation(root, target).state, 'original')
  const first = applyRestartBridge(root, target)
  assert.equal(first.changed, true)
  assert.equal(first.info.state, 'patched')
  assert.equal(first.info.backup, 'verified')
  assert.equal(readFileSync(join(root, 'lib/main.js'), 'utf8'), patchMain(FIXTURE_MAIN))
  assert.equal(readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8'), patchPreload(FIXTURE_PRELOAD))
  assert.equal(readFileSync(join(root, 'lib/.assist-suite-restart-backup/main.js.original'), 'utf8'), FIXTURE_MAIN)
  assert.equal(readFileSync(join(root, 'lib/.assist-suite-restart-backup/preload-app.cjs.original'), 'utf8'), FIXTURE_PRELOAD)
  const second = applyRestartBridge(root, target)
  assert.equal(second.changed, false)
  assert.equal(second.info.state, 'patched')
})

test('restore returns byte-identical originals and can be applied again', () => {
  const { root, target } = fixture()
  applyRestartBridge(root, target)
  const restored = restoreDesktop(root, target)
  assert.equal(restored.changed, true)
  assert.equal(restored.info.state, 'original')
  assert.equal(restored.info.backup, 'verified')
  assert.equal(readFileSync(join(root, 'lib/main.js'), 'utf8'), FIXTURE_MAIN)
  assert.equal(readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8'), FIXTURE_PRELOAD)
  assert.equal(restoreDesktop(root, target).changed, false)
  assert.equal(applyRestartBridge(root, target).info.state, 'patched')
})

test('unknown fingerprints are refused before writing or backing up', () => {
  const { root, target } = fixture()
  const altered = `${FIXTURE_MAIN}\n// local change`
  writeFileSync(join(root, 'lib/main.js'), altered)
  assert.equal(inspectInstallation(root, target).state, 'unknown')
  assert.throws(() => applyRestartBridge(root, target), /指纹不匹配/)
  assert.equal(readFileSync(join(root, 'lib/main.js'), 'utf8'), altered)
  assert.equal(readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8'), FIXTURE_PRELOAD)
  assert.equal(inspectInstallation(root, target).backup, 'missing')
})

test('another desktop version is unsupported and left untouched', () => {
  const { root, target } = fixture()
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@test/desktop', version: '1.2.4', dshBuildCommit: 'fixture-build' }))
  assert.equal(inspectInstallation(root, target).state, 'unsupported')
  assert.throws(() => applyRestartBridge(root, target), /仅支持/)
  assert.equal(readFileSync(join(root, 'lib/main.js'), 'utf8'), FIXTURE_MAIN)
})

test('a verified backup allows completing a half-applied patch', () => {
  const { root, target } = fixture()
  applyRestartBridge(root, target)
  writeFileSync(join(root, 'lib/preload-app.cjs'), FIXTURE_PRELOAD)
  const partial = inspectInstallation(root, target)
  assert.equal(partial.state, 'mixed')
  assert.equal(partial.backup, 'verified')
  const completed = applyRestartBridge(root, target)
  assert.equal(completed.changed, true)
  assert.equal(completed.info.state, 'patched')
  assert.equal(readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8'), patchPreload(FIXTURE_PRELOAD))
})

test('restore refuses a corrupted backup and leaves patched files alone', () => {
  const { root, target } = fixture()
  applyRestartBridge(root, target)
  writeFileSync(join(root, 'lib/.assist-suite-restart-backup/preload-app.cjs.original'), 'corrupted')
  const patched = readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8')
  assert.throws(() => restoreDesktop(root, target), /没有可验证的原件备份/)
  assert.equal(readFileSync(join(root, 'lib/preload-app.cjs'), 'utf8'), patched)
})

test('the shipped patch target is pinned to the installed rc.2 build', async () => {
  const { TARGET } = await import('../scripts/patch-desktop-restart.mjs')
  assert.equal(TARGET.packageName, '@deepseek-ai/dsh-desktop')
  assert.equal(TARGET.version, '0.3.0-rc.2')
  assert.equal(TARGET.build, '7196f87a0274d73be3e5317f856286ca0487a298')
  for (const file of Object.values(TARGET.files)) {
    assert.match(file.original, /^[a-f0-9]{64}$/u)
    assert.match(file.patched, /^[a-f0-9]{64}$/u)
    assert.notEqual(file.original, file.patched)
  }
})
