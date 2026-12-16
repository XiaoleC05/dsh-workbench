/**
 * /status 路由的接线验证：显式 ?root= 定位工作区、?sessionId= 只返回该会话的工具耗时，
 * 并从工作区子包返回 metadataRoot 与账本轮次。
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'

import { apply } from '../index.js'
import { resetToolTiming } from '../lib/tool-timing.js'

let workspaceRoot
let suiteRoot

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value), 'utf8')
}

before(() => {
  workspaceRoot = mkdtempSync(join(tmpdir(), 'rd-route-workspace-'))
  writeJson(join(workspaceRoot, 'package.json'), { name: 'fixture-workspace', version: '0.1.0' })
  writeFileSync(join(workspaceRoot, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n', 'utf8')
  suiteRoot = join(workspaceRoot, 'packages', 'rd-suite')
  writeJson(join(suiteRoot, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
  mkdirSync(join(suiteRoot, 'docs'), { recursive: true })
  const rows = ['| 轮次 | Issue | 模块 | 结论 |', '|---|---|---|---|']
  for (let index = 1; index <= 107; index += 1) rows.push(`| 第 ${index} 轮 | #${index} | module | ok |`)
  writeFileSync(join(suiteRoot, 'docs', 'ITERATIONS.md'), ['# 账本', '', ...rows].join('\n'), 'utf8')
  writeFileSync(join(suiteRoot, 'docs', 'CHANGELOG.md'), '# 变更日志\n\n## 2.0.3 — 2026-12-01\n', 'utf8')
})

after(() => {
  resetToolTiming()
  if (workspaceRoot !== undefined) rmSync(workspaceRoot, { recursive: true, force: true })
})

test('状态路由按 root 发现 metadataRoot，并按 sessionId+root 返回工具耗时', async () => {
  resetToolTiming()
  const routes = []
  const listeners = []
  const registeredTools = []
  const service = {
    register(definition) {
      registeredTools.push(definition)
      return () => {}
    },
  }
  const workingDirectory = {
    get: (session) => session?.header?.cwd ?? workspaceRoot,
    ensure: async () => workspaceRoot,
  }
  const ctx = {
    get tools() { return service },
    systemPrompt: { section: () => () => {} },
    webServer: { register: (route) => { routes.push(route); return () => {} } },
    effect: (callback) => callback(),
    workingDirectory,
    subprocess: { exec: async () => ({ exitCode: 1, stdout: '', stderr: 'fixture' }) },
    on(event, listener) {
      if (event === 'tools/execute') listeners.push(listener)
      return () => {}
    },
    get(name) {
      if (name === 'workspaceRegistry') return { list: () => [{ path: workspaceRoot, title: 'fixture' }] }
      if (name === 'workingDirectory') return workingDirectory
      return undefined
    },
  }
  apply(ctx, {})
  assert.equal(listeners.length, 1, '根插件必须挂上 tools/execute 观察器')
  const route = routes.find((item) => item.path === '/dsh-code-pipeline/api/status')
  assert.ok(route)

  const session = { id: 'sess-route', header: { cwd: workspaceRoot } }
  const returned = await listeners[0](
    { name: 'read_file', agent: { id: session.id, session } },
    async () => ({ isError: false, value: { ok: true }, content: [] }),
  )
  assert.equal(returned.isError, false)
  await listeners[0](
    { name: 'grep', agent: { id: 'other-session', session: { id: 'other-session', header: { cwd: workspaceRoot } } } },
    async () => ({ isError: false, value: null, content: [] }),
  )

  const request = (query) =>
    route.resource(new Request(`http://localhost${route.path}${query}`), {})

  const admitted = await request(`?root=${encodeURIComponent(workspaceRoot)}&sessionId=sess-route`)
  assert.equal(admitted.status, 200)
  const body = await admitted.json()
  assert.equal(body.ok, true)
  assert.equal(body.root, workspaceRoot, 'root 仍是工作区根')
  assert.equal(body.metadataRoot, suiteRoot, 'metadataRoot 指向子包文档根')
  assert.deepEqual(body.rounds, { rows: 107, lastRound: 107 })
  assert.equal(body.changelogVersion, '2.0.3')
  assert.deepEqual(body.warnings, [])
  assert.equal(body.toolTiming.length, 1, '只返回当前会话的统计')
  assert.equal(body.toolTiming[0].tool, 'read_file')
  assert.equal(body.toolTiming[0].calls, 1)

  const noSession = await (await request(`?root=${encodeURIComponent(workspaceRoot)}`)).json()
  assert.equal(noSession.toolTiming, undefined, '没有 sessionId 不返回进程级统计')
  const otherSession = await (await request(`?root=${encodeURIComponent(workspaceRoot)}&sessionId=other-session`)).json()
  assert.equal(otherSession.toolTiming.length, 1)
  assert.equal(otherSession.toolTiming[0].tool, 'grep')
  assert.equal(registeredTools.some((tool) => tool.name === 'github_workflow'), true)
})
