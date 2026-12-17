/**
 * 会话控制插件的宿主入口（包根 Loader 行）。
 *
 * 做四件事：
 *   - 挂上 assist-suite 的 answer-mode 路由、工具 guard、提示词与只读策略；
 *   - 向 Host 提供只读 effective answer mode 服务（answerMode），无消费者时不影响行为；
 *   - 提供两个功能开关的读取/写回路由（新路径 /session-control/features）；
 *   - 注册 grilling / grill-me 运行时技能，技能服务不存在时静默跳过。
 *
 * 主面板、输入框模式胶囊和协作方式都在 client.js 中。
 */
import z from '@deepseek-ai/schemastery'
import * as answerMode from './src/answer-mode/index.js'
import { createFeatureGate, mountFeatureRoutes } from './src/features.js'
import { SKILL_DEFINITIONS, mountToggleableSkills } from './src/skills.js'
import { safeGet } from './src/kit.js'

export const name = 'session-control'
export { ANSWER_MODE_SERVICE } from './src/answer-mode/index.js'

/** answer-mode 需要宿主的路由与提示词服务；工具服务按 fail-closed 在模块内探测。 */
export const inject = ['webServer', 'systemPrompt']

/**
 * Config 兼容旧的 features.answerMode / features.grilling；answerMode 段可选，
 * 当前不改变默认存储位置（<DSH_HOME>/storages/assist-suite/answer-modes）。
 */
export const Config = z.object({
  features: z.any(),
  answerMode: z.any(),
})

const section = value => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {})

/** 技能服务是可选的：等它出现再挂，卸载时由 scope 负责摘除。 */
function installSkills(ctx, gate) {
  const mount = (scope) => {
    const skills = safeGet(scope, 'skills')
    if (skills === null || skills === undefined || typeof skills.register !== 'function') return
    mountToggleableSkills(scope, skills, gate, 'grilling', SKILL_DEFINITIONS)
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['skills'], (scope) => { mount(scope) })
  } else {
    mount(ctx)
  }
}

/**
 * 组装插件。
 * @param ctx - Cordis 宿主上下文
 * @param config - { features?, answerMode? }
 */
export function apply(ctx, config) {
  // One gate for both switches: modules read it on each use, so a flip takes
  // effect on the next model step instead of the next restart.
  const gate = createFeatureGate(section(config?.features))
  answerMode.apply(ctx, { gate })
  mountFeatureRoutes(ctx, gate)
  installSkills(ctx, gate)
}
