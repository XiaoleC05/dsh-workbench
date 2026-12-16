import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCallCounters } from '../src/summary.js';

test('call counters track optimize events only and ignore retired voice events', () => {
  const counters = createCallCounters();
  assert.deepEqual(counters.snapshot(), { optimize: 0, total: 0, lastKind: '', lastAt: null });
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
  assert.equal('voice' in snapshot, false, 'voice counters are retired');
  assert.equal('modelPrepare' in snapshot, false, 'model preparation counters are retired');
  assert.equal(snapshot.total, 1);
  assert.equal(snapshot.lastKind, 'optimize');
  assert.equal(typeof snapshot.lastAt, 'number');
  assert.equal('ok' in snapshot, false, 'outcomes are not part of the snapshot');
  assert.equal('text' in snapshot, false, 'no prompt text is ever kept');
  counters.reset();
  assert.deepEqual(counters.snapshot(), { optimize: 0, total: 0, lastKind: '', lastAt: null });
});
