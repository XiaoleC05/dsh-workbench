/**
 * dsh-input-studio — 快捷提问插件宿主入口（行 id: input-studio，包名暂留）。
 *
 * 只保留快捷提问：读取旧 proPrompt.quickPrompts 段并提供只读目录路由。
 * 旧 proPrompt 的 optimize/voice 字段与 features.optimize/voice 被忽略，不写入 profile。
 */
import z from '@deepseek-ai/schemastery'
import { createFeatureGate, lockedFeatures, mountFeatureRoutes } from './src/features.js'
import { createModuleLogger } from './src/kit.js'
import { registerQuickPromptRoute, resolveQuickPrompts } from './src/quick-prompts.js'

export const VERSION = '0.2.1'
export const name = 'input-studio'

/** The route surface needs the web server; llm/agents/sessions are no longer read. */
export const inject = ['webServer']

/** Old config sections stay accepted for compatibility; only quickPrompts and enabled are read. */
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
  const warnings = []
  const quickPrompts = resolveQuickPrompts(promptConfig.quickPrompts, warnings)
  for (const warning of warnings) log('warn', 'input-studio.config-warning', { warning })

  // proPrompt.enabled=false keeps the old kill switch: no quick-prompt route,
  // while the feature route still reports quickPrompts as locked off.
  if (promptConfig.enabled === false) {
    log('info', 'input-studio.quick-prompts-disabled')
  } else {
    registerQuickPromptRoute(ctx, { quickPrompts, version: VERSION, log })
  }
  mountFeatureRoutes(ctx, gate)

  registerWorkbenchSummary(ctx, () => {
    const quickPromptsOn = gate('quickPrompts')
    return {
      id: 'input-studio',
      title: '快捷提问',
      version: VERSION,
      headline: '快捷提问' + (quickPromptsOn ? '开' : '关') + ' · ' + quickPrompts.length + ' 条',
      quickPrompts: quickPromptsOn,
      quickPromptCount: quickPrompts.length,
      features: { quickPrompts: quickPromptsOn },
      text: '每条已完成回答下方显示 ' + quickPrompts.length + ' 条快捷提问',
    }
  }, log)

  // The plugin effect owns teardown; never return an object from apply (Cordis
  // treats an apply return value as an effect disposer).
  return undefined
}
