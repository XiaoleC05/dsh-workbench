/**
 * MCP 行的结构守卫：context7 启用，可选 MCP 默认禁用，版本写死不用 @latest。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')

/** 取一个 insert 行的块（到下一个 `- insert:` 或文件尾），剥掉注释行。 */
function rowBlock(id) {
  const start = patch.indexOf(`- id: ${id}`)
  assert.ok(start > 0, `缺少 ${id} 行`)
  const next = patch.indexOf('- insert:', start)
  return patch
    .slice(start, next < 0 ? patch.length : next)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n')
}

test('context7 行启用且版本写死', () => {
  const block = rowBlock('context7-mcp')
  assert.equal(block.includes('disabled: true'), false)
  assert.match(block, /@upstash\/context7-mcp@4\.7\.3/u)
})

test('playwright 与 codebase-memory 行默认禁用、版本写死', () => {
  for (const [id, pkg] of [
    ['playwright-mcp', '@playwright/mcp@0.0.87'],
    ['codebase-memory-mcp', 'codebase-memory-mcp@0.13.0'],
  ]) {
    const block = rowBlock(id)
    assert.match(block, /disabled: true/u, `${id} 应当默认禁用`)
    assert.ok(block.includes(pkg), `${id} 应当写死版本 ${pkg}`)
    assert.match(block, /serverName: /u, `${id} 要声明 serverName`)
  }
})

test('所有 MCP 行都不用 @latest', () => {
  const code = patch
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n')
  assert.equal(code.includes('@latest'), false, '版本必须写死，保证可复现')
})
