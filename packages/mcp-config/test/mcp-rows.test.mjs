/**
 * MCP 行的结构守卫：原 id/name/config 不变，context7 启用，可选 MCP 默认禁用，版本写死不用 @latest。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const raw = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
const code = raw
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('#'))
  .join('\n')

/** 把三个 insert 行按 id 切开，只保留行自身的代码。 */
function parseRows() {
  const rows = new Map()
  let current = null
  for (const line of code.split('\n')) {
    const match = /^    - id: ([\w-]+)\s*$/u.exec(line)
    if (match !== null) {
      current = match[1]
      assert.equal(rows.has(current), false, 'duplicate row: ' + current)
      rows.set(current, [line])
      continue
    }
    if (/^- insert:\s*$/u.test(line)) {
      current = null
      continue
    }
    if (current !== null) rows.get(current).push(line)
  }
  return rows
}

const rows = parseRows()
const EXPECTED = [
  ['context7-mcp', 'context7', '@upstash/context7-mcp@4.7.3', false],
  ['playwright-mcp', 'playwright', '@playwright/mcp@0.0.87', true],
  ['codebase-memory-mcp', 'codebase-memory', 'codebase-memory-mcp@0.13.0', true],
]

test('只保留原三条 MCP 行，顺序与 id 不变', () => {
  assert.deepEqual([...rows.keys()], EXPECTED.map((item) => item[0]))
  assert.equal((code.match(/^- insert:/gmu) ?? []).length, 3)
})

test('三行都使用 dsh-mcp-client，并保留原 stdio 配置与参数', () => {
  for (const [id, serverName, pkg, disabled] of EXPECTED) {
    const block = rows.get(id).join('\n')
    assert.match(block, new RegExp('^    - id: ' + id + '$', 'mu'))
    assert.match(block, /^      name: '@deepseek-ai\/dsh-mcp-client'$/mu)
    assert.ok(block.includes('        serverName: ' + serverName + '\n'), id + ' 的 serverName 不对')
    assert.ok(block.includes('        transport: stdio\n'), id + ' 要使用 stdio')
    assert.ok(block.includes('        command: cmd\n'), id + ' 要保留原 command')
    assert.ok(block.includes('        failOnStartupError: true\n'), id + ' 要保留 failOnStartupError')
    const args = block
      .split('\n')
      .map((line) => /^          - '(.*)'$/u.exec(line)?.[1])
      .filter((value) => value !== undefined)
    assert.deepEqual(args, ['/c', 'npx', '-y', pkg], id + ' 的 args 必须与原配置一致')
    if (disabled) {
      assert.ok(block.includes('      disabled: true\n'), id + ' 应当默认禁用')
    } else {
      assert.equal(block.includes('disabled:'), false, id + ' 应当默认启用')
    }
  }
})

test('context7 启用，playwright 与 codebase-memory 默认禁用', () => {
  const states = Object.fromEntries(
    [...rows].map(([id, lines]) => [id, lines.join('\n').includes('disabled: true')]),
  )
  assert.deepEqual(states, {
    'context7-mcp': false,
    'playwright-mcp': true,
    'codebase-memory-mcp': true,
  })
})

test('所有 MCP 行都不用 @latest，版本写死', () => {
  assert.equal(code.includes('@latest'), false, '版本必须写死，保证可复现')
})
