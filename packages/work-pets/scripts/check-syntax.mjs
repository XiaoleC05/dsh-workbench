#!/usr/bin/env node
/** 检查所有 JS 文件语法。 */
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const files = []

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) { walk(full); continue }
    if (full.endsWith('.js') || full.endsWith('.mjs')) files.push(full)
  }
}
walk(root)

let failed = 0
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })
  } catch (error) {
    process.stderr.write(`FAIL ${file}\n${error.stderr?.toString() ?? error.message}\n`)
    failed++
  }
}
process.stdout.write(`checked ${files.length} files, ${failed} failed\n`)
if (failed > 0) process.exit(1)
