import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join, resolve } from 'node:path'
import { resolveDshHome } from '../src/kit.js'

test('resolveDshHome mirrors the host: blank override unset, tilde expanded, absolute', () => {
  const home = () => join('C:', 'Users', 'x')
  assert.equal(resolveDshHome({}, home), resolve(join('C:', 'Users', 'x', '.dsh')))
  // A whitespace-only override is unset, not a literal directory.
  assert.equal(resolveDshHome({ DSH_HOME: '   ' }, home), resolve(join('C:', 'Users', 'x', '.dsh')))
  assert.equal(resolveDshHome({ DSH_HOME: '' }, home), resolve(join('C:', 'Users', 'x', '.dsh')))
  // Tilde prefixes expand against the OS home.
  assert.equal(resolveDshHome({ DSH_HOME: '~' }, home), resolve('C:', 'Users', 'x'))
  assert.equal(resolveDshHome({ DSH_HOME: '~/dsh-data' }, home), resolve(join('C:', 'Users', 'x', 'dsh-data')))
  assert.equal(resolveDshHome({ DSH_HOME: '~\\dsh-data' }, home), resolve(join('C:', 'Users', 'x', 'dsh-data')))
  // Explicit paths win and normalize to absolute.
  assert.equal(resolveDshHome({ DSH_HOME: 'D:\\tmp\\dsh-home' }, home), resolve('D:\\tmp\\dsh-home'))
  assert.equal(resolveDshHome({ DSH_HOME: 'relative-home' }, home), resolve('relative-home'))
  // A throwing home seam falls back to the cwd, never crashes activation.
  assert.equal(resolveDshHome({}, () => { throw new Error('no home') }), resolve(join(process.cwd(), '.dsh')))
})
