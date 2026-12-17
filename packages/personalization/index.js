/**
 * dsh-personalization — 独立个性化插件。
 *
 * 承载用户画像、规则卡（共享旧 confluence 存储）与风格预设 / 表达质量统计，
 * 保留旧 /assist-suite/persona 与 /assist-suite/style 路由，不再写 assist-suite 的指标文件。
 */
import z from '@deepseek-ai/schemastery'
import * as persona from './src/persona/index.js'
import * as style from './src/style/index.js'
import { resolveConfig as resolvePersonaConfig } from './src/persona/lib/config.js'
import { normalizeStyleConfig } from './src/style/config.js'
import { createFeatureGate, lockedFeatures, mountFeatureRoutes } from './src/features.js'
import { buildPreview, mountPreviewRoute } from './src/preview.js'
import { createModuleLogger } from './src/kit.js'

export const VERSION = '0.2.0'
export const name = 'personalization'

/** 只需要 webServer 与 systemPrompt；其余服务按可选读取。 */
export const inject = ['webServer', 'systemPrompt']

/** persona/style 两段沿用旧配置结构；features 只认 profile / styleCards / style。 */
export const Config = z.object({
  persona: z.any(),
  style: z.any(),
  features: z.object({
    profile: z.boolean(),
    styleCards: z.boolean(),
    style: z.boolean(),
  }),
})

function section(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

/** Collect the compact Workbench summary from live state, never from disk. */
function buildSummary(gate, personaHandle, styleHandle) {
  let facts = 0
  let sections = 0
  let cards = 0
  let activeCards = 0
  try {
    const profile = personaHandle?.services?.profile
    if (profile && typeof profile.list === 'function') {
      const data = profile.list({})
      facts = Number(data?.count) || 0
      sections = Array.isArray(data?.sections) ? data.sections.length : 0
    }
    const styleCards = personaHandle?.services?.style
    if (styleCards && typeof styleCards.list === 'function') {
      const data = styleCards.list({})
      cards = Number(data?.count) || 0
      activeCards = Number(data?.counts?.active) || 0
    }
  } catch {
    // Store not ready yet: report zeros instead of throwing at the Workbench.
  }
  let styleState
  try { styleState = typeof styleHandle?.getState === 'function' ? styleHandle.getState() : undefined } catch { styleState = undefined }
  const check = styleState?.check ?? {}
  const styleSelections = { ...(styleState?.selections ?? {}) }
  const checked = Number(check.checked) || 0
  const hits = Number(check.hits) || 0
  const commentHits = Number(check.commentHits) || 0
  const features = Object.fromEntries(gate.snapshot().map(item => [item.id, item.enabled === true]))
  const styleSummary = Object.entries(styleSelections).map(([scenario, style]) => scenario + '=' + style).join(' · ')
  const text = '画像 ' + facts + ' 条事实 · 规则卡 ' + activeCards + '/' + cards + ' 启用 · 风格 ' + Object.keys(styleSelections).length + ' 项 · 表达质量命中 ' + hits + ' 次'
  return {
    id: 'personalization',
    title: '个性化',
    version: VERSION,
    facts,
    sections,
    cards,
    activeCards,
    styleSelections,
    styleSummary,
    qualityChecked: checked,
    qualityHits: hits,
    qualityCommentHits: commentHits,
    quality: { checked, hits, commentHits },
    features,
    text,
    // Workbench prefers a top-level headline when rendering summaries.
    headline: text,
  }
}

/** Workbench owns dshWorkbenchSummaries; this plugin only registers a getter. */
function registerWorkbenchSummary(ctx, getSummary, log) {
  if (typeof ctx.inject !== 'function') return
  const attach = (scope) => {
    try {
      const service = scope?.dshWorkbenchSummaries
      if (service === null || service === undefined || typeof service.register !== 'function') return () => {}
      const off = service.register('personalization', () => ({ ...getSummary() }))
      return () => { try { if (typeof off === 'function') off() } catch { /* already removed */ } }
    } catch (error) {
      log('warn', 'workbench-summary.register-failed', { message: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })
      return () => {}
    }
  }
  try {
    ctx.inject(['dshWorkbenchSummaries'], attach)
  } catch (error) {
    log('warn', 'workbench-summary.inject-failed', { message: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })
  }
}

export function apply(ctx, config) {
  if (ctx === null || typeof ctx !== 'object') return undefined
  const personaConfig = section(config?.persona)
  const styleConfig = section(config?.style)
  const gate = createFeatureGate(config?.features, {
    locked: lockedFeatures({ persona: personaConfig, style: styleConfig }),
  })
  const log = createModuleLogger(ctx, 'personalization')

  // No persistent metrics or audit: only the in-memory counters inside the style module.
  const observe = () => {}
  const personaHandle = persona.apply(ctx, personaConfig, {
    gate,
    audit: (action, detail) => log('info', 'persona.changed', { action: String(action || ''), target: detail?.target ?? '' }),
  })
  const styleHandle = style.apply(ctx, styleConfig, { gate, observe })
  mountFeatureRoutes(ctx, gate, { observe })

  const resolvedPersona = resolvePersonaConfig(personaConfig).config
  const presetConfig = normalizeStyleConfig(styleConfig).config
  const build = () => buildPreview({ gate, personaConfig: resolvedPersona, presetConfig, personaHandle, styleHandle })
  mountPreviewRoute(ctx, build)

  const getSummary = () => buildSummary(gate, personaHandle, styleHandle)
  registerWorkbenchSummary(ctx, getSummary, log)
  // 不返回对象：清理均在 ctx.effect 中
}
