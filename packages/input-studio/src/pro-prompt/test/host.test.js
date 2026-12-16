import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { apply, resolveDshHome } from '../index.js';

function mockRequest(method, body) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))];
  return { method, url: '/', headers: {}, async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk; } };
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
  const edits = [];
  const logs = [];
  const ctx = {
    fiber: { entry: { id: 'pro-prompt' } },
    get(name) {
      if (name === 'webServer') return webServer;
      if (name === 'configEditor' && options.editor !== false) {
        return {
          async edit(entry, change) {
            edits.push({ entry, next: change({ enabled: true, proPrompt: { maxSeconds: 30, apiKey: 'sk-legacy-secret-123456', asrModel: 'FunAudioLLM/SenseVoiceSmall', polishModel: 'deepseek-ai/DeepSeek-V4.1-Flash' } }) });
          },
        };
      }
      return undefined;
    },
    effect(fn) { return fn(); },
    logger: { info(text) { logs.push(text); }, warn(text) { logs.push(text); }, error(text) { logs.push(text); } },
  };
  async function call(method, pathname, body) {
    const handler = registered.get(pathname);
    assert.ok(handler, 'route not registered: ' + pathname);
    const response = mockResponse();
    await handler(mockRequest(method, body), response);
    return response;
  }
  return { registered, call, ctx, edits, logs };
}

async function withHome(run) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'pro-prompt-host-'));
  try { await run(home); } finally { await fs.rm(home, { recursive: true, force: true }); }
}

test('resolveDshHome prefers DSH_HOME and falls back to the home directory', () => {
  assert.equal(resolveDshHome({ DSH_HOME: 'D:\\tmp\\dsh-home' }, () => 'C:\\Users\\x'), 'D:\\tmp\\dsh-home');
  assert.equal(resolveDshHome({}, () => 'C:\\Users\\x'), path.join('C:\\Users\\x', '.dsh'));
});

test('apply registers local-only routes, ignores legacy keys and creates no storage during status', async () => withHome(async (home) => {
  const h = harness();
  const handle = apply(h.ctx, { apiKey: 'sk-host-test-123456', apiKeyEnvFile: path.join(home, '.env'), defaultMode: 'structure', localAsr: { dataDir: path.join(home, 'models') } });
  try {
    assert.deepEqual([...h.registered.keys()].sort(), [
      '/pro-prompt/default-mode', '/pro-prompt/local-asr/prepare', '/pro-prompt/optimize',
      '/pro-prompt/status', '/pro-prompt/voice-settings', '/pro-prompt/voice/process',
    ]);
    assert.equal(h.registered.has('/pro-prompt/key'), false);
    assert.equal(h.registered.has('/pro-prompt/account'), false);
    const status = await h.call('GET', '/pro-prompt/status');
    assert.equal(status.statusCode, 200);
    const data = status.json().data;
    assert.equal(data.offlineRecognition, true);
    assert.equal(data.asrReady, false);
    assert.equal(data.modelState, 'missing');
    assert.equal(data.asr.provider, 'local');
    assert.equal(data.defaultMode, 'structure');
    assert.equal(data.defaultPersisted, true);
    assert.equal(JSON.stringify(data).includes('sk-host-test'), false);
    assert.equal(h.logs.join('\n').includes('sk-host-test'), false, 'warnings never echo the retired key');
    await fs.access(path.join(home, 'storages')).then(() => assert.fail('status must not create storage'), () => {});
  } finally {
    await handle?.dispose();
  }
}));

test('default-mode falls back to the current run when no config editor exists', async () => withHome(async (home) => {
  const h = harness({ editor: false });
  const handle = apply(h.ctx, { localAsr: { dataDir: path.join(home, 'models') } });
  try {
    const response = await h.call('POST', '/pro-prompt/default-mode', { mode: 'structure' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.mode, 'structure');
    assert.equal(response.json().data.persisted, false);
    assert.match(response.json().data.warning, /本次运行/);
    const status = await h.call('GET', '/pro-prompt/status');
    assert.equal(status.json().data.defaultPersisted, false);
  } finally { await handle?.dispose(); }
}));

test('saving mode or voice settings removes retired online fields and any legacy key', async () => withHome(async (home) => {
  const h = harness();
  const handle = apply(h.ctx, { localAsr: { dataDir: path.join(home, 'models') } });
  try {
    const mode = await h.call('POST', '/pro-prompt/default-mode', { mode: 'structure' });
    assert.equal(mode.statusCode, 200);
    assert.equal(mode.json().data.persisted, true);
    assert.equal(h.edits.length, 1);
    const savedMode = h.edits[0].next.proPrompt;
    assert.equal(savedMode.defaultMode, 'structure');
    assert.equal(savedMode.maxSeconds, 30, 'unrelated settings survive');
    for (const retired of ['apiKey', 'asrModel', 'polishModel']) assert.equal(retired in savedMode, false, retired + ' is stripped');
    assert.equal(JSON.stringify(h.edits).includes('sk-legacy-secret'), false);

    const settings = await h.call('POST', '/pro-prompt/voice-settings', { maxSeconds: 45, language: 'auto', polish: false });
    assert.equal(settings.statusCode, 200);
    assert.equal(settings.json().data.persisted, true);
    assert.equal(h.edits[1].next.proPrompt.maxSeconds, 45);
    assert.equal(h.edits[1].next.proPrompt.language, 'auto');
    assert.equal(h.edits[1].next.proPrompt.polish, false);
    assert.equal('apiKey' in h.edits[1].next.proPrompt, false);
    assert.equal('polishModel' in h.edits[1].next.proPrompt, false);

    const bad = await h.call('POST', '/pro-prompt/voice-settings', { asrModel: 'other-model' });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, 'SETTINGS_INVALID');
    const status = await h.call('GET', '/pro-prompt/status');
    assert.equal(status.json().data.maxSeconds, 45);
    assert.equal(status.json().data.language, 'auto');
    assert.equal(status.json().data.polish, false);
  } finally { await handle?.dispose(); }
}));

test('a disabled plugin registers nothing', async () => {
  const h = harness();
  assert.equal(apply(h.ctx, { enabled: false }), undefined);
  assert.equal(h.registered.size, 0);
});
