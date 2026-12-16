// Host wrapper: routes, config compatibility, feature gate, summary and disposal.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { apply, VERSION, name, inject, Config } from '../index.js';
import { FEATURES_PATH } from '../src/features.js';
import { LocalAsrClient } from '../src/pro-prompt/lib/local-asr.js';

const ROUTES = [
  '/input-studio/features',
  '/pro-prompt/default-mode',
  '/pro-prompt/optimize',
  '/pro-prompt/status',
];

const RETIRED_ROUTES = [
  '/pro-prompt/local-asr/prepare',
  '/pro-prompt/voice-settings',
  '/pro-prompt/voice/process',
];

function mockRequest(method, body, url = '/') {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
  return { method, url, headers: {}, async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk; } };
}

function mockResponse() {
  return {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(text) { if (typeof text === 'string') this.body += text; },
    json() { return JSON.parse(this.body); },
  };
}

async function withDataDir(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'input-studio-host-'));
  try { await run(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

function harness(options = {}) {
  const registered = new Map();
  const edits = [];
  const logs = [];
  const effects = [];
  const injectedDeps = [];
  const providers = new Map();
  const webServer = { register(entry) { registered.set(entry.path, entry.handler); return () => registered.delete(entry.path); } };
  const summaryService = {
    register(id, read) { providers.set(id, read); return () => providers.delete(id); },
  };
  const services = {
    webServer,
    ...(options.llm === undefined ? {} : { llm: options.llm }),
    ...(options.defaultModel === undefined ? {} : { agentDefaultModel: options.defaultModel }),
    ...(options.editor === false ? {} : {
      configEditor: {
        async edit(entry, change) {
          edits.push({ entry, next: change({ enabled: true, proPrompt: { maxSeconds: 30, apiKey: 'sk-legacy-secret-123456', polishModel: 'deepseek-ai/DeepSeek-V4.1-Flash' }, features: { voice: false, style: false } }) });
        },
      },
    }),
  };
  const ctx = {
    fiber: { entry: { id: 'input-studio' } },
    get(service) { return services[service]; },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') effects.push(cleanup);
      return cleanup;
    },
    logger: { info(text) { logs.push(text); }, warn(text) { logs.push(text); }, error(text) { logs.push(text); } },
  };
  if (options.summary !== false) {
    ctx.inject = (deps, callback) => {
      injectedDeps.push(deps);
      return callback(options.summaryScope || { dshWorkbenchSummaries: summaryService });
    };
  }
  const config = options.config === undefined
    ? { proPrompt: { localAsr: { dataDir: options.dataDir || '' } }, features: options.features || {} }
    : options.config;
  apply(ctx, config);
  async function call(method, pathname, body, peer = { signal: new AbortController().signal }) {
    const handler = registered.get(pathname.split('?')[0]);
    assert.ok(handler, 'route not registered: ' + pathname);
    const response = mockResponse();
    await handler(mockRequest(method, body, pathname), response, peer);
    return response;
  }
  async function disposeAll() {
    for (const cleanup of effects.splice(0).reverse()) await cleanup();
  }
  return { registered, call, edits, logs, effects, injectedDeps, providers, ctx, disposeAll };
}

test('the package exports the manifest shape and version 0.1.0', () => {
  assert.equal(name, 'input-studio');
  assert.equal(VERSION, '0.1.0');
  assert.deepEqual(inject, ['webServer']);
  assert.equal(typeof Config, 'function');
  const resolved = Config({ proPrompt: {}, features: {} });
  assert.equal(typeof resolved, 'object');
})

test('apply registers only status, optimize, default-mode and features without touching ASR', async () => withDataDir(async (dataDir) => {
  const originalDispose = LocalAsrClient.prototype.dispose;
  const originalStatus = LocalAsrClient.prototype.status;
  const originalPrepare = LocalAsrClient.prototype.prepare;
  let disposed = 0;
  let statusCalls = 0;
  let prepareCalls = 0;
  LocalAsrClient.prototype.dispose = async function patchedDispose() { disposed += 1; return originalDispose.call(this); };
  LocalAsrClient.prototype.status = async function patchedStatus() { statusCalls += 1; return originalStatus.call(this); };
  LocalAsrClient.prototype.prepare = async function patchedPrepare() { prepareCalls += 1; return originalPrepare.call(this); };
  try {
    const h = harness({ dataDir });
    assert.deepEqual([...h.registered.keys()].sort(), ROUTES);
    for (const retired of RETIRED_ROUTES) assert.equal(h.registered.has(retired), false, retired + ' is not registered');
    assert.equal(h.registered.has('/assist-suite/features'), false, 'the old assistant route is not owned here');
    const status = await h.call('GET', '/pro-prompt/status?sessionId=s1');
    assert.equal(status.statusCode, 200);
    const data = status.json().data;
    assert.equal(data.version, '0.1.0');
    assert.deepEqual(data.features, { optimize: true, quickPrompts: true });
    assert.equal(data.quickPrompts.length, 5);
    for (const retired of ['asr', 'asrReady', 'offlineRecognition', 'runtimeReady', 'modelState', 'language', 'maxSeconds', 'polish']) {
      assert.equal(retired in data, false, 'status carries no voice field: ' + retired);
    }
    assert.equal(data.defaultMode, 'structure');
    assert.equal(status.headers['cache-control'], 'no-store');
    assert.equal(JSON.stringify(data).includes('sk-legacy-secret'), false);
    assert.equal(h.logs.join('\n').includes('sk-legacy-secret'), false);
    assert.deepEqual(h.injectedDeps, [['dshWorkbenchSummaries']], 'optional summary service is requested via ctx.inject');

    await h.disposeAll();
    assert.equal(disposed, 0, 'the retired ASR client is never constructed or disposed');
    assert.equal(statusCalls, 0, 'apply and status never probe the ASR client');
    assert.equal(prepareCalls, 0, 'apply never prepares the local model');
  } finally {
    LocalAsrClient.prototype.dispose = originalDispose;
    LocalAsrClient.prototype.status = originalStatus;
    LocalAsrClient.prototype.prepare = originalPrepare;
  }
}));

test('the feature route flips one switch, persists it and shuts the matching pro-prompt route', async () => withDataDir(async (dataDir) => {
  const h = harness({ dataDir });
  try {
    const read = await h.call('GET', FEATURES_PATH);
    assert.equal(read.statusCode, 200);
    const state = read.json().data;
    assert.deepEqual(state.features.map(entry => entry.id), ['optimize', 'quickPrompts']);
    assert.equal(state.catalog.length, 2);

    const flipped = await h.call('POST', FEATURES_PATH, { id: 'optimize', enabled: false });
    assert.equal(flipped.statusCode, 200);
    assert.equal(flipped.json().data.persisted, true);
    assert.equal(h.edits.length, 1);
    assert.equal(h.edits[0].entry.id, 'input-studio');
    assert.equal(h.edits[0].next.features.optimize, false);
    assert.equal(h.edits[0].next.features.voice, false, 'the retired voice key stays untouched');
    assert.equal(h.edits[0].next.features.quickPrompts, true);
    assert.equal(h.edits[0].next.features.style, false, 'keys already in the row section are preserved untouched');
    assert.equal(h.edits[0].next.proPrompt.maxSeconds, 30, 'the proPrompt section survives');

    const disabled = await h.call('POST', '/pro-prompt/optimize', { text: 'hello' });
    assert.equal(disabled.statusCode, 503);
    assert.equal(disabled.json().error.code, 'FEATURE_DISABLED');
    const status = await h.call('GET', '/pro-prompt/status');
    assert.deepEqual(status.json().data.features, { optimize: false, quickPrompts: true });
    const summary = h.providers.get('input-studio')();
    assert.equal(summary.optimize, false);
    assert.equal(summary.optimizeCalls, 0);
  } finally { await h.disposeAll(); }
}));

test('proPrompt.enabled=false still locks both switches and registers no pro-prompt routes', async () => withDataDir(async (dataDir) => {
  const h = harness({ config: { proPrompt: { enabled: false, localAsr: { dataDir } }, features: {} } });
  try {
    assert.deepEqual([...h.registered.keys()], [FEATURES_PATH]);
    const read = await h.call('GET', FEATURES_PATH);
    assert.equal(read.statusCode, 200);
    const data = read.json().data;
    assert.deepEqual(data.features.map(entry => [entry.id, entry.enabled, entry.locked]), [
      ['optimize', false, true], ['quickPrompts', false, true],
    ]);
    const refused = await h.call('POST', FEATURES_PATH, { id: 'optimize', enabled: true });
    assert.equal(refused.statusCode, 409);
    assert.equal(refused.json().error.code, 'FEATURE_LOCKED');
    const retired = await h.call('POST', FEATURES_PATH, { id: 'voice', enabled: true });
    assert.equal(retired.statusCode, 400);
    assert.equal(retired.json().error.code, 'UNKNOWN_FEATURE');
    const summary = h.providers.get('input-studio')();
    assert.equal('voiceReady' in summary, false);
    assert.equal('voice' in summary, false);
    assert.equal('voiceCalls' in summary, false);
    assert.equal(summary.optimize, false);
    assert.equal(summary.quickPrompts, false);
    assert.match(summary.headline, /优化关/);
    assert.equal(summary.headline.includes('语音'), false);
  } finally { await h.disposeAll(); }
}));

test('the optional Workbench summary reports switches and recent optimize calls', async () => withDataDir(async (dataDir) => {
  let streams = 0;
  const llm = {
    async *stream() {
      streams += 1;
      yield { type: 'text-delta', text: '请先给出结论，再说明理由。' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  };
  const defaultModel = { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-v4.1' }) };
  const h = harness({ dataDir, llm, defaultModel });
  try {
    assert.equal(h.providers.has('input-studio'), true);
    const before = h.providers.get('input-studio')();
    assert.equal(before.id, 'input-studio');
    assert.equal(before.title, '输入增强');
    assert.equal(before.version, '0.1.0');
    for (const retired of ['voiceReady', 'voiceState', 'voiceCalls', 'voice']) assert.equal(retired in before, false, retired + ' is retired');
    assert.equal(before.optimize, true);
    assert.equal(before.quickPrompts, true);
    assert.equal(before.defaultMode, 'structure');
    assert.equal(before.quickPromptCount, 5);
    assert.equal(before.optimizeCalls, 0);
    assert.equal(before.lastCallAt, '');
    assert.deepEqual(before.features, { optimize: true, quickPrompts: true });
    assert.equal(before.recentCalls.optimize, 0);
    assert.equal('voice' in before.recentCalls, false);
    assert.equal('modelPrepare' in before.recentCalls, false);
    assert.equal(JSON.stringify(before).includes('语音'), false, 'the summary carries no voice state');

    const optimized = await h.call('POST', '/pro-prompt/optimize', { text: '帮我看看这个登录问题', mode: 'faithful' });
    assert.equal(optimized.statusCode, 200, optimized.body);
    assert.equal(streams, 1);
    const after = h.providers.get('input-studio')();
    assert.equal(after.optimizeCalls, 1);
    assert.equal('voiceCalls' in after, false);
    assert.equal(after.recentCalls.optimize, 1);
    assert.equal(after.recentCalls.total, 1);
    assert.equal(after.recentCalls.lastKind, 'optimize');
    assert.equal(typeof after.lastCallAt, 'string');
    assert.notEqual(after.lastCallAt, '');
    assert.match(after.headline, /优化开/);
    assert.match(after.text, /优化调用 1 次/);

    await h.call('POST', FEATURES_PATH, { id: 'quickPrompts', enabled: false });
    const third = h.providers.get('input-studio')();
    assert.equal(third.quickPrompts, false);
    assert.equal(third.optimize, true);
    assert.equal(third.optimizeCalls, 1, 'counters survive a feature switch write');
  } finally { await h.disposeAll(); }
}));

test('the summary registration is optional and absence of the service stays silent', async () => withDataDir(async (dataDir) => {
  const noInject = harness({ dataDir, summary: false });
  try {
    assert.equal(noInject.providers.size, 0);
    assert.equal(noInject.registered.size, ROUTES.length);
  } finally { await noInject.disposeAll(); }
  const emptyScope = harness({ dataDir, summaryScope: {} });
  try {
    assert.equal(emptyScope.providers.size, 0);
    assert.equal(emptyScope.registered.size, ROUTES.length);
  } finally { await emptyScope.disposeAll(); }
}));
