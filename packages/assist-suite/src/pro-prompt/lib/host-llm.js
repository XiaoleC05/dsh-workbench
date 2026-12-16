// pro-prompt — one-off model calls through the host's own `llm` service.
//
// The optimizer has no model of its own. It runs on the model of the
// conversation the composer belongs to: the client sends the session id, the
// host resolves that session's provider/model, and the rewrite is streamed
// through `ctx.llm.stream`. A hand-built call never enters the conversation
// history, so the result goes straight back to the composer.
//
// The host service is streaming-only and reports adapter failures as a
// terminal `finish` chunk, so the text is assembled here from `text-delta`
// chunks and the terminal reason decides success.

import { ProPromptError, redactSecrets } from './errors.js';
import { safeGet } from '../../kit.js';
import {
  SPEECH_PROMPTS,
  buildOptimizeSystemPrompt,
  cleanModelText,
  hasPlaceholderOutput,
  isUsefulOptimizedText,
  isUsefulVoiceText,
  normalizeMode,
  optimizeUserMessage,
  voiceUserMessage,
} from './prompts.js';

export class HostLlmError extends ProPromptError {
  constructor(message, code = 'LLM_FAILED', status = 502) {
    super(message, code, status);
    this.name = 'HostLlmError';
  }
}

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** A usable `{provider, model}` pair from an unknown shape. */
function routeOf(value) {
  if (value === null || typeof value !== 'object') return null;
  const provider = typeof value.provider === 'string' ? value.provider.trim() : '';
  const model = typeof value.model === 'string' ? value.model.trim() : '';
  return provider !== '' && model !== '' ? { provider, model } : null;
}

export class HostLlmClient {
  /**
   * @param {object} options
   * @param {object} options.ctx - host plugin context (`llm`, `agents`, `sessions`, `agentDefaultModel`)
   * @param {object} options.config - resolved plugin config
   * @param {Function} [options.log] - logger
   */
  constructor(options) {
    this.ctx = options.ctx;
    this.config = options.config;
    this.log = typeof options.log === 'function' ? options.log : () => {};
  }

  /**
   * The provider/model this conversation runs on. The live agent's selection
   * wins, then the session's last logged request header, then the process
   * default for a conversation that has not run a turn yet.
   * @param {unknown} sessionId
   * @returns {{provider: string, model: string, source: 'session'|'default', sessionId: string}|null}
   */
  route(sessionId) {
    const id = typeof sessionId === 'string' && SESSION_ID.test(sessionId) && sessionId !== 'new' ? sessionId : '';
    // An id the host does not know is never forwarded to the model service.
    let known = false;
    if (id !== '') {
      let agent;
      try {
        agent = safeGet(this.ctx, 'agents')?.get?.(id);
      } catch {
        agent = undefined;
      }
      let current = null;
      try {
        current = routeOf(agent?.model?.current?.());
      } catch {
        current = null;
      }
      if (current !== null) return { ...current, source: 'session', sessionId: id };

      let session;
      let header = null;
      try {
        session = safeGet(this.ctx, 'sessions')?.get?.(id);
        header = routeOf(session?.requestHeader?.()?.config);
      } catch {
        header = null;
      }
      if (header !== null) return { ...header, source: 'session', sessionId: id };
      known = (agent !== undefined && agent !== null) || (session !== undefined && session !== null);
    }
    let fallback = null;
    try {
      fallback = routeOf(safeGet(this.ctx, 'agentDefaultModel')?.currentSelection?.());
    } catch {
      fallback = null;
    }
    return fallback === null ? null : { ...fallback, source: 'default', sessionId: known ? id : '' };
  }

  /** Panel-facing view of the model an optimize call would use. */
  describe(sessionId) {
    const llm = safeGet(this.ctx, 'llm');
    const route = this.route(sessionId);
    return {
      available: llm !== null && llm !== undefined && typeof llm.stream === 'function' && route !== null,
      provider: route?.provider ?? '',
      model: route?.model ?? '',
      source: route?.source ?? 'none',
    };
  }

