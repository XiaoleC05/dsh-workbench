#!/usr/bin/env node
/**
 * Add the Settings restart bridge to an installed DSH Desktop 0.3.0-rc.2 or 0.3.0-rc.3.
 * The patch is tied to the installed build fingerprint and keeps original files for rollback.
 *
 *   node scripts/patch-desktop-restart.mjs status --app <resources>
 *   node scripts/patch-desktop-restart.mjs apply --app <resources>
 *   node scripts/patch-desktop-restart.mjs restore --app <resources>
 */
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export const TARGET_RC2 = {
  packageName: '@deepseek-ai/dsh-desktop',
  version: '0.3.0-rc.2',
  build: '7196f87a0274d73be3e5317f856286ca0487a298',
  format: 'directory',
  files: {
    'lib/main.js': {
      original: 'df827242dc592b1ce6f58a355b3cd578472569e8442a295731d302e4046fa469',
      patched: 'ecfb95d0086ef7d93ee6d2d03ed69eb19bd6789794d7d3c9a8946a686bec1aac',
    },
    'lib/preload-app.cjs': {
      original: '2e6c749ec60ff7109dcd344f673d29457d57fb83acfa4a7ded94bb68e775b358',
      patched: '5c2c5da02e9cb0138ae940471ca52b522a93c764eb6dc6419a53cc14ae43e83f',
    },
  },
}

export const TARGET_RC3 = {
  packageName: '@deepseek-ai/dsh-desktop',
  version: '0.3.0-rc.3',
  build: '4dc8703c334f03becd46d65654a70ca4303424be',
  format: 'asar',
  files: {
    'lib/main.js': {
      original: '16a8072b06d3ffe223ae938053626ab507816d9a341be6ffe4264e4f9178d782',
      patched: '5d7fca95eaf77d67998853dbd9fea3281849e5a9ce077f9f70d29b7bc61b26f3',
    },
    'lib/preload-app.cjs': {
      original: '2e6c749ec60ff7109dcd344f673d29457d57fb83acfa4a7ded94bb68e775b358',
      patched: '5c2c5da02e9cb0138ae940471ca52b522a93c764eb6dc6419a53cc14ae43e83f',
    },
  },
}

export const TARGET = TARGET_RC2
export const TARGETS = [TARGET_RC2, TARGET_RC3]

const BACKUP_DIR = 'lib/.assist-suite-restart-backup'
const BACKUP_MANIFEST = 'manifest.json'
const ASAR_BLOCK_SIZE = 4 * 1024 * 1024

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function replaceOnce(source, before, after) {
  const first = source.indexOf(before)
  if (first < 0) throw new Error(`anchor not found: ${before.split('\n')[0].trim()}`)
  if (source.indexOf(before, first + before.length) >= 0) throw new Error(`anchor is not unique: ${before.split('\n')[0].trim()}`)
  return source.slice(0, first) + after + source.slice(first + before.length)
}

const MAIN_IPC_BEFORE = [
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
].join('\n')
const MAIN_IPC_AFTER = [
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tappRestart: "dsh-desktop:app-restart",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
].join('\n')

const CONFIRM_BEFORE = [
  '\tconfirm() {',
  '\t\tif (this.disposed) return Promise.resolve(false);',
  '\t\tif (this.pending !== void 0) {',
  '\t\t\tthis.options.focus();',
  '\t\t\treturn this.pending;',
  '\t\t}',
  '\t\tconst pending = this.decide().finally(() => {',
].join('\n')
const CONFIRM_AFTER = [
  '\tconfirm(purpose = "quit") {',
  '\t\tif (this.disposed) return Promise.resolve(false);',
  '\t\tif (this.pending !== void 0) {',
  '\t\t\tthis.options.focus();',
  '\t\t\treturn this.pending;',
  '\t\t}',
  '\t\tconst pending = this.decide(purpose).finally(() => {',
].join('\n')

const MESSAGES_BEFORE = [
  '\tasync decide() {',
  '\t\tconst inspection = this.options.inspect();',
].join('\n')
const MESSAGES_AFTER = [
  '\tasync decide(purpose) {',
  '\t\tconst inspection = this.options.inspect();',
].join('\n')

