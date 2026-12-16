// The input-studio switch store: its own route, its own window key.
import assert from 'node:assert/strict';
import { test } from 'node:test';

let captured = null;
const requests = [];
globalThis.window = { __ModuleLoader__: { load(definition) { captured = definition; } } };
globalThis.fetch = async (url, options) => {
  requests.push({ url: String(url), options: options || {} });
  if (options && options.method === 'POST') {
    const body = JSON.parse(options.body);
    return new Response(JSON.stringify({ ok: true, data: { features: [{ id: body.id, enabled: body.enabled, locked: false }], catalog: [], persisted: true } }), { status: 200 });
  }
  return new Response(JSON.stringify({ ok: true, data: { features: [{ id: 'voice', enabled: true, locked: false }, { id: 'optimize', enabled: true, locked: false }, { id: 'quickPrompts', enabled: true, locked: false }], catalog: [{ id: 'voice' }, { id: 'optimize' }, { id: 'quickPrompts' }], persisted: true } }), { status: 200 });
};
await import('../src/client/features.js');

const plugin = captured.factory(function requireStub(name) {
  if (name === 'react') return {};
  throw new Error('unexpected module: ' + name);
});
const browser = plugin.__test;

test('the store uses /input-studio/features and the __INPUT_STUDIO_FEATURES__ key', async () => {
  assert.equal(captured.id, '@local/input-studio-features');
  assert.equal(browser.PATH, '/input-studio/features');
  assert.equal(browser.SHARED_KEY, '__INPUT_STUDIO_FEATURES__');
  assert.equal(browser.SHARED_KEY === '__ASSIST_SUITE_FEATURES__', false);
  assert.equal(typeof window.__INPUT_STUDIO_FEATURES__, 'object');
  assert.equal(window.__ASSIST_SUITE_FEATURES__, undefined, 'the assistant store is not touched');

  requests.length = 0;
  await plugin.apply({});
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(requests[0].url, '/input-studio/features');
  assert.equal(requests[0].options.method, 'GET');
  assert.equal(requests[0].options.credentials, 'same-origin');
  const store = window.__INPUT_STUDIO_FEATURES__;
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.status, 'ready');
  assert.equal(snapshot.features.length, 3);
  assert.equal(store.isEnabled('voice'), true);
  assert.equal(store.isEnabled('quickPrompts'), true);
  assert.equal(store.isLocked('voice'), false);
});

test('a toggle posts one id, applies optimistically and rolls back on failure', async () => {
  let fail = false;
  const calls = [];
  const store = browser.createFeatureStore(async (url, options) => {
    calls.push({ url, options });
    if (options.method === 'POST' && !fail) {
      return new Response(JSON.stringify({ ok: true, data: { features: [{ id: 'voice', enabled: false, locked: false }], catalog: [], persisted: true } }), { status: 200 });
    }
    if (options.method === 'POST' && fail) {
      return new Response(JSON.stringify({ ok: false, error: { code: 'FEATURE_LOCKED', message: '该功能已在 profile 配置中关闭。' } }), { status: 409 });
    }
    return new Response(JSON.stringify({ ok: true, data: { features: [{ id: 'voice', enabled: true, locked: false }], catalog: [], persisted: true } }), { status: 200 });
  });
  await store.ensureLoaded();
  assert.equal(store.isEnabled('voice'), true);
  const ok = await store.toggle('voice', false);
  assert.equal(ok.ok, true);
  assert.equal(store.isEnabled('voice'), false);
  assert.equal(calls.at(-1).url, '/input-studio/features');
  assert.deepEqual(JSON.parse(calls.at(-1).options.body), { id: 'voice', enabled: false });
  assert.equal(calls.at(-1).options.method, 'POST');

  fail = true;
  const bad = await store.toggle('optimize', false);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /profile/);
  assert.equal(store.isEnabled('voice'), false, 'the previous successful state is kept');
  assert.equal(store.getSnapshot().status, 'ready');
});
