// pro-prompt configuration: local offline recognition, host-model polish and optimizer.

import { DEFAULT_CAPABILITY_CATALOG, DEFAULT_MODE, normalizeMode } from './prompts.js';

export const VOICE_LANGUAGES = Object.freeze(['auto', 'zh', 'en', 'yue', 'ja', 'ko']);

const DEFAULT_LOCAL_ASR = Object.freeze({
  dataDir: '',
  modelDirectory: '',
  threads: 2,
  idleTimeoutMs: 300000,
  inferenceTimeoutMs: 120000,
});

export const DEFAULTS = Object.freeze({
  enabled: true,
  localAsr: DEFAULT_LOCAL_ASR,
  // Real DSH skills/plugins/MCP names injected into structure mode.
  capabilityCatalog: DEFAULT_CAPABILITY_CATALOG,
  language: 'zh',
  defaultMode: DEFAULT_MODE,
  maxSeconds: 60,
  polishTimeoutMs: 90000,
  optimizeTimeoutMs: 180000,
  maxPromptChars: 20000,
  maxOutputTokens: 2048,
  optimizeMaxTokens: 1536,
  polish: 'auto',
  quickPrompts: Object.freeze([
    { label: '没看懂，重讲', text: '没有看懂你的回答，用大白话直观的语言再讲一遍。' },
    { label: '给个例子', text: '给一个具体例子，说明它怎么用。' },
    { label: '最小步骤', text: '只给最小可执行步骤，按顺序列出，不要解释。' },
    { label: '先说结论', text: '先给结论，再给理由，控制在五行以内。' },
    { label: '拷问我', text: '用 grill-me 拷问这个方案：按设计树分轮推进，每轮把现在能定的问题一次问完，每题给具体选项和推荐答案；事实自己查，决定交给我，最后给决策清单。' },
  ]),
});

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const ONLINE_KEYS = ['apiBase', 'apiKey', 'apiKeyEnvFile', 'apiKeyEnvName', 'asrProvider', 'asrApiBase', 'asrModel', 'polishModel', 'review'];

/** Coerce to a finite integer inside [min, max]. */
export function clampInt(value, min, max, fallback) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(number)));
}

/** Collapse control characters and runs of whitespace into single spaces. */
export function cleanText(value) {
  return typeof value === 'string' ? value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim() : '';
}

const MAX_QUICK_PROMPTS = 6;
const MAX_QUICK_LABEL = 12;
const MAX_QUICK_TEXT = 300;

function resolveQuickPrompts(value, warnings) {
  if (!Array.isArray(value)) return DEFAULTS.quickPrompts;
  const prompts = [];
  for (const entry of value) {
    if (prompts.length >= MAX_QUICK_PROMPTS) break;
    const raw = typeof entry === 'string' ? { text: entry } : entry;
    if (raw === null || typeof raw !== 'object') continue;
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, MAX_QUICK_TEXT) : '';
    if (text === '') continue;
    const label = typeof raw.label === 'string' && raw.label.trim() !== ''
      ? raw.label.trim().slice(0, MAX_QUICK_LABEL)
      : text.slice(0, MAX_QUICK_LABEL);
    prompts.push({ label, text });
  }
  if (prompts.length === 0) {
    warnings.push('quickPrompts 为空，已回退默认预设');
    return DEFAULTS.quickPrompts;
  }
  return Object.freeze(prompts);
}

function resolvePolish(value) {
  if (value === true || value === false) return value;
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'auto') return 'auto';
  if (text === 'off' || text === 'false' || text === 'never') return false;
  if (text === 'on' || text === 'true' || text === 'always') return true;
  return DEFAULTS.polish;
}

function asBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase();
    if (text === 'true' || text === '1' || text === 'yes' || text === 'on') return true;
    if (text === 'false' || text === '0' || text === 'no' || text === 'off') return false;
  }
  return fallback;
}

function resolveLanguage(value) {
  return VOICE_LANGUAGES.includes(value) ? value : DEFAULTS.language;
}

function pathText(value) {
  return cleanText(value).slice(0, 500);
}

