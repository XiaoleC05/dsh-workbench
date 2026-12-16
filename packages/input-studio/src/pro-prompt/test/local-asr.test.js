import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { LocalAsrClient } from '../lib/local-asr.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const FILE_A = Buffer.from('alpha-model-bytes');
const FILE_B = Buffer.from('beta-tokens');
const manifest = [
  { key: 'model', name: 'model.bin', bytes: FILE_A.length, sha256: sha(FILE_A), sources: origin => [`${origin}/model.bin`] },
  { key: 'tokens', name: 'tokens.txt', bytes: FILE_B.length, sha256: sha(FILE_B), sources: origin => [`${origin}/tokens.txt`] },
];

function localConfig(dataDir, extra = {}) {
  return { localAsr: { dataDir, threads: 1, idleTimeoutMs: 10000, inferenceTimeoutMs: 2000, ...extra } };
}

function fakeFetch(overrides = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const name = url.split('/').pop();
    if (overrides[name] !== undefined) {
      const value = overrides[name];
      if (value instanceof Error) throw value;
      if (value instanceof Response) return value;
      return new Response(value, { status: 200 });
    }
    return new Response(name === 'model.bin' ? FILE_A : FILE_B, { status: 200 });
  };
  impl.calls = calls;
  return impl;
}

