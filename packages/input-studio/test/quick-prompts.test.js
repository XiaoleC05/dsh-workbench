import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DEFAULT_QUICK_PROMPTS, QUICK_PROMPTS_PATH, registerQuickPromptRoute, resolveQuickPrompts } from '../src/quick-prompts.js'

function mockResponse() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value },
    end(text) { if (typeof text === 'string') this.body += text },
    json() { return JSON.parse(this.body) },
  }
}

function harness() {
  const routes = new Map()
  const ctx = {
    get(name) { return name === 'webServer' ? { register(entry) { routes.set(entry.path, entry.handler); return () => routes.delete(entry.path) } } : undefined },
    effect: fn => fn(),
  }
  return { ctx, routes }
}

const log = () => {}

test('quick prompt defaults stay available when the legacy config is missing or invalid', () => {
  assert.equal(DEFAULT_QUICK_PROMPTS.length, 5)
  assert.equal(resolveQuickPrompts(undefined), DEFAULT_QUICK_PROMPTS)
  assert.equal(resolveQuickPrompts('not-an-array'), DEFAULT_QUICK_PROMPTS)
  const warnings = []
  assert.equal(resolveQuickPrompts([], warnings), DEFAULT_QUICK_PROMPTS)
  assert.deepEqual(warnings, ['quickPrompts 为空，已回退默认预设'])
  const invalid = []
  assert.equal(resolveQuickPrompts([null, 42, { label: '空', text: '   ' }], invalid), DEFAULT_QUICK_PROMPTS)
  assert.equal(invalid.length, 1)
})

test('quick prompts are trimmed, bounded to six and keep only label and text', () => {
  const items = Array.from({ length: 9 }, (_, index) => index === 0
    ? { label: ' L '.repeat(20), text: ' 问题 ' + '长'.repeat(400) + '  ', ignored: 'secret' }
    : { label: 'L' + index, text: 'T' + index })
  const prompts = resolveQuickPrompts([items[0], '纯文本', ...items.slice(1)])
  assert.equal(prompts.length, 6)
  assert.equal(prompts[0].label.length, 12)
  assert.equal(prompts[0].text.length, 300)
  assert.equal('ignored' in prompts[0], false)
  assert.equal(prompts[1].label, '纯文本')
  assert.equal(prompts[1].text, '纯文本')
})

test('GET quick-prompts serves only the catalog and version; HEAD has no body', async () => {
  const h = harness()
  const quickPrompts = [{ label: '给个例子', text: '给一个具体例子。' }]
  registerQuickPromptRoute(h.ctx, { quickPrompts, version: '0.3.1', log })
  assert.deepEqual([...h.routes.keys()], [QUICK_PROMPTS_PATH])
  assert.equal(QUICK_PROMPTS_PATH, '/input-studio/quick-prompts')
  const handler = h.routes.get(QUICK_PROMPTS_PATH)
  const response = mockResponse()
  await handler({ method: 'GET', url: QUICK_PROMPTS_PATH, headers: {} }, response, { signal: new AbortController().signal })
  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.deepEqual(response.json(), { ok: true, data: { quickPrompts, version: '0.3.1' } })
  const head = mockResponse()
  await handler({ method: 'HEAD', url: QUICK_PROMPTS_PATH, headers: {} }, head, { signal: new AbortController().signal })
  assert.equal(head.statusCode, 200)
  assert.equal(head.body, '')
})

test('quick-prompts route refuses writes, aborted peers and missing auth without touching anything', async () => {
  const h = harness()
  registerQuickPromptRoute(h.ctx, { quickPrompts: DEFAULT_QUICK_PROMPTS, version: '0.3.1', log })
  const handler = h.routes.get(QUICK_PROMPTS_PATH)
  const wrong = mockResponse()
  await handler({ method: 'POST', url: QUICK_PROMPTS_PATH, headers: {} }, wrong, { signal: new AbortController().signal })
  assert.equal(wrong.statusCode, 405)
  assert.equal(wrong.headers.allow, 'GET, HEAD')
  const aborted = mockResponse()
  await handler({ method: 'GET', url: QUICK_PROMPTS_PATH, headers: {} }, aborted, { signal: AbortSignal.abort() })
  assert.equal(aborted.statusCode, 401)
  const noAuth = mockResponse()
  await handler({ method: 'GET', url: QUICK_PROMPTS_PATH, headers: {} }, noAuth)
  assert.equal(noAuth.statusCode, 503)
  assert.equal(noAuth.json().error.code, 'guard-unavailable')
})

test('the quick-prompts route degrades to a readable state without a web server', () => {
  const handle = registerQuickPromptRoute({ get: () => undefined, effect: fn => fn() }, { quickPrompts: [{ label: 'a', text: 'b' }], version: 'v', log })
  assert.deepEqual(handle.getState(), { quickPrompts: [{ label: 'a', text: 'b' }], version: 'v' })
})