function resolveLocalAsr(input, warnings) {
  const raw = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return Object.freeze({
    dataDir: pathText(raw.dataDir),
    modelDirectory: pathText(raw.modelDirectory),
    threads: clampInt(raw.threads, 1, 8, DEFAULT_LOCAL_ASR.threads),
    idleTimeoutMs: clampInt(raw.idleTimeoutMs, 10000, 3600000, DEFAULT_LOCAL_ASR.idleTimeoutMs),
    inferenceTimeoutMs: clampInt(raw.inferenceTimeoutMs, 5000, 300000, DEFAULT_LOCAL_ASR.inferenceTimeoutMs),
  });
}

/**
 * Validate one voice-settings patch from the panel against the current values.
 * Unknown or invalid fields are dropped with a warning.
 * @param {unknown} patch
 * @param {{maxSeconds: number, language: string, polish: boolean|'auto'}} current
 */
export function resolveVoiceSettings(patch, current) {
  const input = patch !== null && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const warnings = [];
  const settings = {
    maxSeconds: current.maxSeconds,
    language: current.language,
    polish: current.polish,
  };
  if (input.maxSeconds !== undefined) {
    const seconds = clampInt(input.maxSeconds, 5, 120, 0);
    if (seconds === 0) warnings.push('最长录音必须是 5–120 秒之间的整数');
    else settings.maxSeconds = seconds;
  }
  if (input.language !== undefined) {
    if (VOICE_LANGUAGES.includes(input.language)) settings.language = input.language;
    else warnings.push('不支持的识别语言');
  }
  if (input.polish !== undefined) {
    const polish = resolvePolish(input.polish);
    if (polish === DEFAULTS.polish && input.polish !== 'auto') warnings.push('语音润色只能是开、关或自动');
    else settings.polish = polish;
  }
  return { settings, warnings };
}

/**
 * Resolve untrusted loader config into a complete bounded object.
 * Online ASR fields from older profiles are ignored and never copied.
 */
export function resolveConfig(raw) {
  const input = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const warnings = [];
  if (ONLINE_KEYS.some(key => input[key] !== undefined && input[key] !== '' && input[key] !== false && input[key] !== 'never')) {
    warnings.push('在线识别字段已停用并被忽略；语音识别只使用本地模型');
  }
  const requestedMode = cleanText(input.defaultMode);
  const defaultMode = normalizeMode(requestedMode, DEFAULTS.defaultMode);
  const knownMode = requestedMode === '' || ['faithful', 'structure', '保真润色', '结构优化', 'keep', 'logic'].includes(requestedMode.toLowerCase());
  if (!knownMode) warnings.push('defaultMode 只能是 faithful 或 structure，已回退到结构优化');
  const config = Object.freeze({
    enabled: asBoolean(input.enabled, DEFAULTS.enabled),
    localAsr: resolveLocalAsr(input.localAsr, warnings),
    capabilityCatalog: typeof input.capabilityCatalog === 'string' && input.capabilityCatalog.trim() !== ''
      ? input.capabilityCatalog.trim().slice(0, 6000)
      : DEFAULTS.capabilityCatalog,
    language: resolveLanguage(input.language),
    defaultMode,
    maxSeconds: clampInt(input.maxSeconds, 5, 120, DEFAULTS.maxSeconds),
    polishTimeoutMs: clampInt(input.polishTimeoutMs ?? input.speechTimeoutMs, 15000, 180000, DEFAULTS.polishTimeoutMs),
    optimizeTimeoutMs: clampInt(input.optimizeTimeoutMs, 10000, 180000, DEFAULTS.optimizeTimeoutMs),
    maxPromptChars: clampInt(input.maxPromptChars, 200, 200000, DEFAULTS.maxPromptChars),
    maxOutputTokens: clampInt(input.maxOutputTokens, 128, 8192, DEFAULTS.maxOutputTokens),
    optimizeMaxTokens: clampInt(input.optimizeMaxTokens, 256, 8192, DEFAULTS.optimizeMaxTokens),
    polish: resolvePolish(input.polish),
    quickPrompts: resolveQuickPrompts(input.quickPrompts, warnings),
  });
  return { config, warnings };
}
