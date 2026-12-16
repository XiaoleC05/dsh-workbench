/**
 * 工具耗时的验证：包装透明、失败也计数、环形上限、按 {sessionId, root} 分桶、
 * tools/execute 采集与状态载荷的 scope 口径。
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

import {
  createToolExecuteListener,
  installToolTiming,
  recordToolCall,
  resetToolTiming,
  SAMPLE_LIMIT,
  summarizeToolTiming,
  wrapToolForTiming,
} from '../lib/tool-timing.js'
import { collectStatus } from '../code-pipeline/lib/status.js'

test('包装后调用被计时，返回值与形状不变', async () => {
  resetToolTiming()
  let clock = 0
  const definition = {
    name: 'demo_tool',
    description: '演示',
    async execute(args) {
      clock += 40
      return { ok: true, echo: args.value }
    },
  }
  const wrapped = wrapToolForTiming(definition, { now: () => clock })
  assert.equal(wrapped.name, 'demo_tool', '名称原样透传')
  assert.equal(wrapped.description, '演示')

  const result = await wrapped.execute({ value: 7 })
  assert.deepEqual(result, { ok: true, echo: 7 })
  const [row] = summarizeToolTiming()
  assert.equal(row.tool, 'demo_tool')
  assert.equal(row.calls, 1)
  assert.equal(row.maxMs, 40)
})

test('抛错也计入失败次数，异常照常向上抛', async () => {
  resetToolTiming()
  let clock = 0
  const wrapped = wrapToolForTiming(
    {
      name: 'boom',
      async execute() {
        clock += 10
        throw new Error('炸了')
      },
    },
    { now: () => clock },
  )
  await assert.rejects(() => wrapped.execute(), /炸了/u)
  const [row] = summarizeToolTiming()
  assert.equal(row.failures, 1)
  assert.equal(row.calls, 1)
})

test('汇总按平均耗时降序，top 参数截断', () => {
  resetToolTiming()
  recordToolCall({ tool: 'slow', ms: 100 })
  recordToolCall({ tool: 'slow', ms: 50 })
  recordToolCall({ tool: 'fast', ms: 5 })
  const rows = summarizeToolTiming()
  assert.deepEqual(
    rows.map((row) => row.tool),
    ['slow', 'fast'],
  )
  assert.equal(rows[0].meanMs, 75)
  assert.equal(rows[0].maxMs, 100)
  assert.equal(summarizeToolTiming(1).length, 1)
})

test('环形上限：只保留最近的样本', () => {
  resetToolTiming()
  for (let index = 0; index < SAMPLE_LIMIT + 20; index += 1) recordToolCall({ tool: 'loop', ms: 1 })
  const [row] = summarizeToolTiming()
  assert.equal(row.calls, SAMPLE_LIMIT, '样本数不能超过上限')
})

test('非法样本被忽略', () => {
  resetToolTiming()
  recordToolCall({ tool: '', ms: 5 })
  recordToolCall({ tool: 'x', ms: -1 })
  recordToolCall({ tool: 'x', ms: Number.NaN })
  recordToolCall(null)
  assert.deepEqual(summarizeToolTiming(), [])
})

test('样本按 {sessionId, root} 分桶，汇总只读匹配的 scope', () => {
  resetToolTiming()
  const rootA = resolve('scope-root-a')
  const rootB = resolve('scope-root-b')
  recordToolCall({ tool: 'read', ms: 100, sessionId: 's1', root: rootA })
  recordToolCall({ tool: 'read', ms: 20, sessionId: 's2', root: rootA })
  recordToolCall({ tool: 'read', ms: 40, sessionId: 's1', root: rootB })
  recordToolCall({ tool: 'write', ms: 50, sessionId: 's1', root: rootA, ok: false })
  recordToolCall({ tool: 'read', ms: 5 })

  const exact = summarizeToolTiming(undefined, { sessionId: 's1', root: rootA })
  assert.deepEqual(exact, [
    { tool: 'read', calls: 1, meanMs: 100, maxMs: 100, failures: 0 },
    { tool: 'write', calls: 1, meanMs: 50, maxMs: 50, failures: 1 },
  ])
  assert.equal(summarizeToolTiming(1, { sessionId: 's1', root: rootA }).length, 1)
  assert.equal(summarizeToolTiming({ sessionId: 's1', root: rootA }, 1).length, 1)

  const bySession = summarizeToolTiming(undefined, { sessionId: 's1' })
  assert.equal(bySession.find((row) => row.tool === 'read').calls, 2)
  assert.equal(bySession.find((row) => row.tool === 'read').meanMs, 70)
  const byRoot = summarizeToolTiming(undefined, { root: rootA })
  assert.equal(byRoot.find((row) => row.tool === 'read').calls, 2)
  assert.equal(byRoot.find((row) => row.tool === 'read').meanMs, 60)

  const legacy = summarizeToolTiming()
  assert.equal(legacy.find((row) => row.tool === 'read').calls, 4, '旧 API 仍汇总全部桶')
  assert.equal(legacy.find((row) => row.tool === 'read').meanMs, 41)
})

test('空 scope 与未匹配 scope 都不回退全局', () => {
  resetToolTiming()
  const rootA = resolve('scope-root-a')
  const rootB = resolve('scope-root-b')
  recordToolCall({ tool: 'scoped', ms: 10, sessionId: 's1', root: rootA })
  recordToolCall({ tool: 'unscoped', ms: 20 })
  assert.deepEqual(summarizeToolTiming(undefined, {}), [])
  assert.deepEqual(summarizeToolTiming({}), [])
  assert.deepEqual(summarizeToolTiming(undefined, { sessionId: undefined, root: undefined }), [])
  assert.deepEqual(summarizeToolTiming(5, { sessionId: '', root: '' }), [])
  assert.deepEqual(summarizeToolTiming(undefined, { sessionId: 'missing', root: rootA }), [])
  assert.deepEqual(summarizeToolTiming({ sessionId: 's1', root: rootB }), [])
  assert.equal(summarizeToolTiming().length, 2, '不带 scope 的旧调用仍可看全局')
})

test('分桶上限互不影响：一个 scope 刷满不挤掉另一个 scope', () => {
  resetToolTiming()
  const rootA = resolve('scope-root-a')
  const rootB = resolve('scope-root-b')
  for (let index = 0; index < SAMPLE_LIMIT + 20; index += 1)
    recordToolCall({ tool: 'noisy', ms: 1, sessionId: 's1', root: rootA })
  for (let index = 0; index < 5; index += 1) recordToolCall({ tool: 'quiet', ms: 2, sessionId: 's2', root: rootB })
  assert.equal(summarizeToolTiming(undefined, { sessionId: 's1', root: rootA })[0].calls, SAMPLE_LIMIT)
  assert.equal(summarizeToolTiming(undefined, { sessionId: 's2', root: rootB })[0].calls, 5)
})

test('tools/execute 事件采集成功、isError 与抛错，并原样透传结果', async () => {
  resetToolTiming()
  const root = resolve('scope-event-root')
  const listeners = []
  const ctx = {
    get(service) {
      return service === 'workingDirectory' ? { get: (session) => session?.header?.cwd } : undefined
    },
    on(event, listener) {
      listeners.push({ event, listener })
      return () => {}
    },
  }
  const session = { id: 'sess-1', header: { cwd: root } }
  const exec = { name: 'read_file', agent: { id: 'sess-1', session } }
  let clock = 0
  const dispose = installToolTiming(ctx, { now: () => clock })
  assert.equal(typeof dispose, 'function')
  assert.equal(listeners.length, 1)
  assert.equal(listeners[0].event, 'tools/execute')
  const listener = listeners[0].listener

  const okResult = { isError: false, value: { text: 'ok' }, content: [] }
  const returnedOk = await listener(exec, async () => {
    clock += 30
    return okResult
  })
  assert.equal(returnedOk, okResult, '成功结果原样透传')

  const failResult = { isError: true, error: { message: 'no' }, content: [] }
  const returnedFail = await listener({ ...exec, name: 'failing_tool' }, async () => {
    clock += 50
    return failResult
  })
  assert.equal(returnedFail, failResult, '失败结果原样透传')

  const boom = new Error('boom')
  await assert.rejects(
    listener({ ...exec, name: 'throwing_tool' }, async () => {
      clock += 10
      throw boom
    }),
    (error) => error === boom,
  )

  const rows = summarizeToolTiming(undefined, { sessionId: 'sess-1', root })
  assert.deepEqual(rows, [
    { tool: 'failing_tool', calls: 1, meanMs: 50, maxMs: 50, failures: 1 },
    { tool: 'read_file', calls: 1, meanMs: 30, maxMs: 30, failures: 0 },
    { tool: 'throwing_tool', calls: 1, meanMs: 10, maxMs: 10, failures: 1 },
  ])
  assert.equal(installToolTiming({}, {})(), undefined)
})

test('缺少 session 或 root 的事件样本不会伪装成当前会话', async () => {
  resetToolTiming()
  const root = resolve('scope-event-root')
  const ctx = { get: () => undefined }
  let clock = 0
  const listener = createToolExecuteListener(ctx, { now: () => clock })
  await listener({ name: 'orphan' }, async () => {
    clock += 5
    return { isError: false }
  })
  await listener({ name: 'unrooted', agent: { id: 'sess-2', session: { id: 'sess-2', header: {} } } }, async () => {
    clock += 5
    return { isError: false }
  })
  assert.deepEqual(summarizeToolTiming(undefined, { sessionId: 'sess-2', root }), [])
  assert.deepEqual(summarizeToolTiming(undefined, { sessionId: 'sess-1', root }), [])
  const bySession = summarizeToolTiming(undefined, { sessionId: 'sess-2' })
  assert.equal(bySession.find((row) => row.tool === 'unrooted')?.calls, 1)
  assert.equal(bySession.some((row) => row.tool === 'orphan'), false)
  assert.equal(summarizeToolTiming().find((row) => row.tool === 'orphan')?.calls, 1, '无 scope 样本只留在旧全局口径')
})

test('状态载荷：只带当前 sessionId 与 root 的统计，缺 sessionId 不出现 toolTiming', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'rd-timing-'))
  resetToolTiming()
  try {
    const empty = await collectStatus({ root: workspace })
    assert.equal(empty.toolTiming, undefined, '没有样本时不该出现该字段')

    recordToolCall({ tool: 'demo', ms: 12, sessionId: 's1', root: workspace })
    recordToolCall({ tool: 'other_session', ms: 99, sessionId: 's2', root: workspace })
    recordToolCall({ tool: 'unscoped', ms: 500 })

    const noSession = await collectStatus({ root: workspace })
    assert.equal(noSession.toolTiming, undefined, '没有 sessionId 不把进程统计当成本会话')

    const withSamples = await collectStatus({ root: workspace, sessionId: 's1' })
    assert.equal(withSamples.toolTiming.length, 1)
    assert.equal(withSamples.toolTiming[0].tool, 'demo')
    assert.equal(withSamples.toolTiming[0].calls, 1)

    const other = await collectStatus({ root: workspace, sessionId: 's2' })
    assert.equal(other.toolTiming[0].tool, 'other_session')
    assert.equal((await collectStatus({ root: workspace, sessionId: 'missing' })).toolTiming, undefined)
  } finally {
    rmSync(workspace, { recursive: true, force: true })
    resetToolTiming()
  }
})
