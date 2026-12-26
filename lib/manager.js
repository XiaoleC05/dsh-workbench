import { promises as fsp } from 'node:fs'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { MANAGED_PLUGINS } from './catalog.js'
import { fetchReleases, selectLatestRelease, selectReleaseAsset } from './github.js'
import { createGitHubFetch, resolveGitHubToken } from './github-auth.js'
import { isNewer } from './semver.js'

const HERE = dirname(fileURLToPath(import.meta.url))

export function errorMessage(error) {
  if (error instanceof Error) return error.message
  return typeof error === 'string' ? error : JSON.stringify(error)
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

function runtimeState() {
  return {
    latestVersion: null, latestTag: null, assetName: null, assetUrl: null, assetSize: null, assetSha256: null,
    extraAssets: [], downloadedPath: null,
    downloading: false, downloadError: null, phase: 'idle', restartRequired: false, toggleRestartRequired: false,
    restartReason: null, toggleRestartReason: null, error: null,
  }
}

function trimText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function localizeText(value, fallback = '') {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    for (const locale of ['zh', 'en']) if (typeof value[locale] === 'string' && value[locale].trim() !== '') return value[locale]
    for (const entry of Object.values(value)) if (typeof entry === 'string' && entry.trim() !== '') return entry
  }
  return fallback
}

/** Suggest a stable catalog id from an npm package name (scope and a leading dsh- removed). */
export function pluginIdFromBundle(bundleName) {
  const leaf = String(bundleName).replace(/^@[^/]+\//u, '').replace(/^dsh-/u, '')
  return leaf.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 40) || 'plugin'
}

function defaultAssetPrefix(bundleName) {
  return String(bundleName).replace(/^@/u, '').replace(/[\\/]+/gu, '-').replace(/[^a-z0-9._-]+/giu, '-') + '-'
}

function loadImportedPlugins(storageDir) {
  const raw = readJson(join(storageDir, 'plugins.json'))
  if (!raw || raw.version !== 1 || !Array.isArray(raw.plugins)) return []
  const plugins = []
  const ids = new Set()
  for (const row of raw.plugins) {
    if (!row || typeof row !== 'object') continue
    const id = trimText(row.id, 48)
    const bundleName = trimText(row.bundleName, 214)
    const repository = trimText(row.repository, 200)
    const title = trimText(row.title, 80)
    const tagPrefix = trimText(row.tagPrefix, 120)
    const assetPrefix = trimText(row.assetPrefix, 200)
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/u.test(id) || ids.has(id) || !bundleName || !repository || !title || !tagPrefix || !assetPrefix) continue
    ids.add(id)
    plugins.push({
      id, bundleName, repository, title, description: trimText(row.description, 500),
      panelId: trimText(row.panelId, 120) || null, tagPrefix, assetPrefix, imported: true,
    })
  }
  return plugins
}

export class WorkbenchManager {
  constructor(options) {
    this.pluginManager = options.pluginManager
    // Optional legacy override for tests/forks. Normal operation reads each plugin's own repository.
    this.repository = options.repository || null
    this.storageDir = options.storageDir
    const rawFetch = options.fetchImpl || globalThis.fetch
    const tokenProvider = typeof options.githubTokenProvider === 'function'
      ? options.githubTokenProvider
      : options.fetchImpl ? null : () => resolveGitHubToken({ env: options.env })
    this.fetchImpl = tokenProvider === null ? rawFetch : createGitHubFetch(rawFetch, tokenProvider)
    this.timeoutMs = options.timeoutMs || 20000
    this.workbenchVersion = options.workbenchVersion || readJson(join(HERE, '..', 'package.json'))?.version || '0.4.0-alpha.2'
    this.runtimeVersion = options.runtimeVersion ?? null
    this.checkedAt = null
    this.checking = false
    this.updating = false
    this.installing = false
    this.error = null
    this.plugins = [...MANAGED_PLUGINS, ...loadImportedPlugins(this.storageDir).filter(meta =>
      !MANAGED_PLUGINS.some(builtin => builtin.id === meta.id || builtin.bundleName === meta.bundleName))]
    this.runtime = new Map(this.plugins.map(meta => [meta.id, runtimeState()]))
  }

