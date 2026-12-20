import { parseVersion, compareVersions } from './semver.js'

const BARE_SEMVER = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

/** Normalize a GitHub `sha256:<hex>` asset digest to lower-case hex. */
export function parseSha256Digest(value) {
  if (typeof value !== 'string') return null
  const match = /^sha256:([0-9a-fA-F]{64})$/.exec(value.trim())
  return match ? match[1].toLowerCase() : null
}

/** Published release with a matching tag prefix and semver suffix. */
export function releaseVersion(release, tagPrefix) {
  if (!release || release.draft === true || typeof tagPrefix !== 'string' || tagPrefix === '') return null
  const tag = typeof release.tag_name === 'string' ? release.tag_name : ''
  if (!tag.startsWith(tagPrefix)) return null
  const version = tag.slice(tagPrefix.length)
  // The suffix is the literal version used in asset names: no v/vv, no whitespace.
  if (!BARE_SEMVER.test(version)) return null
  const parsed = parseVersion(version)
  if (!parsed) return null
  return { version, parsed, tagName: tag }
}

export function selectLatestRelease(releases, tagPrefix) {
  let best = null
  for (const release of Array.isArray(releases) ? releases : []) {
    const candidate = releaseVersion(release, tagPrefix)
    if (!candidate) continue
    if (!best || compareVersions(candidate.parsed, best.parsed) > 0) best = candidate
  }
  return best
}

export function selectReleaseAsset(release, assetPrefix, version) {
  if (!release || !Array.isArray(release.assets) || typeof assetPrefix !== 'string' || typeof version !== 'string' || version === '') return null
  const name = `${assetPrefix}${version}.tgz`
  const asset = release.assets.find(entry => entry?.name === name
    && (entry.state === undefined || entry.state === 'uploaded')
    && typeof entry.browser_download_url === 'string')
  if (!asset) return null
  let apiUrl = null
  if (typeof asset.url === 'string') {
    try {
      const candidate = new URL(asset.url)
      if (candidate.protocol === 'https:' && candidate.hostname === 'api.github.com'
        && /^\/repos\/[^/]+\/[^/]+\/releases\/assets\/\d+$/u.test(candidate.pathname)) apiUrl = candidate.href
    } catch { /* fall back to browser_download_url */ }
  }
  return {
    name,
    url: apiUrl,
    apiUrl,
    browser_download_url: asset.browser_download_url,
    size: Number.isSafeInteger(asset.size) && asset.size > 0 ? asset.size : null,
    digest: typeof asset.digest === 'string' && asset.digest !== '' ? asset.digest : null,
    sha256: parseSha256Digest(asset.digest),
  }
}

export async function fetchReleases(repository, fetchImpl = globalThis.fetch, timeoutMs = 20000) {
  const releases = []
  for (let page = 1; page <= 100; page++) {
    const url = `https://api.github.com/repos/${repository}/releases?per_page=100&page=${page}`
    const headers = { accept: 'application/vnd.github+json', 'user-agent': 'dsh-workbench', 'x-github-api-version': '2022-11-28' }
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
    const response = await fetchImpl(url, { headers, signal, redirect: 'follow' })
    if (!response || !response.ok) throw new Error('GitHub Releases 请求失败：HTTP ' + (response ? response.status : 'unknown'))
    const payload = await response.json()
    if (!Array.isArray(payload)) throw new Error('GitHub Releases 返回格式错误')
    releases.push(...payload)
    if (payload.length < 100) return releases
  }
  throw new Error('GitHub Releases 分页过多（超过 100 页）')
}
