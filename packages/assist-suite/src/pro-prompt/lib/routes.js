// pro-prompt same-origin JSON routes on the host web server.
//
//   GET  /pro-prompt/status                 offline model state, settings, current mode
//   POST /pro-prompt/optimize               prompt rewrite on the conversation's model
//   POST /pro-prompt/voice/process          local transcription + optional host polish
//   POST /pro-prompt/voice-settings         persist manual voice settings
//   POST /pro-prompt/default-mode           persist default optimization mode
//   POST /pro-prompt/local-asr/prepare      explicit pinned model download with checksum verification
//
// No key, account or template routes exist. Guards: method allow-list, same-origin
// check, optional connection fence, bounded body, no-store responses and path-free errors.

import { MODES, MODE_LABELS, normalizeMode } from './prompts.js';
import { ProPromptError } from './errors.js';

export const ROUTE_PREFIX = '/pro-prompt';
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_VOICE_BODY_BYTES = 12 * 1024 * 1024;
const MAX_MODE_BODY_BYTES = 64 * 1024;
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

function headerValue(req, name) {
  if (req === null || typeof req !== 'object' || req.headers === null || typeof req.headers !== 'object') return '';
  const value = req.headers[name];
  if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : '';
  return typeof value === 'string' ? value : '';
}

/** Reject an explicitly cross-site request; missing headers are fine for local tools. */
function originProblem(req, webServer) {
  const site = headerValue(req, 'sec-fetch-site');
  if (site !== '' && site !== 'same-origin' && site !== 'none') return { status: 403, code: 'FOREIGN_ORIGIN' };
  const origin = headerValue(req, 'origin').trim();
  if (origin === '') return null;
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    return { status: 403, code: 'FOREIGN_ORIGIN' };
  }
  const host = headerValue(req, 'host');
  if (host !== '') return originHost === host ? null : { status: 403, code: 'FOREIGN_ORIGIN' };
  try {
    const expected = typeof webServer?.getOrigin === 'function' ? new URL(webServer.getOrigin()) : undefined;
    if (expected !== undefined && originHost === expected.host) return null;
  } catch {
    // getOrigin may throw before the listener binds; reject below.
  }
  return { status: 403, code: 'FOREIGN_ORIGIN' };
}

/** Legacy-host connection fence (requestRejection era); true when the request was answered. */
function rejectedByConnection(ctx, req, res) {
  let connection;
  try {
    connection = typeof ctx?.get === 'function' ? ctx.get('connection') : undefined;
  } catch {
    connection = undefined;
  }
  if (connection === null || typeof connection !== 'object' || typeof connection.requestRejection !== 'function') return false;
  let rejection;
  try {
    rejection = connection.requestRejection(req);
  } catch {
    return false;
  }
  if (rejection === undefined || rejection === null || rejection === false) return false;
  const status = typeof rejection === 'number' ? rejection : typeof rejection.status === 'number' ? rejection.status : 403;
  res.statusCode = status;
  res.setHeader('cache-control', 'no-store');
  res.end();
  return true;
}

function sendJson(req, res, status, payload) {
  const text = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-length', String(Buffer.byteLength(text, 'utf8')));
  if (req.method === 'HEAD') res.end();
  else res.end(text);
}

function sendError(req, res, status, code, message) {
  sendJson(req, res, status, { ok: false, error: { code, message } });
}

/** Read a bounded JSON body from a Node request stream. */
async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object') return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size > maxBytes) throw new HttpError(413, 'BODY_TOO_LARGE', 'request body is too large');
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'INVALID_BODY', 'request body must be a JSON object');
    }
    return parsed;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'INVALID_JSON', 'request body is not valid JSON');
  }
}

