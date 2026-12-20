import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { releaseVersion, selectLatestRelease, selectReleaseAsset, fetchReleases, parseSha256Digest } from '../lib/github.js'

const sha = text => createHash('sha256').update(text).digest('hex')

test('releaseVersion accepts only tagPrefix plus a bare semver and excludes drafts', () => {
  const prefix = 'input-studio-v'
  assert.equal(releaseVersion({ tag_name: 'input-studio-v0.2.0', draft: false }, prefix).version, '0.2.0')
  assert.equal(releaseVersion({ tag_name: 'input-studio-v0.2.0-rc.1', draft: false }, prefix).version, '0.2.0-rc.1')
  assert.equal(releaseVersion({ tag_name: 'input-studio-v0.2.0+build.3', draft: false }, prefix).version, '0.2.0+build.3')
  assert.equal(releaseVersion({ tag_name: 'input-studio-vv0.2.0', draft: false }, prefix), null, 'reject duplicate v')
  assert.equal(releaseVersion({ tag_name: 'input-studio-0.2.0', draft: false }, prefix), null, 'the v belongs to tagPrefix')
  assert.equal(releaseVersion({ tag_name: 'input-studio-v 0.2.0', draft: false }, prefix), null, 'reject whitespace')
  assert.equal(releaseVersion({ tag_name: 'input-studio-v01.2.0', draft: false }, prefix), null, 'reject non-canonical numeric segments')
  assert.equal(releaseVersion({ tag_name: 'input-studio-v0.2.0', draft: true }, prefix), null, 'draft releases are invisible')

  const releases = [
    { tag_name: 'input-studio-vv9.0.0', draft: false, assets: [] },
    { tag_name: 'input-studio-v0.9.0', draft: true, assets: [] },
    { tag_name: 'input-studio-v0.2.1', draft: false, assets: [] },
    { tag_name: 'rd-v8.0.0', draft: false, assets: [] },
  ]
  assert.equal(selectLatestRelease(releases, prefix).tagName, 'input-studio-v0.2.1')
  assert.equal(selectLatestRelease([], prefix), null)
})

test('selectReleaseAsset matches exactly assetPrefix+version+.tgz and returns checksum metadata', () => {
  const digest = sha('payload')
  const release = { assets: [
    { name: 'dsh-rd-suite-2.1.0.tgz.bak', browser_download_url: 'u0', size: 1, digest: 'sha256:' + digest },
    { name: 'dsh-rd-suite-2.10.0.tgz', browser_download_url: 'u1', size: 9, digest: 'sha256:' + digest },
    { name: 'dsh-rd-suite-2.1.0.tgz', browser_download_url: 'u2', size: 7, digest: 'sha256:' + digest, state: 'uploaded' },
  ] }
  const selected = selectReleaseAsset(release, 'dsh-rd-suite-', '2.1.0')
  assert.equal(selected.name, 'dsh-rd-suite-2.1.0.tgz')
  assert.equal(selected.browser_download_url, 'u2')
  assert.equal(selected.apiUrl, null)
  assert.equal(selected.size, 7)
  assert.equal(selected.digest, 'sha256:' + digest)
  assert.equal(selected.sha256, digest)
  assert.equal(selectReleaseAsset(release, 'dsh-rd-suite-', '2.2.0'), null)
  assert.equal(selectReleaseAsset(release, 'dsh-rd-suite-', '2.10.0').browser_download_url, 'u1')

  const withoutMeta = selectReleaseAsset({ assets: [{ name: 'x-1.0.0.tgz', browser_download_url: 'u' }] }, 'x-', '1.0.0')
  assert.deepEqual({ size: withoutMeta.size, digest: withoutMeta.digest, sha256: withoutMeta.sha256 }, { size: null, digest: null, sha256: null })
  assert.equal(parseSha256Digest('sha256:' + digest.toUpperCase()), digest)
  assert.equal(parseSha256Digest('md5:abc'), null)
})

test('selectReleaseAsset keeps a validated GitHub API asset URL for private downloads', () => {
  const digest = sha('payload')
  const release = { assets: [{
    name: 'x-1.0.0.tgz', browser_download_url: 'https://github.com/X/y/releases/download/x-v1.0.0/x-1.0.0.tgz',
    url: 'https://api.github.com/repos/X/y/releases/assets/123', size: 7, digest: 'sha256:' + digest, state: 'uploaded',
  }] }
  const selected = selectReleaseAsset(release, 'x-', '1.0.0')
  assert.equal(selected.apiUrl, 'https://api.github.com/repos/X/y/releases/assets/123')
  assert.equal(selected.url, 'https://api.github.com/repos/X/y/releases/assets/123')
  for (const bad of ['http://api.github.com/repos/X/y/releases/assets/123', 'https://evil.test/repos/X/y/releases/assets/123', 'https://api.github.com/repos/X/y/other/123', 'not a url']) {
    release.assets[0].url = bad
    assert.equal(selectReleaseAsset(release, 'x-', '1.0.0').apiUrl, null)
    assert.equal(selectReleaseAsset(release, 'x-', '1.0.0').browser_download_url, 'https://github.com/X/y/releases/download/x-v1.0.0/x-1.0.0.tgz')
  }
})

test('fetchReleases follows every 100-item page', async () => {
  const make = n => ({ tag_name: `fixture-v0.0.${n}`, draft: false, assets: [] })
  const page1 = Array.from({ length: 100 }, (_, index) => make(index + 1))
  const page2 = [make(101), make(102)]
  const urls = []
  const fetchImpl = async (url) => {
    urls.push(url)
    const page = Number(new URL(url).searchParams.get('page'))
    return new Response(JSON.stringify(page === 1 ? page1 : page === 2 ? page2 : []), { status: 200 })
  }
  const releases = await fetchReleases('X/test', fetchImpl, 1000)
  assert.equal(releases.length, 102)
  assert.equal(releases[101].tag_name, 'fixture-v0.0.102')
  assert.equal(selectLatestRelease(releases, 'fixture-v').version, '0.0.102')
  assert.deepEqual(urls.map(url => new URL(url).searchParams.get('page')), ['1', '2'])
  assert.equal(new URL(urls[0]).searchParams.get('per_page'), '100')
})
