import { promises as fsp } from 'node:fs'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MANAGED_PLUGINS, DEFAULT_REPOSITORY } from './catalog.js'
import { fetchReleases, selectLatestRelease, selectReleaseAsset } from './github.js'
import { isNewer } from './semver.js'

const HERE = dirname(fileURLToPath(import.meta.url))

export function errorMessage(error) {
  if (error instanceof Error) return error.message
  return typeof error === 'string' ? error : JSON.stringify(error)
}

function readJson(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

export class WorkbenchManager {
  constructor(options) {
    this.pluginManager = options.pluginManager
    this.repository = options.repository || DEFAULT_REPOSITORY
    this.storageDir = options.storageDir
    this.fetchImpl = options.fetchImpl || globalThis.fetch
    this.timeoutMs = options.timeoutMs || 20000
    this.workbenchVersion = options.workbenchVersion || readJson(join(HERE, '..', 'package.json'))?.version || '0.1.0'
    this.runtimeVersion = options.runtimeVersion ?? null
    this.checkedAt = null
    this.checking = false
    this.updating = false
    this.error = null
    this.runtime = new Map(MANAGED_PLUGINS.map(meta => [meta.id, {
      latestVersion: null, latestTag: null, assetName: null, assetUrl: null, downloadedPath: null,
      downloading: false, downloadError: null, phase: 'idle', restartRequired: false, error: null,
    }]))
  }

  async listManagedBundles() {
    const names = MANAGED_PLUGINS.map(meta => meta.bundleName)
    const bundles = await this.pluginManager.listBundles({ names })
    return new Map((Array.isArray(bundles) ? bundles : []).map(bundle => [bundle.name, bundle]))
  }

  async getState() {
    const bundles = await this.listManagedBundles()
    const items = []
    for (const meta of MANAGED_PLUGINS) {
      const r = this.runtime.get(meta.id)
      const bundle = bundles.get(meta.bundleName) || null
      const installed = bundle?.installed === true
      const enabled = bundle?.enabled === true
      const version = installed ? (bundle.version ?? null) : null
      const latestVersion = r.latestVersion
      const needsUpdate = Boolean(installed && latestVersion && isNewer(latestVersion, version))
      const downloaded = Boolean(needsUpdate && r.downloadedPath && existsSync(r.downloadedPath))
      let status
      if (r.phase === 'updating') status = 'updating'
      else if (r.restartRequired && needsUpdate) status = 'restart-required'
      else if (!installed) status = 'not-installed'
      else if (r.error) status = 'error'
      else if (!latestVersion) status = 'unknown'
      else if (!needsUpdate) status = 'latest'
      else if (downloaded) status = 'ready'
      else if (r.downloading) status = 'downloading'
      else if (r.downloadError) status = 'download-error'
      else status = 'outdated'
      items.push({
        id: meta.id, bundleName: meta.bundleName, title: meta.title, description: meta.description,
        panelId: meta.panelId ?? null, rightbar: meta.rightbar === true,
        installed, enabled, version, source: bundle?.source ?? null,
        latestVersion, latestTag: r.latestTag, assetName: r.assetName,
        needsUpdate, downloaded, status,
        canUpdate: Boolean(installed && needsUpdate && downloaded && !this.updating && r.phase !== 'updating' && !r.restartRequired),
        health: !installed ? 'not-installed' : bundle?.error ? 'error' : !enabled ? 'disabled' : 'ok',
        error: r.error || r.downloadError || (bundle?.error ? String(bundle.error) : null),
      })
    }
    return {
      repository: this.repository, runtimeVersion: this.runtimeVersion, workbenchVersion: this.workbenchVersion,
      checkedAt: this.checkedAt, checking: this.checking, updating: this.updating, error: this.error, items,
    }
  }

  downloadPath(meta, version) {
    return join(this.storageDir, 'downloads', meta.id, `${version}.tgz`)
  }

  async download(meta) {
    const r = this.runtime.get(meta.id)
    if (!r.latestVersion || !r.assetUrl) throw new Error('没有可下载的 Release 资产')
    const dest = this.downloadPath(meta, r.latestVersion)
    const dir = dirname(dest)
    await fsp.mkdir(dir, { recursive: true })
    if (existsSync(dest)) { r.downloadedPath = dest; return dest }
    const tmp = `${dest}.part`
    try {
      const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(this.timeoutMs) : undefined
      const response = await this.fetchImpl(r.assetUrl, { headers: { 'user-agent': 'dsh-workbench' }, redirect: 'follow', signal })
      if (!response || !response.ok) throw new Error('下载更新包失败：HTTP ' + (response ? response.status : 'unknown'))
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length === 0) throw new Error('下载到的更新包为空')
      await fsp.writeFile(tmp, bytes)
      await fsp.rename(tmp, dest)
      r.downloadedPath = dest
      return dest
    } catch (error) {
      try { await fsp.rm(tmp, { force: true }) } catch {}
      throw error
    }
  }

  async check() {
    if (this.checking) return this.getState()
    this.checking = true
    this.error = null
    try {
      const releases = await fetchReleases(this.repository, this.fetchImpl, this.timeoutMs)
      const bundles = await this.listManagedBundles()
      for (const meta of MANAGED_PLUGINS) {
        const r = this.runtime.get(meta.id)
        r.error = null
        r.downloadError = null
        r.restartRequired = false
        const latest = selectLatestRelease(releases, meta.tagPrefix)
        if (!latest) {
          r.latestVersion = null; r.latestTag = null; r.assetName = null; r.assetUrl = null
          r.error = `未找到以 ${meta.tagPrefix} 开头的 GitHub Release`
          continue
        }
        r.latestVersion = latest.version
        r.latestTag = latest.tagName
        const release = releases.find(entry => entry.tag_name === latest.tagName)
        const asset = selectReleaseAsset(release, meta.assetPrefix)
        r.assetName = asset?.name ?? null
        r.assetUrl = asset?.browser_download_url ?? null
        if (!asset) { r.error = `Release ${latest.tagName} 中没有 ${meta.assetPrefix}*.tgz`; continue }
        const bundle = bundles.get(meta.bundleName)
        if (bundle?.installed === true && bundle.version && isNewer(latest.version, bundle.version)) {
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
    for (const name of names) {
      const full = join(dir, name)
      if (full === keepPath) continue
      if (name.endsWith('.tgz') || name.endsWith('.part')) { try { await fsp.rm(full, { force: true }) } catch {} }
    }
  }

  async applyUpdate(meta, item) {
    const r = this.runtime.get(meta.id)
    if (!item.installed) return { id: meta.id, ok: false, message: '插件未安装' }
    if (!item.latestVersion) return { id: meta.id, ok: false, message: '请先检查更新' }
    if (!isNewer(item.latestVersion, item.version)) return { id: meta.id, ok: false, message: '已是最新版本' }
    r.phase = 'updating'
    try {
      let dest = r.latestVersion === item.latestVersion && r.downloadedPath && existsSync(r.downloadedPath) ? r.downloadedPath : null
      if (!dest) {
        r.downloading = true
        try { dest = await this.download(meta) } finally { r.downloading = false }
      }
      if (r.latestVersion !== item.latestVersion) throw new Error('检查结果已变化，请重试')
      const result = await this.pluginManager.installBundle(dest, { enabled: true, expected: { name: meta.bundleName, version: item.latestVersion } })
      const ok = result?.application === 'applied' || result?.application === 'restart-required'
      if (ok) {
        r.restartRequired = result.application === 'restart-required'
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
    if (this.updating) return { error: '当前有更新正在进行', results: [] }
    const meta = MANAGED_PLUGINS.find(entry => entry.id === id)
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
    if (this.updating) return { error: '当前有更新正在进行', results: [] }
    this.updating = true
    try {
      const state = await this.getState()
      const results = []
      for (const item of state.items) {
        if (!item.installed || !item.needsUpdate) continue
        const meta = MANAGED_PLUGINS.find(entry => entry.id === item.id)
        results.push(await this.applyUpdate(meta, item))
      }
      return { results, state: await this.getState() }
    } finally { this.updating = false }
  }

  async toggle(id, enabled) {
    if (typeof enabled !== 'boolean') return { error: 'enabled 必须是布尔值' }
    const meta = MANAGED_PLUGINS.find(entry => entry.id === id)
    if (!meta) return { error: '未知插件' }
    try {
      const result = await this.pluginManager.setBundleEnabled(meta.bundleName, enabled)
      const ok = result?.application === 'applied' || result?.application === 'restart-required'
      return { ok, result, message: ok ? (result.application === 'restart-required' ? '已切换，重启 DSH 生效' : '已切换') : (result?.error?.diagnostic || result?.error?.code || '切换失败'), state: await this.getState() }
    } catch (error) {
      return { ok: false, error: errorMessage(error) }
    }
  }
}