  async listManagedBundles() {
    const names = this.plugins.map(meta => meta.bundleName)
    const bundles = await this.pluginManager.listBundles({ names })
    return new Map((Array.isArray(bundles) ? bundles : []).map(bundle => [bundle.name, bundle]))
  }

  async listPluginEntries() {
    if (typeof this.pluginManager?.listPlugins !== 'function') return { entries: [], available: false, error: 'listPlugins unavailable' }
    try {
      const entries = await this.pluginManager.listPlugins()
      if (!Array.isArray(entries)) return { entries: [], available: false, error: 'listPlugins returned a non-array' }
      return { entries, available: true, error: null }
    } catch (error) { return { entries: [], available: false, error: errorMessage(error) } }
  }

  async listAllBundles() {
    if (typeof this.pluginManager?.listBundles !== 'function') return []
    try {
      const bundles = await this.pluginManager.listBundles({})
      return Array.isArray(bundles) ? bundles : []
    } catch { return [] }
  }

  /** Installed bundles no catalog entry owns yet, with prefilled metadata for the import form. */
  importableBundles(bundles) {
    const managedNames = new Set(this.plugins.map(meta => meta.bundleName))
    const managedIds = new Set(this.plugins.map(meta => meta.id))
    return bundles
      .filter(bundle => bundle && bundle.installed === true && typeof bundle.name === 'string' && !managedNames.has(bundle.name)
        && bundle.availability !== 'missing' && Array.isArray(bundle.rows) && bundle.rows.length > 0)
      .map(bundle => {
        const id = pluginIdFromBundle(bundle.name)
        const suggestedId = managedIds.has(id) ? `${id}-imported` : id
        return {
          bundleName: bundle.name,
          title: localizeText(bundle.meta?.title, bundle.name),
          description: localizeText(bundle.meta?.description, typeof bundle.description === 'string' ? bundle.description : ''),
          version: typeof bundle.version === 'string' ? bundle.version : null,
          enabled: bundle.enabled === true,
          source: typeof bundle.source === 'string' ? bundle.source : null,
          suggestedId,
          suggestedTagPrefix: `${suggestedId}-v`,
          suggestedAssetPrefix: defaultAssetPrefix(bundle.name),
        }
      })
      .sort((a, b) => a.bundleName.localeCompare(b.bundleName))
  }

