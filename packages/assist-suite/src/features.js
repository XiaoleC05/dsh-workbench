// Feature switches for the whole bundle — one gate every module reads.
//
// The hub page shows one switch per feature; this module owns the truth behind
// them: the catalog, the current state, the same-origin route the page calls,
// and the write back into the profile config. A module never keeps its own copy
// of a switch: it asks `gate(id)` on every use, so a flip takes effect on the
// next model step without reloading the plugin.
//
// A feature that the profile config already turned off (for example
// `persona.profile.enabled: false`) stays off: it is reported as `locked`, the
// switch is disabled in the page, and only the config can bring it back.

import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from './web.js'

export const FEATURES_PATH = '/assist-suite/features'

const MAX_BODY_BYTES = 4 * 1024

/** Every switch the bundle exposes, in page order. */
export const FEATURES = Object.freeze([
  {
    id: 'profile', group: 'persona',
    zh: '用户画像', en: 'User profile',
    zhDesc: '身份、性格、沟通、习惯、边界、品味等持久事实，按开关注入会话。',
    enDesc: 'Durable persona facts (identity, communication, habits, boundaries, taste) injected when enabled.',
  },
  {
    id: 'styleCards', group: 'persona',
    zh: '规则卡', en: 'Writing-rule cards',
    zhDesc: '对话与工程产物的书写规则卡，按通道预算注入会话。',
    enDesc: 'Writing-rule cards for chat and engineering artifacts, injected within each channel budget.',
  },
  {
    id: 'voice', group: 'input',
    zh: '语音输入', en: 'Voice input',
    zhDesc: '输入框右侧麦克风按钮：本地离线转写并插入文本，可用当前会话模型润色。',
    enDesc: 'Composer microphone: offline local transcription, optionally polished by the active session model.',
  },
  {
    id: 'optimize', group: 'input',
    zh: '提示词优化', en: 'Prompt optimization',
    zhDesc: '输入框右侧 ✦ 按钮：用当前对话的模型整理或结构化当前输入。',
    enDesc: 'Composer ✦ button: rewrite or structure the draft with the current conversation model.',
  },
  {
    id: 'quickPrompts', group: 'input',
    zh: '预设提问', en: 'Quick prompts',
    zhDesc: '最新回答下方的快捷追问胶囊，输入框为空时出现，点一下直接发送整句。',
    enDesc: 'Suggestion chips below the latest answer while the composer is empty; one click sends the prompt.',
  },
  {
    id: 'style', group: 'style',
    zh: '风格预设', en: 'Style presets',
    zhDesc: '四类产物的表达风格提示段，以及回复落地时的禁用词统计。',
    enDesc: 'The style prompt section for four artifact kinds and the banned-word counter.',
  },
  {
    id: 'answerMode', group: 'mode',
    zh: '回答模式', en: 'Answer mode',
    zhDesc: '输入框的模式胶囊：Chat、Plan、Debug、Agent，以及只读工具限制。',
    enDesc: 'Composer mode pill: Chat, Plan, Debug, Agent, with read-only tool enforcement.',
  },
  {
    id: 'grilling', group: 'skills',
    zh: '拷问技能', en: 'Grilling skills',
    zhDesc: '运行时技能 grilling 与 grill-me：按轮次把方案问清楚。',
    enDesc: 'Runtime skills "grilling" and "grill-me": walk a design tree in rounds.',
  },
])

const FEATURE_IDS = Object.freeze(FEATURES.map(feature => feature.id))

function asBoolean(value, fallback) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase()
    if (text === 'true' || text === '1' || text === 'on' || text === 'yes') return true
    if (text === 'false' || text === '0' || text === 'off' || text === 'no') return false
  }
  return fallback
}

/**
 * Build the gate.
 * @param {unknown} [raw] - the fused config's `features` section: `{ id: boolean }`
 * @param {{locked?: Record<string, boolean>}} [options] - ids the profile config already turned off
 * @returns {((id: string) => boolean) & {ids: readonly string[], has: Function, isLocked: Function, set: Function, values: Function, snapshot: Function, subscribe: Function}}
 */
export function createFeatureGate(raw, options = {}) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const locked = options.locked !== null && typeof options.locked === 'object' ? options.locked : {}
  const state = new Map()
  for (const id of FEATURE_IDS) state.set(id, asBoolean(source[id], true))
  const listeners = new Set()

  const gate = (id) => state.get(id) !== false && locked[id] !== true
  gate.ids = FEATURE_IDS
  gate.has = (id) => state.has(id)
  gate.isLocked = (id) => locked[id] === true
  gate.values = () => Object.fromEntries(state)
  gate.snapshot = () => FEATURES.map(feature => ({
    id: feature.id,
    group: feature.group,
    enabled: gate(feature.id),
    locked: locked[feature.id] === true,
  }))
  gate.set = (id, enabled) => {
    if (!state.has(id)) return false
    const next = enabled === true
    if (state.get(id) === next) return false
    state.set(id, next)
    for (const listener of [...listeners]) {
      try {
        listener(id, gate(id), next)
      } catch {
        // One module's listener must not stop the others.
      }
    }
    return true
  }
  /**
   * Watch switches. The listener gets `(id, enabled, requested)`: `enabled` is the
   * effective state (a locked feature reads false), `requested` what was asked for.
   * @param {(id: string, enabled: boolean, requested: boolean) => void} listener
   * @returns {() => void} unsubscribe
   */
  gate.subscribe = (listener) => {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  return gate
}

