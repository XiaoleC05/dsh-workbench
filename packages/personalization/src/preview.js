// Effective rule preview: combine the live persona, rule-card and style state
// without writing anything. The rendered blocks come from the same services
// that feed the system prompt, so the preview cannot drift from what is sent.

import { createModuleLogger, safeGet } from './kit.js'
import { guard, guardMessage, sendError, sendJson } from './web.js'
import { PROFILE_RENDER_ORDER, PROFILE_MAX_SECTION_FACTS } from './persona/lib/schema.js'
import { PROFILE_CONTEXT_NAME, PROFILE_CONTEXT_ORDER, STYLE_CONTEXT_NAME, STYLE_CONTEXT_ORDER } from './persona/index.js'
import { isCoreProfileFact } from './persona/lib/profile.js'
import { SECTION_NAME, SECTION_ORDER } from './style/text.js'

export const PREVIEW_PATH = '/personalization/preview'

const CHANNEL_ORDER = ['chat', 'engineering']
const NEGATION = /不要|不得|禁止|禁用|避免|不写|别用|别写|勿用/u

function parseAttr(text, name) {
  const match = new RegExp('\\b' + name + '="(\\d+)"').exec(String(text || ''))
  return match === null ? 0 : Number(match[1])
}

function factId(fact) { return String(fact.section) + '\u0000' + String(fact.key) }

/**
 * Build the preview payload from live handles.
 * @param {object} input
 * @param {Function} input.gate - feature gate
 * @param {{enabled: boolean, profile: object, style: object}} input.personaConfig - resolved persona config
 * @param {object} input.presetConfig - normalized style-preset config
 * @param {object|undefined} input.personaHandle - persona.apply result
 * @param {object} input.styleHandle - style.apply result
 */
