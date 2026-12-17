// Quick prompts: the only remaining input-studio capability.
// Reads the legacy proPrompt.quickPrompts section and serves it to the browser.

import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, sendError, sendJson } from './web.js'

export const QUICK_PROMPTS_PATH = '/input-studio/quick-prompts'

const MAX_QUICK_PROMPTS = 6
const MAX_QUICK_LABEL = 12
const MAX_QUICK_TEXT = 300

export const DEFAULT_QUICK_PROMPTS = Object.freeze([
  { label: '没看懂，重讲', text: '没有看懂你的回答，用大白话直观的语言再讲一遍。' },
  { label: '给个例子', text: '给一个具体例子，说明它怎么用。' },
  { label: '最小步骤', text: '只给最小可执行步骤，按顺序列出，不要解释。' },
  { label: '先说结论', text: '先给结论，再给理由，控制在五行以内。' },
  { label: '拷问我', text: '用 grill-me 拷问这个方案：按设计树分轮推进，每轮把现在能定的问题一次问完，每题给具体选项和推荐答案；事实自己查，决定交给我，最后给决策清单。' },
])

/**
 * Resolve proPrompt.quickPrompts. Invalid or empty lists fall back to the defaults;
 * the old optimize/voice fields in the same section are ignored and never copied.
 * @param {unknown} value raw quickPrompts value
 * @param {string[]} [warnings] collected non-secret warnings
 * @returns {readonly {label: string, text: string}[]}
 */
export function resolveQuickPrompts(value, warnings = []) {
  if (!Array.isArray(value)) return DEFAULT_QUICK_PROMPTS
  const prompts = []
  for (const entry of value) {
    if (prompts.length >= MAX_QUICK_PROMPTS) break
    const raw = typeof entry === 'string' ? { text: entry } : entry
    if (raw === null || typeof raw !== 'object') continue
    const text = typeof raw.text === 'string' ? raw.text.trim().slice(0, MAX_QUICK_TEXT) : ''
    if (text === '') continue
    const label = typeof raw.label === 'string' && raw.label.trim() !== ''
      ? raw.label.trim().slice(0, MAX_QUICK_LABEL)
      : text.slice(0, MAX_QUICK_LABEL)
    prompts.push({ label, text })
  }
  if (prompts.length === 0) {
    warnings.push('quickPrompts 为空，已回退默认预设')
    return DEFAULT_QUICK_PROMPTS
  }
  return Object.freeze(prompts)
}

/**
 * Register GET /input-studio/quick-prompts on the optional web server.
 * @param {object} ctx host plugin context
 * @param {{quickPrompts?: readonly object[], version?: string, log?: Function}} [options]
 * @returns {{getState: Function, dispose: Function}}
 */
export function registerQuickPromptRoute(ctx, options = {}) {
  const log = typeof options.log === 'function' ? options.log : createModuleLogger(ctx, 'input-studio-quick-prompts')
  const quickPrompts = Array.isArray(options.quickPrompts) ? options.quickPrompts : DEFAULT_QUICK_PROMPTS
  const version = typeof options.version === 'string' ? options.version : ''
  const state = () => ({ quickPrompts, version })
  const webServer = safeGet(ctx, 'webServer')
  if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
    log('warn', 'quick-prompts.no-web-server')
    return { getState: state, dispose: () => {} }
  }
  const handler = async (req, res, peer) => {
    const rejection = guard(ctx, req, peer)
    if (rejection) {
      sendError(req, res, rejection.status, rejection.code, guardMessage(rejection.code))
      return
    }
    const method = typeof req?.method === 'string' ? req.method.toUpperCase() : 'GET'
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, HEAD')
      res.setHeader('cache-control', 'no-store')
      res.end()
      return
    }
    sendJson(req, res, 200, { ok: true, data: state() })
  }
  let dispose = () => {}
  try {
    const register = () => webServer.register({ kind: 'exact', path: QUICK_PROMPTS_PATH, handler })
    const registered = typeof ctx.effect === 'function' ? ctx.effect(register, 'input-studio:quick-prompts') : register()
    if (typeof registered === 'function') dispose = registered
    if (registered !== undefined) log('info', 'quick-prompts.route-ready', { path: QUICK_PROMPTS_PATH, count: quickPrompts.length })
  } catch (error) {
    log('error', 'quick-prompts.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  return { getState: state, dispose }
}
