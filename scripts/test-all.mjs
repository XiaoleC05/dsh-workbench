import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tasks = [
  { name: 'workbench', cwd: 'packages/workbench', args: ['--test', 'test/*.test.mjs'] },
  { name: 'input-studio', cwd: 'packages/input-studio', args: ['--test', 'src/pro-prompt/test/*.test.js', 'test/*.test.js'] },
  { name: 'personalization', cwd: 'packages/personalization', args: ['--test', 'src/*/test/*.test.js', 'test/*.test.js'] },
  { name: 'session-control', cwd: 'packages/session-control', args: ['--test', 'test/*.test.js'] },
  { name: 'rd-suite', cwd: 'packages/rd-suite', args: ['--test', 'test/**/*.test.mjs'] },
  { name: 'github-workflow', cwd: 'packages/github-workflow', args: ['--test', 'test/**/*.test.mjs'] },
  { name: 'game-sim', cwd: 'packages/game-sim', args: ['--test', 'test/**/*.test.js'] },
  { name: 'work-pets', cwd: 'packages/work-pets', args: ['--test', 'test/*.test.js'] },
  { name: 'harness-engines', cwd: 'packages/harness-engines', args: ['scripts/test.mjs'] },
  { name: 'mcp-config', cwd: 'packages/mcp-config', args: ['--test', 'test/*.test.mjs'] },
  { name: 'assist-suite (legacy)', cwd: 'packages/assist-suite', args: ['--test', 'src/*/test/*.test.js', 'test/*.test.js'] },
]
let failed = 0
for (const task of tasks) {
  process.stdout.write(`\n== ${task.name} ==\n`)
  const result = spawnSync(process.execPath, task.args, { cwd: join(root, task.cwd), stdio: 'inherit', shell: false })
  if (result.status !== 0) { failed++; process.stderr.write(`FAILED: ${task.name} (exit ${result.status})\n`) }
}
if (failed > 0) { process.stderr.write(`\n${failed} package test group(s) failed\n`); process.exit(1) }
process.stdout.write('\nAll package test groups passed.\n')