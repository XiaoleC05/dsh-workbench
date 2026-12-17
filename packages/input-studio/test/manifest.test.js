// Manifest, display metadata and quick-prompts-only guardrails.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

function walk(directory, found = []) {
  for (const entry of readdirSync(directory)) {
    if (entry === 'node_modules') continue
    const full = join(directory, entry)
    if (statSync(full).isDirectory()) walk(full, found)
    else if (entry.endsWith('.js')) found.push(full)
  }
  return found
}

test('package.json keeps the install identity and declares only the schemastery dependency', () => {
  assert.equal(pkg.name, 'dsh-input-studio')
  assert.equal(pkg.version, '0.2.1')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.main, './index.js')
  assert.equal(pkg.exports['.'], './index.js')
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  for (const entry of ['./index.js', './client.js', 'cordis.patch.yml', 'src/*.js', 'src/client/*.js', 'locale/*.json', 'docs', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(entry), 'files whitelist misses ' + entry)
  }
  for (const retired of ['src/pro-prompt/index.js', 'src/pro-prompt/client.js', 'src/pro-prompt/lib/*.js']) assert.equal(pkg.files.includes(retired), false)
  assert.deepEqual(pkg.dependencies, { '@deepseek-ai/schemastery': '~3.19.0' })
  assert.equal('sherpa-onnx-node' in pkg.dependencies, false)
  assert.equal(JSON.stringify(pkg).includes('sherpa'), false)
  assert.equal(pkg.scripts.test, 'node --test "test/*.test.js"')
  assert.equal(typeof pkg.scripts.check, 'string')
  assert.equal(typeof pkg.scripts['build:client'], 'string')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.equal(pkg.dsh.client.immediately, true)
  for (const dep of ['@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-sidebar-right', '@deepseek-ai/dsh-client-locale']) {
    assert.ok(pkg.dsh.client.inject.includes(dep), 'dsh.client.inject misses ' + dep)
  }
  assert.equal(pkg.description.includes('快捷提问'), true)
  assert.equal(/提示词优化|离线语音|sherpa/.test(pkg.description), false)
  assert.deepEqual(pkg.keywords, ['dsh-plugin', 'deepseek-harness', 'dsh', 'quick-prompts'])
})

test('cordis.patch.yml describes only the quickPrompts switch and the legacy config shape', () => {
  const text = readFileSync(join(root, 'cordis.patch.yml'), 'utf8').replace(/\r\n/g, '\n')
  assert.match(text, /- insert:/)
  assert.match(text, /- id: input-studio\b/)
  assert.match(text, /name: 'dsh-input-studio'/)
  assert.match(text, /proPrompt: \{\}/)
  assert.match(text, /features:\n\s+quickPrompts: true/)
  assert.equal(/^\s+(?:optimize|voice):/m.test(text), false, 'no retired switches in the sample')
  assert.equal(text.includes('assist-core'), false)
  assert.equal(/^\s+- id:/m.test(text.replace('- id: input-studio', '')), false)
})