/** Map a thrown error to a safe envelope; never leak a stack or a path. */
function mapError(error) {
  if (error instanceof HttpError) return { status: error.status, code: error.code, message: error.message };
  if (error instanceof ProPromptError) {
    if (error.code === 'ABORTED') return { status: 499, code: 'ABORTED', message: '请求已取消' };
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error !== null && typeof error === 'object' && typeof error.code === 'string' && typeof error.status === 'number') {
    return { status: error.status, code: error.code, message: error.message };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { status: 500, code: 'INTERNAL', message: message.length > 300 ? message.slice(0, 300) : message };
}

/** Remove a path-looking prefix from an error message before it reaches the browser. */
function safeMessage(value) {
  return String(value ?? '').replace(/[A-Za-z]:[\\/][^\s'"]+/g, '[path]').slice(0, 300);
}

function buildStatus(voiceStatus, context) {
  return {
    ...voiceStatus,
    defaultMode: context.getDefaultMode(),
    defaultPersisted: context.getDefaultPersisted ? context.getDefaultPersisted() : true,
    modes: MODES.map(id => ({ id, label: MODE_LABELS[id] })),
    quickPrompts: Array.isArray(context.config.quickPrompts) ? context.config.quickPrompts : [],
    features: {
      voice: context.gate('voice') !== false,
      optimize: context.gate('optimize') !== false,
      quickPrompts: context.gate('quickPrompts') !== false,
    },
    version: context.version,
  };
}

/** Methods one route answers; GET implicitly answers HEAD. */
function methodList(route) {
  if (Array.isArray(route.methods) && route.methods.length > 0) {
    const allowed = [];
    for (const entry of route.methods) {
      const method = String(entry).toUpperCase();
      if (!allowed.includes(method)) allowed.push(method);
      if (method === 'GET' && !allowed.includes('HEAD')) allowed.push('HEAD');
    }
    return allowed;
  }
  return route.method === 'GET' ? ['GET', 'HEAD'] : [String(route.method).toUpperCase()];
}

function createHandler(route, context) {
  return function handler(req, res, peer) {
    const method = typeof req.method === 'string' ? req.method.toUpperCase() : 'GET';
    const allowed = methodList(route);
    if (!allowed.includes(method)) {
      res.statusCode = 405;
      res.setHeader('allow', allowed.join(', '));
      res.setHeader('cache-control', 'no-store');
      res.end();
      return undefined;
    }
    if (peer !== null && typeof peer === 'object') {
      if (peer.signal?.aborted) {
        res.statusCode = 401;
        res.setHeader('cache-control', 'no-store');
        res.end();
        return undefined;
      }
    } else if (rejectedByConnection(context.ctx, req, res)) return undefined;
    const origin = originProblem(req, context.webServer);
    if (origin !== null) {
      sendError(req, res, origin.status, origin.code, '跨站请求被拒绝');
      return undefined;
    }
    const cancel = new AbortController();
    if (typeof res.on === 'function') res.on('close', () => { if (!res.writableEnded) cancel.abort(); });
    const run = async () => {
      try {
        const payload = await route.run({ ...context, req, method, signal: cancel.signal });
        sendJson(req, res, 200, { ok: true, data: payload });
      } catch (error) {
        const mapped = mapError(error);
        sendError(req, res, mapped.status, mapped.code, mapped.status >= 500 ? safeMessage(mapped.message) : mapped.message);
      }
    };
    return run().catch((error) => {
      try {
        sendError(req, res, 500, 'INTERNAL', safeMessage(error instanceof Error ? error.message : error));
      } catch {
        // The socket is already gone.
      }
    });
  };
}

/**
 * Register every route on the optional web server.
 * @param {object} ctx host plugin context
 * @param {object} options { voice, asr, optimizer, config, getDefaultMode, setDefaultMode, setVoiceSettings, resolveModel, gate, version, log }
 * @returns {() => void} disposer
 */
export function registerRoutes(ctx, options) {
  const { voice, optimizer, asr } = options;
  const log = typeof options.log === 'function' ? options.log : () => {};
  let webServer;
  try {
    webServer = typeof ctx?.get === 'function' ? ctx.get('webServer') : undefined;
  } catch {
    webServer = undefined;
  }
  if (webServer === undefined) {
    try {
      webServer = ctx?.webServer;
    } catch {
      webServer = undefined;
    }
  }
  if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
    log('warn', 'pro-prompt.no-web-server');
    return () => {};
  }
  const context = {
    ctx,
    webServer,
    voice,
    asr,
    optimizer,
    config: options.config,
    getDefaultMode: options.getDefaultMode,
    getDefaultPersisted: options.getDefaultPersisted,
    setDefaultMode: options.setDefaultMode,
    setVoiceSettings: typeof options.setVoiceSettings === 'function' ? options.setVoiceSettings : null,
    resolveModel: typeof options.resolveModel === 'function' ? options.resolveModel : null,
    gate: typeof options.gate === 'function' ? options.gate : () => true,
    observe: typeof options.observe === 'function' ? options.observe : () => {},
    version: options.version,
  };

  const routes = [
    {
      name: 'status', method: 'GET', path: ROUTE_PREFIX + '/status',
      async run({ req }) {
        const voiceStatus = await voice.status();
        let sessionId = '';
        try {
          sessionId = new URL(typeof req.url === 'string' && req.url !== '' ? req.url : '/', 'http://127.0.0.1').searchParams.get('sessionId') ?? '';
        } catch {
          sessionId = '';
        }
        return {
          ...buildStatus(voiceStatus, context),
          model: context.resolveModel === null ? { available: false, provider: '', model: '', source: 'none' } : context.resolveModel(sessionId),
        };
      },
    },
    {
      name: 'optimize', method: 'POST', path: ROUTE_PREFIX + '/optimize',
      async run({ req, signal }) {
        if (context.gate('optimize') === false) {
          throw new HttpError(503, 'FEATURE_DISABLED', '提示词优化已在对话助手中关闭。');
        }
        const body = await readJsonBody(req);
        const text = typeof body.text === 'string' ? body.text.replace(CONTROL_CHARS, ' ').trim() : '';
        if (text === '') throw new HttpError(400, 'TEXT_REQUIRED', '请先输入要优化的内容');
        if (text.length > context.config.maxPromptChars) {
          throw new HttpError(413, 'TEXT_TOO_LARGE', '输入内容过长，最多 ' + context.config.maxPromptChars + ' 个字符');
        }
        const started = Date.now();
        try {
          const result = await optimizer.optimize({ text, mode: body.mode, sessionId: body.sessionId, signal });
          context.observe({ kind: 'optimize', ok: true, ms: Date.now() - started });
          return result;
        } catch (error) {
          context.observe({ kind: 'optimize', ok: false, ms: Date.now() - started, code: typeof error?.code === 'string' ? error.code : 'OPTIMIZE_FAILED' });
          throw error;
        }
      },
    },
    {
      name: 'voice-process', method: 'POST', path: ROUTE_PREFIX + '/voice/process',
      async run({ req, signal }) {
        if (context.gate('voice') === false) {
          throw new HttpError(503, 'FEATURE_DISABLED', '语音输入已在对话助手中关闭。');
        }
        const body = await readJsonBody(req, MAX_VOICE_BODY_BYTES);
        if (typeof body.audio !== 'string' || body.audio.trim() === '') {
          throw new HttpError(400, 'VOICE_AUDIO_REQUIRED', '缺少录音数据');
        }
        const started = Date.now();
        try {
          const result = await voice.process({
            audioBase64: body.audio,
            mode: body.mode,
            language: body.language,
            sessionId: body.sessionId,
            signal,
          });
          const timings = result !== null && typeof result === 'object' && result.timings !== null && typeof result.timings === 'object' ? result.timings : {};
          context.observe({
            kind: 'voice.process', ok: true, ms: Date.now() - started,
            asrMs: typeof timings.asrMs === 'number' ? timings.asrMs : 0,
            polishUsed: result.engine === 'host-llm', polishSkipped: result.polishSkipped === true,
          });
          return result;
        } catch (error) {
          context.observe({ kind: 'voice.process', ok: false, ms: Date.now() - started, code: typeof error?.code === 'string' ? error.code : 'VOICE_FAILED' });
          throw error;
        }
      },
    },
    {
      name: 'voice-settings', method: 'POST', path: ROUTE_PREFIX + '/voice-settings',
      async run({ req }) {
        const body = await readJsonBody(req, MAX_MODE_BODY_BYTES);
        if (context.setVoiceSettings === null) {
          throw new HttpError(409, 'SETTINGS_UNAVAILABLE', '当前 profile 不支持修改语音设置。');
        }
        const result = await context.setVoiceSettings(body);
        context.observe({ kind: 'voice.settings', ok: true, persisted: result.persisted === true, fields: Object.keys(body).filter(key => ['maxSeconds', 'language', 'polish'].includes(key)).join(',') });
        return result;
      },
    },
    {
      name: 'local-asr-prepare', method: 'POST', path: ROUTE_PREFIX + '/local-asr/prepare',
      async run() {
        if (context.gate('voice') === false) {
          throw new HttpError(503, 'FEATURE_DISABLED', '语音输入已在对话助手中关闭。');
        }
        if (asr === null || typeof asr !== 'object' || typeof asr.prepare !== 'function') {
          throw new HttpError(503, 'ASR_UNAVAILABLE', '本地识别模型管理不可用');
        }
        const started = Date.now();
        try {
          const result = await asr.prepare();
          context.observe({ kind: 'model.download', ok: true, ms: Date.now() - started });
          return result;
        } catch (error) {
          context.observe({ kind: 'model.download', ok: false, ms: Date.now() - started, code: typeof error?.code === 'string' ? error.code : 'ASR_MODEL_DOWNLOAD_FAILED' });
          throw error;
        }
      },
    },
    {
      name: 'default-mode', method: 'POST', path: ROUTE_PREFIX + '/default-mode',
      async run({ req }) {
        const body = await readJsonBody(req, MAX_MODE_BODY_BYTES);
        const requested = typeof body.mode === 'string' ? body.mode.trim() : '';
        const known = requested === 'faithful' || requested === 'structure'
          || requested === '保真润色' || requested === '结构优化';
        if (!known) throw new HttpError(400, 'MODE_INVALID', '模式只能是保真润色或结构优化');
        const result = await context.setDefaultMode(normalizeMode(requested));
        context.observe({ kind: 'mode.default', ok: true, mode: result.mode, persisted: result.persisted === true });
        return result;
      },
    },
  ];

  const disposers = [];
  for (const route of routes) {
    const handler = createHandler(route, context);
    const register = () => webServer.register({ kind: 'exact', path: route.path, handler });
    try {
      const dispose = typeof ctx?.effect === 'function'
        ? ctx.effect(register, 'pro-prompt:route:' + route.name)
        : register();
      if (typeof dispose === 'function') disposers.push(dispose);
    } catch (error) {
      log('error', 'pro-prompt.route-register-failed', {
        path: route.path,
        message: safeMessage(error instanceof Error ? error.message : error),
      });
    }
  }
  if (disposers.length > 0) log('info', 'pro-prompt.routes-ready', { count: disposers.length });
  return () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose();
      } catch {
        // Teardown must never throw.
      }
    }
  };
}

export const internals = { originProblem, readJsonBody, mapError, safeMessage, methodList, MAX_BODY_BYTES, MAX_VOICE_BODY_BYTES };
