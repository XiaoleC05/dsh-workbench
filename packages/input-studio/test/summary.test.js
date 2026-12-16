import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCallCounters } from '../src/summary.js';

test('call counters track optimize, voice and model preparation events only', () => {
  const counters = createCallCounters();
  assert.deepEqual(counters.snapshot(), { optimize: 0, voice: 0, modelPrepare: 0, total: 0, lastKind: '', lastAt: null });
  counters.record({ kind: 'optimize', ok: true, ms: 3 });
  counters.record({ kind: 'voice.process', ok: false, code: 'VOICE_FAILED' });
  counters.record({ kind: 'model.download', ok: true });
  counters.record({ kind: 'feature.toggle', id: 'voice' });
  counters.record({ kind: 'voice.settings' });
  counters.record({ kind: 'mode.default' });
  counters.record(null);
  counters.record({ kind: 'unknown' });
  const snapshot = counters.snapshot();
  assert.equal(snapshot.optimize, 1);
  assert.equal(snapshot.voice, 1);
  assert.equal(snapshot.modelPrepare, 1);
  assert.equal(snapshot.total, 3);
  assert.equal(snapshot.lastKind, 'modelPrepare');
  assert.equal(typeof snapshot.lastAt, 'number');
  assert.equal('ok' in snapshot, false, 'outcomes are not part of the snapshot');
  assert.equal('text' in snapshot, false, 'no prompt text is ever kept');
  counters.reset();
  assert.deepEqual(counters.snapshot(), { optimize: 0, voice: 0, modelPrepare: 0, total: 0, lastKind: '', lastAt: null });
});
