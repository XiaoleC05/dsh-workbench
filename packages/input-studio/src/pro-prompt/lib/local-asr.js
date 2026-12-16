// Local offline ASR: pinned SenseVoiceSmall int8 assets, explicit SHA-256 verified
// preparation, and one warm sherpa-onnx worker process. Recognition never opens a socket.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveDshHome } from '../../kit.js';
import { ProPromptError, safeMessage } from './errors.js';

export const MODEL_ID = 'sensevoice-small-int8';
export const MODEL_LABEL = 'SenseVoiceSmall int8';
export const MODEL_REVISION = '2365baeacb507f821a0c8120fcee3d484dba7a07';
export const VAD_REVISION = 'fba88cd2e921609e7675c3aaf51e0b9b295da4bc';
export const MODEL_ORIGINS = Object.freeze(['https://huggingface.co', 'https://hf-mirror.com']);
export const WORKER_PATH = fileURLToPath(new URL('./asr-worker.js', import.meta.url));
export const RUNTIME_DEPENDENCY = 'sherpa-onnx-node';
export const RUNTIME_DEPENDENCY_MESSAGE = '本地语音运行时依赖缺失：无法解析 sherpa-onnx-node，请重新安装依赖（pnpm install）后重试。';

const SPEECH_REPO = 'csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17';

/** Byte sizes and SHA-256 pinned to the upstream revision above. */
export const MODEL_FILES = Object.freeze([
  Object.freeze({
    key: 'tokens', name: 'tokens.txt', bytes: 315894, sha256: 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc',
    sources: origin => [`${origin}/${SPEECH_REPO}/resolve/${MODEL_REVISION}/tokens.txt`],
  }),
  Object.freeze({
    key: 'vad', name: 'silero_vad.onnx', bytes: 1807522, sha256: 'a35ebf52fd3ce5f1469b2a36158dba761bc47b973ea3382b3186ca15b1f5af28',
    sources: origin => [`${origin}/csukuangfj/vad/resolve/${VAD_REVISION}/silero_vad.onnx`],
  }),
  Object.freeze({
    key: 'model', name: 'model.int8.onnx', bytes: 239233841, sha256: 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
    sources: origin => [`${origin}/${SPEECH_REPO}/resolve/${MODEL_REVISION}/model.int8.onnx`],
  }),
]);

const MODEL_TOTAL_BYTES = MODEL_FILES.reduce((sum, file) => sum + file.bytes, 0);
const VERIFY_CACHE_LIMIT = 16;

function unavailable(message, code = 'ASR_MODEL_NOT_READY', status = 503) {
  return new ProPromptError(message, code, status);
}

/** Resolve the native module from the real worker file; resolving loads nothing. */
function resolveInstalledRuntime() {
  return createRequire(WORKER_PATH).resolve(RUNTIME_DEPENDENCY);
}

async function fileStat(path) {
  try {
    return await stat(path);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

function verificationKey(path, info) {
  return `${path}|${info.dev}|${info.ino}|${info.size}|${info.mtimeMs}|${info.ctimeMs}`;
}

function waitForExit(child, timeoutMs = 2000) {
  if (!child || child.exitCode !== null || typeof child.once !== 'function') return Promise.resolve();
  return new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* already gone */ } finish(); }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    child.once('exit', finish);
    try { child.kill(); } catch { finish(); }
  });
}

export class LocalAsrClient {
  /**
   * @param {{config: object, log?: Function, manifest?: typeof MODEL_FILES, fetchImpl?: Function,
   *   spawnImpl?: Function, workerPath?: string, origins?: string[], env?: object, platform?: string,
   *   resolveDependency?: () => string}} options
   */
  constructor(options = {}) {
    this.config = options.config || {};
    this.log = typeof options.log === 'function' ? options.log : () => {};
    this.manifest = Array.isArray(options.manifest) ? options.manifest : MODEL_FILES;
    this.fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : (...args) => fetch(...args);
    this.spawnImpl = typeof options.spawnImpl === 'function' ? options.spawnImpl : spawn;
    this.workerPath = typeof options.workerPath === 'string' ? options.workerPath : WORKER_PATH;
    this.resolveDependency = typeof options.resolveDependency === 'function' ? options.resolveDependency : resolveInstalledRuntime;
    this.origins = Array.isArray(options.origins) && options.origins.length > 0 ? options.origins : MODEL_ORIGINS;
    this.env = options.env || process.env;
    this.platform = options.platform || process.platform;
    this.local = this.config.localAsr || {};
    this.customDirectory = typeof this.local.modelDirectory === 'string' && this.local.modelDirectory.trim() !== '';
    this.directory = this.customDirectory
      ? this.local.modelDirectory.trim()
      : join(this.managedBaseDirectory(), MODEL_ID);
    this.verified = new Map();
    this.downloading = null;
    this.lastError = '';
    this.preparing = null;
    this.child = null;
    this.starting = null;
    this.pending = new Map();
    this.nextId = 1;
    this.stdoutBuffer = '';
    this.stderrTail = '';
    this.idleTimer = null;
    this.disposed = false;
  }

