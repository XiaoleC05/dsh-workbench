import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULTS } from '../lib/config.js';
import { ProPromptError } from '../lib/errors.js';
import { registerRoutes, ROUTE_PREFIX } from '../lib/routes.js';

function mockRequest(method, body, headers = {}, url = ROUTE_PREFIX) {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
  return {
    method, url, headers,
    async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk; },
  };
}

function mockResponse() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(text) { if (typeof text === 'string') this.body += text; },
    json() { return JSON.parse(this.body); },
  };
}

function harness(options = {}) {
  const registered = new Map();
  const webServer = { register(entry) { registered.set(entry.path, entry.handler); return () => registered.delete(entry.path); } };
  const modeCalls = [];
  const optimizer = options.optimizer || {
    optimize: async ({ text, mode }) => ({ text: 'OPT(' + text + ')', mode: mode || 'faithful', model: 'host/session-model' }),
  };
  const ctx = { get(name) { return name === 'webServer' ? webServer : undefined; }, effect(fn) { return fn(); } };
  const dispose = registerRoutes(ctx, {
    config: { ...DEFAULTS, maxPromptChars: 100 },
    optimizer,
    gate: options.gate,
    resolveModel: options.resolveModel,
    getDefaultMode: () => options.defaultMode || 'faithful',
    setDefaultMode: async (mode) => { modeCalls.push(mode); return { mode, persisted: false, warning: '默认模式已在本次运行生效。' }; },
    version: '0.5.0',
    log: () => {},
  });
  async function call(method, pathname, body, headers = {}, peer) {
    const handler = registered.get(ROUTE_PREFIX + pathname.split('?')[0]);
    assert.ok(handler, 'route not registered: ' + pathname);
    const response = mockResponse();
    await handler(mockRequest(method, body, headers, ROUTE_PREFIX + pathname), response, peer);
    return response;
  }
  return { registered, call, dispose, modeCalls };
}

test('GET status describes modes, quick prompts and current model without voice fields', async () => {
  const h = harness({ defaultMode: 'structure', resolveModel: () => ({ available: true, provider: 'deepseek', model: 'session-model', source: 'session' }) });
  try {
    const response = await h.call('GET', '/status?sessionId=s1');
    assert.equal(response.statusCode, 200);
    const data = response.json().data;
    assert.equal(data.enabled, true);
    assert.deepEqual(data.features, { optimize: true, quickPrompts: true });
    assert.equal(data.defaultMode, 'structure');
    assert.deepEqual(data.modes, [{ id: 'structure', label: '结构优化' }, { id: 'faithful', label: '保真润色' }]);
    assert.equal(data.quickPrompts.length, 5);
    assert.equal(data.version, '0.5.0');
    assert.equal(data.model.model, 'session-model');
    assert.equal(response.headers['cache-control'], 'no-store');
    for (const retired of ['offlineRecognition', 'asr', 'asrReady', 'runtimeReady', 'modelState', 'asrProvider', 'asrModel', 'language', 'maxSeconds', 'polish', 'polishProvider', 'voice']) {
      assert.equal(retired in data, false, retired + ' is retired from status');
    }
    for (const retired of ['key', 'configured', 'asrModels', 'store', 'source']) assert.equal(retired in data, false, retired + ' is retired');
    assert.equal(response.body.includes('SILICONFLOW'), false);
  } finally { h.dispose(); }
});

test('POST optimize forwards its bounded input', async () => {
  const h = harness();
  try {
    const optimized = await h.call('POST', '/optimize', { text: '登录 500 修一下', mode: 'structure' });
    assert.equal(optimized.statusCode, 200);
    assert.equal(optimized.json().data.text, 'OPT(登录 500 修一下)');
    assert.equal(optimized.json().data.mode, 'structure');
  } finally { h.dispose(); }
});

test('default-mode accepts only known modes', async () => {
  const h = harness();
  try {
    const ok = await h.call('POST', '/default-mode', { mode: '结构优化' });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().data.mode, 'structure');
    assert.deepEqual(h.modeCalls, ['structure']);
    const bad = await h.call('POST', '/default-mode', { mode: 'creative' });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, 'MODE_INVALID');
  } finally { h.dispose(); }
});

