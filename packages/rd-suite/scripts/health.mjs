#!/usr/bin/env node
/**
 * 横向体检：每 10 轮跑一次，给出一组可复现的数字，避免「感觉这轮是进步」。
 *
 * 四项指标：宪章体积、技能数量与最大体积、测试文件与用例数、打包清单覆盖。
 * 只读，不修改任何文件。
 *
 * 用法：
 *   node scripts/health.mjs
 *   node scripts/health.mjs --json
 *   node scripts/health.mjs --fail-on-drift
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkFilesCoverage } from './verify-package.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * 从 cordis.patch.yml 里量出宪章 prefix 的字符数。
 * 不引 YAML 依赖：定位 `prefix: |-` 到 `suffix:` 之间的块并按缩进去掉行首空格。
 * @param {string} text - patch 文本
 * @returns {number} 字符数
 */
export function charterChars(text) {
  const match = /prefix:\s*\|-\r?\n([\s\S]*?)\r?\n\s+suffix:/u.exec(text)
  if (match === null) return 0
  return match[1]
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s{16}/u, ''))
    .join('\n')
    .trim().length
}

/**
 * 数一个文件里出现了多少次 test( 调用。
 * @param {string} text - 文件内容
 * @returns {number} 用例数
 */
export function countTests(text) {
  // 只认带字符串标题的 test(，避免把 test.skip 之类算进去。
  return (String(text).match(/^test\(\s*['"`]/gmu) ?? []).length
}

/** 列目录下指定后缀的文件（相对路径）；目录不存在时跳过——成员测试目录可能已随功能下线。 */
function walk(directory, extension, found = []) {
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    return found
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = join(directory, entry.name)
    if (statSync(full).isDirectory()) walk(full, extension, found)
    else if (entry.name.endsWith(extension)) found.push(full)
  }
  return found
}

/**
 * 把体检结果压成一行台账（列与 docs/CHECKLIST.md 一致）。
 * @param {{ charter: number; tests: { cases: number }; skills: { largest: { name: string; chars: number } | null }; packagingGaps: string[] }} health - 体检结果
 * @param {{ from: number; to: number }} window - 轮次区间
 * @returns {string} 表格行
 */
export function formatRow(health, window) {
  const largest = health.skills.largest === null ? '无' : `${health.skills.largest.name} ${health.skills.largest.chars}`
  const gaps = health.packagingGaps.length === 0 ? '无' : health.packagingGaps.join('、')
  return `| ${window.from}–${window.to} | ${health.charter} | ${health.tests.cases} | ${largest} | ${gaps} |`
}

/**
 * 从账本推出现在处于哪个十轮区间。
 * @param {string} ledgerText - docs/ITERATIONS.md 内容
 * @returns {{ from: number; to: number; lastRound: number }} 区间
 */
export function roundWindow(ledgerText) {
  const rounds = [...String(ledgerText ?? '').matchAll(/^\|\s*第\s*(\d+)\s*轮\s*\|/gmu)].map((match) => Number(match[1]))
  const lastRound = rounds.length === 0 ? 0 : Math.max(...rounds)
  const from = lastRound === 0 ? 1 : Math.floor((lastRound - 1) / 10) * 10 + 1
  return { from, to: from + 9, lastRound }
}

/**
 * 收集体检数据。
 * @returns {object} 结果
 */
export function collectHealth() {
  const read = (relative) => readFileSync(join(root, relative), 'utf8')
  const charter = charterChars(read('cordis.patch.yml'))

  const skills = readdirSync(join(root, 'skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const text = readFileSync(join(root, 'skills', entry.name, 'SKILL.md'), 'utf8')
      const body = text.replace(/^---[\s\S]*?---\r?\n/u, '')
      return { name: entry.name, chars: body.length }
    })

  const testFiles = [
    ...walk(join(root, 'test'), '.test.mjs'),
    ...walk(join(root, 'code-pipeline', 'test'), '.test.mjs'),
    ...walk(join(root, 'github', 'test'), '.test.mjs'),
  ].map((full) =>
    full
      .slice(root.length + 1)
      .split('\\')
      .join('/'),
  )
  const testCount = testFiles.reduce((sum, relative) => sum + countTests(read(relative)), 0)

  const manifest = JSON.parse(read('package.json'))
  const packagingGaps = checkFilesCoverage(manifest)

  return {
    charter,
    skills: { count: skills.length, largest: skills.sort((a, b) => b.chars - a.chars)[0] ?? null },
    tests: { files: testFiles.length, cases: testCount },
    packagingGaps,
  }
}

/**
 * 命令行入口。
 * @param {string[]} argv - 参数
 * @returns {number} 退出码
 */
export function main(argv) {
  const json = argv.includes('--json')
  const failOnDrift = argv.includes('--fail-on-drift')
  const health = collectHealth()
  if (argv.includes('--row')) {
    const window = roundWindow(readFileSync(join(root, 'docs', 'ITERATIONS.md'), 'utf8'))
    process.stdout.write(`${formatRow(health, window)}\n`)
    return health.packagingGaps.length > 0 ? 1 : 0
  }
  if (json) {
    process.stdout.write(`${JSON.stringify(health, null, 2)}\n`)
  } else {
    process.stdout.write(`宪章 ${health.charter} 字符（无硬上限；超过 12000 视为该下沉到技能）\n`)
    process.stdout.write(
      `技能 ${health.skills.count} 个，最大 ${health.skills.largest?.name} ${health.skills.largest?.chars} 字符\n`,
    )
    process.stdout.write(`测试 ${health.tests.files} 个文件 / ${health.tests.cases} 个用例\n`)
    process.stdout.write(
      `打包缺口：${health.packagingGaps.length === 0 ? '无' : health.packagingGaps.join(', ')}\n`,
    )
  }
  return failOnDrift && health.packagingGaps.length > 0 ? 1 : 0
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2))
}
