import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mergeCompletionNotices,
  pruneCompletionNotices,
  shouldOfferSessionJump,
  shouldShowCompletionNotice,
} from '../src/client/office-store.js'

const root = { id: 'root', depth: 0, parentId: null, mode: 'unknown' }
const child = { id: 'child', depth: 1, parentId: 'root', mode: 'one-shot' }
const agent = id => ({ id, depth: 1, parentId: 'root', mode: 'one-shot' })

function notice(who, ended, since = 1) {
  return { key: who.id + '/' + ended + '/' + since, rootId: 'root', agent: who, ended, since }
}

function office({ busy = [], outcomes = [] } = {}) {
  return {
    busy: new Map(busy.map(id => [id, {}])),
    outcomes: new Map(outcomes),
  }
}

test('root suppresses ordinary completion; children keep every outcome', () => {
  assert.equal(shouldShowCompletionNotice(root, 'done'), false)
  assert.equal(shouldShowCompletionNotice(root, 'cancelled'), false)
  assert.equal(shouldShowCompletionNotice(root, 'failed'), true)
  assert.equal(shouldShowCompletionNotice(root, 'blocked'), true)
  for (const ended of ['done', 'failed', 'cancelled', 'blocked']) {
    assert.equal(shouldShowCompletionNotice(child, ended), true)
  }
})

test('only agents with a separate session offer the jump action', () => {
  assert.equal(shouldOfferSessionJump(root), false)
  assert.equal(shouldOfferSessionJump(child), true)
  assert.equal(shouldOfferSessionJump({ ...child, mode: 'external' }), false)
  assert.equal(shouldOfferSessionJump(undefined), false)
})

test('completion notices keep only the newest per agent and cap the stack', () => {
  const oldA = notice(agent('a'), 'done', 1)
  const oldB = notice(agent('b'), 'done', 1)
  const newA = notice(agent('a'), 'failed', 2)
  const noticeC = notice(agent('c'), 'done', 2)
  const noticeD = notice(agent('d'), 'done', 2)
  const first = mergeCompletionNotices([oldA, oldB], [newA, noticeC])
  assert.deepEqual(first.map(item => item.key), [newA.key, noticeC.key, oldB.key])
  const capped = mergeCompletionNotices(first, [noticeD])
  assert.deepEqual(capped.map(item => item.key), [noticeD.key, newA.key, noticeC.key])
  const unchanged = [oldA]
  assert.equal(mergeCompletionNotices(unchanged, []), unchanged)
})

test('completion notices clear when an agent is busy again or its outcome moves on', () => {
  const childDone = notice(child, 'done', 10)
  const other = notice(agent('other'), 'done', 10)
  const busy = office({
    busy: ['child'],
    outcomes: [['other', { ended: 'done', since: 10 }]],
  })
  assert.deepEqual(pruneCompletionNotices([childDone, other], busy).map(item => item.key), [other.key])
  const changed = office({ outcomes: [['other', { ended: 'failed', since: 20 }]] })
  assert.deepEqual(pruneCompletionNotices([other], changed), [])
  const missing = office({})
  assert.deepEqual(pruneCompletionNotices([other], missing), [])
  const same = office({ outcomes: [['other', { ended: 'done', since: 10 }]] })
  const kept = [other]
  assert.equal(pruneCompletionNotices(kept, same), kept)
})

test('a new turn clears the old notice before the next outcome can add one', () => {
  let notices = mergeCompletionNotices([], [notice(child, 'done', 1)])
  notices = pruneCompletionNotices(notices, office({ busy: ['child'] }))
  assert.deepEqual(notices, [])
  const failedAgain = notice(child, 'failed', 2)
  notices = mergeCompletionNotices(notices, [failedAgain])
  assert.deepEqual(notices.map(item => item.key), [failedAgain.key])
  const doneAgain = notice(child, 'done', 3)
  const movedOn = office({ outcomes: [['child', { ended: 'done', since: 3 }]] })
  notices = mergeCompletionNotices(pruneCompletionNotices(notices, movedOn), [doneAgain])
  assert.deepEqual(notices.map(item => item.key), [doneAgain.key])
})

test('root failure or blocked notice stays single and ends with its outcome', () => {
  assert.equal(shouldShowCompletionNotice(root, 'failed'), true)
  const failed = notice(root, 'failed', 4)
  let notices = mergeCompletionNotices([], [failed])
  assert.deepEqual(notices.map(item => item.key), [failed.key])
  assert.equal(shouldOfferSessionJump(notices[0].agent), false)
  notices = pruneCompletionNotices(notices, office({ busy: ['root'] }))
  assert.deepEqual(notices, [])
})
