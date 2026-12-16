import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  currentWorkspace,
  recentWorkspaceSessions,
  sessionStatusKey,
} from '../src/client/session-panel.js'

const workspace = {
  workspaceId: 'project-1',
  title: 'Project',
  path: 'C:/private/project',
  sessionIds: ['old', 'subagent', 'blank', 'recent', 'waiting'],
}

const sessions = {
  byId: {
    old: { id: 'old', displayTitle: 'Old', origin: 'user', blank: false, updatedAt: 10 },
    subagent: { id: 'subagent', displayTitle: 'Child', origin: 'subagent', blank: false, updatedAt: 50 },
    blank: { id: 'blank', displayTitle: 'Draft', origin: 'user', blank: true, updatedAt: 80 },
    recent: { id: 'recent', displayTitle: 'Recent', origin: 'user', blank: false, updatedAt: 90 },
    waiting: { id: 'waiting', displayTitle: 'Waiting', origin: 'user', blank: false, updatedAt: 100 },
  },
}

test('the current session resolves to its registered workspace', () => {
  const snapshot = { items: [workspace] }
  assert.equal(currentWorkspace(snapshot, 'recent'), workspace)
  assert.equal(currentWorkspace(snapshot, 'missing'), null)
})

test('recent sessions omit blanks, archived sessions, and subagents', () => {
  const status = new Map([
    ['recent', { running: true, completionUnread: true }],
    ['waiting', { running: true, pendingInteraction: { kind: 'question' } }],
  ])
  const rows = recentWorkspaceSessions(
    workspace,
    sessions,
    status,
    ['old'],
  )
  assert.deepEqual(rows.map(row => [row.id, row.statusKey]), [
    ['waiting', 'sessionWaiting'],
    ['recent', 'sessionRunning'],
  ])
})

test('recent session list applies its limit after filtering and sorting', () => {
  const extendedWorkspace = {
    ...workspace,
    sessionIds: ['s1', 's2', 's3', 's4', 's5'],
  }
  const extendedSessions = {
    byId: Object.fromEntries(extendedWorkspace.sessionIds.map((id, index) => [
      id,
      { id, displayTitle: id, origin: 'user', blank: false, updatedAt: index },
    ])),
  }
  assert.deepEqual(
    recentWorkspaceSessions(extendedWorkspace, extendedSessions, new Map(), [], 3).map(row => row.id),
    ['s5', 's4', 's3'],
  )
})

test('session status prioritizes pending interaction, then running, then unread completion', () => {
  assert.equal(
    sessionStatusKey({ running: false }, { running: true, pendingInteraction: {}, completionUnread: true }),
    'sessionWaiting',
  )
  assert.equal(
    sessionStatusKey({ running: false }, { running: true, completionUnread: true }),
    'sessionRunning',
  )
  assert.equal(
    sessionStatusKey({ running: false }, { completionUnread: true, completionFailed: true }),
    'sessionFailed',
  )
  assert.equal(sessionStatusKey({ running: false }, {}), 'sessionRecent')
})