const DIALOG_BEFORE = [
  '\t\tconst { messages } = this.options.locale();',
  '\t\tconst windows = (this.options.platform ?? process.platform) === "win32";',
  '\t\tconst result = await this.options.show({',
  '\t\t\ttype: windows ? "none" : "warning",',
  '\t\t\t...windows && this.options.icon !== void 0 ? { icon: this.options.icon } : {},',
  '\t\t\ttitle: messages.aboutProduct,',
  '\t\t\tmessage: messages.quitTitle,',
  '\t\t\tdetail: messages[prompt],',
  '\t\t\tbuttons: [messages.quit, messages.cancel],',
].join('\n')
const DIALOG_AFTER = [
  '\t\tconst { messages } = this.options.locale();',
  '\t\tconst windows = (this.options.platform ?? process.platform) === "win32";',
  '\t\tconst restart = purpose === "restart";',
  '\t\tconst result = await this.options.show({',
  '\t\t\ttype: windows ? "none" : "warning",',
  '\t\t\t...windows && this.options.icon !== void 0 ? { icon: this.options.icon } : {},',
  '\t\t\ttitle: messages.aboutProduct,',
  '\t\t\tmessage: restart ? `${messages.restartApplication} ${messages.aboutProduct}?` : messages.quitTitle,',
  '\t\t\tdetail: messages[prompt],',
  '\t\t\tbuttons: [restart ? messages.restartApplication : messages.quit, messages.cancel],',
].join('\n')

const HANDLER_BEFORE = [
  '\t\t...process.platform === "win32" ? { icon: nativeImage.createFromPath(trayIconPath) } : {}',
  '\t});',
  '\tif (process.platform === "win32") {',
].join('\n')
const RESTART_HANDLER = [
  '\tlet restartPending = false;',
  '\tconst canRestart = () => !quitting && !shuttingDown && !skipQuitConfirmation && !sessionEnding',
  '\t\t&& !shellInstallerOwnsQuit && !recovery.active && updateState.phase !== "installing";',
  '\tasync function requestAppRestart() {',
  '\t\tif (restartPending || !canRestart()) return "blocked";',
  '\t\trestartPending = true;',
  '\t\ttry {',
  '\t\t\tconst approved = await quitConfirmation.confirm("restart");',
  '\t\t\tif (!approved) return "cancelled";',
  '\t\t\tif (!canRestart()) return "blocked";',
  '\t\t\tapp.relaunch();',
  '\t\t\tquitWithoutConfirmation();',
  '\t\t\treturn "restarting";',
  '\t\t} catch (error) {',
  '\t\t\tconsole.error("desktop restart failed", error);',
  '\t\t\treturn "blocked";',
  '\t\t} finally {',
  '\t\t\trestartPending = false;',
  '\t\t}',
  '\t}',
  '\tipcMain.handle(DESKTOP_IPC.appRestart, (event) => {',
  '\t\tassertProductSender(event);',
  '\t\treturn requestAppRestart();',
  '\t});',
].join('\n')
const HANDLER_AFTER = [
  '\t\t...process.platform === "win32" ? { icon: nativeImage.createFromPath(trayIconPath) } : {}',
  '\t});',
  RESTART_HANDLER,
  '\tif (process.platform === "win32") {',
].join('\n')

const PRELOAD_IPC_BEFORE = [
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
].join('\n')
const PRELOAD_IPC_AFTER = [
  '\tupdatesOpen: "dsh-desktop:updates-open",',
  '\tappRestart: "dsh-desktop:app-restart",',
  '\tupdatesPresentation: "dsh-desktop:updates-presentation",',
].join('\n')
const PRELOAD_API_BEFORE = [
  '\t\ttextures: createSharedTextureClientExport(electron.ipcRenderer),',
  '\t\tupdates: {',
].join('\n')
const PRELOAD_API_AFTER = [
  '\t\ttextures: createSharedTextureClientExport(electron.ipcRenderer),',
  '\t\tlifecycle: {',
  '\t\t\trestart: () => electron.ipcRenderer.invoke(DESKTOP_IPC.appRestart)',
  '\t\t},',
  '\t\tupdates: {',
].join('\n')

export function patchMain(source) {
  let result = replaceOnce(source, MAIN_IPC_BEFORE, MAIN_IPC_AFTER)
  result = replaceOnce(result, CONFIRM_BEFORE, CONFIRM_AFTER)
  result = replaceOnce(result, MESSAGES_BEFORE, MESSAGES_AFTER)
  result = replaceOnce(result, DIALOG_BEFORE, DIALOG_AFTER)
  return replaceOnce(result, HANDLER_BEFORE, HANDLER_AFTER)
}