export async function buildPreview(input) {
  const { gate, personaConfig, presetConfig, personaHandle, styleHandle } = input
  const services = personaHandle?.services
  const facade = services?.facade
  const profileService = services?.profile
  const list = facade && typeof facade.list === 'function'
    ? await facade.list()
    : { facts: [], styles: [], stats: { facts: 0, styles: 0, activeStyles: 0 } }
  const facts = Array.isArray(list.facts) ? list.facts : []
  const styles = Array.isArray(list.styles) ? list.styles : []
  const styleState = typeof styleHandle?.getState === 'function'
    ? styleHandle.getState()
    : { enabled: false, selections: {}, bannedWords: [], section: { text: '', name: SECTION_NAME, order: SECTION_ORDER, chars: 0 }, catalog: { groups: [], scenarios: [] }, check: { enabled: false, checked: 0, hits: 0, byWord: {}, commentHits: 0, recentComments: [], recent: [] } }
  const profileCfg = personaConfig?.profile ?? {}
  const cardsCfg = personaConfig?.style ?? {}
  const presetOn = presetConfig?.enabled !== false
  const gateOn = (id) => gate(id) !== false
  const locked = (id) => (typeof gate.isLocked === 'function' ? gate.isLocked(id) === true : false)

  const profileOn = personaConfig?.enabled !== false && profileCfg.enabled !== false
  const cardsOn = personaConfig?.enabled !== false && cardsCfg.enabled !== false
  const profileActive = gateOn('profile') && profileOn && profileCfg.inject !== false
  const cardsActive = gateOn('styleCards') && cardsOn && cardsCfg.inject !== false
  const styleActive = gateOn('style') && presetOn && styleState.enabled !== false

  const profilePlan = profileActive && profileService && typeof profileService.promptPlan === 'function'
    ? profileService.promptPlan()
    : null
  const profileText = profileActive
    ? (profilePlan !== null ? String(profilePlan.text || '') : (facade ? String(facade.profileRender() || '') : ''))
    : ''
  const cardsText = cardsActive && facade ? String(facade.styleRender() || '') : ''
  const styleText = styleActive ? String(styleState.section?.text || '') : ''

  const profileState = (() => {
    if (!gateOn('profile')) return locked('profile') ? 'locked' : 'off'
    if (!profileOn) return 'disabled'
    if (profileCfg.inject === false) return 'not-injected'
    return facts.length === 0 || profileText === '' ? 'empty' : 'active'
  })()
  const cardsState = (() => {
    if (!gateOn('styleCards')) return locked('styleCards') ? 'locked' : 'off'
    if (!cardsOn) return 'disabled'
    if (cardsCfg.inject === false) return 'not-injected'
    return styles.length === 0 || cardsText === '' ? 'empty' : 'active'
  })()
  const styleStateName = (() => {
    if (!gateOn('style')) return locked('style') ? 'locked' : 'off'
    if (!presetOn) return 'disabled'
    return styleText === '' ? 'empty' : 'active'
  })()

  // --- profile inclusion (same promptPlan source as render()) -----------
  const minConfidence = typeof profileCfg.minConfidence === 'number' ? profileCfg.minConfidence : 0.3
  const maxPerSection = PROFILE_MAX_SECTION_FACTS
  const includedFacts = new Set((profilePlan?.included ?? []).map(factId))
  const poolFacts = new Set((profilePlan?.pool ?? []).map(factId))
  const factsOut = facts.map(fact => {
    const id = factId(fact)
    const included = profileState === 'active' && includedFacts.has(id)
    let reason = ''
    if (!included) {
      if (profileState !== 'active' && profileState !== 'empty') reason = profileState
      else if (!isCoreProfileFact(fact)) reason = 'non-core'
      else if (poolFacts.has(id)) reason = 'budget'
      else if (typeof fact.confidence === 'number' && fact.confidence >= minConfidence) reason = 'section-limit'
      else reason = 'low-confidence'
    }
    return {
      section: fact.section, key: fact.key, value: fact.value, confidence: fact.confidence ?? null,
      source: fact.source || '', included, reason,
    }
  }).sort((a, b) => {
    if (a.included !== b.included) return a.included ? -1 : 1
    const sa = PROFILE_RENDER_ORDER.indexOf(a.section), sb = PROFILE_RENDER_ORDER.indexOf(b.section)
    if (sa !== sb) return sa - sb
    return (Number(b.confidence) || 0) - (Number(a.confidence) || 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  })

  // --- rule-card inclusion ---------------------------------------------
  const cardsSorted = [...styles].sort((a, b) => {
    const ca = CHANNEL_ORDER.indexOf(a.channel), cb = CHANNEL_ORDER.indexOf(b.channel)
    if (ca !== cb) return ca - cb
    return (Number(b.priority) || 0) - (Number(a.priority) || 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  })
  const includedCount = { chat: cardsText === '' ? 0 : parseAttr(cardsText, 'chat'), engineering: cardsText === '' ? 0 : parseAttr(cardsText, 'engineering') }
  const taken = { chat: 0, engineering: 0 }
  const rankSeen = { chat: 0, engineering: 0 }
  const cardsOut = cardsSorted.map(card => {
    const active = card.enabled !== false
    let included = false
    let reason = ''
    let rank = null
    if (!active) reason = 'card-disabled'
    else if (cardsState !== 'active' && cardsState !== 'empty') reason = cardsState
    else {
      rank = rankSeen[card.channel] ?? 0
      rankSeen[card.channel] = rank + 1
      if (cardsText !== '' && (taken[card.channel] ?? 0) < (includedCount[card.channel] ?? 0)) {
        included = true
        taken[card.channel] = (taken[card.channel] ?? 0) + 1
      } else reason = 'budget'
    }
    return {
      channel: card.channel, area: card.area, key: card.key, title: card.title, rule: card.rule,
      tags: Array.isArray(card.tags) ? [...card.tags] : [], priority: typeof card.priority === 'number' ? card.priority : 50,
      enabled: active, source: card.source || '', included, reason, rank,
    }
  }).sort((a, b) => {
    if (a.included !== b.included) return a.included ? -1 : 1
    const ca = CHANNEL_ORDER.indexOf(a.channel), cb = CHANNEL_ORDER.indexOf(b.channel)
    if (ca !== cb) return ca - cb
    return b.priority - a.priority || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  })

  // --- style preset selections ----------------------------------------
  const catalog = styleState.catalog ?? { groups: [], scenarios: [] }
  const styleName = new Map()
  const groupName = new Map()
  const styleRules = new Map()
  for (const group of catalog.groups ?? []) {
    for (const style of group.styles ?? []) {
      styleName.set(style.id, style.name)
      groupName.set(style.id, group.name)
      styleRules.set(style.id, Array.isArray(style.rules) ? [...style.rules] : [])
    }
  }
  const presetsOut = (catalog.scenarios ?? []).map(scenario => {
    const styleId = styleState.selections?.[scenario.id] ?? scenario.defaultStyle
    return {
      scenario: scenario.id, scenarioName: scenario.name, description: scenario.description || '', trigger: scenario.trigger || '',
      styleId, styleName: styleName.get(styleId) || styleId, groupName: groupName.get(styleId) || '',
      rules: styleRules.get(styleId) ?? [],
      isDefault: styleId === scenario.defaultStyle, enabled: styleStateName === 'active',
    }
  })

  // --- blocks and their prompt order -----------------------------------
  const sections = [
    { id: 'style', title: '风格预设', titleEn: 'Style presets', promptName: SECTION_NAME, order: SECTION_ORDER, feature: 'style', route: '/assist-suite/style', status: styleStateName, locked: locked('style'), text: styleText, dataCount: presetsOut.length },
    { id: 'profile', title: '用户画像', titleEn: 'User profile', promptName: PROFILE_CONTEXT_NAME, order: PROFILE_CONTEXT_ORDER, feature: 'profile', route: '/assist-suite/persona', status: profileState, locked: locked('profile'), text: profileText, dataCount: facts.length },
    { id: 'styleCards', title: '规则卡', titleEn: 'Writing-rule cards', promptName: STYLE_CONTEXT_NAME, order: STYLE_CONTEXT_ORDER, feature: 'styleCards', route: '/assist-suite/persona', status: cardsState, locked: locked('styleCards'), text: cardsText, dataCount: styles.length },
  ].sort((a, b) => a.order - b.order || (a.promptName < b.promptName ? -1 : a.promptName > b.promptName ? 1 : 0))

  // --- conflicts and hints --------------------------------------------
  const conflicts = []
  const add = (level, code, source, message, extra = {}) => conflicts.push({ level, code, source, message, ...extra })
  const sourceOffText = (status) => status === 'locked' ? '已在 profile 配置中关闭，当前不生效' : status === 'disabled' ? '配置已关闭，当前不生效' : status === 'not-injected' ? '配置为不注入，当前不生效' : '功能开关已关闭，当前不注入'
  const hasActiveCard = styles.some(card => card.enabled !== false)
  for (const [source, status, hasData, label] of [
    ['profile', profileState, facts.length > 0, '用户画像'],
    ['styleCards', cardsState, hasActiveCard, '规则卡'],
    ['style', styleStateName, true, '风格预设'],
  ]) {
    if (['off', 'locked', 'disabled', 'not-injected'].includes(status) && hasData) {
      add('warn', 'source-' + status, source, label + sourceOffText(status) + '。', { status })
    }
  }
  if (profileState === 'active' || (profileState === 'empty' && facts.length > 0)) {
    const low = factsOut.filter(fact => fact.reason === 'low-confidence').length
    if (low > 0) add('info', 'profile-low-confidence', 'profile', `${low} 条画像事实的置信度低于 ${minConfidence}，不会注入。`, { count: low, minConfidence })
    const limited = factsOut.filter(fact => fact.reason === 'section-limit').length
    if (limited > 0) add('info', 'profile-section-limit', 'profile', `${limited} 条画像事实超过单分区上限 ${maxPerSection} 条，按置信度与键名排序后截断。`, { count: limited, limit: maxPerSection })
    const budget = factsOut.filter(fact => fact.reason === 'budget').length
    if (budget > 0) add('info', 'profile-budget', 'profile', `${budget} 条画像事实超出注入字符预算 ${profileCfg.maxInjectChars ?? 1200}，从尾部截断。`, { count: budget, budget: profileCfg.maxInjectChars ?? 1200 })
    const nonCore = factsOut.filter(fact => fact.reason === 'non-core').length
    if (nonCore > 0) add('info', 'profile-non-core', 'profile', `${nonCore} 条画像资料（身份/组织等）不常驻注入，可在配置页按需查看；核心偏好与边界仍生效。`, { count: nonCore })
  }
  if (cardsState === 'active' || (cardsState === 'empty' && styles.length > 0)) {
    const disabled = cardsOut.filter(card => card.reason === 'card-disabled').length
    if (disabled > 0) add('info', 'cards-disabled', 'styleCards', `${disabled} 张规则卡已停用，不会注入。`, { count: disabled })
    const overBudget = cardsOut.filter(card => card.reason === 'budget').length
    if (overBudget > 0) add('info', 'cards-budget', 'styleCards', `${overBudget} 张生效规则卡超出通道字符预算（chat ${cardsCfg.maxInjectCharsChat ?? 600} / engineering ${cardsCfg.maxInjectCharsEngineering ?? 900}），按优先级从尾部截断。`, { count: overBudget, chat: cardsCfg.maxInjectCharsChat ?? 600, engineering: cardsCfg.maxInjectCharsEngineering ?? 900 })
  }
  // Priority ties only matter among active cards in a channel.
  const tieGroups = new Map()
  for (const card of cardsOut) {
    if (!card.enabled) continue
    const key = card.channel + '\u0000' + card.priority
    if (!tieGroups.has(key)) tieGroups.set(key, [])
    tieGroups.get(key).push(card)
  }
  for (const group of tieGroups.values()) {
    if (group.length > 1) {
      add('info', 'cards-priority-tie', 'styleCards', `通道 ${group[0].channel} 有 ${group.length} 张规则卡优先级同为 ${group[0].priority}，按 key 升序生效：${group.map(card => card.key).join('、')}。`, { channel: group[0].channel, priority: group[0].priority, keys: group.map(card => card.key) })
    }
  }
  // Identical included rules in one channel are redundant but harmless.
  const ruleGroups = new Map()
  for (const card of cardsOut) {
    if (!card.included) continue
    const normalized = String(card.rule || '').replace(/\s+/gu, ' ').trim()
    if (normalized === '') continue
    const key = card.channel + '\u0000' + normalized
    if (!ruleGroups.has(key)) ruleGroups.set(key, [])
    ruleGroups.get(key).push(card)
  }
  for (const group of ruleGroups.values()) {
    if (group.length > 1) add('info', 'cards-duplicate-rule', 'styleCards', `通道 ${group[0].channel} 的规则卡 ${group.map(card => card.key).join('、')} 规则文字相同，内容重复。`, { channel: group[0].channel, keys: group.map(card => card.key) })
  }
  // A rule card that asks for a banned word contradicts the style preset.
  if (styleStateName === 'active') {
    const banned = Array.isArray(styleState.bannedWords) ? styleState.bannedWords : []
    for (const card of cardsOut) {
      if (!card.included) continue
      const rule = String(card.rule || '')
      if (NEGATION.test(rule)) continue
      for (const word of banned) {
        if (word !== '' && rule.includes(word)) {
          add('warn', 'card-uses-banned-word', 'styleCards', `规则卡 ${card.channel}/${card.key} 使用了风格预设的禁用词「${word}」，两处规则相互矛盾。`, { word, channel: card.channel, key: card.key })
        }
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    features: gate.snapshot(),
    budgets: {
      minConfidence,
      profileMaxInjectChars: profileCfg.maxInjectChars ?? 1200,
      profileMaxFacts: profileCfg.maxFacts ?? 200,
      profilePerSection: maxPerSection,
      cardsMaxRules: cardsCfg.maxRules ?? 100,
      chatMaxInjectChars: cardsCfg.maxInjectCharsChat ?? 600,
      engineeringMaxInjectChars: cardsCfg.maxInjectCharsEngineering ?? 900,
    },
    sections,
    effective: {
      facts: factsOut,
      cards: cardsOut,
      presets: presetsOut,
      counts: {
        facts: facts.length,
        factsIncluded: factsOut.filter(fact => fact.included).length,
        cards: styles.length,
        cardsEnabled: styles.filter(card => card.enabled !== false).length,
        cardsIncluded: cardsOut.filter(card => card.included).length,
        presets: presetsOut.filter(preset => preset.enabled).length,
      },
    },
    conflicts,
  }
}

/** Mount GET /personalization/preview. Read-only: no files, no config writes. */
export function mountPreviewRoute(ctx, build) {
  const log = createModuleLogger(ctx, 'personalization-preview')
  const webServer = safeGet(ctx, 'webServer')
  if (webServer === null || webServer === undefined || typeof webServer.register !== 'function') {
    log('warn', 'preview.no-web-server')
    return () => {}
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
    try {
      sendJson(req, res, 200, { ok: true, data: await build() })
    } catch (error) {
      log('warn', 'preview.build-failed', { message: error instanceof Error ? error.message.slice(0, 200) : 'unknown' })
      sendError(req, res, 503, 'PREVIEW_UNAVAILABLE', '个性化预览暂不可用，请检查画像存储后重试。')
    }
  }
  const register = () => webServer.register({ kind: 'exact', path: PREVIEW_PATH, handler })
  if (typeof ctx.effect === 'function') {
    const dispose = ctx.effect(register, 'personalization:preview')
    return typeof dispose === 'function' ? dispose : () => {}
  }
  return register() || (() => {})
}