  /**
   * Resolve the native ASR module without loading it or spawning the worker.
   * A missing runtime must never be reported as ready.
   */
  runtimeCheck() {
    try {
      const resolved = this.resolveDependency();
      if (typeof resolved === 'string' && resolved !== '') return { ok: true, error: '' };
    } catch {
      // Fall through to the path-free message below.
    }
    return { ok: false, error: RUNTIME_DEPENDENCY_MESSAGE };
  }

  managedBaseDirectory() {
    if (typeof this.local.dataDir === 'string' && this.local.dataDir.trim() !== '') return this.local.dataDir.trim();
    return join(resolveDshHome(this.env), 'storages', 'assist-suite', 'local-asr', 'models');
  }

  pathFor(file) {
    return join(this.directory, file.name);
  }

  paths() {
    const byKey = Object.fromEntries(this.manifest.map(file => [file.key, this.pathFor(file)]));
    return { model: byKey.model, tokens: byKey.tokens, vad: byKey.vad };
  }

  remember(key, valid) {
    this.verified.set(key, valid);
    if (this.verified.size > VERIFY_CACHE_LIMIT) this.verified.delete(this.verified.keys().next().value);
  }

  async inspectFile(file, verify) {
    const path = this.pathFor(file);
    const info = await fileStat(path);
    if (info === null) return { key: file.key, name: file.name, state: 'missing', valid: false };
    const result = { key: file.key, name: file.name, size: info.size };
    if (!info.isFile() || info.size !== file.bytes) {
      return { ...result, state: 'invalid', valid: false };
    }
    const key = verificationKey(path, info);
    let valid = this.verified.get(key);
    if (valid === undefined) {
      if (!verify) return { ...result, state: 'unverified', valid: false };
      try {
        valid = (await hashFile(path)) === file.sha256;
      } catch {
        return { ...result, state: 'invalid', valid: false };
      }
      this.remember(key, valid);
    }
    return { ...result, state: valid ? 'ready' : 'invalid', valid };
  }

  async inspect(verify = true) {
    const files = [];
    for (const file of this.manifest) files.push(await this.inspectFile(file, verify));
    const present = files.every(file => file.state === 'ready' || file.state === 'unverified');
    return {
      directoryKind: this.customDirectory ? 'custom' : 'managed',
      files,
      present,
      ready: files.every(file => file.valid),
      invalid: files.some(file => file.state === 'invalid'),
      missing: files.some(file => file.state === 'missing'),
    };
  }

  /**
   * Download missing or corrupt assets into the managed directory. A custom model
   * directory is read-only to the plugin and must already contain valid files.
   */
  prepare() {
    if (this.preparing !== null) return this.preparing;
    this.preparing = this.runPrepare().finally(() => { this.preparing = null; });
    return this.preparing;
  }

