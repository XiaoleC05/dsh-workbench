import { MODES, isMode, modePrompt, toolDenial } from './policy.js'
import { createModeStore, ModeStateError } from './store.js'
import { installModeRegistry } from './registry.js'
import { safeGet, createModuleLogger } from '../kit.js'
import { guard, guardMessage, readJsonBody, sendError, sendJson } from '../web.js'

export const MODE_PATH = '/assist-suite/answer-mode'
/** Cordis service name exposing the read-only effective answer mode to Host consumers. */
export const ANSWER_MODE_SERVICE = 'answerMode'
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const restricted = mode => mode === 'chat' || mode === 'plan'
/** How long a read waits for the Agent of a Session the page just opened. */
const AGENT_WAIT_MS = 800
const AGENT_POLL_MS = 50

/**
 * The page asks for a Session's mode as soon as the Session appears, which can
 * be before that Session's Agent exists. Answering 404 at that moment shows the
 * chip as 模式异常 until the next poll, so a miss waits briefly for the Agent.
 * @param {{ resolveAgent: (id: string) => unknown }} controller mode controller
 * @param {string} id session id
 * @param {number} budget how long to wait, in milliseconds
 * @returns the Agent, or undefined when it never appeared
 */
async function waitForAgent(controller, id, budget = AGENT_WAIT_MS) {
  const deadline = Date.now() + budget
  for (;;) {
    const agent = controller.resolveAgent(id)
    if (agent !== undefined && agent !== null) return agent
    if (Date.now() >= deadline) return null
    await new Promise(resolve => setTimeout(resolve, AGENT_POLL_MS))
  }
}