export function patchPreload(source) {
  let result = replaceOnce(source, PRELOAD_IPC_BEFORE, PRELOAD_IPC_AFTER)
  return replaceOnce(result, PRELOAD_API_BEFORE, PRELOAD_API_AFTER)
}

const PATCHERS = { 'lib/main.js': patchMain, 'lib/preload-app.cjs': patchPreload }

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function readExact(fd, length, position) {
  const buffer = Buffer.alloc(length)
  let read = 0
  while (read < length) {
    const count = readSync(fd, buffer, read, length - read, position + read)
    if (count === 0) throw new Error('ASAR 文件被截断')
    read += count
  }
  return buffer
}

function openArchive(file) {
  const path = resolve(file)
  const fd = openSync(path, 'r')
  try {
    const prefix = readExact(fd, 16, 0)
    if (prefix.readUInt32LE(0) !== 4) throw new Error(`无法识别的 ASAR 文件：${path}`)
    const headerSize = prefix.readUInt32LE(4)
    const jsonSize = prefix.readUInt32LE(12)
    if (headerSize < 8 || jsonSize < 2 || jsonSize > headerSize - 8) throw new Error(`无法识别的 ASAR 文件：${path}`)
    const header = JSON.parse(readExact(fd, jsonSize, 16).toString('utf8'))
    if (header === null || typeof header !== 'object' || header.files === null || typeof header.files !== 'object') {
      throw new Error(`无法识别的 ASAR 文件：${path}`)
    }
    return { path, header, contentOffset: 8 + headerSize }
  } finally {
    closeSync(fd)
  }
}

function findArchiveNode(header, relative) {
  let node = header
  for (const part of relative.split('/')) {
    if (node.files === undefined || node.files === null || !Object.hasOwn(node.files, part)) return null
    node = node.files[part]
  }
  return node
}

function readArchiveEntry(archive, relative) {
  const node = findArchiveNode(archive.header, relative)
  if (node === null || node.files !== undefined || node.unpacked === true || node.link !== undefined || node.offset === undefined) {
    throw new Error(`ASAR 中缺少可读文件：${relative}`)
  }
  const fd = openSync(archive.path, 'r')
  try {
    return readExact(fd, Number(node.size), archive.contentOffset + Number(node.offset))
  } finally {
    closeSync(fd)
  }
}

function readArchivePackage(archive) {
  return JSON.parse(readArchiveEntry(archive, 'package.json').toString('utf8'))
}

function integrityFor(data, blockSize = ASAR_BLOCK_SIZE) {
  const blocks = []
  if (data.length === 0) blocks.push(sha256(data))
  else for (let offset = 0; offset < data.length; offset += blockSize) blocks.push(sha256(data.subarray(offset, offset + blockSize)))
  return { algorithm: 'SHA256', hash: sha256(data), blockSize, blocks }
}

function collectPackedEntries(header) {
  const entries = []
  const walk = (node, prefix) => {
    for (const [name, child] of Object.entries(node.files)) {
      const relative = prefix === '' ? name : `${prefix}/${name}`
      if (child.files !== undefined && child.files !== null) walk(child, relative)
      else if (child.unpacked !== true && child.link === undefined && child.offset !== undefined) {
        entries.push({ relative, offset: Number(child.offset), size: Number(child.size) })
      }
    }
  }
  walk(header, '')
  return entries.sort((left, right) => left.offset - right.offset)
}

function writeAll(fd, bytes) {
  let written = 0
  while (written < bytes.length) {
    const count = writeSync(fd, bytes, written, bytes.length - written)
    if (count <= 0) throw new Error('写入 ASAR 失败')
    written += count
  }
}

function copyRange(sourceFd, sourceOffset, length, targetFd, scratch) {
  let copied = 0
  while (copied < length) {
    const count = readSync(sourceFd, scratch, 0, Math.min(scratch.length, length - copied), sourceOffset + copied)
    if (count === 0) throw new Error('ASAR 内容不完整')
    writeAll(targetFd, scratch.subarray(0, count))
    copied += count
  }
}