  async runPrepare() {
    this.lastError = '';
    const runtime = this.runtimeCheck();
    if (!runtime.ok) throw unavailable(runtime.error, 'ASR_RUNTIME_UNAVAILABLE', 503);
    let report = await this.inspect(true);
    if (report.ready) {
      return this.statusFrom(report);
    }
    if (this.customDirectory) {
      const invalid = report.files.find(file => file.state === 'invalid');
      const missing = report.files.find(file => file.state === 'missing');
      const reason = missing ? `缺少 ${missing.name}` : invalid ? `${invalid.name} 校验失败` : '文件未就绪';
      this.lastError = `模型目录不可写或文件无效：${reason}`;
      throw unavailable(this.lastError, 'ASR_MODEL_INVALID', 409);
    }
    await mkdir(this.directory, { recursive: true });
    let completedBytes = 0;
    for (const file of this.manifest) {
      const current = await this.inspectFile(file, true);
      if (current.valid) {
        completedBytes += file.bytes;
        continue;
      }
      await this.downloadOne(file, completedBytes);
      completedBytes += file.bytes;
    }
    report = await this.inspect(true);
    if (!report.ready) {
      this.lastError = '模型文件校验未通过';
      throw unavailable('本地识别模型校验未通过，请重试下载', 'ASR_MODEL_INVALID', 409);
    }
    return this.statusFrom(report);
  }

  async downloadOne(file, completedBytes) {
    const failures = [];
    for (const origin of this.origins) {
      const url = file.sources(origin)[0];
      const finalPath = this.pathFor(file);
      const temporary = `${finalPath}.${process.pid}.download`;
      let handle;
      try {
        const response = await this.fetchImpl(url, { redirect: 'follow' });
        if (!response || !response.ok || !response.body) throw new Error(`HTTP ${response ? response.status : 'unavailable'}`);
        const headerLength = Number(response.headers?.get?.('content-length'));
        await rm(temporary, { force: true });
        handle = await open(temporary, 'w', 0o600);
        const hash = createHash('sha256');
        let received = 0;
        this.downloading = { active: true, file: file.key, name: file.name, receivedBytes: 0, totalBytes: file.bytes, percent: 0, origin };
        for await (const chunk of response.body) {
          const bytes = Buffer.from(chunk);
          received += bytes.length;
          if (received > file.bytes) throw new Error('模型文件超出预期大小');
          hash.update(bytes);
          await handle.write(bytes);
          const overall = completedBytes + received;
          this.downloading = {
            active: true, file: file.key, name: file.name, receivedBytes: overall,
            totalBytes: MODEL_TOTAL_BYTES, fileReceivedBytes: received, fileTotalBytes: file.bytes,
            percent: Math.min(100, Math.floor((overall / MODEL_TOTAL_BYTES) * 100)), origin,
          };
        }
        await handle.close();
        handle = undefined;
        const digest = hash.digest('hex');
        if (received !== file.bytes) throw new Error(`大小不符（${received}/${file.bytes}）`);
        if (Number.isFinite(headerLength) && headerLength > 0 && headerLength !== received) throw new Error('响应长度与预期不符');
        if (digest !== file.sha256) throw new Error('SHA-256 校验失败');
        await rm(finalPath, { force: true });
        await rename(temporary, finalPath);
        const info = await stat(finalPath);
        this.remember(verificationKey(finalPath, info), true);
        this.downloading = null;
        this.log('info', 'pro-prompt.local-asr.file-ready', { file: file.name, bytes: received });
        return;
      } catch (error) {
        failures.push(safeMessage(error instanceof Error ? error.message : String(error), 80));
        this.downloading = null;
        if (handle) { try { await handle.close(); } catch { /* best effort */ } }
        try { await rm(temporary, { force: true }); } catch { /* best effort */ }
      }
    }
    this.lastError = `模型文件 ${file.name} 下载失败：${failures.join('；')}`;
    throw unavailable(`本地识别模型下载失败（${file.name}）。可以检查网络后重试，或手动准备模型目录。`, 'ASR_MODEL_DOWNLOAD_FAILED', 502);
  }

  statusFrom(report) {
    const runtime = this.runtimeCheck();
    const state = this.downloading?.active
      ? 'downloading'
      : !runtime.ok
        ? 'error'
        : report.ready ? 'ready' : this.lastError ? 'error' : report.invalid ? 'invalid' : 'missing';
    return {
      engine: 'sensevoice-local',
      provider: 'local',
      offlineRecognition: true,
      ready: report.ready === true && runtime.ok,
      state,
      model: MODEL_ID,
      modelLabel: MODEL_LABEL,
      totalBytes: MODEL_TOTAL_BYTES,
      directory: this.directory,
      directoryKind: report.directoryKind,
      files: report.files.map(file => ({ key: file.key, name: file.name, state: file.state, size: file.size ?? 0 })),
      download: this.downloading,
      runtimeReady: runtime.ok,
      error: runtime.ok ? this.lastError : runtime.error,
    };
  }

