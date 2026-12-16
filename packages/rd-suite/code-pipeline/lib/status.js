/**
 * 模式自身的状态快照：版本、账本进度、变更日志。
 *
 * 只读、不写文件；读不到就缺省并记 warning——面板宁可少显示一行，
 * 也不能因为某个文件搬走就整块崩掉。
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { summarizeToolTiming } from '../../lib/tool-timing.js'

/**
 * 数账本里有多少行「第 N 轮」，以及最大的轮次号。
 * @param {string} text - docs/ITERATIONS.md 内容
 * @returns {{ rows: number; lastRound: number }} 统计
 */
export function countRounds(text) {
  let rows = 0
  let lastRound = 0
  for (const [, value] of String(text ?? '').matchAll(/^\|\s*第\s*(\d+)\s*轮\s*\|/gmu)) {
    rows += 1
    const round = Number(value)
    if (Number.isFinite(round) && round > lastRound) lastRound = round
  }
  return { rows, lastRound }
}

/**
 * 取 CHANGELOG 里最新的版本标题。
 * @param {string} text - 变更日志内容
 * @returns {string | undefined} 版本号
 */
export function latestVersion(text) {
  const match = /^##\s*v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)/mu.exec(String(text ?? ''))
  return match === null ? undefined : match[1]
}

/**
 * 收集状态快照。
 * @param {{ root: string; readText?: (path: string) => string | Promise<string> }} options
 */
export async function collectStatus({ root, readText = (path) => readFile(path, 'utf8') }) {
  const [manifestFile, ledgerFile, changelogFile] = await Promise.allSettled([
    ['package.json'],
    ['docs', 'ITERATIONS.md'],
    ['docs', 'CHANGELOG.md'],
  ].map(async (segments) => readText(join(root, ...segments))))
  const warnings = []
  let version
  let rounds
  let changelogVersion

  if (manifestFile.status === 'fulfilled') {
    try {
      const manifest = JSON.parse(manifestFile.value)
      if (typeof manifest?.version === 'string') version = manifest.version
      else warnings.push('package.json 里没有 version')
    } catch {
      warnings.push('读不到 package.json')
    }
  } else {
    warnings.push('读不到 package.json')
  }

  if (ledgerFile.status === 'fulfilled') rounds = countRounds(ledgerFile.value)
  else warnings.push('读不到 docs/ITERATIONS.md')

  if (changelogFile.status === 'fulfilled') {
    changelogVersion = latestVersion(changelogFile.value)
    if (changelogVersion === undefined) warnings.push('CHANGELOG 里没有版本标题')
  } else {
    warnings.push('读不到 docs/CHANGELOG.md')
  }

  const timing = summarizeToolTiming(5)
  return {
    ...(timing.length === 0 ? {} : { toolTiming: timing }),
    ...(version === undefined ? {} : { version }),
    ...(rounds === undefined ? {} : { rounds }),
    ...(changelogVersion === undefined ? {} : { changelogVersion }),
    warnings,
  }
}
