/**
 * 状态快照的验证：账本轮次计数、版本提取、缺失文件的降级，
 * 以及根目录缺文档时在 workspace 内发现唯一 dsh-rd-suite 元数据根。
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'

import { collectStatus, countRounds, latestVersion } from '../code-pipeline/lib/status.js'

let workspace

/** 生成 N 轮账本，用于验证元数据根里实际读到 107 轮。 */
function ledgerOf(rounds) {
  const lines = ['# 账本', '', '| 轮次 | Issue | 模块 | 结论 |', '|---|---|---|---|']
  for (let index = 1; index <= rounds; index += 1)
    lines.push(`| 第 ${index} 轮 | #${index} | module | ok |`)
  return lines.join('\n')
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value), 'utf8')
}

function writeDocs(root, rounds, version) {
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'docs', 'ITERATIONS.md'), ledgerOf(rounds), 'utf8')
  writeFileSync(
    join(root, 'docs', 'CHANGELOG.md'),
    ['# 变更日志', '', `## ${version} — 2026-12-01`, '', '- 新东西', ''].join('\n'),
    'utf8',
  )
}

before(() => {
  workspace = mkdtempSync(join(tmpdir(), 'rd-status-'))
  writeFileSync(
    join(workspace, 'package.json'),
    JSON.stringify({ name: 'x', version: '0.27.0' }),
    'utf8',
  )
  mkdirSync(join(workspace, 'docs'), { recursive: true })
  writeFileSync(
    join(workspace, 'docs', 'ITERATIONS.md'),
    [
      '# 账本',
      '',
      '| 轮次 | Issue | 模块 | 结论 |',
      '|---|---|---|---|',
      '| 第 1 轮 | #16 | protocol | ok |',
      '| 第 25 轮 | #40 | dup-check | ok |',
    ].join('\n'),
    'utf8',
  )
  writeFileSync(
    join(workspace, 'docs', 'CHANGELOG.md'),
    [
      '# 变更日志',
      '',
      '## 0.27.0 — 2026-11-27',
      '',
      '- 新东西',
      '',
      '## 0.26.0 — 2026-11-26',
      '',
    ].join('\n'),
    'utf8',
  )
})

after(() => {
  rmSync(workspace, { recursive: true, force: true })
})

test('账本计轮次：数行数并取最大轮次', () => {
  assert.deepEqual(countRounds('| 第 1 轮 | a |\n| 第 7 轮 | b |\n| 第 3 轮 | c |'), {
    rows: 3,
    lastRound: 7,
  })
  assert.deepEqual(countRounds('没有表格'), { rows: 0, lastRound: 0 })
})

test('十五万行账本仍能计数并找出最大轮次', () => {
  const ledger = '| 第 150001 轮 | first |\n' + '| 第 1 轮 | repeated |\n'.repeat(149999)
  assert.deepEqual(countRounds(ledger), { rows: 150000, lastRound: 150001 })
})

test('版本提取取第一个版本标题，带 v 前缀也算', () => {
  assert.equal(latestVersion('## 1.2.3 — 2026-01-01'), '1.2.3')
  assert.equal(latestVersion('## v2.0.0-rc.1'), '2.0.0-rc.1')
  assert.equal(latestVersion('# 没有标题'), undefined)
})

test('正常仓库里读到版本、轮次与变更日志版本', async () => {
  const status = await collectStatus({ root: workspace })
  assert.equal(status.version, '0.27.0')
  assert.deepEqual(status.rounds, { rows: 2, lastRound: 25 })
  assert.equal(status.changelogVersion, '0.27.0')
  assert.equal(status.metadataRoot, workspace, '正常仓库的元数据根就是工作区根')
  assert.deepEqual(status.warnings, [])
})

