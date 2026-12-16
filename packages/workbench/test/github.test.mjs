import test from 'node:test'
import assert from 'node:assert/strict'
import { releaseVersion, selectLatestRelease, selectReleaseAsset } from '../lib/github.js'

test('selects highest semver release for a prefix', () => {
  const releases = [
    { tag_name: 'assist-v0.6.0', draft: false, assets: [] },
    { tag_name: 'assist-v0.7.0-rc.1', draft: false, assets: [] },
    { tag_name: 'assist-v0.6.5', draft: false, assets: [] },
    { tag_name: 'rd-v9.0.0', draft: false, assets: [] },
    { tag_name: 'assist-v0.9.0', draft: true, assets: [] },
  ]
  assert.equal(releaseVersion(releases[0], 'assist-v').version, '0.6.0')
  assert.equal(selectLatestRelease(releases, 'assist-v').tagName, 'assist-v0.7.0-rc.1')
  assert.equal(selectLatestRelease(releases, 'nope-v'), null)
})

test('picks the matching tgz from release assets', () => {
  const release = { assets: [
    { name: 'checksums.txt', browser_download_url: 'u0' },
    { name: 'dsh-assist-suite-0.7.0.tgz', browser_download_url: 'u1' },
    { name: 'dsh-rd-suite-2.1.0.tgz', browser_download_url: 'u2' },
  ] }
  assert.equal(selectReleaseAsset(release, 'dsh-assist-suite-').browser_download_url, 'u1')
  assert.equal(selectReleaseAsset(release, 'dsh-work-pets-'), null)
})

