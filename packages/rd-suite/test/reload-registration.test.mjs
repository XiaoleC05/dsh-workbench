/**
 * 热重载注册回归：根插件装配不得改写宿主的 tools.register。
 *
 * 宿主服务由多个插件共享，包装器必须只作用于本插件提交的工具定义。
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'

import { apply } from '../index.js'
import { resetToolTiming, summarizeToolTiming } from '../lib/tool-timing.js'

after(() => {
  resetToolTiming()
})

/** 建一个足够根插件装配的假上下文，记录注册到的工具。 */
function fixtureContext(registered) {
  const service = {
    register(definition) {
      registered.push(definition)
      return () => {}
    },
  }
  const original = service.register
  const ctx = {
    get tools() {
      return service
    },
    systemPrompt: { section: () => () => {} },
    webServer: { register: () => () => {} },
    effect: (fn) => fn(),
    workingDirectory: { get: () => undefined },
    subprocess: {
      exec: async () => ({ exitCode: 1, stdout: '', stderr: 'fixture: not a git repository' }),
    },
    get: () => undefined,
  }
  return { ctx, service, original }
}

test('根插件装配不覆盖 tools.register，连续装配保持原函数引用', () => {
  for (let index = 0; index < 2; index += 1) {
    const registered = []
    const { ctx, service, original } = fixtureContext(registered)
    apply(ctx, {})
    assert.equal(service.register, original, 'tools.register 必须保持宿主原引用')
    assert.ok(registered.some((tool) => tool.name === 'github_workflow'))
    assert.equal(registered.some((tool) => tool.name.startsWith('memory_')), false, '长期记忆已下线')
  }
})

test('旧版残留的共享 register 自有覆盖会被清理并恢复原型方法', () => {
  const registered = []
  const prototype = {
    register(definition) {
      registered.push(definition)
      return () => {}
    },
  }
  const service = Object.create(prototype)
  service.register = () => {
    throw new Error('cannot create effect on inactive context')
  }
  const ctx = {
    tools: service,
    systemPrompt: { section: () => () => {} },
    webServer: { register: () => () => {} },
    effect: (fn) => fn(),
    workingDirectory: { get: () => undefined },
    subprocess: {},
    get: () => undefined,
  }
  apply(ctx, {})
  assert.equal(Object.hasOwn(service, 'register'), false, '自有覆盖必须被清理')
  assert.equal(service.register, prototype.register)
  assert.ok(registered.some((tool) => tool.name === 'github_workflow'))
})

test('计时包装后的工具调用进入耗时统计，失败也记', async () => {
  resetToolTiming()
  const registered = []
  const { ctx, service, original } = fixtureContext(registered)
  apply(ctx, {})
  const workflow = registered.find((tool) => tool.name === 'github_workflow')
  const result = await workflow.execute({ action: 'precheck' }, {})
  assert.equal(result.ok, false, '假 subprocess 下预检应当失败')
  assert.equal(service.register, original)
  assert.ok(summarizeToolTiming().some((row) => row.tool === 'github_workflow' && row.calls === 1))
})

test('状态路由接受新版宿主已鉴权的 Peer，缺少凭据时关闭', async () => {
  const { ctx } = fixtureContext([])
  const routes = []
  ctx.webServer.register = (route) => routes.push(route)
  apply(ctx, {})

  const route = routes.find(({ path }) => path === '/dsh-code-pipeline/api/status')
  assert.equal(route.auth, 'required')
  const request = new Request(`http://localhost${route.path}`)
  const admitted = await route.resource(request, {})
  assert.equal(admitted.status, 200)
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.deepEqual(await admitted.json(), {
    ok: true,
    pluginVersion: manifest.version,
    warnings: ['no-workspace'],
  })
  assert.equal((await route.resource(request)).status, 503)

  ctx.get = (service) => service === 'connection' ? { requestRejection: () => 403 } : undefined
  const refused = await route.resource(request)
  assert.equal(refused.status, 403)
  assert.deepEqual(await refused.json(), { error: { code: 'forbidden' } })
})