export function createModeController(ctx, { store = createModeStore(), gate = () => true, observe = () => {} } = {}) {
  const log = createModuleLogger(ctx, 'assist-mode')
  const report = typeof observe === 'function' ? observe : () => {}
  // The panel switch: with it off every session behaves as `agent` and the
  // composer button is hidden, so no stored read-only mode stays enforced.
  const featureOn = () => gate('answerMode') !== false
  const agents = new Map()
  const routers = new Map()
  const activeCalls = new Map()
  const transitions = new Set()
  let guardReady = false
  let promptReady = false
  let disposed = false

  function remember(agent) {
    if (typeof agent?.session?.id === 'string') agents.set(agent.session.id, agent)
  }

  function resolveAgent(id) {
    return safeGet(ctx, 'agents')?.get?.(id) ?? agents.get(id)
  }

  function ownMode(id, visiting = new Set(), viaParentEdge = false) {
    if (visiting.has(id)) throw new ModeStateError('MODE_STATE_UNAVAILABLE', '回答模式的会话继承关系无效。')
    visiting.add(id)
    const stored = store.read(id)
    if (stored !== null) return stored
    const session = resolveAgent(id)?.session ?? safeGet(ctx, 'sessions')?.get?.(id)
    const parentId = session?.header?.parentSession
    // A delegated child may never relax a restricted parent's mode.
    if (typeof parentId === 'string' && parentId !== id) return ownMode(parentId, visiting, true)
    // A known child edge whose parent record is gone must fail closed, not fall
    // back to full access: a cold-resumed descendant cannot prove its lineage.
    if (viaParentEdge && (session === undefined || session === null)) {
      throw new ModeStateError('MODE_STATE_UNAVAILABLE', '回答模式的会话继承关系无效。')
    }
    return 'agent'
  }

  function effectiveMode(agent) {
    if (!featureOn()) return 'agent'
    remember(agent)
    const id = agent?.session?.id
    if (typeof id !== 'string') return 'agent'
    const own = ownMode(id)
    const visited = new Set([id])
    let parentId = agent.session.header?.parentSession
    while (typeof parentId === 'string' && parentId !== '') {
      if (visited.has(parentId)) throw new ModeStateError('MODE_STATE_UNAVAILABLE', '回答模式的会话继承关系无效。')
      visited.add(parentId)
      const parentMode = ownMode(parentId, undefined, true)
      if (restricted(parentMode)) return parentMode
      const parent = resolveAgent(parentId)?.session ?? safeGet(ctx, 'sessions')?.get?.(parentId)
      parentId = parent?.header?.parentSession
    }
    return own
  }

  function ensureRegistry(agent) {
    remember(agent)
    if (routers.has(agent)) return
    const router = installModeRegistry(agent, () => {
      if (disposed) return 'agent'
      const mode = effectiveMode(agent)
      return restricted(mode) && (!guardReady || !promptReady) ? null : mode
    })
    routers.set(agent, router)
  }

  function descendants(agent) {
    const live = new Map(agents)
    for (const candidate of safeGet(ctx, 'agents')?.list?.() ?? []) live.set(candidate.session.id, candidate)
    return [...live.values()].filter(candidate => {
      const seen = new Set([candidate.session.id])
      let parentId = candidate.session.header?.parentSession
      while (typeof parentId === 'string' && !seen.has(parentId)) {
        if (parentId === agent.session.id) return true
        seen.add(parentId)
        parentId = live.get(parentId)?.session.header?.parentSession
      }
      return false
    })
  }

  function busy(agent) {
    if (agent.status !== 'idle' || transitions.has(agent.session.id)) return true
    if ((activeCalls.get(agent.session.id) ?? 0) > 0) return true
    const boundary = safeGet(ctx, 'agents')?.turnBoundaryOf?.(agent.session)
    return boundary !== undefined && boundary.openTurnStartSeq !== null
  }

  const treeBusy = agent => busy(agent) || descendants(agent).some(busy)

  function view(agent) {
    if (!featureOn()) {
      return { mode: 'agent', modes: MODES, canSwitch: false, reason: '回答模式已在对话助手中关闭。' }
    }
    let mode
    let reason
    try {
      mode = effectiveMode(agent)
      if (restricted(mode)) ensureRegistry(agent)
    } catch (error) { reason = error.message; mode = null }
    const parentId = agent.session.header?.parentSession
    let inherited = false
    if (typeof parentId === 'string') {
      try {
        const parent = resolveAgent(parentId)
        inherited = restricted(parent ? effectiveMode(parent) : ownMode(parentId, undefined, true))
      } catch { inherited = true }
    }
    if (!guardReady || !promptReady) reason = '当前宿主缺少模式提示或工具拦截接口，无法安全切换回答模式。'
    else if (inherited) reason = '此会话继承父会话的只读模式，请在父会话切换。'
    else if (treeBusy(agent)) reason = '请等待本轮及子任务完成或停止回答后再切换模式。'
    return { mode, modes: MODES, canSwitch: guardReady && promptReady && !inherited && !treeBusy(agent), ...(reason ? { reason } : {}) }
  }

  async function select(agent, mode) {
    if (!isMode(mode)) throw new ModeStateError('INVALID_MODE', '请选择有效的回答模式。')
    if (!featureOn()) throw new ModeStateError('MODE_UNAVAILABLE', '回答模式已在对话助手中关闭。')
    if (!guardReady || !promptReady) throw new ModeStateError('MODE_UNAVAILABLE', '当前宿主不支持安全切换回答模式。')
    if (treeBusy(agent)) throw new ModeStateError('SESSION_BUSY', '请等待本轮及子任务完成或停止回答后再切换模式。')
    remember(agent)
    const parentId = agent.session.header?.parentSession
    const parent = typeof parentId === 'string' ? resolveAgent(parentId) : null
    if (typeof parentId === 'string' && restricted(parent ? effectiveMode(parent) : ownMode(parentId, undefined, true))) {
      throw new ModeStateError('PARENT_MODE_RESTRICTED', '子会话继承父会话的只读模式，请先在父会话切换模式。')
    }
    const id = agent.session.id
    const affected = restricted(mode) ? [agent, ...descendants(agent)] : [agent]
    for (const candidate of affected) transitions.add(candidate.session.id)
    try {
      if (restricted(mode)) {
        for (const candidate of affected) {
          ensureRegistry(candidate)
          // Retained programs may own timers even after their tool call finished.
          const runtime = safeGet(candidate.ctx, 'ptcRuntime') ?? safeGet(ctx, 'ptcRuntime')
          if (runtime?.retainsState === true) {
            if (typeof runtime.release !== 'function') throw new ModeStateError('MODE_UNAVAILABLE', '无法关闭现有代码运行环境，请重启应用后再切换。')
            await runtime.release(candidate)
          }
        }
      }
      if (affected.some(candidate => candidate.status !== 'idle' || (activeCalls.get(candidate.session.id) ?? 0) > 0)) {
        throw new ModeStateError('SESSION_BUSY', '会话已开始运行，请停止回答后再切换模式。')
      }
      // A failed commit leaves both the old policy and the visible choice intact.
      store.write(id, mode)
    } finally { for (const candidate of affected) transitions.delete(candidate.session.id) }
    report({ kind: 'mode.select', ok: true, mode })
    return view(agent)
  }

  const tools = safeGet(ctx, 'tools')
  if (typeof tools?.guard === 'function') {
    ctx.effect(() => tools.guard(exec => {
      if (!exec.agent) return undefined
      if (transitions.has(exec.agent.session.id)) return '回答模式正在切换，暂时禁止工具操作。'
      try {
        return toolDenial(effectiveMode(exec.agent), exec)
      } catch {
        return '回答模式状态不可用，工具操作已暂停。请在回答模式按钮中重新选择。'
      }
    }), 'assist-mode: tool guard')
    guardReady = true
  }

  const systemPrompt = safeGet(ctx, 'systemPrompt')
  if (typeof systemPrompt?.section === 'function') {
    ctx.effect(() => systemPrompt.section({
      name: 'assist-suite:answer-mode', order: 950, interpolate: false,
      text: context => {
        if (!context?.agent) return ''
        if (transitions.has(context.agent.session.id)) throw new Error('回答模式正在切换，请稍后重试。')
        try {
          const mode = effectiveMode(context.agent)
          if (restricted(mode) && !guardReady) throw new ModeStateError('MODE_UNAVAILABLE', '当前宿主缺少工具拦截接口，已暂停受限模式。')
          return modePrompt(mode)
        } catch (error) {
          if (error.code === 'MODE_UNAVAILABLE') throw error
          return modePrompt(null)
        }
      },
    }), 'assist-mode: session instructions')
    promptReady = true
  }

  if (typeof ctx.on === 'function') {
    ctx.effect(() => ctx.on('agent/created', ({ agent }) => {
      remember(agent)
      try { if (restricted(effectiveMode(agent))) ensureRegistry(agent) } catch (error) {
        log('warn', 'mode.restore-unavailable', { code: error.code ?? 'MODE_UNAVAILABLE' })
      }
    }), 'assist-mode: restore')
    ctx.effect(() => ctx.on('tools/execute', async (exec, next) => {
      const id = exec.agent?.session?.id
      if (typeof id !== 'string') return next()
      let denial
      try {
        const mode = effectiveMode(exec.agent)
        denial = restricted(mode) && (!guardReady || !promptReady)
          ? '当前宿主缺少安全模式接口，已暂停受限模式的工具操作。'
          : transitions.has(id) ? '回答模式正在切换，暂时禁止工具操作。' : toolDenial(mode, exec)
      } catch { denial = '回答模式状态不可用，工具操作已暂停。' }
      if (denial) return { isError: true, error: { message: denial }, content: [{ type: 'text', text: denial }] }
      activeCalls.set(id, (activeCalls.get(id) ?? 0) + 1)
      try { return await next() } finally {
        const count = (activeCalls.get(id) ?? 1) - 1
        if (count === 0) activeCalls.delete(id)
        else activeCalls.set(id, count)
      }
    }), 'assist-mode: in-flight tools')
    ctx.effect(() => ctx.on('agent/disposed', ({ agent }) => {
      if (agents.get(agent.session.id) === agent) agents.delete(agent.session.id)
      routers.delete(agent)
    }), 'assist-mode: agent cleanup')
  }

  for (const agent of safeGet(ctx, 'agents')?.list?.() ?? []) {
    remember(agent)
    try { if (restricted(effectiveMode(agent))) ensureRegistry(agent) } catch (error) {
      log('warn', 'mode.restore-unavailable', { code: error.code ?? 'MODE_UNAVAILABLE' })
    }
  }

  ctx.effect(() => () => {
    disposed = true
    agents.clear()
    // Agent-owned routers keep forwarding their original entries until the Agent ends.
    routers.clear()
  }, 'assist-mode: lifetime')

  return { resolveAgent, view, select, effectiveMode }
}