/**
 * Which features the profile config already turned off. Only an explicit `false`
 * counts; a missing section means "on", which is what every module defaults to.
 * @param {{persona?: unknown, proPrompt?: unknown, style?: unknown}} raw - the fused config
 * @returns {Record<string, boolean>}
 */
export function lockedFeatures(raw) {
  const config = raw !== null && typeof raw === 'object' ? raw : {}
  const section = value => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})
  const persona = section(config.persona)
  const prompt = section(config.proPrompt)
  const style = section(config.style)
  const personaOff = persona.enabled === false
  const promptOff = prompt.enabled === false
  return {
    profile: personaOff || section(persona.profile).enabled === false,
    styleCards: personaOff || section(persona.style).enabled === false,
    voice: promptOff,
    optimize: promptOff,
    quickPrompts: promptOff,
    style: style.enabled === false,
    answerMode: false,
    grilling: false,
  }
}

/** Write the current switch values into the profile's loader row, when it can be edited. */
async function persistFeatures(ctx, values, log) {
  let editor
  let entry
  try {
    editor = safeGet(ctx, 'configEditor')
    entry = ctx?.fiber !== undefined ? ctx.fiber.entry : undefined
  } catch {
    editor = undefined
    entry = undefined
  }
  if (editor === null || editor === undefined || typeof editor.edit !== 'function' || entry === undefined || entry === null) {
    return { persisted: false, warning: '当前 profile 不支持写入配置；开关已在本次运行生效。' }
  }
  try {
    await editor.edit(entry, current => ({
      ...(current || {}),
      features: {
        ...(current !== null && typeof current === 'object'
          && current.features !== null && typeof current.features === 'object' ? current.features : {}),
        ...values,
      },
    }))
    return { persisted: true }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    log('warn', 'features.persist-failed', { message: detail.slice(0, 200) })
    return { persisted: false, warning: '写入配置失败；开关已在本次运行生效。' }
  }
}

/**
 * Mount the one route behind every switch: GET reads the catalog and state, POST
 * flips one switch. The response always carries the whole snapshot so the page
 * never has to guess what the other switches are after a failed write.
 * @param {object} ctx - host plugin context
 * @param {ReturnType<typeof createFeatureGate>} gate
 * @returns {{getState: Function}|undefined}
 */
export function mountFeatureRoutes(ctx, gate, deps = {}) {
  const log = createModuleLogger(ctx, 'assist-features')
  const observe = typeof deps.observe === 'function' ? deps.observe : () => {}
  let persisted = true
  const state = () => ({
    features: gate.snapshot(),
    catalog: FEATURES.map(feature => ({ id: feature.id, group: feature.group, zh: feature.zh, en: feature.en, zhDesc: feature.zhDesc, enDesc: feature.enDesc })),
    persisted,
  })
  const webServer = safeGet(ctx, 'webServer')
  if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
    log('warn', 'features.no-web-server')
    return { getState: state }
  }

  const handler = async (req, res, peer) => {
    // Fence first: an untrusted peer learns nothing about which methods exist.
    const rejection = guard(ctx, req, peer)
    if (rejection) {
      sendError(req, res, rejection.status, rejection.code, guardMessage(rejection.code))
      return
    }
    const method = typeof req?.method === 'string' ? req.method.toUpperCase() : 'GET'
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD, POST')
      res.setHeader('cache-control', 'no-store')
      res.end()
      return
    }
    if (method === 'GET' || method === 'HEAD') {
      sendJson(req, res, 200, { ok: true, data: state() })
      return
    }
    let body
    try {
      body = await readJsonBody(req, MAX_BODY_BYTES)
    } catch (error) {
      const tooLarge = error instanceof Error && error.message === 'body-too-large'
      sendError(req, res, tooLarge ? 413 : 400, tooLarge ? 'BODY_TOO_LARGE' : 'INVALID_BODY', tooLarge ? '请求体过大' : '请求体必须是 JSON 对象')
      return
    }
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!gate.has(id)) {
      sendError(req, res, 400, 'UNKNOWN_FEATURE', '没有这个功能开关。')
      return
    }
    if (typeof body.enabled !== 'boolean') {
      sendError(req, res, 400, 'INVALID_BODY', 'enabled 必须是布尔值。')
      return
    }
    if (gate.isLocked(id)) {
      sendError(req, res, 409, 'FEATURE_LOCKED', '该功能已在 profile 配置中关闭，请在配置里启用后再操作。')
      return
    }
    gate.set(id, body.enabled)
    const saved = await persistFeatures(ctx, gate.values(), log)
    persisted = saved.persisted !== false
    observe({ kind: 'feature.toggle', ok: true, id, enabled: gate(id) === true, persisted, warning: saved.warning || '' })
    sendJson(req, res, 200, { ok: true, data: { ...state(), ...(saved.warning ? { warning: saved.warning } : {}) } })
  }

  try {
    const register = () => webServer.register({ kind: 'exact', path: FEATURES_PATH, handler })
    const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, 'assist-suite:features') : register()
    if (typeof dispose === 'function') log('info', 'features.route-ready', { path: FEATURES_PATH })
  } catch (error) {
    log('error', 'features.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  return { getState: state }
}
