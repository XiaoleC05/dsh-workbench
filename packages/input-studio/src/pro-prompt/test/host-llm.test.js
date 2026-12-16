import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULTS } from '../lib/config.js';
import { HostLlmClient } from '../lib/host-llm.js';

/** A stand-in for the host's streaming llm service. */
function fakeLlm(chunks, options = {}) {
  const calls = [];
  return {
    calls,
    async *stream(request) {
      calls.push(request);
      if (options.throw) throw options.throw;
      for (const chunk of chunks) yield chunk;
    },
  };
}

function context(overrides = {}) {
  const services = {
    llm: overrides.llm,
    agents: overrides.agents,
    sessions: overrides.sessions,
    agentDefaultModel: overrides.agentDefaultModel,
  };
  return { get: name => services[name] };
}

function client(overrides = {}) {
  return new HostLlmClient({ ctx: context(overrides), config: { ...DEFAULTS, ...(overrides.config || {}) } });
}

const liveAgent = (provider, model) => ({ get: () => ({ model: { current: () => ({ provider, model }) } }) });

test('the conversation model wins over the process default', () => {
  const host = client({
    llm: fakeLlm([]),
    agents: liveAgent('deepseek', 'deepseek-v4.1'),
    agentDefaultModel: { currentSelection: () => ({ provider: 'other', model: 'other-model' }) },
  });
  assert.deepEqual(host.route('sess-1'), { provider: 'deepseek', model: 'deepseek-v4.1', source: 'session', sessionId: 'sess-1' });
  assert.deepEqual(host.describe('sess-1'), { available: true, provider: 'deepseek', model: 'deepseek-v4.1', source: 'session' });
});

test('a session without a live agent falls back to its last request header, then the default', () => {
  const withHeader = client({
    llm: fakeLlm([]),
    sessions: { get: () => ({ requestHeader: () => ({ config: { provider: 'anthropic', model: 'claude' } }) }) },
  });
  assert.equal(withHeader.route('sess-1').model, 'claude');
  assert.equal(withHeader.route('sess-1').source, 'session');

  const fallback = client({ llm: fakeLlm([]), agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'default-model' }) } });
  assert.deepEqual(fallback.route('new'), { provider: 'deepseek', model: 'default-model', source: 'default', sessionId: '' });
  assert.equal(fallback.route('sess-9').source, 'default', 'an unknown session still gets the default');
  assert.equal(fallback.route('sess-9').sessionId, '');

  const none = client({ llm: fakeLlm([]) });
  assert.equal(none.route('sess-1'), null);
  assert.equal(none.describe('sess-1').available, false);
});

test('optimize assembles text deltas and reports the model that ran', async () => {
  const llm = fakeLlm([
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text: '# 角色与目标\n' },
    { type: 'text-delta', index: 0, text: '修复登录接口。' },
    { type: 'reasoning-delta', index: 1, text: 'ignored' },
    { type: 'finish', reason: { kind: 'stop' } },
  ]);
  const host = client({ llm, agents: liveAgent('deepseek', 'deepseek-v4.1') });
  const result = await host.optimize({ text: '修一下登录', mode: 'structure', sessionId: 'sess-1' });
  assert.equal(result.text, '# 角色与目标\n修复登录接口。');
  assert.equal(result.provider, 'deepseek');
  assert.equal(result.model, 'deepseek-v4.1');
  assert.equal(result.mode, 'structure');

  const request = llm.calls[0];
  assert.equal(request.provider, 'deepseek');
  assert.equal(request.model, 'deepseek-v4.1');
  assert.equal(request.sessionId, 'sess-1');
  assert.equal(request.purpose, 'pro-prompt');
  assert.equal(request.temperature, 0.2);
  assert.equal(request.maxTokens, DEFAULTS.optimizeMaxTokens);
  assert.match(request.system, /DeepSeek Harness/);
  assert.deepEqual(request.messages, [{ role: 'user', content: [{ type: 'text', text: request.messages[0].content[0].text }] }]);
  assert.match(request.messages[0].content[0].text, /修一下登录/);
  assert.equal('tools' in request, false, 'a rewrite never offers tools');
});