async function withDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'assist-local-asr-'));
  try { await run(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}

test('managed preparation downloads fixed-origin files, verifies hashes and caches readiness', async () => withDir(async (dir) => {
  const fetchImpl = async (url) => {
    fetchImpl.calls.push(url);
    if (url.startsWith('https://bad-origin')) throw new Error('reset');
    return new Response(url.endsWith('model.bin') ? FILE_A : FILE_B, { status: 200 });
  };
  fetchImpl.calls = [];
  const client = new LocalAsrClient({ config: localConfig(dir), manifest, fetchImpl, origins: ['https://bad-origin', 'https://good-origin'] });
  const empty = await client.status();
  assert.equal(empty.ready, false);
  assert.equal(empty.state, 'missing');
  assert.equal(empty.runtimeReady, true);
  assert.equal(empty.provider, 'local');
  assert.equal(empty.offlineRecognition, true);
  assert.equal(fetchImpl.calls.length, 0, 'status never downloads');

  const ready = await client.prepare();
  assert.equal(ready.ready, true);
  assert.equal(ready.runtimeReady, true);
  assert.equal(ready.state, 'ready');
  assert.equal(ready.modelLabel, 'SenseVoiceSmall int8');
  assert.deepEqual(await readFile(join(dir, 'sensevoice-small-int8', 'model.bin')), FILE_A);
  assert.deepEqual(await readFile(join(dir, 'sensevoice-small-int8', 'tokens.txt')), FILE_B);
  assert.equal(fetchImpl.calls.length, 4, 'two files, fallback origin after the first failure');

  const before = fetchImpl.calls.length;
  const again = await client.prepare();
  assert.equal(again.ready, true);
  assert.equal(fetchImpl.calls.length, before, 'verified files are not fetched twice');
  await client.dispose();
}));

test('corrupted files are detected by SHA-256 and repaired by an explicit prepare', async () => withDir(async (dir) => {
  const fetchImpl = fakeFetch();
  const client = new LocalAsrClient({ config: localConfig(dir), manifest, fetchImpl, origins: ['https://origin'] });
  await client.prepare();
  await writeFile(join(dir, 'sensevoice-small-int8', 'model.bin'), 'tampered-different-size');
  const broken = await client.status();
  assert.equal(broken.ready, false);
  assert.equal(broken.state, 'invalid');
  await assert.rejects(() => client.transcribe(Buffer.alloc(64), 'zh'), error => error.code === 'ASR_MODEL_NOT_READY');
  const repaired = await client.prepare();
  assert.equal(repaired.ready, true);
  assert.deepEqual(await readFile(join(dir, 'sensevoice-small-int8', 'model.bin')), FILE_A);
  await client.dispose();
}));

test('status retries read errors and rechecks a replaced model while caching checksum mismatches', async (t) => withDir(async (dir) => {
  const path = join(dir, 'model.bin');
  const modifiedAt = new Date('2020-01-01T00:00:00Z');
  await writeFile(path, Buffer.alloc(FILE_A.length));
  await utimes(path, modifiedAt, modifiedAt);
  const client = new LocalAsrClient({ config: localConfig(dir, { modelDirectory: dir }), manifest: [manifest[0]] });
  const createReadStream = fs.createReadStream;
  let reads = 0;
  const readStream = t.mock.method(fs, 'createReadStream', (name, ...options) => {
    if (name === path && ++reads === 1) throw new Error('temporary read error');
    return createReadStream(name, ...options);
  });
  syncBuiltinESMExports();
  t.after(() => {
    readStream.mock.restore();
    syncBuiltinESMExports();
  });

  assert.equal((await client.status()).state, 'invalid');
  assert.equal((await client.status()).state, 'invalid');
  assert.equal(reads, 2, 'the temporary read error is retried');
  assert.equal((await client.status()).state, 'invalid');
  assert.equal(reads, 2, 'the same checksum mismatch does not reread the file');

  const replacement = join(dir, 'replacement.bin');
  await writeFile(replacement, FILE_A);
  await utimes(replacement, modifiedAt, modifiedAt);
  await rename(replacement, path);
  assert.equal((await client.status()).state, 'ready');
  assert.equal(reads, 3, 'a replacement with the same size and mtime is read again');
  await client.dispose();
}));

test('a custom model directory is read-only and must already match the pinned manifest', async () => withDir(async (dir) => {
  const custom = join(dir, 'user-models');
  await withDir(async (source) => {
    // First create a valid managed directory, then point the client at it as custom.
    const seed = new LocalAsrClient({ config: localConfig(source), manifest, fetchImpl: fakeFetch(), origins: ['https://origin'] });
    await seed.prepare();
    await seed.dispose();
    await writeFile(join(dir, 'placeholder'), '');
    const valid = new LocalAsrClient({ config: localConfig(join(dir, 'unused'), { modelDirectory: join(source, 'sensevoice-small-int8') }), manifest, fetchImpl: () => { throw new Error('must not fetch'); } });
    const status = await valid.status();
    assert.equal(status.ready, true);
    assert.equal(status.directoryKind, 'custom');
    await valid.dispose();
  });
  const missing = new LocalAsrClient({ config: localConfig(join(dir, 'unused'), { modelDirectory: custom }), manifest, fetchImpl: () => { throw new Error('must not fetch'); } });
  await assert.rejects(() => missing.prepare(), error => error.code === 'ASR_MODEL_INVALID' && /缺少/.test(error.message));
  assert.equal((await readdir(custom).catch(() => [])).length, 0, 'custom directory is not created or written');
}));

test('hash mismatches, oversized bodies and all-origin failures leave no partial model behind', async () => withDir(async (dir) => {
  const wrong = fakeFetch({ 'model.bin': Buffer.from('wrong-model-bytes-xx') });
  const client = new LocalAsrClient({ config: localConfig(dir), manifest, fetchImpl: wrong, origins: ['https://a', 'https://b'] });
  await assert.rejects(() => client.prepare(), error => error.code === 'ASR_MODEL_DOWNLOAD_FAILED');
  const status = await client.status();
  assert.equal(status.ready, false);
  assert.equal(status.state, 'error');
  assert.match(status.error, /model\.bin/);
  const leftovers = (await readdir(join(dir, 'sensevoice-small-int8'))).filter(name => name.includes('download'));
  assert.deepEqual(leftovers, []);
  assert.equal(wrong.calls.filter(url => url.endsWith('model.bin')).length, 2, 'tries both pinned origins');

  const tokenFail = fakeFetch({ 'tokens.txt': new Response('nope', { status: 503 }) });
  const second = new LocalAsrClient({ config: localConfig(join(dir, 'second')), manifest, fetchImpl: tokenFail, origins: ['https://a'] });
  await assert.rejects(() => second.prepare(), error => error.code === 'ASR_MODEL_DOWNLOAD_FAILED');
}));

test('prepare is single-flight while a download is already running', async () => withDir(async (dir) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let requests = 0;
  const fetchImpl = async (url) => {
    requests += 1;
    await gate;
    return new Response(url.endsWith('model.bin') ? FILE_A : FILE_B, { status: 200 });
  };
  const client = new LocalAsrClient({ config: localConfig(dir), manifest, fetchImpl, origins: ['https://origin'] });
  const first = client.prepare();
  const second = client.prepare();
  assert.equal(first, second, 'concurrent prepare calls share one task');
  await new Promise(resolve => setTimeout(resolve, 5));
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.ready, true);
  assert.equal(b.ready, true);
  assert.equal(requests, 2);
  await client.dispose();
}));