  /** Async status that verifies candidate files once. */
  async status() {
    if (this.downloading?.active) {
      const report = await this.inspect(false);
      return this.statusFrom(report);
    }
    let report;
    try {
      report = await this.inspect(true);
    } catch (error) {
      this.lastError = safeMessage(error instanceof Error ? error.message : String(error), 160);
      return {
        engine: 'sensevoice-local', provider: 'local', offlineRecognition: true, ready: false, state: 'error',
        model: MODEL_ID, modelLabel: MODEL_LABEL, totalBytes: MODEL_TOTAL_BYTES, directory: this.directory,
        directoryKind: this.customDirectory ? 'custom' : 'managed', files: [], download: null, error: this.lastError,
      };
    }
    return this.statusFrom(report);
  }

  async ensureModel() {
    if (this.downloading?.active) throw unavailable('本地识别模型正在下载，请等待完成', 'ASR_MODEL_DOWNLOADING', 503);
    const report = await this.inspect(true);
    if (!report.ready) {
      const detail = report.invalid ? '模型文件校验未通过' : '尚未准备模型';
      this.lastError = detail;
      throw unavailable('本地离线识别模型尚未就绪，请在输入增强面板准备模型或指定有效的模型目录', 'ASR_MODEL_NOT_READY', 503);
    }
    const runtime = this.runtimeCheck();
    if (!runtime.ok) throw unavailable(runtime.error, 'ASR_RUNTIME_UNAVAILABLE', 503);
    this.lastError = '';
    return report;
  }

  scheduleIdle() {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    const idle = Number(this.local.idleTimeoutMs) || 300000;
    this.idleTimer = setTimeout(() => { this.idleTimer = null; void this.stopWorker(); }, idle);
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref();
  }

  clearIdle() {
    if (this.idleTimer !== null) { clearTimeout(this.idleTimer); this.idleTimer = null; }
  }

  rejectPending(error) {
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
  }

  async stopWorker() {
    this.clearIdle();
    const child = this.child;
    this.child = null;
    this.starting = null;
    this.stdoutBuffer = '';
    this.rejectPending(unavailable('本地识别进程已停止', 'ASR_ENGINE_STOPPED', 503));
    if (child) await waitForExit(child);
  }

