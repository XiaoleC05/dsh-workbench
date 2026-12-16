// 与 assist-suite 相同的两个运行时技能；提示词内容逐字保留。
// grilling 是方法，grill-me 是入口。结构参照 mattpocock/skills（MIT）。

/** @type {string} */
export const GRILLING_SKILL = "# 拷问（grilling）\n\n用途：用户要压测一个方案、决定或想法，或说“grill 我”“拷问我”时使用。\n目标：用访谈把一棵设计树走完，直到双方对同一份方案达成一致。\n\n## 设计树与轮次\n\n- 把方案拆成一棵设计树：每个决定下面挂着依赖它的决定。\n- “前沿”指前置条件已经确定、现在就能问的决定。\n- 每一轮把整个前沿一次问完，然后等回答；依赖未决问题的，留到下一轮。\n\n## 一轮怎么问\n\n每个问题都要有：标题、正文（可以列多个选项）、你的推荐答案。\n用 ask_user_question 一次提交整轮（questions 数组），每题 2–4 个选项，推荐项在标签后写“（推荐）”。\n把问题写成“回答 yes 就等于接受推荐答案”。\n\n没有工具可用时，纯文本按这个格式：\n\n❓ Q1 - 标题：问题正文\n➡️ 建议：xxx\n\n## 事实与决定\n\n- 事实由你去找：读文件、跑命令；跨多个文件时派 subagent（独立上下文）。不要问用户能自己查到的事。\n- 决定属于用户：每个决定都摆到用户面前，等回答。\n\n## 结束\n\n前沿为空，表示每个分支都问过、没有默默假设。用户确认达成一致之前，不要动手实现。\n"

/** @type {string} */
export const GRILL_ME_SKILL = "# grill-me\n\n用户级入口。收到后加载并遵循 grilling 技能：按轮次推进设计树，不要一次性抛出所有问题，也不要在确认前动手实现。\n"

/** 技能注册定义：原提示词、描述和使用时机。 */
export const SKILL_DEFINITIONS = Object.freeze([
  Object.freeze({
    name: 'grilling',
    description: '设计树访谈：按轮次推进，每轮把当前前沿一次问完，每个问题带推荐答案；事实自己查，决定交用户。',
    whenToUse: '要压测一个方案或决定、需要把隐含前提逐条问清时使用。',
    source: 'runtime',
    invocation: Object.freeze({ modelInvocable: true, userInvocable: true }),
    content: GRILLING_SKILL,
  }),
  Object.freeze({
    name: 'grill-me',
    description: '用户入口：转到 grilling，按轮次拷问方案直到达成一致。',
    whenToUse: '用户说“拷问我 / grill me / 压测这个方案”时使用。',
    source: 'runtime',
    invocation: Object.freeze({ modelInvocable: false, userInvocable: true }),
    content: GRILL_ME_SKILL,
  }),
])

/**
 * Register runtime skills behind one switch. The host skills.register returns
 * the disposer that unregisters the skill, so a flip removes or restores the
 * catalog entries without reloading the plugin.
 * @param {object} ctx - Cordis scope that owns the skills service
 * @param {object} skills - host skills service
 * @param {Function} gate - feature gate
 * @param {string} featureId - switch that owns these skills
 * @param {readonly object[]} definitions - skill registrations
 */
export function mountToggleableSkills(ctx, skills, gate, featureId, definitions) {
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
    if (enabled) { unregister(); disposers = register() } else unregister()
  })
  ctx.effect(() => () => { off(); unregister() }, 'session-control: skills ' + featureId)
}
