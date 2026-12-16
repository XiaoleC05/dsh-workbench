/**
 * 发版一致性校验的验证：版本号规范化、tag 与 package.json 对比、CHANGELOG 标题匹配。
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  checkReleaseConsistency,
  checkModuleReleaseConsistency,
  moduleTagVersion,
  normalizeVersion,
  readReleaseFacts,
} from '../lib/release-check.js'


test('版本号规范化：去 v 前缀与构建后缀', () => {
  assert.equal(normalizeVersion('v1.4.0'), '1.4.0')
  assert.equal(normalizeVersion('1.4.0'), '1.4.0')
  assert.equal(normalizeVersion('v1.4.0-rc.1'), '1.4.0')
  assert.equal(normalizeVersion(' v2.0.0+build.7 '), '2.0.0')
  assert.equal(normalizeVersion(''), '')
})

test('三项一致时通过', () => {
  const verdict = checkReleaseConsistency({
    tag: 'v1.4.0',
    version: '1.4.0',
    changelog: '# 变更日志\n\n## 1.4.0 — 2026-11-27\n\n- 修了一处。\n',
  })
  assert.equal(verdict.ok, true)
  assert.deepEqual(verdict.errors, [])
  assert.equal(verdict.version, '1.4.0')
})

test('版本号不一致时报错并说明两个值', () => {
  const verdict = checkReleaseConsistency({
    tag: 'v1.4.0',
    version: '1.3.2',
    changelog: '## 1.4.0\n',
  })
  assert.equal(verdict.ok, false)
  assert.match(verdict.errors[0], /1\.3\.2.*1\.4\.0/u)
})

test('CHANGELOG 缺版本标题时报错', () => {
  const verdict = checkReleaseConsistency({
    tag: 'v1.4.0',
    version: '1.4.0',
    changelog: '# 变更日志\n\n## 1.3.9 — 2026-11-01\n',
  })
  assert.equal(verdict.ok, false)
  assert.match(verdict.errors[0], /CHANGELOG 里没有 1\.4\.0/u)
})

test('带 v 前缀的标题也认，行内出现不算标题', () => {
  assert.equal(checkReleaseConsistency({ tag: '1.4.0', changelog: '## v1.4.0\n' }).ok, true)
  const inline = checkReleaseConsistency({ tag: '1.4.0', changelog: '本次发布 1.4.0 版本\n' })
  assert.equal(inline.ok, false, '正文里提到版本号不算条目')
})

test('读不到的信息记 warning，不冒充通过也不阻断', () => {
  const verdict = checkReleaseConsistency({ tag: 'v1.4.0' })
  assert.equal(verdict.ok, true)
  assert.equal(verdict.warnings.length, 2)

  const empty = checkReleaseConsistency({ tag: '' })
  assert.equal(empty.ok, false)
  assert.match(empty.errors[0], /tag/u)
})

test('readReleaseFacts 从仓库根读 package.json 与 docs/CHANGELOG.md', () => {
  const repo = mkdtempSync(join(tmpdir(), 'ghw-release-facts-'))
  try {
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'fixture', version: '0.1.0' }), 'utf8')
    mkdirSync(join(repo, 'docs'))
    writeFileSync(join(repo, 'docs', 'CHANGELOG.md'), '# Changelog\n\n## 0.1.0 — 2026-12-17\n', 'utf8')
    const readText = (file) => readFileSync(file, 'utf8')
    const facts = readReleaseFacts(repo.split('\\').join('/'), readText)
    assert.equal(facts.version, '0.1.0')
    assert.equal(facts.name, 'fixture')
    assert.match(String(facts.changelog), /## 0\.1\.0/u)
    assert.deepEqual(facts.warnings, [])
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
})

test('readReleaseFacts 缺文件时给 warning 而不是抛错', () => {
  const facts = readReleaseFacts('/nowhere/at/all', () => {
    throw new Error('ENOENT')
  })
  assert.equal(facts.version, undefined)
  assert.equal(facts.changelog, undefined)
  assert.equal(facts.warnings.length, 2)
})

test('moduleTagVersion 保留模块前缀与完整预发布版本，不把连字符当分隔符', () => {
  assert.equal(moduleTagVersion('github-workflow-v0.1.1', 'github-workflow-v'), '0.1.1')
  assert.equal(moduleTagVersion('rd-v2.0.3', 'rd-v'), '2.0.3')
  assert.equal(moduleTagVersion('engines-v0.3.0-alpha.2', 'engines-v'), '0.3.0-alpha.2')
  assert.equal(moduleTagVersion('engines-v0.3.0-alpha.2+build.7', 'engines-v'), '0.3.0-alpha.2+build.7')
  assert.equal(moduleTagVersion('github-workflow-vv0.1.1', 'github-workflow-v'), null)
  assert.equal(moduleTagVersion('v0.1.1', 'github-workflow-v'), null)
  assert.equal(moduleTagVersion('github-workflow-v0.1', 'github-workflow-v'), null)
  assert.equal(moduleTagVersion('github-workflow-v0.1.1', ''), null)
})

test('checkModuleReleaseConsistency 严格校验 tag、包版本（含 prerelease）与 CHANGELOG', () => {
  const ok = checkModuleReleaseConsistency({
    tag: 'engines-v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    version: '0.3.0-alpha.2',
    changelog: '# 变更日志\n\n## 0.3.0-alpha.2 — 2026-12-17\n- 修复。\n',
  })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.errors, [])
  assert.equal(ok.version, '0.3.0-alpha.2')

  const prereleaseMismatch = checkModuleReleaseConsistency({
    tag: 'engines-v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    version: '0.3.0-alpha.3',
    changelog: '## 0.3.0-alpha.3 — 2026-12-17\n',
  })
  assert.equal(prereleaseMismatch.ok, false)
  assert.match(prereleaseMismatch.errors[0], /0\.3\.0-alpha\.3.*0\.3\.0-alpha\.2/u)

  const wrongPrefix = checkModuleReleaseConsistency({
    tag: 'v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    version: '0.3.0-alpha.2',
    changelog: '## 0.3.0-alpha.2\n',
  })
  assert.equal(wrongPrefix.ok, false)
  assert.match(wrongPrefix.errors.join(' '), /tag_prefix/u)

  const missingVersion = checkModuleReleaseConsistency({
    tag: 'engines-v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    changelog: '## 0.3.0-alpha.2\n',
  })
  assert.equal(missingVersion.ok, false)
  assert.match(missingVersion.errors.join(' '), /package\.json.*version/u)

  const missingChangelog = checkModuleReleaseConsistency({
    tag: 'engines-v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    version: '0.3.0-alpha.2',
  })
  assert.equal(missingChangelog.ok, false)
  assert.match(missingChangelog.errors.join(' '), /CHANGELOG/u)

  const missingHeading = checkModuleReleaseConsistency({
    tag: 'engines-v0.3.0-alpha.2',
    tagPrefix: 'engines-v',
    version: '0.3.0-alpha.2',
    changelog: '## 0.3.0-alpha.3 — 2026-12-17\n',
  })
  assert.equal(missingHeading.ok, false)
  assert.match(missingHeading.errors.join(' '), /CHANGELOG 里没有 0\.3\.0-alpha\.2/u)
})
