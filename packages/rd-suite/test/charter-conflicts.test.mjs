/**
 * Issue #90/#130/#161 回归守卫：优先级、讨论/执行模式、DSH plan mode 独立性、宪章裁剪与下放到技能的指针。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
const match = /prefix:\s*\|-\r?\n([\s\S]*?)\r?\n\s+suffix:/u.exec(patch)
assert.ok(match, 'cordis.patch.yml 里找不到 persona prefix')
const prefix = match[1]
  .split(/\r?\n/u)
  .map((line) => line.replace(/^\s{16}/u, ''))
  .join('\n')
const lines = prefix.split('\n')
const lineOf = (needle) => {
  const found = lines.find((line) => line.includes(needle))
  assert.ok(found, `宪章缺少包含「${needle}」的行`)
  return found
}

function planPolicy() {
  const all = patch.split(/\r?\n/u)
  const start = all.findIndex((line) => /^\s+- id: plan-mode\s*$/u.test(line))
  assert.ok(start >= 0, '找不到 plan-mode 行')
  const section = all.findIndex((line, index) => index > start && /^\s+section: \|\s*$/u.test(line))
  assert.ok(section >= 0, '找不到 plan-mode section')
  const indent = (all[section + 1].match(/^\s*/u)?.[0] ?? '').length
  let end = section + 1
  while (end < all.length && (all[end].trim() === '' || (all[end].match(/^\s*/u)?.[0] ?? '').length >= indent)) end += 1
  return all.slice(section + 1, end).map((line) => line.slice(indent)).join('\n').trim()
}

test('优先级把宿主权限/只读限制放在 §8、用户与项目规则之前', () => {
  const priority = lineOf('宿主权限/只读限制 > §8 > 用户当前明确指令')
  assert.match(priority, /^宿主权限\/只读限制 > §8 > 用户当前明确指令 > 项目规则/u)
  assert.ok(priority.indexOf('宿主权限') < priority.indexOf('§8'))
  assert.ok(priority.indexOf('§8') < priority.indexOf('用户当前明确指令'))
  assert.ok(priority.indexOf('用户当前明确指令') < priority.indexOf('本宪章'))
})

test('S3 保留讨论模式只交计划并提示切执行，其余指向宿主 plan-mode/PTC', () => {
  const s3 = lineOf('S3 计划：')
  assert.match(s3, /讨论模式只交计划并提示切执行/u)
  assert.match(s3, /其余按宿主 plan-mode\/PTC/u)
  assert.match(s3, /DSH plan mode 经 run_code 用 tools\.exit_plan_mode\(\{plan\}\) 提交计划/u)
  assert.match(s3, /否则 L2 用 todo_write 标 AC，L3 请用户批准后跟踪/u)
  assert.ok(s3.indexOf('讨论模式') < s3.indexOf('DSH plan mode'))
})

test('§5.9 为讨论模式保留原生只读工具分支，执行模式保留 PTC 全工具', () => {
  const item = lineOf('9. 执行方式：')
  assert.match(item, /默认 PTC，只直接调用 run_code/u)
  assert.match(item, /长循环\/编译\/测试在同一 run_code 用 tools\.pwsh \/ tools\.bash/u)
  assert.match(item, /讨论模式（chat，只读）下工具面切为宿主实际暴露的原生只读工具，不用 run_code\/exit_plan_mode/u)
  assert.match(item, /执行模式（agent，全工具）保留 PTC 全工具/u)
})

test('§8 改为执行模式审批并保留清单', () => {
  const redline = lineOf('执行模式下，以下操作先用 ask_user_question 取得明确同意')
  assert.match(redline, /^执行模式下，以下操作先用 ask_user_question 取得明确同意/u)
  assert.match(redline, /当前消息点名视为同意，概括授权不算；子代理无法提问时不做并写结果/u)
  for (const item of ['git push', '强推、改写历史、删分支', 'git reset --hard', 'DROP、TRUNCATE', '访问生产或远程服务器、部署', '改 DSH profile 配置']) {
    assert.ok(redline.includes(item), `审批清单缺少：${item}`)
  }
})