  async getState() {
    const [bundles, pluginState, allBundles] = await Promise.all([this.listManagedBundles(), this.listPluginEntries(), this.listAllBundles()])
    const pluginEntries = pluginState.entries
    const pluginStateKnown = pluginState.available === true
    const entriesById = new Map(pluginEntries.map(entry => [entry.entryId, entry]))
    const items = []
    for (const meta of this.plugins) {
      const r = this.runtime.get(meta.id)
      const bundle = bundles.get(meta.bundleName) || null
      const installed = bundle?.installed === true
      const enabled = bundle?.enabled === true
      const version = installed ? (bundle.version ?? null) : null
      const latestVersion = r.latestVersion
      const needsUpdate = Boolean(installed && latestVersion && isNewer(latestVersion, version))
      const downloaded = (await this.cachedDownload(meta, r)) !== null
      const rows = (Array.isArray(bundle?.rows) ? bundle.rows : []).map(row => {
        const entry = pluginStateKnown && row.entryId ? entriesById.get(row.entryId) || null : null
        const fiberPhase = pluginStateKnown ? (entry?.fiberPhase ?? null) : null
        const rowEnabled = pluginStateKnown && installed && entry?.enabled === true
        const state = !pluginStateKnown ? null
          : !rowEnabled ? 'disabled'
            : fiberPhase === 'active' ? 'active'
              : fiberPhase === 'failed' ? 'failed'
                : fiberPhase === 'pending' ? 'pending'
                  : fiberPhase === 'loading' || fiberPhase === 'unloading' ? 'starting'
                    : 'pending'
        return {
          rowId: row.rowId, moduleName: row.moduleName, entryId: row.entryId ?? null,
          enabled: pluginStateKnown ? rowEnabled : null,
          active: pluginStateKnown ? rowEnabled && fiberPhase === 'active' : null,
          fiberPhase,
          state,
          error: pluginStateKnown && entry?.diagnostic ? String(entry.diagnostic) : null,
        }
      })
      const enabledRowCount = pluginStateKnown ? rows.filter(row => row.enabled === true).length : null
      const activeRowCount = pluginStateKnown ? rows.filter(row => row.active === true).length : null
      const stateUnknown = Boolean(installed && enabled && !pluginStateKnown)
      let activationPhase = null
      if (pluginStateKnown && installed && enabled) {
        const enabledRows = rows.filter(row => row.enabled === true)
        if (enabledRows.some(row => row.state === 'failed')) activationPhase = 'failed'
        else if (enabledRows.some(row => row.state === 'starting')) activationPhase = 'starting'
        else if (enabledRows.some(row => row.state === 'pending')) activationPhase = 'pending'
        else if (rows.length > 0 && activeRowCount < rows.length) activationPhase = 'partial'
        else if (rows.length > 0) activationPhase = 'active'
      }
      const partial = activationPhase === 'partial'
      const bundleError = bundle?.error
        ? (typeof bundle.error === 'string' ? bundle.error : bundle.error.diagnostic || bundle.error.code || JSON.stringify(bundle.error))
        : null
      const rowError = rows.find(row => row.error)?.error || null
      const error = r.error || r.downloadError || bundleError || rowError
      let status
      if (r.phase === 'installing') status = 'installing'
      else if (r.phase === 'updating') status = 'updating'
      else if (r.restartRequired && needsUpdate) status = 'restart-required'
      else if (!installed) status = downloaded ? 'ready-to-install' : 'not-installed'
      else if (r.error) status = 'error'
      else if (!latestVersion) status = 'unknown'
      else if (!needsUpdate) status = 'latest'
      else if (downloaded) status = 'ready'
      else if (r.downloading) status = 'downloading'
      else if (r.downloadError) status = 'download-error'
      else status = 'outdated'
      items.push({
        id: meta.id, bundleName: meta.bundleName, title: meta.title, description: meta.description, imported: meta.imported === true,
        panelId: meta.panelId ?? null, rightbar: meta.rightbar === true,
        action: meta.action ?? null,
        rightbarTabKind: meta.rightbarTabKind ?? null,
        installed, enabled, version, source: bundle?.source ?? null,
        rows, rowCount: rows.length, enabledRowCount, activeRowCount, partial,
        stateUnknown, activationPhase, readOnlyReason: typeof bundle?.readOnlyReason === 'string' ? bundle.readOnlyReason : null,
        pendingRestart: Boolean(r.restartRequired || r.toggleRestartRequired),
        restartReason: r.toggleRestartRequired ? r.toggleRestartReason : (r.restartRequired ? r.restartReason : null),
        latestVersion, latestTag: r.latestTag, assetName: r.assetName,
        assetSize: r.assetSize, assetSha256: r.assetSha256,
        needsUpdate, downloaded, status,
        canUpdate: Boolean(installed && needsUpdate && downloaded && !this.updating && r.phase !== 'updating' && !r.restartRequired && !r.toggleRestartRequired),
        canInstall: Boolean(!installed && downloaded && !this.updating && !this.installing && r.phase !== 'installing'),
        health: !installed ? 'not-installed' : error ? 'error' : !enabled ? 'disabled' : stateUnknown ? 'unknown' : activationPhase === 'pending' ? 'pending' : activationPhase === 'starting' ? 'starting' : activationPhase === 'failed' ? 'failed' : partial ? 'partial' : 'ok',
        error,
      })
    }
    return {
      repository: this.repository, runtimeVersion: this.runtimeVersion, workbenchVersion: this.workbenchVersion,
      checkedAt: this.checkedAt, checking: this.checking, updating: this.updating, installing: this.installing, error: this.error, items,
      importable: this.importableBundles(allBundles),
    }
  }

