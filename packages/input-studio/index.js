/**
 * dsh-input-studio — 输入增强独立插件的宿主入口（行 id: input-studio）。
 *
 * 包装 pro-prompt：本地离线语音识别、转写润色、提示词优化与快捷提问。
 * 保留原 /pro-prompt/* 路由、proPrompt 配置段与 storages/assist-suite/local-asr
 * 模型缓存；独立拥有 /input-studio/features 三个开关，并补上识别进程的卸载清理。
 */
import z from '@deepseek-ai/schemastery'
import * as proPrompt from './src/pro-prompt/index.js'
import { createFeatureGate, lockedFeatures, mountFeatureRoutes } from './src/features.js'
import { createModuleLogger } from './src/kit.js'
import { createCallCounters } from './src/summary.js'

export const VERSION = '0.1.0'
export const name = 'input-studio'

/** The route surface needs the web server; llm/agents/sessions are read optionally. */
export const inject = ['webServer']

/** proPrompt keeps the old section shape; features only recognises its three ids. */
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
  // Cached voice readiness for the synchronous Workbench summary getter.
  const live = { voice: { ready: false, state: 'unknown', model: '' }, statusAt: 0, statusPending: null }

  let handle
  const mount = () => proPrompt.apply(ctx, promptConfig, { gate, observe })
  if (typeof ctx.effect === 'function') {
    // pro-prompt.apply never wires its own dispose (it stops the ASR worker);
    // own it here so plugin unload and reload release the child process.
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
  // report the three switches as locked-off instead of silently missing.
  mountFeatureRoutes(ctx, gate, { observe })

  const refreshVoice = () => {
    const asr = handle?.asr
    if (!asr || typeof asr.status !== 'function') return
    if (live.statusPending !== null) return
    const now = Date.now()
    if (now - live.statusAt < 2000) return
    live.statusAt = now
    live.statusPending = Promise.resolve()
      .then(() => asr.status())
      .then((status) => {
        live.voice = {
          ready: status?.ready === true,
          state: typeof status?.state === 'string' ? status.state : 'unknown',
          model: typeof status?.model === 'string' ? status.model : '',
        }
      })
      .catch(() => {})
      .finally(() => { live.statusPending = null })
  }
  refreshVoice()

  const getSummary = () => {
    refreshVoice()
    const voice = gate('voice')
    const optimize = gate('optimize')
    const quickPrompts = gate('quickPrompts')
    const calls = counters.snapshot()
    const defaultMode = typeof handle?.config?.defaultMode === 'string' ? handle.config.defaultMode : ''
    const quickPromptCount = Array.isArray(handle?.config?.quickPrompts) ? handle.config.quickPrompts.length : 0
    return {
      id: 'input-studio',
      title: '输入增强',
      version: VERSION,
      headline: '语音' + (live.voice.ready ? '已就绪' : '未就绪')
        + ' · 语音' + (voice ? '开' : '关')
        + ' · 优化' + (optimize ? '开' : '关')
        + ' · 快捷提问' + (quickPrompts ? '开' : '关'),
      voiceReady: live.voice.ready === true,
      optimize,
      quickPrompts,
      voice,
      defaultMode,
      optimizeCalls: calls.optimize,
      voiceCalls: calls.voice,
      lastCallAt: calls.lastAt === null ? '' : new Date(calls.lastAt).toISOString(),
      voiceState: live.voice.state,
      quickPromptCount,
      features: { voice, optimize, quickPrompts },
      recentCalls: {
        optimize: calls.optimize,
        voice: calls.voice,
        modelPrepare: calls.modelPrepare,
        total: calls.total,
        lastKind: calls.lastKind,
        lastAt: calls.lastAt,
      },
      text: '语音' + (live.voice.ready ? '已就绪' : '未就绪')
        + ' · 优化调用 ' + calls.optimize + ' 次'
        + ' · 语音调用 ' + calls.voice + ' 次'
        + ' · 默认模式 ' + (defaultMode || '未设置'),
    }
  }
  registerWorkbenchSummary(ctx, getSummary, log)

  // The plugin effect owns teardown; never return an object from apply (Cordis
  // treats an apply return value as an effect disposer).
  return undefined
}
