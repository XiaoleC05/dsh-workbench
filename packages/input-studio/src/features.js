// Feature switches for the input-studio bundle: voice, optimize, quick prompts.
//
// The gate is the single truth every module reads. The three ids match the old
// assistant bundle's input group; unknown keys from an old fused `features` row
// are ignored. A feature the profile config already turned off (proPrompt.enabled
// === false) stays off and is reported as locked until the config is changed.

import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from './web.js'

export const FEATURES_PATH = '/input-studio/features'

const MAX_BODY_BYTES = 4 * 1024

/** The three switches this bundle owns, in page order. */
export const FEATURES = Object.freeze([
  {
    id: 'voice', group: 'input',
    zh: '语音输入', en: 'Voice input',
    zhDesc: '输入框右侧麦克风按钮：本地离线转写并插入文本，可用当前会话模型润色。',
    enDesc: 'Composer microphone: offline local transcription, optionally polished by the active session model.',
  },
  {
    id: 'optimize', group: 'input',
    zh: '提示词优化', en: 'Prompt optimization',
    zhDesc: '输入框右侧 ✦ 按钮：用当前对话的模型直接优化并替换当前输入。',
    enDesc: 'Composer ✦ button: rewrite or structure the draft with the current conversation model.',
  },
  {
    id: 'quickPrompts', group: 'input',
    zh: '快捷提问', en: 'Quick prompts',
    zhDesc: '最新回答下方的快捷提问胶囊：输入框为空时点击直接发送整句，已有草稿时插入光标处。',
    enDesc: 'Suggestion chips below the latest answer: send the prompt when the composer is empty, or insert it at the cursor when a draft exists.',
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
 * Build the gate from the `features` section: `{ voice, optimize, quickPrompts }`.
 * @param {unknown} [raw] - the row's `features` section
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
   * Watch switches. The listener gets `(id, enabled, requested)`.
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
 * Which features the profile config already turned off. `proPrompt.enabled === false`
 * locks all three, matching the old assistant behaviour.
 * @param {{proPrompt?: unknown, enabled?: unknown}} [raw] - the row's config, or the proPrompt section itself
 * @returns {Record<string, boolean>}
 */
export function lockedFeatures(raw) {
  const config = raw !== null && typeof raw === 'object' ? raw : {}
  const prompt = config.proPrompt !== null && typeof config.proPrompt === 'object' && !Array.isArray(config.proPrompt) ? config.proPrompt : {}
  const off = prompt.enabled === false || config.enabled === false
  return { voice: off, optimize: off, quickPrompts: off }
}

/** Write the current switch values into this row's config, when it can be edited. */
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
  const log = createModuleLogger(ctx, 'input-studio-features')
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
    const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, 'input-studio:features') : register()
    if (typeof dispose === 'function') log('info', 'features.route-ready', { path: FEATURES_PATH })
  } catch (error) {
    log('error', 'features.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  return { getState: state }
}