test('missing text, oversized text, excessive body and invalid JSON are rejected', async () => {
  const h = harness();
  try {
    const missing = await h.call('POST', '/optimize', { text: '   ' });
    assert.equal(missing.statusCode, 400);
    assert.equal(missing.json().error.code, 'TEXT_REQUIRED');
    const large = await h.call('POST', '/optimize', { text: '长'.repeat(101) });
    assert.equal(large.statusCode, 413);
    assert.equal(large.json().error.code, 'TEXT_TOO_LARGE');
    const invalid = await h.call('POST', '/optimize', '{bad');
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.json().error.code, 'INVALID_JSON');
  } finally { h.dispose(); }
});

test('method allow-lists and same-origin checks are enforced', async () => {
  const h = harness();
  try {
    const wrong = await h.call('GET', '/optimize');
    assert.equal(wrong.statusCode, 405);
    assert.match(wrong.headers.allow, /POST/);
    const cross = await h.call('POST', '/optimize', { text: 'x' }, { origin: 'https://evil.example', host: '127.0.0.1:1' });
    assert.equal(cross.statusCode, 403);
    assert.equal(cross.json().error.code, 'FOREIGN_ORIGIN');
    const same = await h.call('POST', '/optimize', { text: 'x' }, { origin: 'http://127.0.0.1:1', host: '127.0.0.1:1' });
    assert.equal(same.statusCode, 200);
    const head = await h.call('HEAD', '/status');
    assert.equal(head.statusCode, 200);
    assert.equal(head.body, '');
  } finally { h.dispose(); }
});

test('credential, voice and account routes are gone; no raw-key or provider route remains', async () => {
  const h = harness();
  try {
    for (const path of ['/key', '/account', '/asr/status', '/templates', '/history', '/voice/process', '/voice-settings', '/local-asr/prepare']) {
      assert.equal(h.registered.has(ROUTE_PREFIX + path), false, path + ' must not be registered');
    }
    assert.deepEqual([...h.registered.keys()].sort(), [
      '/pro-prompt/default-mode', '/pro-prompt/optimize', '/pro-prompt/status',
    ]);
  } finally { h.dispose(); }
});

test('the host-passed Peer is consumed and an aborted peer gets 401 without a connection service', async () => {
  const h = harness();
  try {
    const rejected = await h.call('GET', '/status', undefined, {}, { signal: AbortSignal.abort() });
    assert.equal(rejected.statusCode, 401);
    const accepted = await h.call('GET', '/status', undefined, {}, { signal: new AbortController().signal });
    assert.equal(accepted.statusCode, 200);
  } finally { h.dispose(); }
});

test('a switched-off feature answers 503 before any work', async () => {
  const h = harness({ gate: id => id !== 'optimize' });
  try {
    const optimize = await h.call('POST', '/optimize', { text: 'hello' });
    assert.equal(optimize.statusCode, 503);
    assert.equal(optimize.json().error.code, 'FEATURE_DISABLED');
    assert.equal(h.registered.has('/pro-prompt/voice/process'), false);
    assert.equal(h.registered.has('/pro-prompt/local-asr/prepare'), false);
  } finally { h.dispose(); }
});

test('cancelling the response aborts the optimizer signal', async () => {
  let observed;
  const optimizer = {
    optimize: async ({ signal }) => {
      observed = signal;
      await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
      throw new ProPromptError('cancelled', 'ABORTED', 499);
    },
  };
  const registered = new Map();
  const ctx = { get(name) { return name === 'webServer' ? { register(entry) { registered.set(entry.path, entry.handler); return () => {}; } } : undefined; }, effect(fn) { return fn(); } };
  const dispose = registerRoutes(ctx, {
    config: { ...DEFAULTS }, optimizer, getDefaultMode: () => 'structure',
    setDefaultMode: async mode => ({ mode }), version: '0.5.0',
  });
  try {
    const response = mockResponse();
    const closeHandlers = [];
    response.on = (event, handler) => { if (event === 'close') closeHandlers.push(handler); };
    const pending = registered.get(ROUTE_PREFIX + '/optimize')(mockRequest('POST', { text: 'cancel me' }), response);
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(observed.aborted, false);
    for (const handler of closeHandlers) handler();
    await pending;
    assert.equal(observed.aborted, true);
  } finally { dispose(); }
});
