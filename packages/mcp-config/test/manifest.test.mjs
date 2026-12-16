/**
 * manifest、显示资源与打包清单的守卫。
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const readText = (relative) => readFileSync(path.join(root, relative), 'utf8')
const readJson = (relative) => JSON.parse(readText(relative))
const manifest = readJson('package.json')

function fileCovered(relative) {
  return manifest.files.some((entry) => {
    if (entry === relative) return true
    if (entry.endsWith('/*.json')) {
      const prefix = entry.slice(0, -'*.json'.length)
      return relative.startsWith(prefix) && relative.endsWith('.json')
    }
    return relative.startsWith(entry + '/')
  })
}

test('manifest 声明私有、纯配置的 dsh-mcp-config bundle', () => {
  assert.equal(manifest.name, 'dsh-mcp-config')
  assert.equal(manifest.version, '0.1.0')
  assert.equal(manifest.private, true)
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.icon, 'icon.svg')
  assert.equal(manifest.dsh.manifestVersion, 1)
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client, undefined, '配置型 bundle 不声明客户端')
  assert.equal(manifest.main, undefined, '配置型 bundle 没有宿主入口')
  assert.equal(manifest.exports['.'], undefined, '不导出运行时入口')
  assert.equal(manifest.exports['./package.json'], './package.json')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.deepEqual(Object.keys(manifest.exports).sort(), [
    './icon',
    './locale/*.json',
    './package.json',
  ])
  assert.match(manifest.description, /MCP/u)
  assert.match(manifest.description, /context7/u)
  assert.equal(manifest.scripts.test, 'node --test "test/**/*.test.mjs"')
  assert.equal(existsSync(path.join(root, 'index.js')), false)
  assert.equal(existsSync(path.join(root, 'client.js')), false)
})

test('files[] 覆盖全部随包资源且不含测试', () => {
  const resources = [
    'cordis.patch.yml',
    'locale/en.json',
    'locale/zh.json',
    'docs/DETAIL.md',
    'icon.svg',
    'README.md',
    'LICENSE',
  ]
  for (const resource of resources) {
    assert.equal(existsSync(path.join(root, resource)), true, '缺少 ' + resource)
    assert.equal(fileCovered(resource), true, resource + ' 不在 files[] 里')
  }
  assert.deepEqual(
    readdirSync(path.join(root, 'locale'))
      .filter((name) => name.endsWith('.json'))
      .sort(),
    ['en.json', 'zh.json'],
  )
  for (const entry of manifest.files) {
    assert.equal(entry.startsWith('test'), false, 'files[] 不应包含测试：' + entry)
    assert.equal(entry.includes('..'), false, 'files[] 不应逃出包目录：' + entry)
  }
})

test('中英文显示元数据齐全，并声明存在的 DETAIL 文档', () => {
  const en = readJson('locale/en.json')
  const zh = readJson('locale/zh.json')
  for (const [locale, meta] of [
    ['en', en.meta],
    ['zh', zh.meta],
  ]) {
    assert.equal(typeof meta.title, 'string', locale + ' 缺少 title')
    assert.ok(meta.title.trim() !== '', locale + ' 的 title 为空')
    assert.equal(typeof meta.description, 'string', locale + ' 缺少 description')
    assert.ok(meta.description.length > 40, locale + ' 的 description 太短')
    for (const name of ['context7', 'playwright', 'codebase-memory']) {
      assert.match(meta.description.toLowerCase(), new RegExp(name, 'u'), locale + ' 缺少 ' + name)
    }
    assert.equal(meta.detail, 'docs/DETAIL.md')
    assert.equal(existsSync(path.join(root, meta.detail)), true, locale + ' 的 detail 不存在')
  }
  assert.notEqual(en.meta.title, zh.meta.title, '中英文标题应各自本地化')
  assert.match(en.meta.title, /^MCP/u)
  assert.match(zh.meta.title, /MCP/u)
})

test('icon.svg 是自包含的 36×36 图标', () => {
  const icon = readText('icon.svg')
  assert.match(icon, /^<svg[^>]*width="36"[^>]*height="36"[^>]*viewBox="0 0 36 36"/u)
  assert.match(icon, /role="img"/u)
  assert.match(icon, /aria-label="[^"]+"/u)
  assert.doesNotMatch(icon, /<(script|style|image|foreignObject)\b/u)
  assert.equal(/href=|url\(/u.test(icon), false, '图标不得引用外部资源')
  assert.ok(Buffer.byteLength(icon, 'utf8') <= 256 * 1024, '图标超过 256 KiB')
})

test('README 与 DETAIL 说明共存、启用与测试方式', () => {
  const readme = readText('README.md')
  const detail = readText('docs/DETAIL.md')
  for (const heading of [
    '## 包含的配置',
    '## 与 dsh-rd-suite 的关系',
    '## 安装',
    '## 启用与停用',
    '## 测试',
    '## 结构',
  ]) {
    assert.ok(readme.includes(heading), 'README 缺少 ' + heading)
  }
  for (const token of [
    'dsh-mcp-config',
    'dsh-rd-suite',
    'context7-mcp',
    'playwright-mcp',
    'codebase-memory-mcp',
    'install_bundle',
    '不需要合并',
    'npm test',
    manifest.scripts.test,
  ]) {
    assert.ok(readme.includes(token), 'README 缺少 ' + token)
  }
  assert.match(readme, /互不依赖/u)
  assert.match(readme, /已有 profile 对 .* 的按行 id 覆盖仍命中/u)
  for (const id of ['context7-mcp', 'playwright-mcp', 'codebase-memory-mcp']) {
    assert.ok(detail.includes(id), 'DETAIL 缺少 ' + id)
  }
  assert.ok(detail.trim().length > 100, 'DETAIL 太短')
})