  downloadPath(meta, version) {
    if (meta.memberPackages) return join(this.storageDir, 'downloads', meta.id, version, `${meta.bundleName}-${version}.tgz`)
    return join(this.storageDir, 'downloads', meta.id, `${version}.tgz`)
  }

  hasDigest(size, sha256) {
    return Number.isSafeInteger(size) && size > 0 && typeof sha256 === 'string' && /^[0-9a-f]{64}$/.test(sha256)
  }

  assetExpected(asset) {
    return this.hasDigest(asset?.size, asset?.sha256)
  }

  async verifyFile(path, expected) {
    try {
      const stat = await fsp.stat(path)
      if (!stat.isFile() || stat.size !== expected.size) return false
      const bytes = await fsp.readFile(path)
      return bytes.length === expected.size && createHash('sha256').update(bytes).digest('hex') === expected.sha256
    } catch { return false }
  }

  async removeCachedFiles(meta, r, main) {
    const paths = [main]
    for (const extra of r.extraAssets) {
      if (typeof extra?.name === 'string' && extra.name !== '' && !extra.name.includes('/') && !extra.name.includes('\\')) paths.push(join(dirname(main), extra.name))
    }
    await Promise.allSettled(paths.map(path => fsp.rm(path, { force: true })))
  }

  async cachedDownload(meta, r) {
    if (!r.latestVersion || !r.downloadedPath) return null
    const expected = this.downloadPath(meta, r.latestVersion)
    if (r.downloadedPath !== expected) return null
    if (!this.hasDigest(r.assetSize, r.assetSha256)) { r.downloadedPath = null; return null }
    let bad = null
    if (!(await this.verifyFile(expected, { size: r.assetSize, sha256: r.assetSha256 }))) bad = basename(expected)
    if (bad === null && meta.memberPackages) {
      if (r.extraAssets.length !== meta.memberPackages.length) bad = '成员资产清单'
      else for (const extra of r.extraAssets) {
        if (!this.hasDigest(extra.size, extra.sha256) || typeof extra.name !== 'string') { bad = extra.name || '成员资产'; break }
        if (!(await this.verifyFile(join(dirname(expected), extra.name), { size: extra.size, sha256: extra.sha256 }))) { bad = extra.name; break }
      }
    }
    if (bad !== null) {
      await this.removeCachedFiles(meta, r, expected)
      r.downloadedPath = null
      r.downloadError = `缓存校验失败（${bad}），已清理，请重新检查更新`
      return null
    }
    return expected
  }

