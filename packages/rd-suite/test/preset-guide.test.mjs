/**
 * Issue #110：Agent 预设设置只保留宿主官方入口；研发模式说明迁到随包插件详情文档。
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const read = (file) => readFileSync(join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json'))
const client = read('client.js')
const patch = read('cordis.patch.yml')
const build = read('scripts/build-client.mjs')

test('不再保留 vendored 卡片模块、生成脚本与构建引用', () => {
  for (const file of ['client-sources/cards.js', 'scripts/vendor-cards.mjs']) {
    assert.equal(existsSync(join(root, file)), false, `${file} 应随复制注册一并移除`)
  }
  assert.equal(readdirSync(join(root, 'client-sources')).includes('cards.js'), false)
  for (const needle of ['client-sources/cards.js', 'vendor-cards', 'preset cards']) {
    assert.equal(build.includes(needle), false, `build-client.mjs 不应再引用 ${needle}`)
  }
  for (const needle of ['vendor-cards', '@local/dsh-rd-mode-cards']) {
    assert.equal(patch.includes(needle), false, `cordis.patch.yml 不应再引用 ${needle}`)
  }
})

test('合并后的 client.js 不再注册 Agent 预设设置项或旧命名空间', () => {
  for (const needle of ['settings.section', 'agent-presets', 'settings.rdPreset', '@local/dsh-rd-mode-cards', 'priority:-1']) {
    assert.equal(client.includes(needle), false, `client.js 不应再包含 ${needle}`)
  }
  assert.ok(client.includes(`id: ${JSON.stringify(pkg.name)}`), '合并模块 id 仍是包名')
  assert.ok(client.includes('rd-hub'), '研发工作台面板仍在合并模块中')
})

test('研发模式仍注册为官方 Agent 预设的可选项', () => {
  assert.match(
    patch,
    /- id: preset-rd\r?\n\s+name: '@deepseek-ai\/dsh-agent-preset'\r?\n\s+config:\r?\n\s+id: rd\r?\n\s+name: 研发模式/u,
    'preset-rd 注册不得随 cards 模块删除',
  )
  assert.match(patch, /- id: tool-registry-ptc\r?\n\s+name: '@deepseek-ai\/dsh-tool-registry-ptc'/u)
})

test('locale meta.detail 把中英文插件详情指向随包指南', () => {
  const locales = [
    { lang: 'zh', locale: 'locale/zh.json', doc: 'docs/GUIDE.zh.md' },
    { lang: 'en', locale: 'locale/en.json', doc: 'docs/GUIDE.md' },
  ]
  for (const entry of locales) {
    const meta = JSON.parse(read(entry.locale)).meta
    assert.equal(meta.detail, entry.doc, `${entry.lang} 的插件详情应指向 ${entry.doc}`)
    assert.ok(Array.isArray(pkg.files) && pkg.files.includes(entry.doc), `${entry.doc} 要随包发布`)
    assert.equal(existsSync(join(root, entry.doc)), true, `${entry.doc} 必须存在`)
  }
})

test('研发模式说明与用法保留在中英文指南，并可从 README 与 docs/INDEX 到达', () => {
  const zh = read('docs/GUIDE.zh.md')
  for (const phrase of ['**适合**', '修复缺陷', '新增功能', '大范围重构', '约 199k', '独立验收子代理', '模式说明', '如何使用']) {
    assert.ok(zh.includes(phrase), `docs/GUIDE.zh.md 缺少「${phrase}」`)
  }
  const en = read('docs/GUIDE.md')
  for (const phrase of ['**Best for**', '### Fix a defect', '### Add a feature', '### Refactor a large area', 'about 199k', 'independent reviewing subagent', 'Explanation', 'How to use']) {
    assert.ok(en.includes(phrase), `docs/GUIDE.md 缺少「${phrase}」`)
  }
  const index = read('docs/INDEX.md')
  const readme = read('README.md')
  for (const name of ['GUIDE.md', 'GUIDE.zh.md']) assert.ok(index.includes(name), `docs/INDEX.md 缺少 ${name}`)
  for (const path of ['docs/GUIDE.md', 'docs/GUIDE.zh.md']) assert.ok(readme.includes(path), `README 缺少 ${path}`)
})
