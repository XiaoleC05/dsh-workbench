// pro-prompt (输入增强) — host half, standalone inside dsh-input-studio.
//
// Owns the local SenseVoice recognizer (sherpa-onnx child process, CPU, non-streaming),
// host-model prompt optimization and optional transcript polish, plus same-origin routes
// and profile persistence for the default mode and voice settings.

import { DEFAULTS, resolveConfig, resolveVoiceSettings } from './lib/config.js';
import { createModuleLogger, safeGet, resolveDshHome } from '../kit.js';
import { Optimizer } from './lib/optimize.js';
import { HostLlmClient } from './lib/host-llm.js';
import { LocalAsrClient } from './lib/local-asr.js';
import { normalizeMode } from './lib/prompts.js';
import { registerRoutes } from './lib/routes.js';
import { VoiceService } from './lib/voice.js';
import { ProPromptError, safeMessage } from './lib/errors.js';

/** Required services: the route surface needs the web server at activation. */
export const inject = ['webServer'];

export const name = 'pro-prompt';
export const VERSION = '0.1.0';
export { DEFAULTS };
export { resolveDshHome } from '../kit.js';

const RETIRED_ONLINE_KEYS = ['apiBase', 'apiKey', 'apiKeyEnvFile', 'apiKeyEnvName', 'asrProvider', 'asrApiBase', 'asrModel', 'polishModel', 'review'];

/**
 * Persist one proPrompt patch without carrying retired online-recognition fields
 * (including any legacy plaintext key) forward. The config editor owns the write.
 */
async function persistProPromptPatch(ctx, patch, log) {
  let editor;
  let entry;
  try {
    editor = safeGet(ctx, 'configEditor');
    entry = ctx !== null && typeof ctx === 'object' && ctx.fiber !== undefined ? ctx.fiber.entry : undefined;
  } catch {
    editor = undefined;
    entry = undefined;
  }
  if (editor === null || editor === undefined || typeof editor.edit !== 'function' || entry === undefined || entry === null) {
    return { persisted: false, warning: '当前 profile 不支持写入配置' };
  }
  try {
    await editor.edit(entry, current => {
      const next = { ...(current || {}) };
      const base = current !== null && typeof current === 'object'
        && current.proPrompt !== null && typeof current.proPrompt === 'object' ? { ...current.proPrompt } : {};
      for (const key of RETIRED_ONLINE_KEYS) delete base[key];
      next.proPrompt = { ...base, ...patch };
      return next;
    });
    return { persisted: true };
  } catch (error) {
    const detail = safeMessage(error instanceof Error ? error.message : error);
    log('warn', 'pro-prompt.profile-write-failed', { message: detail });
    return { persisted: false, warning: '写入配置失败：' + detail };
  }
}

async function persistDefaultMode(ctx, mode, log) {
  const result = await persistProPromptPatch(ctx, { defaultMode: mode }, log);
  return result.persisted === true
    ? result
    : { persisted: false, warning: (result.warning || '写入配置失败') + '；默认模式已在本次运行生效。' };
}

/**
 * Host plugin entry.
 * @param {object} ctx Cordis host context
 * @param {object} [rawConfig] loader row config
 * @param {object} [deps] deps.gate(id) is the assistant panel's feature gate
 */
export function apply(ctx, rawConfig, deps = {}) {
  if (ctx === null || typeof ctx !== 'object') return undefined;
  const { config, warnings } = resolveConfig(rawConfig);
  const log = createModuleLogger(ctx, 'pro-prompt');
  for (const warning of warnings) log('warn', 'pro-prompt.config-warning', { warning });
  if (!config.enabled) {
    log('info', 'pro-prompt.disabled');
    return undefined;
  }
  const gate = typeof deps.gate === 'function' ? deps.gate : () => true;
  const observe = typeof deps.observe === 'function' ? deps.observe : () => {};

  // Mutable values the panel changes without rebuilding services.
  const runtimeConfig = { ...config };
  let defaultPersisted = true;
  const asr = new LocalAsrClient({ config: runtimeConfig, log });
  const hostLlm = new HostLlmClient({ ctx, config: runtimeConfig, log });
  const voice = new VoiceService({ config: runtimeConfig, asr, polish: hostLlm });
  const optimizer = new Optimizer({ config: runtimeConfig, client: hostLlm });

  const setDefaultMode = async (mode) => {
    const normalized = normalizeMode(mode, runtimeConfig.defaultMode);
    runtimeConfig.defaultMode = normalized;
    const result = await persistDefaultMode(ctx, normalized, log);
    defaultPersisted = result.persisted === true;
    return { mode: normalized, ...result };
  };

  /** Apply manual voice settings to this run and write them to the profile. */
  const setVoiceSettings = async (patch) => {
    const known = ['maxSeconds', 'language', 'polish'];
    const provided = patch !== null && typeof patch === 'object' && !Array.isArray(patch)
      ? known.filter(key => patch[key] !== undefined)
      : [];
    if (provided.length === 0) {
      throw new ProPromptError('没有可保存的语音设置。', 'SETTINGS_INVALID', 400);
    }
    const { settings, warnings: rejected } = resolveVoiceSettings(patch, runtimeConfig);
    if (rejected.length > 0) {
      throw new ProPromptError(rejected[0], 'SETTINGS_INVALID', 400);
    }
    for (const key of known) runtimeConfig[key] = settings[key];
    const result = await persistProPromptPatch(ctx, settings, log);
    return { ...settings, persisted: result.persisted, ...(result.warning ? { warning: result.warning } : {}) };
  };

  registerRoutes(ctx, {
    config: runtimeConfig,
    voice,
    asr,
    optimizer,
    getDefaultMode: () => runtimeConfig.defaultMode,
    getDefaultPersisted: () => defaultPersisted,
    setDefaultMode,
    setVoiceSettings,
    resolveModel: sessionId => hostLlm.describe(sessionId),
    gate,
    observe,
    version: VERSION,
    log,
  });

  asr.status().then((status) => {
    log('info', 'pro-prompt.ready', {
      recognition: 'local-offline',
      model: status.model,
      modelState: status.state,
      defaultMode: runtimeConfig.defaultMode,
    });
  }).catch((error) => {
    log('warn', 'pro-prompt.status-failed', {
      message: safeMessage(error instanceof Error ? error.message : error),
    });
  });

  return {
    config: runtimeConfig,
    asr,
    voice,
    optimizer,
    dispose: () => asr.dispose(),
  };
}
