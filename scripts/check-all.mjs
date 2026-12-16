import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const checks = [
  ['workbench-index', 'packages/workbench/index.js'],
  ['workbench-client', 'packages/workbench/client.js'],
  ['workbench-manager', 'packages/workbench/lib/manager.js'],
  ['workbench-github', 'packages/workbench/lib/github.js'],
  ['workbench-semver', 'packages/workbench/lib/semver.js'],
  ['game-sim-client', 'packages/game-sim/client.js'],
  ['harness-client', 'packages/harness-engines/harness/lib/client.js'],
]
let failed = 0
for (const [name, file] of checks) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) { failed++; process.stderr.write(`FAILED: ${name}\n`) }
}
if (failed > 0) process.exit(1)
process.stdout.write('Syntax checks passed.\n')
