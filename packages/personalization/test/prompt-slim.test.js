// Issue #91: three-layer prompt reduction. L1 always-on core profile, L2 slim style
// section, L3 special rules only in catalog/UI/preview.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildCoreProfilePrompt, isCoreProfileFact } from '../src/persona/lib/profile.js'
import { buildStyleSection } from '../src/style/text.js'
import { normalizeStyleConfig } from '../src/style/config.js'

const CORE_FACTS = [
  { section: 'identity', key: 'education', value: '示例大学 软件工程', confidence: 0.9 },
  { section: 'personality', key: 'tone', value: '冷静', confidence: 0.9 },
  { section: 'communication', key: 'style', value: '结论先行、结构化分点、表格对比；要求标注来源与置信度', confidence: 0.9 },
  { section: 'communication', key: 'answer.language', value: '中文（默认用中文回答）', confidence: 0.9 },
  { section: 'habits', key: 'decision', value: '习惯先让 AI 做盘点/对比报告，再据报告拍板', confidence: 0.9 },
  { section: 'habits', key: 'organization', value: '本机按编号目录管理（代码集中在 <path>）', confidence: 0.9 },
  { section: 'boundaries', key: 'privacy', value: '隐私与证件信息不外传：不粘贴到联网工具、不上传、不发邮件、不写入工作区文件或插件上下文；只在本机按需读取，原文不进入对话', confidence: 0.9 },
  { section: 'boundaries', key: 'secrets', value: 'API Key、口令、SSH 私钥、银行卡号、身份证号永不写入插件/对话/文件，只在原文件按需读取', confidence: 0.9 },
  { section: 'boundaries', key: 'scope', value: '读取个人背景优先用 DSH confluence 插件；访问本机私有目录需本人授权', confidence: 0.9 },
  { section: 'taste', key: 'output', value: '喜欢文件定位、可直接执行的步骤清单，反感空话套话', confidence: 0.9 },
]

test('L1 core keeps language, preferences, decision and boundaries; other facts stay out of the prompt', () => {
  const plan = buildCoreProfilePrompt(CORE_FACTS, { minConfidence: 0.3, maxInjectChars: 1200 })
  assert.equal(plan.pool.length, 7)
  assert.equal(plan.included.length, 7)
  assert.equal(plan.text.split('\n').length, 7)
  assert.equal(plan.text.includes('示例大学'), false, 'identity facts stay in storage/list/preview')
  assert.equal(plan.text.includes('按编号目录管理'), false, 'organization is not always-on')
  assert.equal(plan.text.includes('冷静'), false, 'personality is not always-on')
  assert.match(plan.text, /^语言：中文$/mu)
  assert.match(plan.text, /^偏好：结论先行、结构化分点、表格对比；标注来源与置信度$/mu)
  assert.match(plan.text, /^输出：文件定位、可执行步骤清单；反感空话套话$/mu)
  assert.match(plan.text, /^决策：先盘点\/对比，再拍板$/mu)
  assert.match(plan.text, /隐私：不外传；不粘贴联网工具、不上传、不发邮件、不写入工作区\/插件上下文；仅本机按需读，原文不进入对话/u)
  assert.match(plan.text, /密钥：API Key、口令、SSH 私钥、银行卡号、身份证号不写入插件\/对话\/文件，仅按需读原文件/u)
  assert.match(plan.text, /范围：背景优先用 DSH confluence；访问私有目录需授权/u)
  assert.equal(isCoreProfileFact({ section: 'identity', key: 'education' }), false)
  assert.equal(isCoreProfileFact({ section: 'habits', key: 'organization' }), false)
  assert.equal(isCoreProfileFact({ section: 'habits', key: 'decision' }), true)
})

test('the shipped default prompt is 400 chars (style 194 + core 206), down from 956', () => {
  const style = buildStyleSection(normalizeStyleConfig({}).config)
  const plan = buildCoreProfilePrompt(CORE_FACTS, { minConfidence: 0.3, maxInjectChars: 1200 })
  assert.equal(style.chars, 194)
  assert.equal(plan.text.length, 206)
  assert.equal(style.chars + plan.text.length, 400)
  assert.equal(style.text.includes('DeepSeek'), false)
  assert.equal(style.text.includes('硬规则：'), false)
  assert.equal(plan.text.includes('<persona-profile'), false)
})

test('L1 budget drops from the canonical tail and returns the same included list render() uses', () => {
  const plan = buildCoreProfilePrompt(CORE_FACTS, { minConfidence: 0.3, maxInjectChars: 120 })
  assert.equal(plan.pool.length, 7)
  assert.ok(plan.included.length > 0 && plan.included.length < plan.pool.length)
  assert.ok(plan.text.length <= 120)
  assert.equal(plan.text.split('\n').length, plan.included.length)
  const keys = plan.included.map(fact => fact.section + '/' + fact.key)
  assert.equal(keys[0], 'communication/answer.language')
  assert.equal(plan.text.includes('密钥：'), false, 'tail facts are dropped deterministically')
})

test('style catalog exposes the per-style rules for on-demand UI/preview instead of the prompt', async () => {
  const { STYLES } = await import('../src/style/catalog.js')
  const style = buildStyleSection(normalizeStyleConfig({}).config)
  const catalogRules = STYLES.filter(item => ['im-peer', 'senior-engineer', 'manual', 'plain-product'].includes(item.id)).flatMap(item => item.rules)
  assert.ok(catalogRules.length >= 8)
  for (const rule of catalogRules) assert.equal(style.text.includes(rule), false, 'detailed rule must not be always-on: ' + rule)
  assert.ok(catalogRules.some(rule => rule.includes('25')))
  assert.ok(catalogRules.some(rule => rule.includes('标题')))
  assert.ok(catalogRules.some(rule => rule.includes('一句话定位')))
})
