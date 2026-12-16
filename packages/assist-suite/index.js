/**
 * 对话助手套件的融合插件（包根 Loader 行）。
 *
 * 一个插件主体承载：
 *   - persona：用户画像与规则卡（本地注入，无模型工具）
 *   - pro-prompt：本地离线语音识别与提示词优化
 *   - 风格预设：按场景注入表达风格，并在回复落地时统计禁用词
 *   - 回答模式：会话选择、工具权限与提示词
 *   - 拷问技能：grilling / grill-me
 */
import z from '@deepseek-ai/schemastery'
import * as persona from './src/persona/index.js'
import * as proPrompt from './src/pro-prompt/index.js'
import * as style from './src/style/index.js'
import * as answerMode from './src/answer-mode/index.js'
import { join } from 'node:path'
import { createFeatureGate, lockedFeatures, mountFeatureRoutes } from './src/features.js'
import { createMetrics, createAudit } from './src/observability.js'
import { mountControlRoute } from './src/control.js'
import { createModuleLogger, resolveDshHome } from './src/kit.js'

export const VERSION = '0.6.0'
export const name = 'assist-suite'

/** 成员可能用到的服务并集。 */
export const inject = ['webServer', 'systemPrompt', 'subprocess', 'workingDirectory', 'llm']

/** 融合配置：每个模块拿自己的 section；features 是页面开关的初始值。 */
export const Config = z.object({
  persona: z.any(),
  proPrompt: z.any(),
  style: z.any(),
  features: z.any(),
  observability: z.any(),
})

// `grilling` is the method; `grill-me` is the user-facing entry that delegates to
// it. Structure mirrors mattpocock/skills (MIT): a design tree walked in rounds,
// where each round asks the whole frontier at once and every question carries a
// recommendation. Adapted to DSH: `ask_user_question` submits a whole round, and
// facts are gathered with file reads or a subagent instead of asking the user.
const GRILLING_SKILL = `# 拷问（grilling）

用途：用户要压测一个方案、决定或想法，或说“grill 我”“拷问我”时使用。
目标：用访谈把一棵设计树走完，直到双方对同一份方案达成一致。

## 设计树与轮次

- 把方案拆成一棵设计树：每个决定下面挂着依赖它的决定。
- “前沿”指前置条件已经确定、现在就能问的决定。
- 每一轮把整个前沿一次问完，然后等回答；依赖未决问题的，留到下一轮。

## 一轮怎么问

每个问题都要有：标题、正文（可以列多个选项）、你的推荐答案。
用 ask_user_question 一次提交整轮（questions 数组），每题 2–4 个选项，推荐项在标签后写“（推荐）”。
把问题写成“回答 yes 就等于接受推荐答案”。

没有工具可用时，纯文本按这个格式：

❓ Q1 - 标题：问题正文
➡️ 建议：xxx

## 事实与决定

- 事实由你去找：读文件、跑命令；跨多个文件时派 subagent（独立上下文）。不要问用户能自己查到的事。
- 决定属于用户：每个决定都摆到用户面前，等回答。

## 结束

前沿为空，表示每个分支都问过、没有默默假设。用户确认达成一致之前，不要动手实现。
`

const GRILL_ME_SKILL = `# grill-me

用户级入口。收到后加载并遵循 grilling 技能：按轮次推进设计树，不要一次性抛出所有问题，也不要在确认前动手实现。
`

/**
 * Register runtime skills behind one switch. The host's `skills.register`
 * returns the disposer that unregisters the skill, so a switch can take the
 * skill out of the catalog and put it back without reloading the plugin.
 * @param {object} ctx
 * @param {object} skills - the host `skills` service
 * @param {Function} gate - feature gate
 * @param {string} featureId - the switch that owns these skills
 * @param {object[]} definitions - skill registrations
 */
function mountToggleableSkills(ctx, skills, gate, featureId, definitions) {
  let disposers = []
  const register = () => definitions.map(definition => skills.register(definition))
  const unregister = () => {
    for (const dispose of disposers.splice(0)) {
      try { dispose() } catch { /* already gone */ }
    }
  }
  if (gate(featureId)) disposers = register()
  const off = gate.subscribe((id, enabled) => {
    if (id !== featureId) return
    if (enabled) disposers = register()
    else unregister()
  })
  ctx.effect(() => () => { off(); unregister() }, 'assist-suite: skills ' + featureId)
}

/**
 * 组装融合插件。
 * @param ctx - Cordis 宿主上下文
 * @param config - 融合配置
 */