function writeRebuiltArchive(sourcePath, destinationPath, replacements) {
  const archive = openArchive(sourcePath)
  const archiveSize = statSync(archive.path).size
  const entries = collectPackedEntries(archive.header)
  let expected = 0
  for (const entry of entries) {
    if (entry.offset !== expected) throw new Error('ASAR 内容区与条目表不一致，拒绝重打包')
    expected += entry.size
  }
  if (archive.contentOffset + expected !== archiveSize) throw new Error('ASAR 长度与条目表不一致，拒绝重打包')

  const nextHeader = JSON.parse(JSON.stringify(archive.header))
  let cursor = 0
  const prepared = entries.map(entry => {
    const node = findArchiveNode(nextHeader, entry.relative)
    const replacement = replacements.get(entry.relative)
    const size = replacement === undefined ? entry.size : replacement.length
    node.size = size
    node.offset = String(cursor)
    if (replacement !== undefined && node.integrity !== undefined) {
      node.integrity = integrityFor(replacement, node.integrity.blockSize ?? ASAR_BLOCK_SIZE)
    }
    const item = { sourceOffset: entry.offset, size: entry.size, replacement }
    cursor += size
    return item
  })

  const json = Buffer.from(JSON.stringify(nextHeader), 'utf8')
  const padding = (4 - (json.length % 4)) % 4
  const headerSize = 8 + json.length + padding
  const prefix = Buffer.alloc(16)
  prefix.writeUInt32LE(4, 0)
  prefix.writeUInt32LE(headerSize, 4)
  prefix.writeUInt32LE(headerSize - 4, 8)
  prefix.writeUInt32LE(json.length, 12)

  const sourceFd = openSync(archive.path, 'r')
  const destinationFd = openSync(destinationPath, 'wx')
  try {
    writeAll(destinationFd, prefix)
    writeAll(destinationFd, json)
    if (padding > 0) writeAll(destinationFd, Buffer.alloc(padding))
    const scratch = Buffer.allocUnsafe(1024 * 1024)
    for (const item of prepared) {
      if (item.replacement !== undefined) writeAll(destinationFd, item.replacement)
      else copyRange(sourceFd, archive.contentOffset + item.sourceOffset, item.size, destinationFd, scratch)
    }
  } finally {
    closeSync(sourceFd)
    closeSync(destinationFd)
  }
}

function replaceArchive(archivePath, replacements, target, expectedState) {
  const temporary = `${archivePath}.assist-suite-tmp`
  try {
    writeRebuiltArchive(archivePath, temporary, replacements)
    const check = inspectInstallation(temporary, target)
    if (check.state !== expectedState) throw new Error('归档重建结果与指纹不一致')
    renameSync(temporary, archivePath)
  } finally {
    rmSync(temporary, { force: true })
  }
}

function locateInstallation(input, target) {
  const absolute = resolve(input)
  let stat
  try {
    stat = statSync(absolute)
  } catch {
    throw new Error(`路径不存在：${absolute}`)
  }
  if (stat.isFile()) return { format: 'asar', path: absolute }
  if (!stat.isDirectory()) throw new Error(`不是有效的桌面安装路径：${absolute}`)
  const archiveCandidates = ['app.asar', 'resources/app.asar'].map(relative => join(absolute, relative))
  const directoryCandidates = [absolute, join(absolute, 'app'), join(absolute, 'resources', 'app')]
  if (target?.format === 'asar') {
    const archive = archiveCandidates.find(isFile)
    if (archive !== undefined) return { format: 'asar', path: archive }
    throw new Error(`未找到 app.asar：${absolute}`)
  }
  if (target?.format === 'directory') {
    const directory = directoryCandidates.find(candidate => isFile(join(candidate, 'package.json')))
    return { format: 'directory', path: directory ?? absolute }
  }
  const archive = archiveCandidates.find(isFile)
  if (archive !== undefined) return { format: 'asar', path: archive }
  const directory = directoryCandidates.find(candidate => isFile(join(candidate, 'package.json')))
  return { format: 'directory', path: directory ?? absolute }
}

