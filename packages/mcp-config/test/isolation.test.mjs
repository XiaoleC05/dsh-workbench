/**
 * 与 rd-suite 的隔离：配置型包不带依赖，patch 只引用宿主自带的 MCP 客户端。
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const readText = (relative) => readFileSync(path.join(root, relative), 'utf8')
const manifest = JSON.parse(readText('package.json'))
const patch = readText('cordis.patch.yml')
const code = patch
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('#'))
  .join('\n')

test('manifest 不依赖 dsh-rd-suite 或任何兄弟包', () => {
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.deepEqual(manifest[field] ?? {}, {}, field + ' 应为空：配置型 bundle 不自带依赖')
  }
  assert.equal(JSON.stringify(manifest).includes('rd-suite'), false, 'manifest 不应提到 rd-suite')
})

test('patch 只引用宿主提供的 dsh-mcp-client，不夹带 rd-suite 行', () => {
  assert.equal(/rd-suite/u.test(code), false, 'patch 不依赖 rd-suite')
  const names = [...code.matchAll(/^\s+name: '([^']+)'$/gmu)].map((match) => match[1])
  assert.deepEqual(names, [
    '@deepseek-ai/dsh-mcp-client',
    '@deepseek-ai/dsh-mcp-client',
    '@deepseek-ai/dsh-mcp-client',
  ])
  const ids = [...code.matchAll(/^\s+- id: ([\w-]+)$/gmu)].map((match) => match[1])
  assert.deepEqual(ids, ['context7-mcp', 'playwright-mcp', 'codebase-memory-mcp'])
  assert.equal(ids.includes('preset-rd'), false, '本包不插入研发预设')
  assert.equal(ids.includes('github-issue-first-workflow'), false, '本包不插入 rd-suite 根行')
  assert.equal(ids.includes('github-workflow'), false, '本包不插入 GitHub 工作流行')
})

test('纯配置：没有运行时 JS 入口或客户端声明', () => {
  for (const entry of ['index.js', 'client.js']) {
    assert.equal(existsSync(path.join(root, entry)), false, '不应存在 ' + entry)
  }
  assert.equal(manifest.main, undefined)
  assert.equal(manifest.dsh.client, undefined)
  assert.equal(manifest.exports['.'], undefined)
})
