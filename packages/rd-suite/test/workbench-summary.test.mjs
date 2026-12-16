/**
 * Workbench 运行概览的可选只读摘要：注册、计数、清理与失败降级。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { apply } from '../index.js'
import { recordToolCall, resetToolTiming } from '../lib/tool-timing.js'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

function fixture(injectImpl) {
  const routes = []
  const injections = []
  const registered = []
  const service = {
    register(definition) {
      registered.push(definition)
      return () => {}
    },
  }
  const ctx = {
    get tools() { return service },
    systemPrompt: { section: () => () => {} },
    webServer: { register: (route) => { routes.push(route); return () => {} } },
    effect: (fn) => fn(),
    workingDirectory: { get: () => undefined },
    subprocess: {},
    get: () => undefined,
  }
  if (injectImpl === null) delete ctx.inject
  else if (typeof injectImpl === 'function') ctx.inject = injectImpl
  else {
    ctx.inject = (deps, callback) => {
      injections.push({ deps, callback })
      return () => {}
    }
  }
  return { ctx, routes, injections, registered }
}

test('注册 rd-suite 只读摘要，反映版本、PTC 与累计工具耗时', () => {
  resetToolTiming()
  const { ctx, injections } = fixture()
  apply(ctx, {})
  assert.equal(injections.length, 1)
  assert.deepEqual(injections[0].deps, ['dshWorkbenchSummaries'])

  const providers = new Map()
  const scope = {
    dshWorkbenchSummaries: {
      register(id, read) {
        assert.equal(typeof read, 'function')
        providers.set(id, read)
        return () => providers.delete(id)
      },
    },
  }
  const cleanup = injections[0].callback(scope)
  assert.equal(typeof cleanup, 'function')
  assert.equal(providers.has('rd-suite'), true)

  const empty = providers.get('rd-suite')()
  assert.equal(empty.version, manifest.version)
  assert.equal(empty.execution, 'PTC (run_code)')
  assert.equal(empty.toolCalls, 0)
  assert.equal(empty.toolFailures, 0)
  assert.equal(typeof empty.headline, 'string')

  recordToolCall({ tool: 'read', ms: 10, sessionId: 's1', root: 'D:/workspace' })
  recordToolCall({ tool: 'grep', ms: 20, ok: false, sessionId: 's1', root: 'D:/workspace' })
  recordToolCall({ tool: 'unscoped', ms: 5 })
  const populated = providers.get('rd-suite')()
  assert.equal(populated.toolCalls, 3)
  assert.equal(populated.toolFailures, 1)
  assert.equal(populated.trackedTools, 3)

  cleanup()
  assert.equal(providers.has('rd-suite'), false)
  resetToolTiming()
})

test('没有 Workbench、注入失败或服务异常时根插件仍然装得上', () => {
  for (const injectImpl of [null, () => { throw new Error('inject exploded') }]) {
    const { ctx, routes } = fixture(injectImpl)
    assert.doesNotThrow(() => apply(ctx, {}))
    assert.equal(routes.some((route) => route.path === '/dsh-code-pipeline/api/status'), true)
  }

  const missingService = fixture()
  apply(missingService.ctx, {})
  assert.equal(missingService.injections[0].callback({}), undefined)

  const brokenService = fixture()
  apply(brokenService.ctx, {})
  const scope = { dshWorkbenchSummaries: { register() { throw new Error('summary service exploded') } } }
  assert.equal(brokenService.injections[0].callback(scope), undefined)
})
