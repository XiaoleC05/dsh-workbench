import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guard, guardMessage } from '../src/web.js'

const context = connection => ({ get: name => name === 'connection' ? connection : undefined })
const unavailable = { status: 503, code: 'guard-unavailable' }

test('the current host admission receives the complete request and accepts an authenticated peer', () => {
  const request = { headers: { host: 'localhost:1234' }, method: 'GET', url: '/assist-suite/answer-mode', socket: { destroyed: false }, signal: new AbortController().signal }
  const connection = { admit(value) { assert.strictEqual(value, request); return { peer: { signal: new AbortController().signal } } } }
  assert.equal(guard(context(connection), request), undefined)
})

test('modern admission preserves unauthorized, forbidden and unavailable decisions', () => {
  for (const [status, code] of [[401, 'unauthorized'], [403, 'forbidden'], [503, 'guard-unavailable']]) {
    assert.deepEqual(guard(context({ admit: () => ({ rejection: status }) }), { headers: {} }), { status, code })
  }
  const signal = AbortSignal.abort()
  assert.deepEqual(guard(context({ admit: () => ({ peer: { signal } }) }), { headers: {} }), { status: 401, code: 'unauthorized' })
})

test('legacy requestRejection remains compatible and receives all request facts', () => {
  const request = { headers: new Headers({ host: 'localhost' }), method: 'POST', socket: { destroyed: false } }
  for (const status of [undefined, 401, 403, 503]) {
    const result = guard(context({ requestRejection(value) { assert.strictEqual(value, request); return status } }), request)
    assert.deepEqual(result, status === undefined ? undefined : { status, code: status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : 'guard-unavailable' })
  }
})

test('an unavailable, throwing or malformed modern guard never falls back to permission', () => {
  assert.deepEqual(guard(context(undefined), { headers: {} }), unavailable)
  for (const admission of [undefined, null, false, {}, { peer: null }, { rejection: undefined }, { rejection: 200 }]) {
    assert.deepEqual(guard(context({ admit: () => admission, requestRejection: () => undefined }), { headers: {} }), unavailable)
  }
  assert.deepEqual(guard(context({ admit() { throw new Error('unavailable') }, requestRejection: () => undefined }), { headers: {} }), unavailable)
})

test('property-only host contexts can supply the connection service', () => {
  assert.equal(guard({ connection: { admit: () => ({ peer: {} }) } }, { headers: {} }), undefined)
  assert.equal(guard({ get() { throw new Error('scoped lookup unavailable') }, connection: { requestRejection: () => undefined } }, { headers: {} }), undefined)
})

test('the Peer WebServer passes to the handler is the admission decision', () => {
  const live = { signal: new AbortController().signal }
  // A live Peer admits even where re-admission cannot work: no connection service,
  // or a service proxy that throws for a plugin scope without the inject.
  assert.equal(guard({}, { headers: {} }, live), undefined)
  assert.equal(guard(context({ admit() { throw new Error('cannot get property "connection.authentication" without inject') } }), { headers: {} }, live), undefined)
  assert.deepEqual(guard({}, { headers: {} }, { signal: AbortSignal.abort() }), { status: 401, code: 'unauthorized' })
  // Without a Peer the connection fallback still decides, and absence fails closed.
  assert.deepEqual(guard({}, { headers: {} }), unavailable)
  assert.deepEqual(guard({}, { headers: {} }, null), unavailable)
  assert.equal(guard(context({ requestRejection: () => undefined }), { headers: {} }, undefined), undefined)
})

test('guard rejections carry panel-facing messages instead of raw codes', () => {
  assert.equal(guardMessage('unauthorized'), '登录状态已失效，请刷新页面后重试。')
  assert.equal(guardMessage('forbidden'), '请求来源未被宿主信任，已拒绝访问。')
  assert.equal(guardMessage('guard-unavailable'), '宿主鉴权服务暂不可用，请稍后重试。')
})
