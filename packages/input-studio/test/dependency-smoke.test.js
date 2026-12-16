// Dependency smoke checks: the workspace must resolve what the host entry and
// the real ASR worker import before a release or a local reload is trusted.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { LocalAsrClient, RUNTIME_DEPENDENCY, WORKER_PATH } from '../src/pro-prompt/lib/local-asr.js';

test('sherpa-onnx-node resolves from the real ASR worker without starting it', () => {
  const resolved = createRequire(WORKER_PATH).resolve(RUNTIME_DEPENDENCY);
  assert.equal(typeof resolved, 'string');
  assert.match(resolved, /sherpa-onnx-node/);
  const client = new LocalAsrClient({ config: {} });
  assert.deepEqual(client.runtimeCheck(), { ok: true, error: '' });
});

test('the host entry imports with its declared schemastery dependency', async () => {
  const resolved = createRequire(new URL('../index.js', import.meta.url)).resolve('@deepseek-ai/schemastery');
  assert.equal(typeof resolved, 'string');
  const plugin = await import('../index.js');
  assert.equal(plugin.name, 'input-studio');
  assert.equal(typeof plugin.apply, 'function');
});