test('plan-mode section 末段改用 PTC 绑定退出，并让讨论模式禁止退出', () => {
  const plan = planPolicy()
  assert.match(plan, /inside run_code call tools\.exit_plan_mode\(\{ plan \}\) as the final action/u)
  assert.match(plan, /so run_code is the only tool call in that response/u)
  assert.match(plan, /never call exit_plan_mode directly/u)
  assert.match(plan, /If the session is in read-only discuss mode \(chat\), do not call exit_plan_mode/u)
  assert.match(plan, /switch to execute mode \(agent\) first/u)
  assert.equal(plan.includes('Make exit_plan_mode the only and final tool call'), false, '旧的直接调用措辞必须移除')
})

test('§7 指向宿主注入的 github:issue-first-workflow 并保留 G 锚点、Closes 与停止短语', () => {
  const line = lineOf('- github_workflow：')
  assert.match(line, /宿主注入的 github:issue-first-workflow/u)
  for (const token of ['G0','G1','G2','G3','G4','G5','G6','G7','Closes #N','precheck 返回 ok:false 就停下报告']) {
    assert.ok(line.includes(token), `§7 缺少：${token}`)
  }
  assert.equal(line.includes('G0 预检'), false, '详细步骤应回到宿主 github:issue-first-workflow')
})

test('宪章与说明不再引用旧回答模式名称或系统提示词', () => {
  for (const phrase of ['回答模式 Chat/Plan', '回答模式 Plan', '按回答模式提示', 'Agent/Debug', "If the session's answer mode is Plan"]) {
    assert.equal(patch.includes(phrase), false, `宪章仍含过时措辞：${phrase}`)
  }
  for (const file of ['docs/DESIGN.md', 'docs/DETAIL.md']) {
    const text = readFileSync(join(root, file), 'utf8')
    for (const phrase of ['回答模式 Chat/Plan', '回答模式 Plan', '按回答模式提示', '回答模式/宿主权限提示', 'Chat/Plan', 'Agent/Debug']) {
      assert.equal(text.includes(phrase), false, `${file} 仍含过时措辞：${phrase}`)
    }
    assert.match(text, /讨论/, `${file} 要说明讨论模式`)
    assert.match(text, /执行/, `${file} 要说明执行模式`)
  }
  assert.match(prefix, /宿主权限\/只读限制/)
  assert.match(prefix, /讨论模式/)
  assert.match(prefix, /执行模式/)
})

test('宪章字符数说明与实测一致', () => {
  assert.ok(patch.includes(`宪章 prefix ${prefix.length} 字符`), `cordis 注释应写 prefix ${prefix.length} 字符`)
  const design = readFileSync(join(root, 'docs', 'DESIGN.md'), 'utf8')
  assert.ok(design.includes(`实测 ${prefix.length} 字符`), `DESIGN 应写实测 ${prefix.length} 字符`)
})

test('下放的 §5.3/5.4/5.7 细节仍由技能与参考文档承载', () => {
  assert.match(lineOf('3. 输出与测试命令'), /按 rd-testing §4/u)
  assert.match(lineOf('4. 超时与后台等待'), /按 rd-testing §4/u)
  assert.match(lineOf('7. 子代理 prompt'), /rd-ecosystem\/references\/subagent-templates\.md/u)
  const testing = readFileSync(join(root, 'skills', 'rd-testing', 'SKILL.md'), 'utf8')
  assert.match(testing, /精简输出/u)
  assert.match(testing, /job_output/u)
  const templates = readFileSync(join(root, 'skills', 'rd-ecosystem', 'references', 'subagent-templates.md'), 'utf8')
  assert.match(templates, /## 主代理委派/u)
  assert.match(templates, /## 子代理纪律/u)
  assert.match(templates, /无法提问时一律不做/u)
})
