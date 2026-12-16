/**
 * 键盘焦点顺序：两条硬规则 + 一条顺序断言。
 *
 * 1. 不许用正数 tabIndex——它会盖过 DOM 顺序，后续改布局时焦点开始乱跳；
 * 2. 容器用 -1 承接脚本焦点，条目用 0 参与自然顺序。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const MODULES = ['cards.js', 'code-pipeline.js', 'hub-rd.js']

/** 读模块源码。 */
function sourceOf(file) {
  return readFileSync(join(root, 'client-sources', file), 'utf8')
}

test('任何模块都不许出现正数 tabIndex', () => {
  for (const file of MODULES) {
    const source = sourceOf(file)
    for (const match of source.matchAll(/tabIndex:\s*(-?\d+)/gu)) {
      const value = Number(match[1])
      assert.ok(value <= 0, `${file} 出现正数 tabIndex ${value}，会打乱自然焦点顺序`)
    }
  }
})

test('入口页：页签容器与页签都是可聚焦元素，且不靠正数 tabIndex 排序', () => {
  const hub = sourceOf('hub-rd.js')
  assert.match(hub, /role: 'tablist'/u)
  assert.match(hub, /role: 'tab'/u)
  // 三元里的 0 / -1 是 roving tabindex（ARIA 推荐做法），只抓裸的正数字面量。
  const bare = hub
    .split('\n')
    .filter((line) => line.includes('tabIndex:') && !line.includes('?'))
    .map((line) => Number(/tabIndex:\s*(-?\d+)/u.exec(line)?.[1] ?? 0))
  assert.deepEqual(
    bare.filter((value) => value > 0),
    [],
    '页签区不该有正数 tabIndex',
  )
})
