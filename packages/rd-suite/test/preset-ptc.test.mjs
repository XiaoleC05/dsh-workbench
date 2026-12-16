/**
 * Issue #62 回归守卫：PTC registry 迁移、条件指引、Workbench 入口与摘要文案。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const read = (file) => readFileSync(join(root, file), 'utf8')
const patch = read('cordis.patch.yml')

test('preset-rd 使用官方 ptc 预设同款 tool-registry-ptc 行', () => {
  assert.equal(/tool-executor-ptc|dsh-tool-executor-ptc/u.test(patch), false, '旧 PTC 执行器引用应已移除')
  assert.match(
    patch,
    /- id: tool-registry-ptc\r?\n\s+name: '@deepseek-ai\/dsh-tool-registry-ptc'\r?\n\s+config:\r?\n\s+maxSubCallsPerMinute: 512\r?\n\s+maxParallelSubCalls: 8/u,
    'PTC 额度配置应保留在 tool-registry-ptc 行',
  )
  const start = patch.indexOf('- id: tool-registry-ptc')
  const block = patch.slice(start, start + 240)
  assert.equal(/disabled:\s*true/u.test(block), false, 'PTC registry 行不能禁用')
})

test('PTC 文档与界面文案同步，不再声称等待宿主', () => {
  for (const file of ['README.md', 'docs/DESIGN.md', 'docs/DETAIL.md']) {
    const text = read(file)
    assert.match(text, /tool-registry-ptc/u, `${file} 要写明 PTC registry 行`)
    assert.equal(text.includes('tool-executor-ptc'), false, `${file} 仍引用旧执行器`)
    assert.equal(text.includes('PTC 执行器待宿主提供'), false, `${file} 仍称 PTC 待宿主`)
  }
  const hub = read('client-sources/hub-rd.js')
  assert.match(hub, /run_code/u, '界面文案要提到 run_code')
  assert.equal(hub.includes('PTC 待宿主'), false)
  assert.equal(hub.includes('PTC pending host'), false)
  assert.equal(hub.includes('PTC 执行器待宿主'), false)
})

test('S2 的 repo-map 只在插件源码仓库条件下使用', () => {
  assert.match(
    patch,
    /仅当当前仓库是 dsh-rd-suite 源码仓库（存在 scripts\/repo-map\.mjs）时可跑 node scripts\/repo-map\.mjs/u,
  )
  assert.match(patch, /其他仓库不要假设有该脚本/u)
  assert.equal(/陌生仓库先跑 repo-map/u.test(patch), false, '不能再要求任意仓库直接跑 repo-map')
})

test('Workbench 启用时侧栏入口说明与实际一致', () => {
  const readme = read('README.md')
  assert.match(readme, /Workbench 启用时会收起独立的「研发工作台」侧栏图标/u)
  assert.match(readme, /Workbench 首页点「研发模式」/u)
  const hub = read('client-sources/hub-rd.js')
  assert.match(hub, /Workbench 首页「研发模式」或侧栏入口/u)
  assert.match(hub, /__DSH_WORKBENCH_ACTIVE__/u)
})
