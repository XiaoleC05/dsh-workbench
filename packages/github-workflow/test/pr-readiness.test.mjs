import assert from 'node:assert/strict'
import { test } from 'node:test'

import { evaluatePrReadiness, resolvePrTarget } from '../lib/service.js'

function readyInfo(overrides = {}) {
  return {
    number: 43,
    url: 'https://github.com/acme/widgets/pull/43',
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    reviewDecision: 'APPROVED',
    statusCheckRollup: [{ name: 'ci/test', conclusion: 'SUCCESS' }],
    baseRefName: 'main',
    headRefName: 'fix/9-toolbar-overflow',
    ...overrides,
  }
}

test('resolvePrTarget：数字、数字字符串、URL 与分支回退走同一入口', () => {
  assert.equal(resolvePrTarget(43, 'feature'), '43')
  assert.equal(resolvePrTarget(' 43 ', 'feature'), '43')
  assert.equal(
    resolvePrTarget('https://github.com/acme/widgets/pull/43', 'feature'),
    'https://github.com/acme/widgets/pull/43',
  )
  assert.equal(resolvePrTarget('feature-x', 'main'), 'feature-x')
  assert.equal(resolvePrTarget(undefined, 'feature'), 'feature')
  assert.equal(resolvePrTarget('   ', 'feature'), 'feature')
  for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, null, {}]) {
    assert.equal(resolvePrTarget(invalid, 'feature'), 'feature', String(invalid))
  }
  assert.equal(resolvePrTarget(undefined, undefined), '')
})

test('evaluatePrReadiness：OPEN + 非 draft + MERGEABLE + 评审通过 + 检查全绿才就绪', () => {
  assert.equal(evaluatePrReadiness(readyInfo()).ready, true)
  assert.equal(evaluatePrReadiness(readyInfo({ reviewDecision: 'APPROVED' })).ready, true)
  assert.equal(evaluatePrReadiness(readyInfo({ reviewDecision: '' })).ready, true, '无评审要求时为空')
  assert.equal(evaluatePrReadiness(readyInfo({ reviewDecision: undefined })).ready, true)
  assert.equal(evaluatePrReadiness(readyInfo({ statusCheckRollup: [] })).ready, true)
  assert.equal(evaluatePrReadiness(readyInfo({ statusCheckRollup: [{ conclusion: 'NEUTRAL' }, { conclusion: 'SKIPPED' }] })).ready, true)
  assert.equal(
    evaluatePrReadiness(readyInfo({ statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS' }] }), {
      allowPendingChecks: true,
    }).ready,
    true,
    'auto 模式可等待待定检查',
  )
})

test('evaluatePrReadiness：未就绪矩阵逐项阻断并说明原因', () => {
  const cases = [
    ['MERGED', { state: 'MERGED' }, /MERGED/u],
    ['CLOSED', { state: 'CLOSED' }, /CLOSED/u],
    ['unknown state', { state: undefined }, /state is unknown/u],
    ['draft', { isDraft: true }, /draft/u],
    ['CONFLICTING', { mergeable: 'CONFLICTING' }, /CONFLICTING/u],
    ['UNKNOWN mergeable', { mergeable: 'UNKNOWN' }, /UNKNOWN/u],
    ['BLOCKED mergeable', { mergeable: 'BLOCKED' }, /BLOCKED/u],
    ['missing mergeable', { mergeable: undefined }, /mergeability is unknown/u],
    ['CHANGES_REQUESTED', { reviewDecision: 'CHANGES_REQUESTED' }, /changes were requested/u],
    ['REVIEW_REQUIRED', { reviewDecision: 'REVIEW_REQUIRED' }, /review is pending/u],
    ['failed check', { statusCheckRollup: [{ name: 'ci', conclusion: 'FAILURE' }] }, /failed/u],
    ['pending check', { statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS' }] }, /pending/u],
  ]
  for (const [label, overrides, pattern] of cases) {
    const result = evaluatePrReadiness(readyInfo(overrides))
    assert.equal(result.ready, false, label)
    assert.match(result.problems.join('; '), pattern, label)
  }
})
