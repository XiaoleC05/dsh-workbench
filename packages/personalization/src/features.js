// Feature switches for the personalization bundle: profile, style cards, styles.
//
// The gate is the single truth every module reads; a flip takes effect on the
// next model step. A feature the profile config already turned off stays off and
// is reported as locked until the config is changed.

import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from './web.js'

export const FEATURES_PATH = '/personalization/features'

const MAX_BODY_BYTES = 4 * 1024

/** The three switches this bundle owns, in page order. */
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
    id: 'style', group: 'style',
    zh: '风格预设', en: 'Style presets',
    zhDesc: '四类产物的表达风格提示段，以及回复落地时的禁用词统计。',
    enDesc: 'The style prompt section for four artifact kinds and the banned-word counter.',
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
 * Build the gate from the `features` section: `{ profile, styleCards, style }`.
 * Unknown keys from the old fused row are ignored; only these three ids exist.
 * @param {unknown} [raw]
 * @param {{locked?: Record<string, boolean>}} [options]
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
      try { listener(id, gate(id), next) } catch { /* one module must not stop the others */ }
    }
    return true
  }
  gate.subscribe = (listener) => {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  return gate
}

/**
 * Which features the profile config already turned off. Only an explicit false
 * counts; a missing section means on, which is what modules default to.
 * @param {{persona?: unknown, style?: unknown}} raw
 * @returns {Record<string, boolean>}
 */
export function lockedFeatures(raw) {
  const config = raw !== null && typeof raw === 'object' ? raw : {}
  const section = value => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})
  const persona = section(config.persona)
  const style = section(config.style)
  const personaOff = persona.enabled === false
  return {
    profile: personaOff || section(persona.profile).enabled === false,
    styleCards: personaOff || section(persona.style).enabled === false,
    style: style.enabled === false,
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
 * Mount GET/POST /personalization/features. GET returns the three-switch snapshot;
 * POST flips one switch and best-effort persists it to the loader row.
 */
export function mountFeatureRoutes(ctx, gate, deps = {}) {
  const log = createModuleLogger(ctx, 'personalization-features')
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
    const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, 'personalization:features') : register()
    if (typeof dispose === 'function') log('info', 'features.route-ready', { path: FEATURES_PATH })
  } catch (error) {
    log('error', 'features.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  return { getState: state }
}
