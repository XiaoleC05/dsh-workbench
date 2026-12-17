import test from 'node:test'
import assert from 'node:assert/strict'
import { parseVersion, compareVersions, isNewer } from '../lib/semver.js'

test('semver ordering includes prerelease', () => {
  assert.equal(compareVersions('0.3.0-alpha.2', '0.3.0-alpha.10'), -1)
  assert.equal(compareVersions('0.3.0', '0.3.0-rc.1'), 1)
  assert.equal(compareVersions('2.0.3', '2.0.3'), 0)
  assert.equal(isNewer('v0.7.0', '0.6.0'), true)
  assert.equal(isNewer('0.6.0', '0.6.0'), false)
  assert.equal(parseVersion('bogus'), null)
})

