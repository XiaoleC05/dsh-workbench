import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULTS } from '../lib/config.js';
import { VoiceError, VoiceService, decodeAudioBase64, parseWav } from '../lib/voice.js';

function makeWav(durationMs = 1000, options = {}) {
  const sampleRate = options.sampleRate || 16000;
  const channels = options.channels || 1;
  const bitsPerSample = options.bitsPerSample || 16;
  const frames = Math.max(1, Math.round(sampleRate * durationMs / 1000));
  const dataSize = frames * channels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

function audio(durationMs = 1000, options) {
  return 'data:audio/wav;base64,' + makeWav(durationMs, options).toString('base64');
}

function fakeAsr(overrides = {}) {
  const calls = [];
  return {
    calls,
    status: async () => ({ engine: 'sensevoice-local', provider: 'local', offlineRecognition: true, ready: true, state: 'ready', model: 'sensevoice-small-int8', modelLabel: 'SenseVoiceSmall int8' }),
    transcribe: async (buffer, language, signal) => {
      calls.push({ buffer, language, signal });
      return {
        text: overrides.transcript === undefined ? '你好，这是测试。' : overrides.transcript,
        model: 'sensevoice-small-int8',
        engine: 'sensevoice-local',
      };
    },
  };
}

/** The host-llm client stand-in: the conversation's model polishes the transcript. */
function fakePolish(overrides = {}) {
  const calls = [];
  return {
    calls,
    polish: async (input) => {
      calls.push(input);
      if (overrides.polishError) throw overrides.polishError;
      return {
        text: overrides.polished === undefined ? '你好，这是测试。' : overrides.polished,
        provider: 'deepseek',
        model: 'deepseek-v4.1',
        source: 'session',
      };
    },
  };
}

function service(asr = fakeAsr(), polish = fakePolish(), overrides = {}) {
  return new VoiceService({
    config: { ...DEFAULTS, ...overrides },
    asr,
    polish,
  });
}

test('parseWav accepts only canonical 16 kHz mono PCM16', () => {
  const parsed = parseWav(makeWav(1200));
  assert.equal(parsed.durationMs, 1200);
  assert.throws(() => parseWav(makeWav(1000, { sampleRate: 44100 })), (error) => error.code === 'VOICE_INVALID_AUDIO');
  assert.throws(() => parseWav(makeWav(1000, { channels: 2 })), (error) => error.code === 'VOICE_INVALID_AUDIO');
  assert.throws(() => parseWav(Buffer.from('not a wav')), (error) => error.code === 'VOICE_INVALID_AUDIO');
});

test('decodeAudioBase64 accepts a data URI and rejects an empty payload', () => {
  const buffer = decodeAudioBase64(audio(600));
  assert.equal(buffer.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.throws(() => decodeAudioBase64(''), (error) => error.code === 'VOICE_AUDIO_REQUIRED');
});

test('process returns the polished result and timing metadata', async () => {
  const polish = fakePolish({ polished: '你好，这是测试。' });
  const voice = service(fakeAsr(), polish, { polish: true });
  const result = await voice.process({ audioBase64: audio(1200), mode: 'faithful', sessionId: 'sess-1' });
  assert.equal(result.transcript, '你好，这是测试。');
  assert.equal(result.text, '你好，这是测试。');
  assert.equal(result.mode, 'faithful');
  assert.equal(result.engine, 'host-llm');
  assert.equal(result.empty, false);
  assert.equal(result.durationMs, 1200);
  assert.equal(result.asrModel, 'sensevoice-small-int8');
  assert.equal(result.asrProvider, 'local-sensevoice');
  assert.equal(result.offlineRecognition, true);
  assert.equal(result.polishModel, 'deepseek/deepseek-v4.1');
  assert.equal(polish.calls[0].sessionId, 'sess-1');
  assert.equal(polish.calls[0].transcript, '你好，这是测试。');
  assert.ok(result.timings.asrMs >= 0);
});

test('a filler-only transcript returns an empty result without calling polish', async () => {
  const polish = fakePolish();
  const asr = fakeAsr({ transcript: '嗯嗯 那个 然后 就是' });
  const result = await service(asr, polish).process({ audioBase64: audio(800) });
  assert.equal(result.empty, true);
  assert.equal(result.text, '');
  assert.equal(polish.calls.length, 0);
});

test('a polish failure keeps the transcript and reports a warning', async () => {
  const result = await service(fakeAsr(), fakePolish({ polishError: new Error('upstream down') }), { polish: true })
    .process({ audioBase64: audio(800) });
  assert.equal(result.text, '你好，这是测试。');
  assert.equal(result.engine, 'local-asr');
  assert.match(result.warning, /upstream down/);
});

test('an empty polish answer keeps the recognized transcript and explains why', async () => {
  const result = await service(fakeAsr(), fakePolish({ polished: '' }), { polish: true }).process({ audioBase64: audio(800) });
  assert.equal(result.empty, false);
  assert.equal(result.text, '你好，这是测试。');
  assert.equal(result.engine, 'local-asr');
  assert.match(result.warning, /润色未返回有效内容/);
});

test('duration bounds use the speech minimum and the configured maximum', async () => {
  await assert.rejects(
    () => service().process({ audioBase64: audio(200) }),
    (error) => error instanceof VoiceError && error.code === 'VOICE_TOO_SHORT',
  );
  await assert.rejects(
    () => service(fakeAsr(), fakePolish(), { maxSeconds: 5 }).process({ audioBase64: audio(6500) }),
    (error) => error.code === 'VOICE_TOO_LONG',
  );
});

test('status reports local model readiness and distinguishes optional host polish', async () => {
  const asr = fakeAsr();
  const status = await service(asr, fakePolish(), { maxSeconds: 30, language: 'en' }).status();
  assert.equal(status.offlineRecognition, true);
  assert.equal(status.asrReady, true);
  assert.equal(status.modelState, 'ready');
  assert.equal(status.asrModel, 'sensevoice-small-int8');
  assert.equal(status.asrProvider, 'local-sensevoice');
  assert.equal(status.asr.provider, 'local');
  assert.equal('configured' in status, false);
  assert.equal('apiKey' in status, false);
  assert.equal(status.language, 'en');
  assert.equal(status.maxSeconds, 30);
  assert.equal(status.polish, 'auto');
  assert.equal(status.polishProvider, '宿主当前会话模型');
  assert.equal(status.defaultMode, 'structure');
  assert.equal('polishModel' in status, false);
});

test('the recognizer receives validated PCM WAV bytes and the selected language', async () => {
  const asr = fakeAsr();
  await service(asr, fakePolish(), { polish: false }).process({ audioBase64: audio(800), language: 'yue' });
  assert.equal(asr.calls.length, 1);
  assert.equal(asr.calls[0].language, 'yue');
  assert.equal(asr.calls[0].buffer.toString('ascii', 0, 4), 'RIFF');
});

test('auto polish skips a clean transcript and still returns the text', async () => {
  const polish = fakePolish({ polished: '改写后的句子。' });
  const voice = service(fakeAsr({ transcript: '把这个函数改成异步。' }), polish, { polish: 'auto' });
  const result = await voice.process({ audioBase64: audio(800) });
  assert.equal(polish.calls.length, 0, 'a clean transcript costs no second call');
  assert.equal(result.text, '把这个函数改成异步。');
  assert.equal(result.polishSkipped, true);
  assert.equal(result.engine, 'local-asr');
  assert.equal(result.timings.polishMs, 0);
});

test('auto polish still runs on a messy transcript', async () => {
  const polish = fakePolish({ polished: '把这个函数改成异步。' });
  const voice = service(fakeAsr({ transcript: '嗯那个把这个函数改成异步' }), polish, { polish: 'auto' });
  const result = await voice.process({ audioBase64: audio(800) });
  assert.equal(polish.calls.length, 1);
  assert.equal(result.text, '把这个函数改成异步。');
  assert.equal(result.polishSkipped, false);
});
