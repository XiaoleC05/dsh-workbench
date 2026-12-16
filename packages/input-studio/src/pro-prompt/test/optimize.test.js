import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULTS } from '../lib/config.js';
import { Optimizer } from '../lib/optimize.js';

function client(overrides = {}) {
  const calls = [];
  return {
    calls,
    optimize: async (input) => {
      calls.push(input);
      if (overrides.error) throw overrides.error;
      return {
        text: '## 任务\n' + input.text,
        mode: input.mode,
        provider: 'deepseek',
        model: 'deepseek-v4.1',
        source: 'session',
        totalMs: 12,
      };
    },
  };
}

test('optimizer validates empty and oversized input', async () => {
  const optimizer = new Optimizer({ config: { ...DEFAULTS, maxPromptChars: 10 }, client: client() });
  await assert.rejects(() => optimizer.optimize({ text: '   ' }), (error) => error.code === 'TEXT_REQUIRED');
  await assert.rejects(() => optimizer.optimize({ text: 'x'.repeat(11) }), (error) => error.code === 'TEXT_TOO_LARGE');
});

test('optimizer forwards the selected mode and session and returns the cleaned model result', async () => {
  const fake = client();
  const optimizer = new Optimizer({ config: { ...DEFAULTS, defaultMode: 'faithful' }, client: fake });
  const result = await optimizer.optimize({ text: '  登录 500 修一下  ', mode: 'structure', sessionId: 'sess-1' });
  assert.equal(fake.calls[0].text, '登录 500 修一下');
  assert.equal(fake.calls[0].mode, 'structure');
  assert.equal(fake.calls[0].sessionId, 'sess-1');
  assert.equal(result.mode, 'structure');
  assert.match(result.text, /登录 500 修一下/);
  assert.equal(result.model, 'deepseek/deepseek-v4.1');
  assert.equal(result.modelSource, 'session');
  assert.equal(result.reviewed, false);
  assert.equal(result.timings.reviewMs, 0);
  assert.ok(result.elapsedMs >= 0);
});

test('optimizer uses the configured default mode when none is passed', async () => {
  const fake = client();
  const optimizer = new Optimizer({ config: { ...DEFAULTS, defaultMode: 'structure' }, client: fake });
  const result = await optimizer.optimize({ text: '任务' });
  assert.equal(fake.calls[0].mode, 'structure');
  assert.equal(result.mode, 'structure');
});

test('optimizer surfaces a model failure unchanged', async () => {
  const failure = Object.assign(new Error('模型调用失败'), { code: 'LLM_FAILED' });
  const optimizer = new Optimizer({ config: { ...DEFAULTS }, client: client({ error: failure }) });
  await assert.rejects(() => optimizer.optimize({ text: '任务' }), (error) => error.code === 'LLM_FAILED');
});