test('文件缺失时字段缺省并记 warning，不抛错', async () => {
  const empty = mkdtempSync(join(tmpdir(), 'rd-status-empty-'))
  const status = await collectStatus({ root: empty })
  assert.equal(status.version, undefined)
  assert.equal(status.rounds, undefined)
  assert.equal(status.changelogVersion, undefined)
  assert.equal(status.metadataRoot, undefined)
  assert.equal(status.warnings.length, 3)
  rmSync(empty, { recursive: true, force: true })
})

test('package.json 没有 version 时也记 warning', async () => {
  const partial = mkdtempSync(join(tmpdir(), 'rd-status-partial-'))
  writeFileSync(join(partial, 'package.json'), JSON.stringify({ name: 'x' }), 'utf8')
  const status = await collectStatus({ root: partial })
  assert.equal(status.version, undefined)
  assert.ok(status.warnings.some((warning) => warning.includes('没有 version')))
  rmSync(partial, { recursive: true, force: true })
})

test('三个状态文件并行读取，单个文件失败仍返回其余数据', async () => {
  const reads = new Map()
  const status = collectStatus({
    root: workspace,
    readText(path) {
      const read = Promise.withResolvers()
      reads.set(path, read)
      return read.promise
    },
  })
  assert.equal(reads.size, 3)
  reads.get(join(workspace, 'package.json')).resolve('{"version":"2.0.1"}')
  reads.get(join(workspace, 'docs', 'ITERATIONS.md')).reject(new Error('missing'))
  reads.get(join(workspace, 'docs', 'CHANGELOG.md')).resolve('## 2.0.1')
  assert.deepEqual(await status, {
    metadataRoot: workspace,
    version: '2.0.1',
    changelogVersion: '2.0.1',
    warnings: ['读不到 docs/ITERATIONS.md'],
  })
})

