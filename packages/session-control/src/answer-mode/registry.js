import { isReadOnlyTool } from './policy.js'
import { safeGet } from '../kit.js'

const CACHE_KEY = Symbol.for('dsh-assist-suite.answer-mode.registries.v1')
const installed = globalThis[CACHE_KEY] ??= new WeakMap()
const programEntries = new Set(['run_code', 'cua_run_code'])

function unavailable(message) {
  const error = new Error(message)
  error.code = 'MODE_UNAVAILABLE'
  return error
}

/** Keep a native read-only face without admitting an arbitrary PTC program. */
export function installModeRegistry(agent, getMode) {
  const existing = installed.get(agent)
  if (existing) {
    existing.setProvider(getMode)
    return existing.handle
  }

  const tools = safeGet(agent?.ctx, 'tools')
  const list = typeof tools?.getAll === 'function' ? () => tools.getAll(agent) : null
  if (!list) throw unavailable('当前宿主无法列出会话工具，不能启用只读模式。')

  let original
  try { original = [...list()] } catch {
    throw unavailable('当前会话的工具尚未就绪，请稍后重试。')
  }
  const ptc = original.some(tool => programEntries.has(tool.name))
  if (typeof tools.setRoot !== 'function') {
    if (ptc) throw unavailable('当前宿主只提供代码执行入口，缺少原生只读工具切换接口，无法安全启用只读模式。')
    return { native: true, dispose() {} }
  }

  let provider = getMode
  const sources = new Set()
  const direct = new Map()
  let inheritedAtInstall = null

  function mode() {
    try { return provider() } catch { return null }
  }

  function registrations(scope) {
    const result = new Map()
    for (const source of sources) {
      for (const definition of source.getAll(scope)) {
        const previous = result.get(definition.name)
        if (previous && previous !== definition) throw unavailable('会话工具存在重名冲突，无法安全使用回答模式。')
        result.set(definition.name, definition)
      }
    }
    for (const [name, definition] of direct) {
      if (result.has(name) && result.get(name) !== definition) throw unavailable('会话工具存在重名冲突，无法安全使用回答模式。')
      result.set(name, definition)
    }
    return result
  }

  function entries(scope) {
    const selected = mode()
    if (selected === null || !['chat', 'plan', 'agent', 'debug'].includes(selected)) return []
    const current = registrations(scope)
    if (!ptc) {
      // Entries owned directly by the former root have no live registration source.
      for (const definition of original) {
        if (!inheritedAtInstall?.has(definition.name) && !current.has(definition.name)) current.set(definition.name, definition)
      }
    }
    if (selected === 'chat' || selected === 'plan') {
      return [...current.values()].filter(definition => isReadOnlyTool(definition.name))
    }
    if (ptc) return original
    return [...current.values()]
  }

  const registry = {
    register(definition) {
      if (direct.has(definition.name)) throw unavailable('会话工具存在重名冲突。')
      direct.set(definition.name, definition)
      return () => { if (direct.get(definition.name) === definition) direct.delete(definition.name) }
    },
    include(source) {
      sources.add(source)
      inheritedAtInstall ??= new Set(source.getAll(agent).map(definition => definition.name))
      return () => sources.delete(source)
    },
    get(name, scope = agent) { return entries(scope).find(definition => definition.name === name) },
    getAll(scope = agent) { return entries(scope) },
  }

  try { tools.setRoot(registry) } catch {
    throw unavailable('当前会话已有独立工具入口，无法安全切换为原生只读工具。请使用支持模式切换的会话。')
  }

  const record = {
    setProvider(next) { provider = next },
    handle: {
      native: true,
      // Removing a scoped root leaves that scope unavailable in DSH. Keep the router until its Agent ends.
      dispose() { provider = () => 'agent' },
    },
  }
  installed.set(agent, record)
  return record.handle
}
