#!/usr/bin/env node
/**
 * 交付前门禁：一条命令跑完五项检查。
 *
 * 五道关口各自有脚本，但人总会漏跑一两个。这里把它们串成一条命令，
 * 任一失败就整体失败，省掉「我记得好像跑过」这种判断。
 *
 * 用法：
 *   node scripts/preflight.mjs
 *   node scripts/preflight.mjs --skip-tests --json
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { verifyPackage } from './verify-package.mjs'
import { smokeInstall } from './smoke-install.mjs'
import { runDrill } from './flow-drill.mjs'
import { DOCUMENTS as CMD_DOCUMENTS, checkDocuments } from './doc-cmd-check.mjs'
import { compareCoverage, extractRunCommands, readWorkflows } from './ci-parity.mjs'
import { existsSync } from 'node:fs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * 汇总门禁结果。
 * @param {{ name: string; ok: boolean; detail: string }[]} gates - 各门禁结果
 * @returns {{ ok: boolean; passed: number; failed: string[] }} 结论
 */
export function summarizeGates(gates) {
  const failed = gates.filter((gate) => !gate.ok).map((gate) => gate.name)
  return { ok: failed.length === 0, passed: gates.length - failed.length, failed }
}

/** 打包校验门禁。 */
function packageGate() {
  const { problems, warnings } = verifyPackage()
  return {
    name: '打包校验',
    ok: problems.length === 0,
    detail: problems.length === 0 ? `通过（${warnings.length} 条提示）` : problems[0],
  }
}

/** 安装冒烟门禁。 */
async function smokeGate() {
  const { problems, files, tools, routes } = await smokeInstall()
  return {
    name: '安装冒烟',
    ok: problems.length === 0,
    detail: problems.length === 0 ? `${files} 文件 / ${tools} 工具 / ${routes} 路由` : problems[0],
  }
}

/** CI 覆盖门禁：workflow 必须跑构建、测试与全量门禁。 */
function ciCoverageGate() {
  const workflows = readWorkflows()
  if (workflows.length === 0) return { name: 'CI 覆盖', ok: true, detail: '没有 workflow，跳过' }
  const commands = workflows.flatMap((workflow) => extractRunCommands(workflow.text))
  const coverage = compareCoverage(commands)
  const missing = coverage.filter((item) => !item.covered)
  return {
    name: 'CI 覆盖',
    ok: missing.length === 0,
    detail: missing.length === 0 ? `${coverage.length} 项都覆盖` : `缺：${missing.map((item) => item.key).join('、')}`,
  }
}

/** 文档示例门禁：示例命令里的脚本与参数都要真实存在。 */
function docCommandGate() {
  const fs = {
    exists: (path) => existsSync(join(root, path)),
    readSource: (path) => readFileSync(join(root, path), 'utf8'),
  }
  const documents = CMD_DOCUMENTS.filter((path) => existsSync(join(root, path))).map((path) => ({
    path,
    text: readFileSync(join(root, path), 'utf8'),
  }))
  const { results, problems } = checkDocuments(documents, fs)
  return {
    name: '文档示例',
    ok: problems.length === 0,
    detail: problems.length === 0 ? `${results.length} 条命令都有效` : `${problems.length} 条失效：${problems[0].command}`,
  }
}

/** 流程演练门禁：七步走通才算过。 */
async function drillGate() {
  const { steps, problem } = await runDrill()
  const failedStep = steps.find((step) => !step.ok)
  return {
    name: '流程演练',
    ok: problem === null,
    detail:
      problem === null
        ? `${steps.length} 步全过`
        : `${failedStep === undefined ? problem : `${failedStep.name}：${failedStep.detail}`}`,
  }
}

/**
 * 跑完全部门禁。
 * @returns {Promise<{ gates: { name: string; ok: boolean; detail: string }[]; summary: { ok: boolean; passed: number; failed: string[] } }>} 结果
 */
export async function runPreflight() {
  const gates = [packageGate(), await smokeGate(), await drillGate(), docCommandGate(), ciCoverageGate()]
  return { gates, summary: summarizeGates(gates) }
}

/**
 * 命令行入口。
 * @param {string[]} argv - 参数
 * @returns {Promise<number>} 退出码：0 全过、1 有失败
 */
export async function main(argv) {
  const result = await runPreflight()
  if (argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else {
    for (const gate of result.gates) {
      process.stdout.write(`${gate.ok ? '通过' : '失败'}  ${gate.name}：${gate.detail}\n`)
    }
    process.stdout.write(
      result.summary.ok
        ? `交付门禁全过（${result.summary.passed} 项）\n`
        : `交付门禁未过：${result.summary.failed.join('、')}\n`,
    )
  }
  return result.summary.ok ? 0 : 1
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