test('the warm worker handles non-streaming requests, reuses its process and honours cancellation', async () => withDir(async (dir) => {
  await writeFile(join(dir, 'worker.mjs'), [
    "import { createInterface } from 'node:readline';",
    "process.stdout.write(JSON.stringify({ ready: true }) + '\\n');",
    "createInterface({ input: process.stdin }).on('line', line => {",
    "  const request = JSON.parse(line);",
    "  const slow = request.audio.includes('c2xvdy');",
    "  const answer = () => process.stdout.write(JSON.stringify({ id: request.id, ok: true, text: request.language + ':' + process.pid, audioSeconds: 1 }) + '\\n');",
    "  if (slow) setTimeout(answer, 500); else answer();",
    '});',
  ].join('\n'));
  const client = new LocalAsrClient({
    config: { localAsr: { ...localConfig(dir).localAsr, idleTimeoutMs: 60000 } },
    manifest, fetchImpl: fakeFetch(), origins: ['https://origin'], workerPath: join(dir, 'worker.mjs'),
  });
  await client.prepare();
  try {
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(100)]);
    const first = await client.transcribe(wav, 'zh');
    assert.match(first.text, /^zh:\d+$/);
    assert.equal(first.engine, 'sensevoice-local');
    assert.equal(first.model, 'sensevoice-small-int8');
    const second = await client.transcribe(wav, 'yue');
    assert.equal(second.text.split(':')[1], first.text.split(':')[1], 'same warm worker process reused');

    const controller = new AbortController();
    const slow = client.transcribe(Buffer.from('slow-audio-payload-that-is-long-enough-for-buffer-check'), 'en', controller.signal);
    controller.abort();
    await assert.rejects(() => slow, error => error.code === 'ABORTED');
    const after = await client.transcribe(wav, 'ja');
    assert.match(after.text, /^ja:/);

    const timed = new LocalAsrClient({
      config: { localAsr: { ...localConfig(dir).localAsr, inferenceTimeoutMs: 40 } },
      manifest, fetchImpl: fakeFetch(), origins: ['https://origin'], workerPath: join(dir, 'worker.mjs'),
    });
    await assert.rejects(() => timed.transcribe(Buffer.from('slow-audio-payload-that-is-long-enough-for-buffer-check'), 'en'), error => error.code === 'ASR_TIMEOUT');
    await timed.dispose();
  } finally {
    await client.dispose();
  }
}));

test('default model cache stays at storages/assist-suite/local-asr and is reused without downloading', async () => withDir(async (dir) => {
  const home = join(dir, 'home');
  const env = { DSH_HOME: home };
  const base = join(home, 'storages', 'assist-suite', 'local-asr', 'models');
  const client = new LocalAsrClient({ config: { localAsr: {} }, env, manifest });
  assert.equal(client.directory, join(base, 'sensevoice-small-int8'));
  assert.equal(client.managedBaseDirectory(), base);
  assert.equal(client.customDirectory, false);
  const missing = await client.status();
  assert.equal(missing.state, 'missing');
  assert.equal(missing.ready, false);
  await assert.rejects(() => readdir(home), error => error.code === 'ENOENT', 'status must not create the cache directory');
  await client.dispose();

  const seeded = join(base, 'sensevoice-small-int8');
  await mkdir(seeded, { recursive: true });
  await writeFile(join(seeded, 'model.bin'), FILE_A);
  await writeFile(join(seeded, 'tokens.txt'), FILE_B);
  const fetchImpl = () => { throw new Error('must not fetch when the cache is valid'); };
  const cached = new LocalAsrClient({ config: { localAsr: {} }, env, manifest, fetchImpl });
  const status = await cached.status();
  assert.equal(status.ready, true);
  assert.equal(status.state, 'ready');
  assert.equal(status.directoryKind, 'managed');
  const again = await cached.prepare();
  assert.equal(again.ready, true, 'an already-verified legacy cache is never re-downloaded');
  await cached.dispose();
}));

test('status never reports ready without the ASR runtime and prepare/transcribe refuse before spawning', async () => withDir(async (dir) => {
  const seeded = join(dir, 'sensevoice-small-int8');
  await mkdir(seeded, { recursive: true });
  await writeFile(join(seeded, 'model.bin'), FILE_A);
  await writeFile(join(seeded, 'tokens.txt'), FILE_B);
  let spawns = 0;
  const missing = () => { throw Object.assign(new Error("Cannot find module 'sherpa-onnx-node'"), { code: 'MODULE_NOT_FOUND' }); };
  const client = new LocalAsrClient({
    config: localConfig(dir),
    manifest,
    spawnImpl: () => { spawns += 1; throw new Error('worker must not start'); },
    resolveDependency: missing,
  });
  assert.equal(typeof client.runtimeCheck, 'function');
  const check = client.runtimeCheck();
  assert.equal(check.ok, false);
  assert.match(check.error, /sherpa-onnx-node/);
  assert.match(check.error, /pnpm install/);
  assert.equal(check.error.includes(dir), false, 'the runtime error stays path-free');

  const status = await client.status();
  assert.equal(status.ready, false, 'valid model files alone must not report ready');
  assert.equal(status.state, 'error');
  assert.equal(status.runtimeReady, false);
  assert.match(status.error, /sherpa-onnx-node/);
  assert.equal(spawns, 0, 'status must not start the worker');

  await assert.rejects(() => client.prepare(), error => error.code === 'ASR_RUNTIME_UNAVAILABLE' && error.status === 503 && /sherpa-onnx-node/.test(error.message));
  await assert.rejects(() => client.transcribe(Buffer.alloc(64), 'zh'), error => error.code === 'ASR_RUNTIME_UNAVAILABLE');
  assert.equal(spawns, 0, 'neither prepare nor transcribe spawns a worker without the runtime');
  await client.dispose();
}));
