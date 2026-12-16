/**
 * 宪章的结构守卫。
 *
 * 宪章是模式的核心资产，却一直只靠人工检查：少一节、丢一条关卡、报告模板缺字段，
 * 都不会有任何测试报警。这里把「必须存在的段落与规则」固定下来。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')

/**
 * 取出 preset-rd 的 persona prefix 文本。
 * @returns {string} 宪章正文
 */
function charter() {
  const match = /prefix:\s*\|-\r?\n([\s\S]*?)\r?\n\s+suffix:/u.exec(patch)
  assert.ok(match, 'cordis.patch.yml 里找不到 persona prefix')
  return match[1]
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s{16}/u, ''))
    .join('\n')
}

const text = charter()

test('八节标题齐全', () => {
  for (const heading of [
    '# 1 优先级',
    '# 2 分级',
    '# 3 流水线与关卡',
    '# 4 领域技能',
    '# 5 Token 与工具纪律',
    '# 6 交付报告',
    '# 7 已装能力',
    '# 8 安全红线',
  ]) {
    assert.ok(text.includes(heading), `宪章缺少 ${heading}`)
  }
  assert.ok(text.includes('# 5 Token 与工具纪律'), '纪律一节不能改名丢内容')
})

test('流水线八步与两道关卡都在', () => {
  for (let step = 1; step <= 8; step += 1) assert.ok(text.includes(`S${step} `), `缺少 S${step}`)
  assert.match(text, /S5 验证【关卡】/u)
  assert.match(text, /S6 独立验收【关卡】/u)
  assert.match(text, /VERDICT/u, 'S6 要求先给 VERDICT')
})

test('报告模板含验收、审计与风险三行', () => {
  const report = text.slice(text.indexOf('# 6 交付报告'))
  for (const item of ['**结论**', '**改动**', '**验收**', '**审计**', '**风险与未完成**']) {
    assert.ok(report.includes(item), `报告模板缺少 ${item}`)
  }
  assert.match(report, /仓库自带格式化\/lint\/类型检查/u, '审计行要写明检查来源')
  assert.match(report, /未运行：原因/u, '审计没跑时要写原因')
})

test('GitHub 流程写清了步骤与停下时机', () => {
  assert.equal(text.includes('memory_save'), false, '长期记忆已下线')
  assert.equal(text.includes('memory_search'), false, '长期记忆已下线')
  for (const step of ['G0', 'G1', 'G3', 'G4', 'G5', 'G7'])
    assert.ok(text.includes(step), `缺少 ${step}`)
  assert.match(text, /precheck 返回 ok:false 就停下报告/u)
})

test('占位符只允许 model，且不出现花括号残留', () => {
  const placeholders = [...text.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((match) => match[1])
  assert.deepEqual(placeholders, ['model'])
})

test('体积只记录、不设硬上限', () => {
  // 上限已按用户要求取消：宪章会随能力增长。这里只保证它是"一段能读完的规则"，
  // 而不是把整本手册塞进每轮上下文——超过 12000 字符时失败，提醒拆分。
  assert.ok(text.length > 2000, `宪章只有 ${text.length} 字符，疑似内容丢失`)
  assert.ok(text.length <= 12000, `宪章 ${text.length} 字符，已超过 12000：把细节下沉到技能`)
  console.log(`宪章当前 ${text.length} 字符`)
})

/**
 * 取出 suffix 正文（交付前自检清单）。
 * @returns {string} suffix 文本
 */
function suffix() {
  const match = /suffix:\s*\|-\r?\n([\s\S]*?)(?=\n {0,12}(?:#|- id:)|$)/u.exec(patch)
  assert.ok(match, 'cordis.patch.yml 里找不到 persona suffix')
  return match[1]
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s{12,16}/u, ''))
    .join('\n')
}

test('交付前自检含 GitHub CI 一条', () => {
  const text = suffix()
  assert.match(text, /GitHub CI/u, 'suffix 要提到 GitHub CI')
  assert.match(text, /最新一次 run 已绿/u, '要写清判定标准')
  assert.match(text, /无 CI/u, '没有 CI 的项目要写明怎么处理')
  assert.match(text, /后台任务已收尾/u, '原有条目不能丢')
})

test('suffix 不计入宪章正文预算', () => {
  // 上限已取消（见「体积只记录、不设硬上限」）：这里只确认 prefix 与 suffix 都还在，
  // 且 suffix 没有被误算进正文。
  assert.ok(text.length > 2000, `正文只有 ${text.length} 字符`)
  assert.ok(suffix().length > 0)
  assert.equal(
    text.includes('结束任务前在内部逐项核对'),
    false,
    'suffix 的独有内容不该出现在 prefix 里',
  )
})
