import { parseVersion, compareVersions } from './semver.js'

/** Published release with a matching tag prefix and semver suffix. */
export function releaseVersion(release, tagPrefix) {
  if (!release || release.draft === true) return null
  const tag = typeof release.tag_name === 'string' ? release.tag_name : ''
  if (!tag.startsWith(tagPrefix)) return null
  const version = tag.slice(tagPrefix.length)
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

export function selectReleaseAsset(release, assetPrefix) {
  if (!release || !Array.isArray(release.assets)) return null
  return release.assets.find(asset => typeof asset?.name === 'string' && asset.name.startsWith(assetPrefix) && asset.name.endsWith('.tgz') && typeof asset.browser_download_url === 'string') ?? null
}

export async function fetchReleases(repository, fetchImpl = globalThis.fetch, timeoutMs = 20000) {
  const url = `https://api.github.com/repos/${repository}/releases?per_page=100`
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'dsh-workbench', 'x-github-api-version': '2022-11-28' }
  const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
  const response = await fetchImpl(url, { headers, signal, redirect: 'follow' })
  if (!response || !response.ok) throw new Error('GitHub Releases 请求失败：HTTP ' + (response ? response.status : 'unknown'))
  const payload = await response.json()
  if (!Array.isArray(payload)) throw new Error('GitHub Releases 返回格式错误')
  return payload
}