test('polish caps the token budget from the transcript length', async () => {
  const llm = fakeLlm([{ type: 'text-delta', index: 0, text: '改好了。' }, { type: 'finish', reason: { kind: 'stop' } }]);
  const host = client({ llm, agents: liveAgent('deepseek', 'deepseek-v4.1') });
  const result = await host.polish({ transcript: '嗯那个把这个函数改成异步', mode: 'faithful', sessionId: 'sess-1' });
  assert.equal(result.text, '改好了。');
  assert.equal(llm.calls[0].maxTokens, 64, 'a short transcript still gets the 64-token floor');
  assert.equal(llm.calls[0].temperature, 0.2);
});

test('a terminal error, abort or truncation chunk becomes a coded failure', async () => {
  const cases = [
    [[{ type: 'finish', reason: { kind: 'error', failure: { code: 'UPSTREAM', message: 'sk-secret-12345678 rejected' } } }], 'LLM_FAILED', 502],
    [[{ type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED' } } }], 'ABORTED', 499],
    [[{ type: 'finish', reason: { kind: 'max-tokens' } }], 'LLM_TRUNCATED', 502],
    [[{ type: 'finish', reason: { kind: 'stop' } }], 'EMPTY_OUTPUT', 502],
  ];
  for (const [chunks, code, status] of cases) {
    const host = client({ llm: fakeLlm(chunks), agents: liveAgent('deepseek', 'deepseek-v4.1') });
    await assert.rejects(
      () => host.optimize({ text: '任务', sessionId: 'sess-1' }),
      (error) => error.code === code && error.status === status,
      code,
    );
  }
});

test('an upstream failure never leaks a key', async () => {
  const host = client({
    llm: fakeLlm([{ type: 'finish', reason: { kind: 'error', failure: { code: 'UPSTREAM', message: 'key sk-secret-12345678 rejected' } } }]),
    agents: liveAgent('deepseek', 'deepseek-v4.1'),
  });
  await assert.rejects(
    () => host.optimize({ text: '任务', sessionId: 'sess-1' }),
    (error) => error.code === 'LLM_FAILED' && !error.message.includes('sk-secret-12345678'),
  );
});

test('a structure answer that still carries placeholders is rejected', async () => {
  const host = client({
    llm: fakeLlm([{ type: 'text-delta', index: 0, text: '# 角色与目标\n【待补充：接口名】' }, { type: 'finish', reason: { kind: 'stop' } }]),
    agents: liveAgent('deepseek', 'deepseek-v4.1'),
  });
  await assert.rejects(
    () => host.optimize({ text: '任务', mode: 'structure', sessionId: 'sess-1' }),
    (error) => error.code === 'PLACEHOLDER_OUTPUT',
  );
});

test('a thrown stream error is mapped, and a missing service or model is reported', async () => {
  const thrown = client({ llm: fakeLlm([], { throw: new Error('adapter exploded') }), agents: liveAgent('deepseek', 'deepseek-v4.1') });
  await assert.rejects(() => thrown.optimize({ text: '任务', sessionId: 'sess-1' }), (error) => error.code === 'LLM_FAILED' && /adapter exploded/.test(error.message));

  const noLlm = client({ agents: liveAgent('deepseek', 'deepseek-v4.1') });
  await assert.rejects(() => noLlm.optimize({ text: '任务' }), (error) => error.code === 'LLM_UNAVAILABLE' && error.status === 503);

  const noModel = client({ llm: fakeLlm([]) });
  await assert.rejects(() => noModel.optimize({ text: '任务' }), (error) => error.code === 'NO_MODEL' && error.status === 409);
});

test('the caller signal cancels the request', async () => {
  const controller = new AbortController();
  const llm = {
    calls: [],
    async *stream(request) {
      this.calls.push(request);
      controller.abort();
      yield { type: 'finish', reason: { kind: 'aborted', failure: { code: 'ABORTED' } } };
    },
  };
  const host = client({ llm, agents: liveAgent('deepseek', 'deepseek-v4.1') });
  await assert.rejects(
    () => host.optimize({ text: '任务', sessionId: 'sess-1', signal: controller.signal }),
    (error) => error.code === 'ABORTED' && error.status === 499,
  );
  assert.equal(llm.calls[0].signal.aborted, true);
});
