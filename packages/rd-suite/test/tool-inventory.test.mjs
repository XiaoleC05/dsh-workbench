/**
 * 工具清单对账的验证：两种注册写法都要抽得到，文档漏写要报出来。
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  extractToolNames,
  inventory,
  mentionedTools,
  reconcile,
} from '../scripts/tool-inventory.mjs'

test('defineTool 与计时包装写法都能抽出来', () => {
  const source = `
    const a = defineTool({
      name: 'memory_save',
      description: 'x',
    })
    const b = defineTimedTool({
      name: 'memory_search',
      description: 'y',
    })
  `
  assert.deepEqual(extractToolNames(source), ['memory_save', 'memory_search'])
})

test('ctx.tools.register 写法也能抽出来（缩进不影响）', () => {
  const source = `
    ctx.effect(() =>
      ctx.tools.register({
        name: 'memory_list',
        description: 'y',
      }),
    )
  `
  assert.deepEqual(extractToolNames(source), ['memory_list'])
})

test('同一文件多个工具都能抽出来，且不重复', () => {
  const source = `
    ctx.tools.register({ name: 'memory_list' })
    ctx.tools.register({ name: 'memory_read' })
    ctx.tools.register({ name: 'memory_read' })
  `
  assert.deepEqual(extractToolNames(source), ['memory_list', 'memory_read'])
})

test('真实仓库：工具清单只剩 github_workflow', () => {
  const names = inventory()
  assert.deepEqual(names, ['github_workflow'], '记忆与代码修正工具已下线')
})

test('文档对账：漏写会被点名', () => {
  const names = ['alpha_tool', 'beta_tool']
  const docs = [{ file: 'README.md', text: '这里只提到 alpha_tool' }]
  const result = reconcile(names, docs)
  assert.deepEqual(result.documented, ['alpha_tool'])
  assert.deepEqual(result.undocumented, ['beta_tool'])
})

test('文档里形如工具名的词才计入', () => {
  const mentioned = mentionedTools(
    'memory_save 与 code_standardize，还有不存在的 ghost_tool',
    ['memory_save'],
  )
  assert.deepEqual(mentioned, ['memory_save'])
})