  startWorker() {
    if (this.child !== null) return Promise.resolve(this.child);
    if (this.starting !== null) return this.starting;
    if (this.disposed) return Promise.reject(unavailable('本地识别服务已释放', 'ASR_ENGINE_STOPPED', 503));
    this.starting = new Promise((resolve, reject) => {
      const paths = this.paths();
      const env = { ...process.env, ...this.env, ELECTRON_RUN_AS_NODE: '1' };
      if (this.platform === 'win32') {
        // ELECTRON_RUN_AS_NODE only matters when execPath is the Desktop shell.
        env.ELECTRON_RUN_AS_NODE = '1';
      }
      let child;
      try {
        child = this.spawnImpl(process.execPath, [this.workerPath, JSON.stringify({
          model: paths.model, tokens: paths.tokens, vad: paths.vad,
          threads: Number(this.local.threads) || 2,
        })], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      } catch (error) {
        this.starting = null;
        reject(unavailable('本地识别进程启动失败：' + safeMessage(error instanceof Error ? error.message : String(error), 120), 'ASR_ENGINE_FAILED', 503));
        return;
      }
      this.child = child;
      this.stderrTail = '';
      let settled = false;
      const fail = (message) => {
        if (!settled) {
          settled = true;
          this.child = null;
          this.starting = null;
          reject(unavailable(message, 'ASR_ENGINE_FAILED', 503));
        }
        this.rejectPending(unavailable(message, 'ASR_ENGINE_FAILED', 503));
        if (this.child === child) this.child = null;
      };
      const readyTimer = setTimeout(() => {
        fail('本地识别引擎加载超时');
        try { child.kill(); } catch { /* already exited */ }
      }, 60000);
      if (typeof readyTimer.unref === 'function') readyTimer.unref();
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        this.stdoutBuffer += chunk;
        let newline;
        while ((newline = this.stdoutBuffer.indexOf('\n')) >= 0) {
          const line = this.stdoutBuffer.slice(0, newline).trim();
          this.stdoutBuffer = this.stdoutBuffer.slice(newline + 1);
          if (line === '') continue;
          let message;
          try { message = JSON.parse(line); } catch { continue; }
          if (message.ready === true) {
            if (!settled) {
              settled = true;
              clearTimeout(readyTimer);
              this.starting = null;
              resolve(child);
            }
            continue;
          }
          const entry = this.pending.get(message.id);
          if (!entry) continue;
          this.pending.delete(message.id);
          clearTimeout(entry.timer);
          if (message.ok === true) entry.resolve(message);
          else entry.reject(unavailable(safeMessage(message.message || '本地识别失败'), 'ASR_ENGINE_FAILED', 503));
        }
      });
      child.stderr?.setEncoding?.('utf8');
      child.stderr?.on?.('data', (chunk) => { this.stderrTail = (this.stderrTail + chunk).slice(-4000); });
      child.on('error', (error) => { clearTimeout(readyTimer); fail('本地识别进程错误：' + safeMessage(error instanceof Error ? error.message : String(error), 120)); });
      child.on('exit', (code, signal) => {
        clearTimeout(readyTimer);
        const detail = this.stderrTail.trim().split(/\r?\n/).pop() || '';
        fail('本地识别进程已退出' + (code ? `（${code}）` : signal ? `（${signal}）` : '') + (detail ? '：' + safeMessage(detail, 160) : ''));
      });
    });
    return this.starting;
  }

  /**
   * Transcribe one canonical PCM16 WAV buffer. No streaming: a full clip in, a full text out.
   * @param {Buffer} audio
   * @param {string} language
   * @param {AbortSignal} [signal]
   */
  async transcribe(audio, language, signal) {
    if (signal?.aborted) throw new ProPromptError('识别已取消', 'ABORTED', 499);
    if (!Buffer.isBuffer(audio) || audio.length < 46) throw new ProPromptError('音频格式无效', 'VOICE_INVALID_AUDIO', 400);
    await this.ensureModel();
    this.clearIdle();
    let child;
    try {
      child = await this.startWorker();
    } catch (error) {
      this.scheduleIdle();
      throw error;
    }
    if (signal?.aborted) {
      this.scheduleIdle();
      throw new ProPromptError('识别已取消', 'ABORTED', 499);
    }
    const id = this.nextId++;
    const started = performance.now();
    const timeoutMs = Number(this.local.inferenceTimeoutMs) || 120000;
    return new Promise((resolve, reject) => {
      const cleanup = () => { if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', onAbort); };
      const onAbort = () => {
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        clearTimeout(entry.timer);
        cleanup();
        reject(new ProPromptError('识别已取消', 'ABORTED', 499));
        this.scheduleIdle();
      };
      const timer = setTimeout(() => {
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        cleanup();
        reject(new ProPromptError('本地识别超时，请缩短录音后重试', 'ASR_TIMEOUT', 504));
        void this.stopWorker();
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.pending.set(id, {
        timer,
        resolve: message => {
          cleanup();
          this.scheduleIdle();
          resolve({
            text: typeof message.text === 'string' ? message.text.trim() : '',
            engine: 'sensevoice-local',
            model: MODEL_ID,
            inferenceMs: Math.max(0, Math.round(performance.now() - started)),
            audioSeconds: typeof message.audioSeconds === 'number' ? message.audioSeconds : undefined,
          });
        },
        reject: error => { cleanup(); this.scheduleIdle(); reject(error); },
      });
      if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', onAbort, { once: true });
      try {
        child.stdin.write(JSON.stringify({ id, audio: audio.toString('base64'), language }) + '\n');
      } catch (error) {
        const entry = this.pending.get(id);
        if (entry) {
          this.pending.delete(id);
          clearTimeout(entry.timer);
          cleanup();
          reject(unavailable('本地识别进程不可用：' + safeMessage(error instanceof Error ? error.message : String(error), 120), 'ASR_ENGINE_FAILED', 503));
          this.scheduleIdle();
        }
      }
    });
  }

  async dispose() {
    this.disposed = true;
    await this.stopWorker();
  }
}
