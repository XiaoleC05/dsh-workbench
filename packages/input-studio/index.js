/**
 * dsh-input-studio — 输入增强独立插件的宿主入口（行 id: input-studio）。
 *
 * 包装 pro-prompt：提示词优化与快捷提问。离线语音已下线，但保留其源码、
 * proPrompt 配置段与 storages/assist-suite/local-asr 模型缓存。
 * 独立拥有 /input-studio/features 两个开关，并负责 pro-prompt 的卸载清理。
 */
import z from '@deepseek-ai/schemastery'
import * as proPrompt from './src/pro-prompt/index.js'
import { createFeatureGate, lockedFeatures, mountFeatureRoutes } from './src/features.js'
import { createModuleLogger } from './src/kit.js'
import { createCallCounters } from './src/summary.js'

export const VERSION = '0.2.0'
export const name = 'input-studio'

/** The route surface needs the web server; llm/agents/sessions are read optionally. */
export const inject = ['webServer']

/** proPrompt keeps the old section shape; features only recognises its two active ids. */
export const Config = z.object({
  proPrompt: z.any(),
  features: z.any(),
})

function section(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function errorMessage(error) {
  return error instanceof Error ? error.message.slice(0, 200) : 'unknown'
}

/** Workbench owns dshWorkbenchSummaries; this plugin only registers a getter. */
function registerWorkbenchSummary(ctx, getSummary, log) {
  if (typeof ctx.inject !== 'function') return
  const attach = (scope) => {
    try {
      const service = scope?.dshWorkbenchSummaries
      if (service === null || service === undefined || typeof service.register !== 'function') return () => {}
      const off = service.register('input-studio', () => ({ ...getSummary() }))
      return () => { try { if (typeof off === 'function') off() } catch { /* already removed */ } }
    } catch (error) {
      log('warn', 'workbench-summary.register-failed', { message: errorMessage(error) })
      return () => {}
    }
  }
  try {
    ctx.inject(['dshWorkbenchSummaries'], attach)
  } catch (error) {
    log('warn', 'workbench-summary.inject-failed', { message: errorMessage(error) })
  }
}

/**
 * Assemble the input-studio host plugin.
 * @param ctx Cordis host context
 * @param [rawConfig] loader row config `{ proPrompt, features }`
 */
export function apply(ctx, rawConfig) {
  if (ctx === null || typeof ctx !== 'object') return undefined
  const raw = section(rawConfig)
  const promptConfig = section(raw.proPrompt)
  const gate = createFeatureGate(raw.features, { locked: lockedFeatures({ proPrompt: promptConfig }) })
  const log = createModuleLogger(ctx, 'input-studio')
  const counters = createCallCounters()
  const observe = (event) => { counters.record(event) }
  let handle
  const mount = () => proPrompt.apply(ctx, promptConfig, { gate, observe })
  if (typeof ctx.effect === 'function') {
    // pro-prompt.apply never wires its own dispose; own it here so a future
    // service teardown stays tied to the plugin effect.
    ctx.effect(() => {
      handle = mount()
      return () => {
        const current = handle
        handle = undefined
        try { current?.dispose?.() } catch { /* teardown must not throw */ }
      }
    }, 'input-studio:pro-prompt')
  } else {
    handle = mount()
  }

  // The feature route stays even when proPrompt.enabled=false so the page can
  // report both switches as locked-off instead of silently missing.
  mountFeatureRoutes(ctx, gate, { observe })

  const getSummary = () => {
    const optimize = gate('optimize')
    const quickPrompts = gate('quickPrompts')
    const calls = counters.snapshot()
    const defaultMode = typeof handle?.config?.defaultMode === 'string' ? handle.config.defaultMode : ''
    const quickPromptCount = Array.isArray(handle?.config?.quickPrompts) ? handle.config.quickPrompts.length : 0
    return {
      id: 'input-studio',
      title: '输入增强',
      version: VERSION,
      headline: '优化' + (optimize ? '开' : '关')
        + ' · 快捷提问' + (quickPrompts ? '开' : '关'),
      optimize,
      quickPrompts,
      defaultMode,
      optimizeCalls: calls.optimize,
      lastCallAt: calls.lastAt === null ? '' : new Date(calls.lastAt).toISOString(),
      quickPromptCount,
      features: { optimize, quickPrompts },
      recentCalls: {
        optimize: calls.optimize,
        total: calls.total,
        lastKind: calls.lastKind,
        lastAt: calls.lastAt,
      },
      text: '优化调用 ' + calls.optimize + ' 次'
        + ' · 默认模式 ' + (defaultMode || '未设置'),
    }
  }
  registerWorkbenchSummary(ctx, getSummary, log)

  // The plugin effect owns teardown; never return an object from apply (Cordis
  // treats an apply return value as an effect disposer).
  return undefined
}