export function apply(ctx, config) {
  const section = value => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})
  const personaConfig = section(config?.persona)
  const promptConfig = section(config?.proPrompt)
  const styleConfig = section(config?.style)
  // One gate for every switch: modules ask it on each use, so a flip takes
  // effect on the next model step instead of the next restart.
  const gate = createFeatureGate(config?.features, {
    locked: lockedFeatures({ persona: personaConfig, proPrompt: promptConfig, style: styleConfig }),
  })

  const log = createModuleLogger(ctx, 'assist-suite')
  const opsConfig = section(config?.observability)
  const storageDirectory = typeof opsConfig.directory === 'string' && opsConfig.directory.trim() !== ''
    ? opsConfig.directory.trim()
    : join(resolveDshHome(process.env), 'storages', 'assist-suite')
  const onObservabilityError = (level, event, detail) => log(level, event, detail)
  const metrics = createMetrics({ directory: storageDirectory, logger: onObservabilityError })
  const audit = createAudit({ directory: storageDirectory, logger: onObservabilityError })
  // One fixed-label observer feeds local counters and the bounded audit list.
  // Events carry outcomes and durations only; never text, audio or profile values.
  const observe = (event) => {
    if (event === null || typeof event !== 'object') return
    try {
      switch (event.kind) {
        case 'optimize':
          metrics.record({ kind: 'optimize', ok: event.ok, ms: event.ms })
          audit.record(event.ok ? 'optimize.complete' : 'optimize.failed', { ok: event.ok, summary: event.ok ? '提示词优化完成' : '提示词优化失败', code: event.code || '' })
          break
        case 'voice.process':
          metrics.record({ kind: 'voice.process', ok: event.ok, ms: event.ms, asrMs: event.asrMs, polishUsed: event.polishUsed, polishSkipped: event.polishSkipped })
          audit.record(event.ok ? 'voice.complete' : 'voice.failed', {
            ok: event.ok,
            summary: event.ok ? '本地转写完成' + (event.polishUsed ? '，已使用宿主模型润色' : event.polishSkipped ? '，未润色' : '') : '语音处理失败',
            code: event.code || '',
          })
          break
        case 'model.download':
          metrics.record({ kind: 'model.download', ok: event.ok })
          audit.record(event.ok ? 'model.ready' : 'model.prepare-failed', { ok: event.ok, summary: event.ok ? '本地语音模型已下载并校验' : '本地语音模型准备失败', code: event.code || '' })
          break
        case 'style.inspected':
          metrics.record({ kind: 'style.inspected', hits: event.hits, words: event.words, commentHits: event.commentHits })
          break
        case 'style.selection':
          audit.record('style.selection', { ok: true, summary: `风格预设已保存（${Number(event.count) || 0} 项）${event.persisted ? '' : '，仅本次运行'}` })
          break
        case 'voice.settings':
          audit.record('voice.settings', { ok: true, summary: `语音设置已更新${event.persisted ? '' : '，仅本次运行'}` })
          break
        case 'mode.default':
          audit.record('mode.default', { ok: true, summary: `默认优化模式已设为 ${String(event.mode || '')}${event.persisted ? '' : '，仅本次运行'}` })
          break
        case 'mode.select':
          metrics.record({ kind: 'mode.select', ok: true })
          audit.record('mode.select', { ok: true, summary: `回答模式切换为 ${String(event.mode || '')}` })
          break
        case 'feature.toggle':
          metrics.record({ kind: 'feature.toggle', ok: true })
          audit.record('feature.toggle', { ok: true, summary: `${String(event.id || 'feature')} → ${event.enabled ? '开启' : '关闭'}${event.persisted ? '' : '，仅本次运行'}` })
          break
        default:
          break
      }
    } catch (error) {
      log('warn', 'observability.observe-failed', { message: error instanceof Error ? error.message.slice(0, 120) : 'unknown' })
    }
  }
  const personaHandle = persona.apply(ctx, personaConfig, {
    gate,
    audit: (action, detail) => audit.record(typeof action === 'string' ? action : 'persona.changed', {
      ok: true,
      summary: `${detail?.target === 'style' ? '规则卡' : '画像'} · ${String(action || '')}`,
    }),
  })
  const promptHandle = proPrompt.apply(ctx, promptConfig, { gate, observe })
  const styleHandle = style.apply(ctx, styleConfig, { gate, observe })
  const modeController = answerMode.apply(ctx, { gate, observe })
  mountFeatureRoutes(ctx, gate, { observe })
  mountControlRoute(ctx, { gate, metrics, audit, proPrompt: promptHandle, style: styleHandle, persona: personaHandle, answerMode: modeController })

  // Only the grilling pair is registered at runtime; output-quality was retired.
  let skills
  try {
    skills = ctx.get('skills')
  } catch {
    skills = undefined
  }
  if (skills !== null && skills !== undefined && typeof skills.register === 'function') {
    mountToggleableSkills(ctx, skills, gate, 'grilling', [{
      name: 'grilling',
      description: '设计树访谈：按轮次推进，每轮把当前前沿一次问完，每个问题带推荐答案；事实自己查，决定交用户。',
      whenToUse: '要压测一个方案或决定、需要把隐含前提逐条问清时使用。',
      source: 'runtime',
      invocation: { modelInvocable: true, userInvocable: true },
      content: GRILLING_SKILL,
    }, {
      name: 'grill-me',
      description: '用户入口：转到 grilling，按轮次拷问方案直到达成一致。',
      whenToUse: '用户说“拷问我 / grill me / 压测这个方案”时使用。',
      source: 'runtime',
      invocation: { modelInvocable: false, userInvocable: true },
      content: GRILL_ME_SKILL,
    }])
  }
}
