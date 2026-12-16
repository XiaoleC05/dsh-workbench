// 会话控制的两个功能开关。默认开启；Config 的 features.answerMode / features.grilling
// 决定初始值，面板里的开关只在本次运行内翻转并尽量写回 loader 行。
import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from './web.js'

export const FEATURES_PATH = '/session-control/features'

const MAX_BODY_BYTES = 4 * 1024

/** 两个开关，顺序即页面顺序。文案沿用 assist-suite 的同一组描述。 */
export const FEATURES = Object.freeze([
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
 * Build the gate. Unknown ids are ignored so the old assist features section
 * (which carries more keys) stays accepted as-is.
 * @param {unknown} [raw] - config.features: `{ answerMode?: boolean, grilling?: boolean }`
 * @returns {((id: string) => boolean) & Record<string, Function>}
 */
export function createFeatureGate(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const state = new Map()
  for (const id of FEATURE_IDS) state.set(id, asBoolean(source[id], true))
  const listeners = new Set()

  const gate = (id) => state.get(id) !== false
  gate.ids = FEATURE_IDS
  gate.has = (id) => state.has(id)
  // 旧客户端的开关模型里有 locked；这里没有 profile 级锁，只保留同形 API。
  gate.isLocked = () => false
  gate.values = () => Object.fromEntries(state)
  gate.snapshot = () => FEATURES.map(feature => ({
    id: feature.id,
    group: feature.group,
    enabled: gate(feature.id),
    locked: false,
  }))
  gate.set = (id, enabled) => {
    if (!state.has(id)) return false
    const next = enabled === true
    if (state.get(id) === next) return false
    state.set(id, next)
    for (const listener of [...listeners]) {
      try { listener(id, gate(id), next) } catch { /* one listener must not stop the rest */ }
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

/** Write the current switch values into the profile loader row, when it can be edited. */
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
 * Mount the switch route. GET returns the catalog and state, POST flips one
 * switch; every response carries the whole snapshot.
 * @param {object} ctx - host plugin context
 * @param {ReturnType<typeof createFeatureGate>} gate
 * @returns {{getState: Function}|undefined}
 */
export function mountFeatureRoutes(ctx, gate, deps = {}) {
  const log = createModuleLogger(ctx, 'session-control-features')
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
    gate.set(id, body.enabled)
    const saved = await persistFeatures(ctx, gate.values(), log)
    persisted = saved.persisted !== false
    observe({ kind: 'feature.toggle', ok: true, id, enabled: gate(id) === true, persisted })
    sendJson(req, res, 200, { ok: true, data: { ...state(), ...(saved.warning ? { warning: saved.warning } : {}) } })
  }

  try {
    const register = () => webServer.register({ kind: 'exact', path: FEATURES_PATH, handler })
    const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, 'session-control:features') : register()
    if (typeof dispose === 'function') log('info', 'features.route-ready', { path: FEATURES_PATH })
  } catch (error) {
    log('error', 'features.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  return { getState: state }
}
