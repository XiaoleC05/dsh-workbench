import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readRuntimeVersion } from '../index.js'

test('runtime version prefers DSH_INSTALL_DIR then the packaged resources path', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-workbench-runtime-'))
  try {
    const installed = join(dir, 'install')
    const resources = join(dir, 'resources')
    const dsh = join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
    await mkdir(installed, { recursive: true })
    await mkdir(dsh, { recursive: true })
    await writeFile(join(installed, 'package.json'), JSON.stringify({ version: '1.2.3' }))
    await writeFile(join(dsh, 'package.json'), JSON.stringify({ version: '9.8.7' }))
    assert.equal(readRuntimeVersion({ DSH_INSTALL_DIR: installed }, null), '1.2.3')
    assert.equal(readRuntimeVersion({}, resources), '9.8.7')
    assert.equal(readRuntimeVersion({ DSH_INSTALL_DIR: join(dir, 'missing') }, resources), '9.8.7')
    assert.equal(readRuntimeVersion({}, null), null)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