  /**
   * One streamed completion, assembled into plain text.
   * @param {{sessionId?: string, system: string, text: string, temperature: number, maxTokens: number, timeoutMs: number, signal?: AbortSignal}} input
   * @returns {Promise<{text: string, provider: string, model: string, source: string}>}
   */
  async run(input) {
    const llm = safeGet(this.ctx, 'llm');
    if (llm === null || llm === undefined || typeof llm.stream !== 'function') {
      throw new HostLlmError('当前宿主没有可用的模型服务。', 'LLM_UNAVAILABLE', 503);
    }
    const route = this.route(input.sessionId);
    if (route === null) {
      throw new HostLlmError('当前会话还没有可用的模型，请先在会话里选择模型。', 'NO_MODEL', 409);
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, input.timeoutMs);
    const external = input.signal;
    const forward = () => controller.abort();
    if (external !== undefined && external !== null) {
      if (external.aborted) controller.abort();
      else external.addEventListener('abort', forward, { once: true });
    }

    const options = {
      provider: route.provider,
      model: route.model,
      system: input.system,
      messages: [{ role: 'user', content: [{ type: 'text', text: input.text }] }],
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      signal: controller.signal,
      ...(route.sessionId !== '' ? { sessionId: route.sessionId, purpose: 'pro-prompt' } : {}),
    };

    let raw = '';
    let finish = null;
    let thrown = null;
    try {
      for await (const chunk of llm.stream(options)) {
        if (chunk === null || typeof chunk !== 'object') continue;
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') raw += chunk.text;
        else if (chunk.type === 'finish') finish = chunk.reason ?? null;
      }
    } catch (error) {
      thrown = error;
    } finally {
      clearTimeout(timer);
      if (external !== undefined && external !== null) external.removeEventListener('abort', forward);
    }

    const kind = finish !== null && typeof finish === 'object' ? finish.kind : '';
    if (external?.aborted === true || (kind === 'aborted' && !timedOut)) {
      throw new HostLlmError('请求已取消', 'ABORTED', 499);
    }
    if (timedOut) throw new HostLlmError('当前对话模型响应超时，请稍后重试。', 'LLM_TIMEOUT', 504);
    if (thrown !== null) {
      throw new HostLlmError('模型服务调用失败：' + redactSecrets(thrown instanceof Error ? thrown.message : String(thrown)), 'LLM_FAILED', 502);
    }
    if (kind === 'error') {
      const failure = finish.failure !== null && typeof finish.failure === 'object' ? finish.failure : {};
      const detail = typeof failure.message === 'string' && failure.message !== '' ? failure.message : String(failure.code ?? '未知错误');
      throw new HostLlmError('模型调用失败：' + redactSecrets(detail), 'LLM_FAILED', 502);
    }
    if (kind === 'max-tokens') {
      throw new HostLlmError('模型输出被长度上限截断，请缩短输入后重试。', 'LLM_TRUNCATED', 502);
    }
    const text = cleanModelText(raw);
    if (text === '') throw new HostLlmError('模型没有返回可用的内容，请重试或换一种说法。', 'EMPTY_OUTPUT', 502);
    return { text, provider: route.provider, model: route.model, source: route.source };
  }

  /**
   * Rewrite one draft for agent input with the conversation's model.
   * One pass only: the old second review call doubled the latency, and the
   * output cap in the prompt keeps a single pass complete.
   * @param {{text: string, mode?: string, sessionId?: string, signal?: AbortSignal}} input
   */
  async optimize(input) {
    const mode = normalizeMode(input.mode, this.config.defaultMode);
    const started = Date.now();
    const result = await this.run({
      sessionId: input.sessionId,
      system: buildOptimizeSystemPrompt(mode, this.config.capabilityCatalog),
      text: optimizeUserMessage(input.text),
      temperature: 0.2,
      maxTokens: this.config.optimizeMaxTokens,
      timeoutMs: this.config.optimizeTimeoutMs,
      signal: input.signal,
    });
    if (mode === 'structure' && hasPlaceholderOutput(result.text)) {
      throw new HostLlmError('生成结果仍含占位符，未达到“完整提示词”要求，请重试。', 'PLACEHOLDER_OUTPUT', 502);
    }
    if (!isUsefulOptimizedText(result.text, mode)) {
      throw new HostLlmError('模型没有返回可用的提示词，请重试或换一种说法。', 'EMPTY_OUTPUT', 502);
    }
    return { ...result, mode, totalMs: Date.now() - started };
  }

  /**
   * Polish one transcript with the conversation's model.
   * @param {{transcript: string, mode?: string, sessionId?: string, signal?: AbortSignal}} input
   * @returns {Promise<{text: string, provider: string, model: string, source: string, totalMs: number}>} `text` is '' when the answer is not usable
   */
  async polish(input) {
    const mode = normalizeMode(input.mode, this.config.defaultMode);
    const transcript = String(input.transcript ?? '');
    // Polish rewrites, it never expands: cap the budget from the transcript so a
    // short phrase cannot wait for a 512-token generation.
    const budget = Math.min(512, Math.max(64, Math.ceil(transcript.length * 1.8)));
    const started = Date.now();
    const result = await this.run({
      sessionId: input.sessionId,
      system: SPEECH_PROMPTS[mode],
      text: voiceUserMessage(transcript),
      temperature: mode === 'faithful' ? 0.2 : 0.4,
      maxTokens: budget,
      timeoutMs: this.config.polishTimeoutMs,
      signal: input.signal,
    });
    return { ...result, text: isUsefulVoiceText(result.text) ? result.text : '', totalMs: Date.now() - started };
  }
}