  async fetchToFile(url, dest, expected) {
    if (!this.assetExpected(expected)) throw new Error('资产缺少有效的 size 或 sha256 digest，拒绝未校验下载')
    const dir = dirname(dest)
    await fsp.mkdir(dir, { recursive: true })
    if (existsSync(dest)) {
      if (await this.verifyFile(dest, expected)) return dest
      await fsp.rm(dest, { force: true })
    }
    const tmp = `${dest}.part`
    await fsp.rm(tmp, { force: true })
    try {
      const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(this.timeoutMs) : undefined
      const response = await this.fetchImpl(url, { headers: { 'user-agent': 'dsh-workbench', accept: 'application/octet-stream' }, redirect: 'follow', signal })
      if (!response || !response.ok) throw new Error('下载更新包失败：HTTP ' + (response ? response.status : 'unknown'))
      const hash = createHash('sha256')
      let received = 0
      const file = await fsp.open(tmp, 'w')
      try {
        const reader = typeof response.body?.getReader === 'function' ? response.body.getReader() : null
        if (reader !== null) {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            const chunk = Buffer.from(value)
            received += chunk.length
            if (received > expected.size) {
              try { await reader.cancel() } catch {}
              throw new Error(`下载大小校验失败：期望 ${expected.size} 字节，实际超过`)
            }
            hash.update(chunk)
            await file.write(chunk)
          }
        } else {
          const chunk = Buffer.from(await response.arrayBuffer())
          received = chunk.length
          if (received > expected.size) throw new Error(`下载大小校验失败：期望 ${expected.size} 字节，实际 ${received}`)
          hash.update(chunk)
          await file.write(chunk)
        }
      } finally { await file.close() }
      const actual = hash.digest('hex')
      if (received !== expected.size) throw new Error(`下载大小校验失败：期望 ${expected.size} 字节，实际 ${received}`)
      if (actual !== expected.sha256) throw new Error(`下载 SHA-256 校验失败：期望 ${expected.sha256}，实际 ${actual}`)
      await fsp.rename(tmp, dest)
      return dest
    } catch (error) {
      try { await fsp.rm(tmp, { force: true }) } catch {}
      throw error
    }
  }

  async download(meta) {
    const r = this.runtime.get(meta.id)
    if (!r.latestVersion || !r.assetUrl) throw new Error('没有可下载的 Release 资产')
    if (!this.hasDigest(r.assetSize, r.assetSha256)) throw new Error(`资产 ${r.assetName || ''} 缺少有效的 size 或 sha256 digest，拒绝未校验下载`)
    const dest = this.downloadPath(meta, r.latestVersion)
    r.downloadedPath = null
    await this.fetchToFile(r.assetUrl, dest, { size: r.assetSize, sha256: r.assetSha256 })
    if (meta.memberPackages) {
      if (r.extraAssets.length !== meta.memberPackages.length) throw new Error('成员资产清单不完整，拒绝下载')
      for (const extra of r.extraAssets) {
        if (!this.assetExpected(extra) || typeof extra.url !== 'string') throw new Error(`成员资产 ${extra?.name || ''} 缺少有效的 size 或 sha256 digest，拒绝未校验下载`)
        await this.fetchToFile(extra.url, join(dirname(dest), extra.name), { size: extra.size, sha256: extra.sha256 })
      }
    }
    r.downloadedPath = dest
    return dest
  }

  async check() {
    if (this.checking) return this.getState()
    this.checking = true
    this.error = null
    try {
      const repositories = [...new Set(this.plugins.map(meta => this.repository || meta.repository))]
      const outcomes = await Promise.all(repositories.map(async repository => {
        try { return { repository, releases: await fetchReleases(repository, this.fetchImpl, this.timeoutMs) } }
        catch (error) { return { repository, error: errorMessage(error) } }
      }))
      const byRepository = new Map(outcomes.map(outcome => [outcome.repository, outcome]))
      const firstError = outcomes.find(outcome => outcome.error)
      if (firstError) this.error = firstError.error
      const bundles = await this.listManagedBundles()
      for (const meta of this.plugins) {
        const r = this.runtime.get(meta.id)
        r.error = null
        r.downloadError = null
        r.assetName = null
        r.assetUrl = null
        r.assetSize = null
        r.assetSha256 = null
        r.extraAssets = []
        const repository = this.repository || meta.repository
        const outcome = byRepository.get(repository)
        if (!outcome || outcome.error) {
          r.latestVersion = null; r.latestTag = null
          r.downloadedPath = null
          r.error = `${repository}: ${outcome?.error || '未找到仓库的 GitHub Releases'}`
          continue
        }
        const releases = outcome.releases
        const latest = selectLatestRelease(releases, meta.tagPrefix)
        if (!latest) {
          r.latestVersion = null; r.latestTag = null
          r.downloadedPath = null
          r.error = `未找到以 ${meta.tagPrefix} 开头的 GitHub Release`
          continue
        }
        const previousLatestVersion = r.latestVersion
        r.latestVersion = latest.version
        r.latestTag = latest.tagName
        if (previousLatestVersion !== latest.version) r.downloadedPath = null
        const release = releases.find(entry => entry.tag_name === latest.tagName)
        const asset = selectReleaseAsset(release, meta.assetPrefix, latest.version)
        if (!asset) {
          r.error = `Release ${latest.tagName} 中没有精确资产 ${meta.assetPrefix}${latest.version}.tgz`
          r.downloadedPath = null
          continue
        }
        if (!this.assetExpected(asset)) {
          r.error = `Release ${latest.tagName} 的资产 ${asset.name} 缺少有效的 size 或 sha256 digest`
          r.downloadedPath = null
          continue
        }
        r.assetName = asset.name
        // Private repositories expose browser_download_url as an HTML page that rejects
        // bearer auth; their API asset URL with Accept: application/octet-stream streams
        // the bytes (or redirects to a signed object URL). Prefer it when present.
        r.assetUrl = asset.apiUrl || asset.browser_download_url
        r.assetSize = asset.size
        r.assetSha256 = asset.sha256
        if (meta.memberPackages) {
          let missing = null
          let invalid = null
          for (const packageName of meta.memberPackages) {
            const name = `${packageName}-${latest.version}.tgz`
            const memberAsset = selectReleaseAsset(release, `${packageName}-`, latest.version)
            if (!memberAsset) { missing = name; break }
            if (!this.assetExpected(memberAsset)) { invalid = name; break }
            r.extraAssets.push({ packageName, name: memberAsset.name, url: memberAsset.apiUrl || memberAsset.browser_download_url, size: memberAsset.size, sha256: memberAsset.sha256 })
          }
          if (missing) { r.error = `Release ${latest.tagName} 缺少依赖资产 ${missing}`; r.downloadedPath = null; continue }
          if (invalid) { r.error = `Release ${latest.tagName} 的成员资产 ${invalid} 缺少有效的 size 或 sha256 digest`; r.downloadedPath = null; continue }
        }
        const bundle = bundles.get(meta.bundleName)
        if (bundle?.installed === true && bundle.version && isNewer(latest.version, bundle.version)) {
          r.downloading = true
          try { await this.download(meta) }
          catch (error) { r.downloadError = errorMessage(error) }
          finally { r.downloading = false }
        } else if (bundle?.installed !== true) {
          // 新拆出的功能插件尚未安装，也先取好匹配资产，供用户一键安装。
          r.downloading = true
          try { await this.download(meta) }
          catch (error) { r.downloadError = errorMessage(error) }
          finally { r.downloading = false }
        }
      }
      this.checkedAt = new Date().toISOString()
    } catch (error) {
      this.error = errorMessage(error)
    } finally {
      this.checking = false
    }
    return this.getState()
  }

  async pruneOlderDownloads(meta, keepPath) {
    const dir = join(this.storageDir, 'downloads', meta.id)
    let names = []
    try { names = await fsp.readdir(dir) } catch { return }
    const keepDir = meta.memberPackages ? dirname(keepPath) : null
    for (const name of names) {
      const full = join(dir, name)
      if (full === keepPath || (keepDir !== null && full === keepDir)) continue
      if (keepDir !== null || name.endsWith('.tgz') || name.endsWith('.part')) {
        try { await fsp.rm(full, { recursive: true, force: true }) } catch {}
      }
    }
  }

  async prepareBundleSource(meta, r, dest) {
    if (!meta.memberPackages) return dest
    const versionDir = dirname(dest)
    const extractDir = join(versionDir, '_extract')
    const prepared = join(versionDir, `${meta.bundleName}-${r.latestVersion}-local.tgz`)
    await fsp.rm(extractDir, { recursive: true, force: true })
    await fsp.mkdir(extractDir, { recursive: true })
    execFileSync('tar', ['-xzf', dest, '-C', extractDir], { stdio: 'pipe' })
    const manifestPath = join(extractDir, 'package', 'package.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.dependencies = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {}
    for (const extra of r.extraAssets) manifest.dependencies[extra.packageName] = 'file:' + join(versionDir, extra.name).replaceAll('\\', '/')
    await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    execFileSync('tar', ['-czf', prepared, '-C', extractDir, 'package'], { stdio: 'pipe' })
    return prepared
  }

  async applyUpdate(meta, item) {
    const r = this.runtime.get(meta.id)
    if (!item.installed) return { id: meta.id, ok: false, message: '插件未安装' }
    if (!item.latestVersion) return { id: meta.id, ok: false, message: '请先检查更新' }
    if (!isNewer(item.latestVersion, item.version)) return { id: meta.id, ok: false, message: '已是最新版本' }
    r.phase = 'updating'
    try {
      let dest = r.latestVersion === item.latestVersion ? await this.cachedDownload(meta, r) : null
      if (!dest) {
        r.downloading = true
        try { dest = await this.download(meta) } finally { r.downloading = false }
      }
      if (r.latestVersion !== item.latestVersion) throw new Error('检查结果已变化，请重试')
      const installSource = await this.prepareBundleSource(meta, r, dest)
      // 更新不得改变用户的启停选择：已停用插件更新后仍保持停用。
      const result = await this.pluginManager.installBundle(installSource, { enabled: item.enabled === true, expected: { name: meta.bundleName, version: item.latestVersion } })
      const ok = result?.application === 'applied' || result?.application === 'restart-required'
      if (ok) {
        r.restartRequired = result.application === 'restart-required'
        r.restartReason = r.restartRequired ? (result.restartReason ?? null) : null
        r.downloadError = null
        await this.pruneOlderDownloads(meta, dest)
        return { id: meta.id, ok: true, application: result.application, message: result.application === 'restart-required' ? '已更新，重启 DSH 生效' : '已更新' }
      }
      return { id: meta.id, ok: false, message: result?.error?.diagnostic || result?.error?.code || result?.application || '更新失败' }
    } catch (error) {
      return { id: meta.id, ok: false, message: errorMessage(error) }
    } finally {
      r.phase = 'idle'
    }
  }

  async update(id) {
    if (this.updating || this.installing) return { error: '当前有更新或安装正在进行', results: [] }
    const meta = this.plugins.find(entry => entry.id === id)
    if (!meta) return { error: '未知插件', results: [] }
    this.updating = true
    try {
      const state = await this.getState()
      const item = state.items.find(entry => entry.id === id)
      const result = await this.applyUpdate(meta, item)
      return { results: [result], state: await this.getState() }
    } finally { this.updating = false }
  }

  async updateAll() {
    if (this.updating || this.installing) return { error: '当前有更新或安装正在进行', results: [] }
    this.updating = true
    try {
      const state = await this.getState()
      const results = []
      for (const item of state.items) {
        if (!item.installed || !item.needsUpdate) continue
        const meta = this.plugins.find(entry => entry.id === item.id)
        results.push(await this.applyUpdate(meta, item))
      }
      return { results, state: await this.getState() }
    } finally { this.updating = false }
  }

  async toggle(id, enabled) {
    if (typeof enabled !== 'boolean') return { error: 'enabled 必须是布尔值' }
    const meta = this.plugins.find(entry => entry.id === id)
    if (!meta) return { error: '未知插件' }
    try {
      const result = await this.pluginManager.setBundleEnabled(meta.bundleName, enabled)
      const application = typeof result?.application === 'string' ? result.application : 'failed'
      const ok = application === 'applied' || application === 'restart-required'
      const r = this.runtime.get(meta.id)
      if (application === 'restart-required') {
        r.toggleRestartRequired = true
        r.toggleRestartReason = result.restartReason ?? null
      } else if (application === 'applied') {
        r.toggleRestartRequired = false
        r.toggleRestartReason = null
      }
      let message
      if (application === 'applied') message = '已切换'
      else if (application === 'restart-required') message = '已切换，重启 DSH 生效'
      else if (application === 'overridden') message = '切换被 profile 中的更高层设置覆盖，未生效'
      else if (application === 'cancelled') message = '切换已取消，未生效'
      else message = result?.error?.diagnostic || result?.error?.code || '切换失败'
      return { ok, application, result, message, state: await this.getState() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }

  async applyInstall(meta, item) {
    const r = this.runtime.get(meta.id)
    if (item.installed) return { id: meta.id, ok: false, message: '插件已安装' }
    if (!item.latestVersion) return { id: meta.id, ok: false, message: '请先检查更新' }
    r.phase = 'installing'
    try {
      let dest = r.latestVersion === item.latestVersion ? await this.cachedDownload(meta, r) : null
      if (!dest) {
        r.downloading = true
        try { dest = await this.download(meta) } finally { r.downloading = false }
      }
      if (r.latestVersion !== item.latestVersion) throw new Error('检查结果已变化，请重试')
      const installSource = await this.prepareBundleSource(meta, r, dest)
      const result = await this.pluginManager.installBundle(installSource, { enabled: true, expected: { name: meta.bundleName, version: item.latestVersion } })
      const ok = result?.application === 'applied' || result?.application === 'restart-required'
      if (ok) {
        r.restartRequired = result.application === 'restart-required'
        r.restartReason = r.restartRequired ? (result.restartReason ?? null) : null
        r.downloadError = null
        await this.pruneOlderDownloads(meta, dest)
        return { id: meta.id, ok: true, application: result.application, message: result.application === 'restart-required' ? '已安装，重启 DSH 生效' : '已安装' }
      }
      return { id: meta.id, ok: false, message: result?.error?.diagnostic || result?.error?.code || result?.application || '安装失败' }
    } catch (error) {
      return { id: meta.id, ok: false, message: errorMessage(error) }
    } finally {
      r.phase = 'idle'
    }
  }

  async install(id) {
    if (this.updating || this.installing) return { error: '当前有更新或安装正在进行', results: [] }
    const meta = this.plugins.find(entry => entry.id === id)
    if (!meta) return { error: '未知插件', results: [] }
    this.installing = true
    try {
      const state = await this.getState()
      const item = state.items.find(entry => entry.id === id)
      const result = await this.applyInstall(meta, item)
      return { results: [result], state: await this.getState() }
    } finally { this.installing = false }
  }

  /** Persist only the user-imported catalog rows; built-ins stay in code. */
  async saveImportedPlugins() {
    await fsp.mkdir(this.storageDir, { recursive: true })
    const plugins = this.plugins.filter(meta => meta.imported === true).map(({ imported, ...meta }) => meta)
    const file = join(this.storageDir, 'plugins.json')
    const temp = file + '.part'
    await fsp.writeFile(temp, JSON.stringify({ version: 1, plugins }, null, 2) + '\n', 'utf8')
    await fsp.rename(temp, file)
  }

  /** Add a user-owned catalog entry without editing Workbench source. */
  async importPlugin(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new Error('导入内容必须是 JSON 对象')
    const bundleName = trimText(input.bundleName, 214)
    if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u.test(bundleName)) throw new Error('包名无效，请输入插件的 npm 包名')
    if (this.plugins.some(meta => meta.bundleName === bundleName)) throw new Error(`包名 ${bundleName} 已在受管目录`)
    const id = trimText(input.id, 48) || pluginIdFromBundle(bundleName)
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/u.test(id)) throw new Error('插件 ID 只能使用小写字母、数字和连字符，最长 48 字符')
    if (this.plugins.some(meta => meta.id === id)) throw new Error(`插件 ID ${id} 已存在`)
    const repository = trimText(input.repository, 200)
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(repository) || repository.split('/').some(part => part === '.' || part === '..')) throw new Error('GitHub 仓库需为 owner/repo')
    const title = trimText(input.title, 80)
    if (title === '') throw new Error('缺少显示名称')
    const description = trimText(input.description, 500)
    const tagPrefix = trimText(input.tagPrefix, 120) || `${id}-v`
    if (!/^\S+$/u.test(tagPrefix)) throw new Error('Tag 前缀不能包含空白')
    const assetPrefix = trimText(input.assetPrefix, 200) || defaultAssetPrefix(bundleName)
    if (!/^[^\s\\/]+$/u.test(assetPrefix)) throw new Error('资产前缀不能包含空白或路径分隔符')
    const panelId = trimText(input.panelId, 120) || null
    const meta = { id, bundleName, repository, title, description, panelId, tagPrefix, assetPrefix, imported: true }
    this.plugins.push(meta)
    this.runtime.set(id, runtimeState())
    try { await this.saveImportedPlugins() } catch (error) {
      this.plugins.pop()
      this.runtime.delete(id)
      throw new Error('保存导入插件失败：' + errorMessage(error))
    }
    return { plugin: { ...meta }, state: await this.getState() }
  }
}
