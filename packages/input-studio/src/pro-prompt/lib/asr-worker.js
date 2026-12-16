// Child-process entry for local SenseVoice inference. Reads newline-delimited JSON
// requests on stdin and writes one JSON response per request on stdout.

import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const SAMPLE_RATE = 16000;
const WINDOW = 512;

function pcmSamples(wav) {
  if (!Buffer.isBuffer(wav) || wav.length < 46 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('invalid WAV input');
  }
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const payload = offset + 8;
    if (payload + size > wav.length) break;
    if (id === 'data') {
      const view = new DataView(wav.buffer, wav.byteOffset + payload, size);
      const samples = new Float32Array(Math.floor(size / 2));
      for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(i * 2, true) / 32768;
      return samples;
    }
    offset = payload + size + (size % 2);
  }
  throw new Error('WAV has no data chunk');
}

function createTranscriber(config) {
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
  const nativeConfig = {
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      senseVoice: { model: config.model, language: 'auto', useInverseTextNormalization: 1 },
      tokens: config.tokens,
      numThreads: config.threads,
      provider: 'cpu',
      debug: 0,
    },
  };
  const recognizer = new sherpa.OfflineRecognizer(nativeConfig);
  const detector = new sherpa.Vad({
    sileroVad: {
      model: config.vad,
      threshold: 0.5,
      minSilenceDuration: 0.5,
      minSpeechDuration: 0.25,
      maxSpeechDuration: 30,
      windowSize: WINDOW,
    },
    sampleRate: SAMPLE_RATE,
    numThreads: config.threads,
    provider: 'cpu',
    debug: 0,
  }, 31.5);
  return (audio, language) => {
    const started = performance.now();
    const samples = pcmSamples(audio);
    nativeConfig.modelConfig.senseVoice.language = language;
    recognizer.setConfig(nativeConfig);
    detector.reset();
    const texts = [];
    const onsetPadding = Math.round(0.3 * SAMPLE_RATE);
    let isFirstSegment = true;
    const drain = () => {
      while (!detector.isEmpty()) {
        const segment = detector.front(false);
        let speech = segment.samples;
        // Restore the leading syllable that VAD onset trimming can remove.
        if (isFirstSegment) {
          isFirstSegment = false;
          const from = Math.max(0, segment.start - onsetPadding);
          if (from < segment.start) {
            const restored = new Float32Array(segment.start - from + speech.length);
            restored.set(samples.subarray(from, segment.start));
            restored.set(speech, segment.start - from);
            speech = restored;
          }
        }
        const stream = recognizer.createStream();
        stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples: speech });
        recognizer.decode(stream);
        const text = String(recognizer.getResult(stream).text || '').trim();
        if (text !== '') texts.push(text);
        detector.pop();
      }
    };
    for (let offset = 0; offset < samples.length; offset += WINDOW) {
      detector.acceptWaveform(samples.subarray(offset, offset + WINDOW));
      drain();
    }
    detector.flush();
    drain();
    return {
      text: texts.join(' ').trim(),
      audioSeconds: samples.length / SAMPLE_RATE,
      inferenceSeconds: (performance.now() - started) / 1000,
    };
  };
}

async function main() {
  if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const config = JSON.parse(process.argv[2]);
    if (!config || typeof config.model !== 'string' || typeof config.tokens !== 'string' || typeof config.vad !== 'string') {
      throw new Error('worker configuration is incomplete');
    }
    const transcribe = createTranscriber({ ...config, threads: Number(config.threads) || 2 });
    process.stdout.write(JSON.stringify({ ready: true }) + '\n');
    const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (line.trim() === '') return;
      let id;
      try {
        const request = JSON.parse(line);
        id = request.id;
        const language = ['auto', 'zh', 'en', 'yue', 'ja', 'ko'].includes(request.language) ? request.language : 'auto';
        const wav = Buffer.from(String(request.audio || ''), 'base64');
        const result = transcribe(wav, language);
        process.stdout.write(JSON.stringify({ id, ok: true, ...result }) + '\n');
      } catch (error) {
        process.stdout.write(JSON.stringify({ id, ok: false, message: error instanceof Error ? error.message : String(error) }) + '\n');
      }
    });
    lines.on('close', () => { process.exitCode = 0; });
  }
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n', () => process.exit(1));
});

export { createTranscriber, pcmSamples };