test('根目录缺文档时按 pnpm-workspace.yaml 找到唯一 dsh-rd-suite 元数据根，读到 107 轮', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-status-mono-'))
  try {
    writeJson(join(root, 'package.json'), { name: 'fake-workspace', version: '0.1.0' })
    writeFileSync(
      join(root, 'pnpm-workspace.yaml'),
      'packages:\n  - "packages/*"\n  - "!packages/skipped"\n',
      'utf8',
    )
    const suite = join(root, 'packages', 'rd-suite')
    mkdirSync(join(root, 'packages', 'other'), { recursive: true })
    writeJson(join(root, 'packages', 'other', 'package.json'), { name: 'other-plugin', version: '1.0.0' })
    mkdirSync(join(suite, 'docs'), { recursive: true })
    writeJson(join(suite, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
    writeDocs(suite, 107, '2.0.3')
    const skipped = join(root, 'packages', 'skipped')
    writeJson(join(skipped, 'package.json'), { name: 'dsh-rd-suite', version: '9.9.9' })
    writeDocs(skipped, 1, '9.9.9')

    const status = await collectStatus({ root })
    assert.deepEqual(status.rounds, { rows: 107, lastRound: 107 })
    assert.equal(status.changelogVersion, '2.0.3')
    assert.equal(status.metadataRoot, suite, 'metadataRoot 指向唯一包，root 仍是工作区根')
    assert.equal(status.version, '0.1.0', 'version 仍来自工作区根的 package.json')
    assert.deepEqual(status.warnings, [])
    assert.equal('root' in status, false, 'collectStatus 不改写调用方的 root')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('package.json workspaces 也能发现元数据根', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-status-workspaces-'))
  try {
    writeJson(join(root, 'package.json'), {
      name: 'fake-workspace',
      version: '0.2.0',
      workspaces: ['packages/*'],
    })
    const suite = join(root, 'packages', 'suite')
    mkdirSync(join(suite, 'docs'), { recursive: true })
    writeJson(join(suite, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
    writeDocs(suite, 3, '2.0.3')
    mkdirSync(join(root, 'packages', 'other'), { recursive: true })
    writeJson(join(root, 'packages', 'other', 'package.json'), { name: 'other-plugin' })

    const status = await collectStatus({ root })
    assert.deepEqual(status.rounds, { rows: 3, lastRound: 3 })
    assert.equal(status.changelogVersion, '2.0.3')
    assert.equal(status.metadataRoot, suite)
    assert.deepEqual(status.warnings, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('多个同名元数据包不唯一时安全降级并给出可读 warning', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-status-duplicate-'))
  try {
    writeJson(join(root, 'package.json'), { name: 'fake-workspace', version: '0.1.0', workspaces: ['packages/*'] })
    for (const name of ['a', 'b']) {
      const dir = join(root, 'packages', name)
      mkdirSync(join(dir, 'docs'), { recursive: true })
      writeJson(join(dir, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
      writeDocs(dir, 1, '2.0.3')
    }

    const status = await collectStatus({ root })
    assert.equal(status.rounds, undefined)
    assert.equal(status.changelogVersion, undefined)
    assert.equal(status.metadataRoot, undefined)
    assert.ok(status.warnings.some((warning) => warning.includes('多个') && warning.includes('不唯一')))
    assert.ok(status.warnings.some((warning) => warning.includes('读不到 docs/ITERATIONS.md')))
    assert.ok(status.warnings.some((warning) => warning.includes('读不到 docs/CHANGELOG.md')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('工作区里没有 dsh-rd-suite 时安全降级并给出可读 warning', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-status-none-'))
  try {
    writeJson(join(root, 'package.json'), { name: 'fake-workspace', version: '0.1.0', workspaces: ['packages/*'] })
    mkdirSync(join(root, 'packages', 'other'), { recursive: true })
    writeJson(join(root, 'packages', 'other', 'package.json'), { name: 'other-plugin' })
    const status = await collectStatus({ root })
    assert.equal(status.rounds, undefined)
    assert.equal(status.changelogVersion, undefined)
    assert.equal(status.metadataRoot, undefined)
    assert.ok(status.warnings.some((warning) => warning.includes('未找到 dsh-rd-suite')))
    assert.ok(status.warnings.some((warning) => warning.includes('读不到 docs/ITERATIONS.md')))
    assert.equal(status.warnings.length, 3)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('workspace 模式指向 root 之外时不会越界发现元数据根', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'rd-status-escape-'))
  const root = join(parent, 'root')
  const outside = join(parent, 'outside')
  try {
    mkdirSync(root, { recursive: true })
    mkdirSync(outside, { recursive: true })
    writeJson(join(root, 'package.json'), { name: 'fake-workspace', version: '0.1.0', workspaces: ['../outside'] })
    writeJson(join(outside, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
    writeDocs(outside, 5, '2.0.3')

    const status = await collectStatus({ root })
    assert.equal(status.rounds, undefined, 'root 之外的账本不能读')
    assert.equal(status.changelogVersion, undefined)
    assert.equal(status.metadataRoot, undefined)
    assert.ok(status.warnings.some((warning) => warning.includes('未找到 dsh-rd-suite')))
  } finally {
    rmSync(parent, { recursive: true, force: true })
  }
})

test('根目录已有文档时优先使用根目录，不再搜索子包', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rd-status-root-docs-'))
  try {
    writeJson(join(root, 'package.json'), { name: 'fake-workspace', version: '0.1.0', workspaces: ['packages/*'] })
    writeDocs(root, 2, '0.1.0')
    const suite = join(root, 'packages', 'rd-suite')
    mkdirSync(join(suite, 'docs'), { recursive: true })
    writeJson(join(suite, 'package.json'), { name: 'dsh-rd-suite', version: '2.0.3' })
    writeDocs(suite, 107, '2.0.3')
    const status = await collectStatus({ root })
    assert.deepEqual(status.rounds, { rows: 2, lastRound: 2 })
    assert.equal(status.changelogVersion, '0.1.0')
    assert.equal(status.metadataRoot, root)
    assert.deepEqual(status.warnings, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