test('locale metadata, icon and docs describe quick prompts only', () => {
  const zh = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'))
  const en = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'))
  assert.equal(zh.meta.title, '快捷提问')
  assert.equal(en.meta.title, 'Quick prompts')
  for (const locale of [zh, en]) {
    assert.ok(locale.meta.description.length > 20)
    assert.equal(locale.meta.detail, 'docs/DETAIL.md')
  }
  assert.equal(/提示词优化|语音|optimization|voice/i.test(zh.meta.description + en.meta.description), false)
  const detailPath = join(root, 'docs', 'DETAIL.md')
  assert.equal(existsSync(detailPath), true)
  const detail = readFileSync(detailPath, 'utf8')
  assert.ok(detail.length > 500)
  for (const line of detail.split(/\r?\n/)) {
    if (/^#+\s/.test(line)) assert.match(line, /^#{1,2}\s/, 'detailed document headings stay at two levels: ' + line)
  }
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  assert.ok(readme.length > 500)
  assert.match(readme, /快捷提问/)
  const iconText = readFileSync(join(root, 'icon.svg'), 'utf8')
  assert.match(iconText, /^<svg[^>]*viewBox="0 0 64 64"/)
  assert.match(iconText, /aria-label="Quick prompts"/)
  assert.match(iconText, /<\/svg>\s*$/)
  assert.equal(iconText.includes('<rect x="25" y="14"'), false, 'the microphone glyph is gone')
})

test('retired optimize and voice sources, tests and dependencies are permanently removed', () => {
  for (const retired of [
    'src/pro-prompt',
    'src/summary.js',
    'src/pro-prompt/client.js',
    'src/pro-prompt/index.js',
    'src/pro-prompt/lib/optimize.js',
    'src/pro-prompt/lib/prompts.js',
    'src/pro-prompt/lib/host-llm.js',
    'src/pro-prompt/lib/voice.js',
    'src/pro-prompt/lib/local-asr.js',
    'src/pro-prompt/lib/asr-worker.js',
    'src/pro-prompt/lib/config.js',
    'src/pro-prompt/lib/routes.js',
    'src/pro-prompt/test',
    'test/summary.test.js',
    'test/dependency-smoke.test.js',
  ]) {
    assert.equal(existsSync(join(root, retired)), false, retired + ' must be deleted')
  }
  const srcEntries = readdirSync(join(root, 'src')).sort()
  assert.deepEqual(srcEntries, ['client', 'features.js', 'kit.js', 'quick-prompts.js', 'web.js'])
})

test('runtime sources import only existing local files and reference no retired implementations', () => {
  const files = [join(root, 'index.js'), ...walk(join(root, 'src')).filter(file => !file.replaceAll('\\', '/').includes('/test/'))]
  const importPattern = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g
  let checked = 0
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(importPattern)) {
      const specifier = match[1]
      assert.equal(specifier.includes('assist-suite'), false, relative(root, file) + ' imports the old bundle: ' + specifier)
      const target = new URL(specifier, 'file:///' + file.replaceAll('\\', '/')).pathname
      assert.ok(existsSync(decodeURIComponent(target).replace(/^\//, '')), relative(root, file) + ' has a missing relative import: ' + specifier)
      checked += 1
    }
  }
  assert.ok(checked >= 5, 'expected the runtime module graph to be checked, got ' + checked)
  const runtimeText = files.map(file => readFileSync(file, 'utf8')).join('\n')
  for (const banned of ['sherpa-onnx-node', 'LocalAsrClient', 'VoiceService', 'asr-worker', 'local-asr', '/pro-prompt/', 'default-mode', 'conversation.input.right', 'optimize.js', 'host-llm', 'sherpa']) {
    assert.equal(runtimeText.includes(banned), false, 'runtime sources still mention ' + banned)
  }
  assert.equal(/dsh-assist-suite|@local\/assist/.test(runtimeText), false)
  assert.equal(runtimeText.includes('quick-prompts'), true)
})

test('client.js is the single quick-prompts browser module built from the current sources', () => {
  const client = readFileSync(join(root, 'client.js'), 'utf8')
  assert.equal((client.match(/__ModuleLoader__\.load\(/g) || []).length, 1)
  assert.ok(client.includes('id: "dsh-input-studio"'))
  assert.ok(client.includes('__INPUT_STUDIO_FEATURES__'))
  assert.ok(client.includes('/input-studio/features'))
  assert.ok(client.includes('/input-studio/quick-prompts'))
  assert.ok(client.includes('inputStudioNavigation'))
  assert.ok(client.includes('sidebar.panellist'))
  assert.ok(client.includes('input-studio-quick-prompts'))
  assert.ok(client.includes('pp-quick-confirm-send'))
  assert.ok(client.includes('quickSubmitAccepted'))
  for (const retired of ['conversation.input.right', 'input-studio-actions', 'VoiceRecorder', 'encodeWav', 'ComposerActions', 'OptimizeCard', 'VoiceCard', 'voice/process', 'local-asr', 'sherpa', '输入增强', '提示词优化', 'composerOptimize', 'composerVoice', 'optimize']) {
    assert.equal(client.includes(retired), false, 'built client still contains ' + retired)
  }
  assert.equal(client.includes('__ASSIST_SUITE_FEATURES__'), false)
  assert.equal(client.includes('/assist-suite/features'), false)
  assert.equal(client.includes('dsh-assist-suite'), false)
})
