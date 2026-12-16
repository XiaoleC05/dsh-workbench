// Persona module: user profile facts and writing-rule cards, injected as prompt context.

import { createModuleLogger, safeGet } from '../kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from '../web.js'
import { resolveConfig, publicConfig } from './lib/config.js'
import { JournalStore } from './lib/store.js'
import { createRedactor } from './lib/redact.js'
import { ProfileService } from './lib/profile.js'
import { StyleService } from './lib/style.js'
import { PersonaFacade } from './lib/facade.js'

export const name = 'assist-persona'
export const VERSION = '0.6.0'
export const PERSONA_PATH = '/assist-suite/persona'
export const PROFILE_CONTEXT_NAME = 'assist:persona-profile'
export const PROFILE_CONTEXT_ORDER = 1400
export const STYLE_CONTEXT_NAME = 'assist:persona-style-cards'
export const STYLE_CONTEXT_ORDER = 1420

const MAX_BODY_BYTES = 64 * 1024

function statusFor(error) {
  const code = error && typeof error === 'object' ? error.code : undefined
  if (code === 'BAD_ARGUMENT' || code === 'CONFLUENCE_BAD_ARGUMENT') return 400
  if (code === 'NOT_FOUND') return 404
  if (code === 'STORE_UNAVAILABLE') return 503
  return 500
}

function registerPersonaRoute(ctx, facade, log) {
  const webServer = safeGet(ctx, 'webServer')
  if (!webServer || typeof webServer.register !== 'function') return () => {}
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
      try {
        sendJson(req, res, 200, { ok: true, data: await facade.list() })
      } catch (error) {
        sendJson(req, res, statusFor(error), { ok: false, error: { code: error?.code || 'PERSONA_UNAVAILABLE', message: error instanceof Error ? error.message : String(error) } })
      }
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
    const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : ''
    try {
      let result
      if (action === 'batch-forget' && (body.target === 'profile' || body.target === 'style')) {
        result = body.target === 'profile'
          ? await facade.batchProfileForget(body.items)
          : await facade.batchStyle('remove', body.items)
      } else if (action === 'batch-remove' || action === 'batch-enable' || action === 'batch-disable') {
        result = await facade.batchStyle(action.slice('batch-'.length), body.items)
      } else if (['set', 'forget'].includes(action) && body.target !== 'style') {
        result = await facade.writeProfile(body)
      } else {
        result = await facade.writeStyle(body)
      }
      const data = await facade.list()
      sendJson(req, res, 200, { ok: true, data: { ...data, result } })
    } catch (error) {
      const status = statusFor(error)
      if (status >= 500) log('warn', 'persona.write-failed', { message: error instanceof Error ? error.message : String(error) })
      sendJson(req, res, status, { ok: false, error: { code: error?.code || 'PERSONA_WRITE_FAILED', message: error instanceof Error ? error.message : String(error) } })
    }
  }
  const register = () => webServer.register({ kind: 'exact', path: PERSONA_PATH, handler })
  const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, 'assist-suite:persona-route') : register()
  return typeof dispose === 'function' ? dispose : () => {}
}

/**
 * Mount persona services. Profile facts and rule cards stay editable in the panel;
 * no model-facing memory tools are registered.
 */
export function apply(ctx, rawConfig, deps = {}) {
  if (ctx === null || typeof ctx !== 'object') return undefined
  const { config } = resolveConfig(rawConfig)
  if (!config.enabled) return undefined
  const log = createModuleLogger(ctx, 'assist-persona')
  const logger = {
    debug: () => {},
    info: () => {},
    warn: record => log('warn', 'persona.store-warning', { detail: String(record?.event || record?.message || '') }),
    error: record => log('error', 'persona.store-error', { detail: String(record?.event || record?.message || '') }),
  }
  const store = new JournalStore({ config, logger })
  const redactor = createRedactor(config, { logger })
  const profile = new ProfileService({ store, config, redactor, logger })
  const style = new StyleService({ store, config, redactor, logger })
  const gate = typeof deps.gate === 'function' ? deps.gate : () => true
  const audit = typeof deps.audit === 'function' ? deps.audit : () => {}
  const facade = new PersonaFacade({
    store, profile, style, logger,
    onChanged: (action, target) => audit('persona.' + target + '.' + action, { target, action }),
  })
  const disposers = []
  const systemPrompt = safeGet(ctx, 'systemPrompt')
  if (systemPrompt && typeof systemPrompt.context === 'function') {
    const contributions = [{
      name: PROFILE_CONTEXT_NAME,
      order: PROFILE_CONTEXT_ORDER,
      text: () => {
        if (!gate('profile') || config.profile.enabled === false || config.profile.inject === false) return ''
        const rendered = facade.profileRender()
        return rendered === '' ? '' : rendered
      },
    }, {
      name: STYLE_CONTEXT_NAME,
      order: STYLE_CONTEXT_ORDER,
      text: () => {
        if (!gate('styleCards') || config.style.enabled === false || config.style.inject === false) return ''
        return facade.styleRender()
      },
    }]
    for (const contribution of contributions) {
      try {
        const off = systemPrompt.context({ ...contribution, required: false, interpolate: false })
        if (typeof off === 'function') disposers.push(off)
      } catch (error) {
        log('warn', 'persona.prompt-register-failed', { name: contribution.name, message: error instanceof Error ? error.message : String(error) })
      }
    }
  }
  try {
    disposers.push(registerPersonaRoute(ctx, facade, log))
  } catch (error) {
    log('warn', 'persona.route-register-failed', { message: error instanceof Error ? error.message : String(error) })
  }
  facade.ensureReady().then(() => {
    const data = profile.list({})
    log('info', 'persona.ready', { facts: data.count })
  }).catch((error) => {
    log('warn', 'persona.attach-failed', { message: error instanceof Error ? error.message : String(error) })
  })
  const offEffect = typeof ctx.effect === 'function'
    ? ctx.effect(() => () => {
      for (const off of disposers.splice(0)) {
        try { off() } catch { /* already disposed */ }
      }
      try { profile.detach() } catch { /* already detached */ }
      try { style.detach() } catch { /* already detached */ }
      Promise.resolve(store.close?.()).catch(() => {})
    }, 'assist-suite: persona')
    : () => {}
  return {
    version: VERSION,
    config: publicConfig(config),
    services: { store, profile, style, facade },
    dispose() { try { offEffect() } catch { /* already disposed */ } },
  }
}
