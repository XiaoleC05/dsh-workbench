export function currentWorkspace(snapshot, sessionId) {
  if (typeof sessionId !== 'string' || !Array.isArray(snapshot?.items)) return null
  return snapshot.items.find(workspace =>
    Array.isArray(workspace?.sessionIds) && workspace.sessionIds.includes(sessionId),
  ) ?? null
}

export function sessionStatusKey(summary, status) {
  if (status?.pendingInteraction !== undefined && status.pendingInteraction !== null) {
    return 'sessionWaiting'
  }
  if (status?.running ?? summary?.running) return 'sessionRunning'
  if (status?.completionUnread) {
    return status.completionFailed ? 'sessionFailed' : 'sessionDone'
  }
  return 'sessionRecent'
}

export function recentWorkspaceSessions(
  workspace,
  sessionList,
  statuses,
  archivedSessionIds = [],
  limit = 4,
) {
  if (!Array.isArray(workspace?.sessionIds) || !sessionList?.byId) return []
  const archived = new Set(archivedSessionIds)
  const rows = workspace.sessionIds
    .map(id => {
      const summary = sessionList.byId[id]
      if (!summary) return null
      return { summary, status: statuses?.get?.(id) ?? null }
    })
    .filter(row => row
      && row.summary.origin !== 'subagent'
      && row.summary.blank !== true
      && !archived.has(row.summary.id))
    .sort((a, b) =>
      (b.summary.updatedAt ?? 0) - (a.summary.updatedAt ?? 0)
      || a.summary.id.localeCompare(b.summary.id),
    )
    .slice(0, Math.max(0, limit))
  return rows.map(({ summary, status }) => ({
    ...summary,
    statusKey: sessionStatusKey(summary, status),
  }))
}
