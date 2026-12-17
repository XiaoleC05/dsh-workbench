import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

test('manifest declares the bundle patch, web client, exports, files and scripts', () => {
  assert.equal(pkg.name, 'dsh-session-control')
  assert.equal(pkg.version, '0.1.3')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.icon, 'icon.svg')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.dsh.manifestVersion, 1)
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  assert.ok(Array.isArray(pkg.dsh.client.inject))
  for (const expected of [
    '@deepseek-ai/dsh-client-ui-conversation',
    '@deepseek-ai/dsh-client-ui-sidebar',
    '@deepseek-ai/dsh-client-ui-layout',
    '@deepseek-ai/dsh-client-locale',
    '@deepseek-ai/dsh-api-session-controller',
    '@deepseek-ai/dsh-client-connection',
    '@deepseek-ai/dsh-api-remotes',
    '@deepseek-ai/dsh-client-ui-session',
  ]) assert.ok(pkg.dsh.client.inject.includes(expected), expected)
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'docs', 'locale/*.json', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(file) || pkg.files.includes(file + 's'), file)
  }
  assert.match(pkg.scripts.test, /node --test/)
  assert.match(pkg.scripts.check, /check-syntax/)
  assert.match(pkg.scripts.build, /build-client/)
})

test('the loader row uses id=session-control, name=dsh-session-control and defaults both feature switches on', () => {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id:\s*session-control/)
  assert.match(patch, /name:\s*['"]dsh-session-control['"]/)
  assert.match(patch, /features:/)
  assert.match(patch, /answerMode:\s*true/)
  assert.match(patch, /grilling:\s*true/)
  assert.match(patch, /answerMode:\s*\{\}/)
})

test('locale metadata, detail document, README and icon are present and parseable', () => {
  for (const lang of ['zh', 'en']) {
    const locale = JSON.parse(readFileSync(join(root, 'locale', lang + '.json'), 'utf8'))
    assert.equal(typeof locale.meta.title, 'string')
    assert.ok(locale.meta.title.length > 0)
    assert.equal(typeof locale.meta.description, 'string')
    assert.ok(locale.meta.description.length > 0)
    assert.equal(locale.meta.detail, 'docs/DETAIL.md')
    assert.ok(existsSync(join(root, locale.meta.detail)))
  }
  const detail = readFileSync(join(root, 'docs', 'DETAIL.md'), 'utf8')
  assert.match(detail, /^# /)
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  assert.match(readme, /^# dsh-session-control/)
  assert.match(readme, /\/assist-suite\/answer-mode/)
  assert.match(readme, /storages\/assist-suite\/answer-modes/)
  const icon = readFileSync(join(root, 'icon.svg'), 'utf8')
  assert.match(icon, /^<svg[\s>]/)
  assert.match(icon, /viewBox="0 0 64 64"/)
  assert.ok(statSync(join(root, 'icon.svg')).size < 256 * 1024)
})