function resolveContext(input, target) {
  const detected = locateInstallation(input, target)
  const pkg = detected.format === 'asar'
    ? readArchivePackage(openArchive(detected.path))
    : JSON.parse(readFileSync(join(detected.path, 'package.json'), 'utf8'))
  const build = pkg.dshBuildCommit ?? pkg.build
  const activeTarget = target ?? TARGETS.find(item => item.packageName === pkg.name && item.version === pkg.version && item.build === build) ?? null
  return { path: detected.path, format: detected.format, pkg, target: activeTarget }
}

function inspectContext(context) {
  const { path, format, pkg, target } = context
  const version = pkg.version ?? null
  const build = pkg.dshBuildCommit ?? pkg.build ?? null
  if (target === null) {
    return { app: path, format, version, build, supported: false, state: 'unsupported', files: [], backup: 'missing' }
  }
  const supported = pkg.name === target.packageName && pkg.version === target.version && build === target.build
  const archive = format === 'asar' ? openArchive(path) : null
  const files = Object.entries(target.files).map(([relative, hashes]) => {
    let bytes
    try {
      bytes = archive === null ? readFileSync(join(path, relative)) : readArchiveEntry(archive, relative)
    } catch {
      return { relative, state: 'missing', hash: null }
    }
    const hash = sha256(bytes)
    return { relative, hash, state: hash === hashes.original ? 'original' : hash === hashes.patched ? 'patched' : 'unknown' }
  })
  let state = 'unknown'
  if (supported && files.every(file => file.state !== 'unknown')) {
    if (files.every(file => file.state === 'original')) state = 'original'
    else if (files.every(file => file.state === 'patched')) state = 'patched'
    else if (files.every(file => file.state === 'original' || file.state === 'patched')) state = 'mixed'
  } else if (!supported) state = 'unsupported'
  return { app: path, format, version, build, supported, state, files, backup: backupState(path, format, target) }
}

export function inspectInstallation(input, target) {
  return inspectContext(resolveContext(input, target))
}

function backupPaths(location, format) {
  if (format === 'asar') {
    const directory = join(dirname(location), `${basename(location)}.assist-suite-restart-backup`)
    return { directory, manifest: join(directory, BACKUP_MANIFEST) }
  }
  const directory = join(location, BACKUP_DIR)
  return { directory, manifest: join(directory, BACKUP_MANIFEST) }
}

function backupState(location, format, target) {
  const { directory, manifest } = backupPaths(location, format)
  if (!existsSync(directory)) return 'missing'
  try {
    const saved = JSON.parse(readFileSync(manifest, 'utf8'))
    if (saved.version !== target.version || saved.build !== target.build) return 'stale'
    for (const [relative, hashes] of Object.entries(target.files)) {
      if (sha256(readFileSync(join(directory, `${basename(relative)}.original`))) !== hashes.original) return 'invalid'
    }
    return 'verified'
  } catch {
    return 'invalid'
  }
}

function createBackup(location, format, target) {
  const existing = backupState(location, format, target)
  if (existing === 'verified') return
  const { directory, manifest } = backupPaths(location, format)
  if (existing === 'stale') rmSync(directory, { recursive: true, force: true })
  else if (existing === 'invalid') throw new Error(`备份不完整，请人工检查：${directory}`)
  mkdirSync(directory, { recursive: true })
  try {
    const archive = format === 'asar' ? openArchive(location) : null
    for (const relative of Object.keys(target.files)) {
      const bytes = archive === null ? readFileSync(join(location, relative)) : readArchiveEntry(archive, relative)
      writeFileSync(join(directory, `${basename(relative)}.original`), bytes, { flag: 'wx' })
    }
    writeFileSync(manifest, `${JSON.stringify({ schema: 1, version: target.version, build: target.build }, null, 2)}\n`, { flag: 'wx' })
  } catch (error) {
    throw new Error(`创建备份失败，未改动目标文件：${error.message}`)
  }
  if (backupState(location, format, target) !== 'verified') throw new Error('备份校验失败，未改动目标文件')
}