export function apply(ctx, options) {
  const controller = createModeController(ctx, options)
  // 可选 Host 服务：无消费者时不影响既有流程。
  if (typeof ctx.provide === 'function') {
    try {
      const service = Object.freeze({
        effectiveMode(agent) { return controller.effectiveMode(agent) },
      })
      const register = () => ctx.provide(ANSWER_MODE_SERVICE, service)
      if (typeof ctx.effect === 'function') ctx.effect(register, 'assist-mode: host service')
      else register()
    } catch {
      // 名称冲突时保留路由、guard 与提示词。
    }
  }
  const webServer = safeGet(ctx, 'webServer')
  if (typeof webServer?.register !== 'function') return controller

  ctx.effect(() => webServer.register({ kind: 'exact', path: MODE_PATH, handler: async (req, res, peer) => {
    const rejection = guard(ctx, req, peer)
    if (rejection) return sendError(req, res, rejection.status, rejection.code, guardMessage(rejection.code))
    const method = (req.method ?? 'GET').toUpperCase()
    if (!['GET', 'HEAD', 'POST'].includes(method)) {
      res.setHeader('allow', 'GET, HEAD, POST')
      return sendError(req, res, 405, 'METHOD_NOT_ALLOWED', '不支持的请求方法。')
    }
    let body
    try {
      if (method === 'POST') {
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type'] ?? '')) {
          return sendError(req, res, 415, 'JSON_REQUIRED', '请使用 JSON 请求。')
        }
        body = await readJsonBody(req, 4096)
      }
    } catch (error) {
      const tooLarge = error.message === 'body-too-large'
      return sendError(req, res, tooLarge ? 413 : 400, 'INVALID_BODY', '模式请求无效或过大。')
    }
    const url = new URL(req.url ?? MODE_PATH, 'http://localhost')
    const id = method === 'POST' ? body.sessionId : url.searchParams.get('sessionId')
    if (typeof id !== 'string' || !SESSION_ID.test(id) || id === 'new' || id === 'undefined') {
      return sendError(req, res, 400, 'INVALID_SESSION', '当前会话尚未就绪。')
    }
    const agent = controller.resolveAgent(id) ?? await waitForAgent(controller, id)
    if (!agent) return sendError(req, res, 404, 'SESSION_NOT_FOUND', '当前会话尚未就绪，请稍后重试。')
    try {
      const data = method === 'POST' ? await controller.select(agent, body.mode) : controller.view(agent)
      sendJson(req, res, 200, { ok: true, data })
    } catch (error) {
      const status = error.code === 'INVALID_MODE' ? 400 : error.code === 'SESSION_BUSY' || error.code === 'PARENT_MODE_RESTRICTED' ? 409 : 503
      sendError(req, res, status, error.code ?? 'MODE_UNAVAILABLE', error instanceof ModeStateError ? error.message : '当前宿主无法提供安全的回答模式，请刷新后重试。')
    }
  } }), 'assist-mode: route')
  return controller
}
