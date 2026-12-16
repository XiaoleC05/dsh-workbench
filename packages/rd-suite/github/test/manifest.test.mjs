import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { RESULT_ACTIONS, RESULT_FIELDS } from '../lib/result-schema.js'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const bundleRoot = path.dirname(packageRoot)

function readText(relative) {
  return readFileSync(path.join(packageRoot, relative), 'utf8')
}

function readJson(relative) {
  return JSON.parse(readFileSync(path.join(bundleRoot, relative), 'utf8'))
}

test('the root bundle declares the GitHub runtime and keeps one install entry', () => {
  const manifest = readJson('package.json')
  assert.equal(manifest.name, 'dsh-rd-suite')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.exports['./github'], './github/index.js')
  for (const resource of [
    'package.json',
    'cordis.patch.yml',
    'icon.svg',
    'locale/en.json',
    'locale/zh.json',
    'README.md',
  ]) {
    assert.equal(existsSync(path.join(packageRoot, resource)), false, resource)
  }
})

test('the bundle patch keeps the legacy row id for existing profile overrides', () => {
  const patch = readFileSync(path.join(bundleRoot, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: github-issue-first-workflow\s+name: 'dsh-rd-suite'\s+config:\s+githubIssueFirstWorkflow: false/u)
})

test('the Host plugin owns the prompt section and the tool', () => {
  const source = readText('index.js')
  assert.match(source, /export const name = 'github-issue-first-workflow'/)
  assert.match(
    source,
    /export const inject = \['tools', 'systemPrompt', 'subprocess', 'workingDirectory'\]/,
  )
  assert.match(source, /githubIssueFirstWorkflow: z\.boolean\(\)\.default\(false\)\.volatile\(\)/)
  assert.match(source, /github:issue-first-workflow/)
  assert.match(source, /const WORKFLOW_SECTION_ORDER = 700/)
  assert.match(source, /order: WORKFLOW_SECTION_ORDER/)
  assert.match(source, /interpolate: false/)
  assert.match(source, /text: \(\) => WORKFLOW_PROMPT/)
  assert.match(source, /name: 'github_workflow'/)
  assert.match(source, /properties: RESULT_FIELDS/)
  assert.deepEqual(
    [...RESULT_ACTIONS],
    [
      'precheck',
      'create_issue',
      'prepare_branch',
      'open_pr',
      'pr_status',
      'merge_pr',
      'close_issue',
      'release',
    ],
  )
  assert.equal(RESULT_FIELDS.github.type, 'boolean')
  // 流程是模式的一部分：不再有按设置隐藏工具或提示词的门控。
  assert.equal(/when: \(\) => enabled\(\)/.test(source), false)
  assert.equal(source.includes('readEnabled'), false)
})

test('no settings row ships: the flow belongs to the mode, not to a switch', () => {
  // 浏览器半已并入 bundle；成员不再有 client.js，bundle 也不再注册 GitHub 设置行。
  const source = readFileSync(path.join(packageRoot, '..', 'client.js'), 'utf8')
  const host = readText('index.js')

  assert.equal(existsSync(path.join(packageRoot, 'client.js')), false)
  assert.equal(source.includes("name: 'settings.general.item'"), false)
  assert.equal(source.includes('githubIssueFirstWorkflow'), false)
  assert.ok(host.includes('githubIssueFirstWorkflow: z.boolean()'), 'legacy field stays accepted')
})

test('the retired code-audit hook stays out of the Host plugin', () => {
  const source = readText('index.js')
  assert.equal(source.includes('auditModule'), false)
  assert.equal(
    Object.keys(RESULT_FIELDS).some((key) => key.startsWith('codeAudit')),
    false,
  )
})

test('both locales carry localized plugin metadata', () => {
  const en = readJson('locale/en.json')
  const zh = readJson('locale/zh.json')
  assert.equal(en.meta.title, 'R&D suite')
  assert.equal(zh.meta.title, '研发工作台')
  assert.match(en.meta.description, /GitHub/i)
  assert.match(zh.meta.description, /GitHub/i)
  assert.doesNotMatch(en.meta.description, /code formatting/i)
  assert.doesNotMatch(zh.meta.description, /代码修正/u)
  assert.equal(en.meta.detail, undefined)
  assert.equal(zh.meta.detail, undefined)
})

test('the bundle ships an original icon and a README', () => {
  const icon = readFileSync(path.join(bundleRoot, 'icon.svg'), 'utf8')
  assert.match(icon, /<svg[^>]*width="64"[^>]*height="64"/)
  assert.doesNotMatch(icon, /<(script|style|image|foreignObject)\b/)
  assert.ok(existsSync(path.join(bundleRoot, 'README.md')))
})
