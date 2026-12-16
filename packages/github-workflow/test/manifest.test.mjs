import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { RESULT_ACTIONS, RESULT_FIELDS } from '../lib/result-schema.js'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

function readText(relative) {
  return readFileSync(path.join(packageRoot, relative), 'utf8')
}

function readJson(relative) {
  return JSON.parse(readText(relative))
}

function fileCovered(files, relative) {
  return files.some((entry) => {
    if (entry === relative) return true
    if (entry === 'docs' && relative.startsWith('docs/')) return true
    if (entry === 'locale/*.json') return relative.startsWith('locale/') && relative.endsWith('.json')
    return relative.startsWith(`${entry}/`)
  })
}

test('manifest declares one standalone Host bundle with no client entry', () => {
  const manifest = readJson('package.json')
  assert.equal(manifest.name, 'dsh-github-workflow')
  assert.equal(manifest.version, '0.2.0')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client, undefined, 'Host-only: no web client declaration')
  assert.equal(existsSync(path.join(packageRoot, 'client.js')), false)
  assert.equal(manifest.exports['.'], './index.js')
  assert.equal(manifest.exports['./package.json'], './package.json')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.exports['./github'], undefined)
  assert.equal(manifest.exports['./client'], undefined)
  for (const resource of [
    'package.json',
    'index.js',
    'cordis.patch.yml',
    'locale/en.json',
    'locale/zh.json',
    'icon.svg',
    'README.md',
    'docs/DETAIL.md',
    'LICENSE',
  ]) {
    assert.equal(existsSync(path.join(packageRoot, resource)), true, resource)
    if (resource !== 'package.json') assert.equal(fileCovered(manifest.files, resource), true, resource)
  }
  for (const entry of manifest.files) {
    assert.equal(entry.startsWith('test'), false, `files[] should not ship tests: ${entry}`)
    assert.equal(entry.includes('..'), false, `files[] should not escape the package: ${entry}`)
  }
})

test('the bundle patch uses github-workflow / dsh-github-workflow only', () => {
  const patch = readText('cordis.patch.yml')
  assert.match(patch, /- insert:\s*\n\s*- id: github-workflow\s*\n\s*name: 'dsh-github-workflow'/u)
  assert.equal(patch.includes('github-issue-first-workflow'), false)
  assert.equal(patch.includes('dsh-rd-suite'), false)
})

test('the Host plugin keeps the prompt section, tool name and all actions', () => {
  const source = readText('index.js')
  assert.match(source, /export const name = 'github-workflow'/)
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
  assert.match(source, /verify: args\.verify/)
  assert.match(source, /packagePath: args\.package_path/)
  assert.match(source, /tagPrefix: args\.tag_prefix/)
  assert.match(source, /assets: args\.assets/)
  assert.match(source, /memberPackages: args\.member_packages/)
  assert.match(source, /targetCommit: args\.target_commit/)
  assert.deepEqual(
    [...RESULT_ACTIONS],
    ['precheck', 'create_issue', 'prepare_branch', 'open_pr', 'pr_status', 'merge_pr', 'close_issue', 'release'],
  )
  assert.equal(RESULT_FIELDS.github.type, 'boolean')
  assert.equal(source.includes('readEnabled'), false)
  assert.equal(source.includes('when: () => enabled()'), false)
  assert.equal(source.includes('wrapToolForTiming'), false, 'new package does not depend on rd-suite timing')
})

test('the retired code-audit hook stays out of the Host plugin', () => {
  const source = readText('index.js')
  assert.equal(source.includes('auditModule'), false)
  assert.equal(
    Object.keys(RESULT_FIELDS).some((key) => key.startsWith('codeAudit')),
    false,
  )
})

test('both locales carry localized metadata and declare the detail document', () => {
  const en = readJson('locale/en.json')
  const zh = readJson('locale/zh.json')
  assert.equal(en.meta.title, 'GitHub delivery')
  assert.equal(zh.meta.title, 'GitHub 交付')
  assert.match(en.meta.description, /github_workflow/u)
  assert.match(zh.meta.description, /github_workflow/u)
  assert.match(en.meta.description, /GitHub/u)
  assert.match(zh.meta.description, /GitHub/u)
  assert.equal(en.meta.detail, 'docs/DETAIL.md')
  assert.equal(zh.meta.detail, 'docs/DETAIL.md')
  assert.equal(existsSync(path.join(packageRoot, en.meta.detail)), true)
  assert.equal(existsSync(path.join(packageRoot, zh.meta.detail)), true)
})

test('the package ships an original icon and a README', () => {
  const icon = readText('icon.svg')
  assert.match(icon, /<svg[^>]*width="64"[^>]*height="64"/u)
  assert.doesNotMatch(icon, /<(script|style|image|foreignObject)\b/u)
  assert.match(icon, /aria-label="GitHub delivery"/u)
  assert.ok(existsSync(path.join(packageRoot, 'README.md')))
  assert.ok(existsSync(path.join(packageRoot, 'docs', 'DETAIL.md')))
})