function writeReplacement(root, relative, content, target, expectedHash) {
  const path = join(root, relative)
  const temporary = `${path}.assist-suite-tmp`
  try {
    writeFileSync(temporary, content)
    if (sha256(readFileSync(temporary)) !== expectedHash) throw new Error('补丁结果与指纹不一致')
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

function supportedText(target) {
  const targets = target === null || target === undefined ? TARGETS : [target]
  return targets.map(item => `${item.packageName} ${item.version} (${item.build})`).join('、')
}

export function applyRestartBridge(input, target) {
  const context = resolveContext(input, target)
  const info = inspectContext(context)
  if (info.state === 'patched') return { changed: false, info }
  if (info.state === 'unsupported') throw new Error(`仅支持 ${supportedText(context.target)}`)
  if (info.state === 'unknown') throw new Error('目标文件指纹不匹配，拒绝修改；未写入任何文件')
  if (info.state === 'mixed' && info.backup !== 'verified') throw new Error('检测到半应用状态且备份无效，请重新安装桌面端')
  if (info.state === 'original') createBackup(context.path, context.format, context.target)
  if (context.format === 'asar') {
    const archive = openArchive(context.path)
    const replacements = new Map()
    for (const file of info.files) {
      if (file.state !== 'original') continue
      const source = readArchiveEntry(archive, file.relative).toString('utf8')
      replacements.set(file.relative, Buffer.from(PATCHERS[file.relative](source), 'utf8'))
    }
    if (replacements.size > 0) replaceArchive(context.path, replacements, context.target, 'patched')
  } else {
    for (const file of info.files) {
      if (file.state === 'original') {
        writeReplacement(context.path, file.relative, PATCHERS[file.relative](readFileSync(join(context.path, file.relative), 'utf8')), context.target, context.target.files[file.relative].patched)
      }
    }
  }
  const after = inspectInstallation(context.path, context.target)
  if (after.state !== 'patched' || after.backup !== 'verified') throw new Error('应用后校验失败；请运行 restore 回滚')
  return { changed: true, info: after }
}

export function restoreDesktop(input, target) {
  const context = resolveContext(input, target)
  const info = inspectContext(context)
  if (info.state === 'original') return { changed: false, info }
  if (info.state === 'unsupported' || info.state === 'unknown') throw new Error('目标文件指纹不匹配，拒绝覆盖；未写入任何文件')
  const { directory } = backupPaths(context.path, context.format)
  if (info.backup !== 'verified') throw new Error(`没有可验证的原件备份，请重新安装桌面端：${directory}`)
  if (context.format === 'asar') {
    const replacements = new Map()
    for (const file of info.files) {
      if (file.state === 'original') continue
      replacements.set(file.relative, readFileSync(join(directory, `${basename(file.relative)}.original`)))
    }
    if (replacements.size > 0) replaceArchive(context.path, replacements, context.target, 'original')
  } else {
    for (const file of info.files) {
      if (file.state === 'original') continue
      const original = readFileSync(join(directory, `${basename(file.relative)}.original`))
      writeReplacement(context.path, file.relative, original, context.target, context.target.files[file.relative].original)
    }
  }
  const after = inspectInstallation(context.path, context.target)
  if (after.state !== 'original') throw new Error('回滚后指纹不匹配，请人工检查')
  return { changed: true, info: after }
}

function parseArguments(argv) {
  let action
  let app
  let json = false
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index]
    if (item === '--json') json = true
    else if (item === '--app') app = argv[++index]
    else if (item === '--help' || item === '-h') action = 'help'
    else if (action === undefined) action = item
    else throw new Error(`无法识别的参数：${item}`)
  }
  return { action, app: app ?? process.env.DSH_DESKTOP_APP, json }
}

const USAGE = 'Usage: node scripts/patch-desktop-restart.mjs <status|apply|restore> --app <resources|resources/app|resources/app.asar> [--json]'

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { action, app, json } = parseArguments(process.argv.slice(2))
    if (action === 'help') {
      process.stdout.write(`${USAGE}\n`)
    } else {
      if (!['status', 'apply', 'restore'].includes(action)) throw new Error(USAGE)
      if (!app) throw new Error(`缺少 --app，或设置 DSH_DESKTOP_APP。\n${USAGE}`)
      const result = action === 'status' ? { changed: false, info: inspectInstallation(app) } : action === 'apply' ? applyRestartBridge(app) : restoreDesktop(app)
      if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
      else {
        const { info } = result
        process.stdout.write(`${action}: ${info.state}; backup: ${info.backup}; changed: ${result.changed}; version: ${info.version ?? 'unknown'}; build: ${info.build ?? 'unknown'}\n`)
        for (const file of info.files) process.stdout.write(`  ${file.relative}: ${file.state} ${file.hash}\n`)
      }
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
