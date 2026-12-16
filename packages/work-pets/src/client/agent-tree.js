export const MAX_AGENTS = 200

export function rootSession(id, byId) {
  const seen = new Set()
  while (byId[id]?.origin === 'subagent' && byId[id].parentId) {
    if (seen.has(id) || seen.size >= MAX_AGENTS) break
    seen.add(id)
    id = byId[id].parentId
  }
  return id
}

export function collectAgents(rootId, projectionOf, limit = MAX_AGENTS) {
  const nodes = []
  const visited = new Set()
  function visit(id, parentId, depth, entry) {
    if (!id || visited.has(id) || nodes.length >= limit) return
    visited.add(id)
    const projection = projectionOf(id)
    nodes.push({
      id, parentId, depth, ready: projection?.state === 'ready',
      createdAt: Number.isFinite(entry?.createdAt) ? entry.createdAt : 0,
      mode: entry?.mode ?? 'unknown',
      name: typeof entry?.name === 'string' ? entry.name : undefined,
      label: typeof entry?.label === 'string' ? entry.label : undefined,
    })
    const catalog = projection?.values?.subagentCatalog
    if (!Array.isArray(catalog) || projection.state === 'migration-required') return
    for (const child of catalog) {
      if (nodes.length >= limit) break
      if (typeof child?.id === 'string' && child.mode !== 'external') visit(child.id, id, depth + 1, child)
    }
  }
  visit(rootId, null, 0)
  return nodes
}

export function pendingRefresh(rootId, projectionOf, sessionOf, nodes = collectAgents(rootId, projectionOf)) {
  return nodes.filter(({ id }) => {
    const state = projectionOf(id)?.state
    return (!state || state === 'idle') && sessionOf(id)?.formatStatus !== 'migration-required'
  }).map(node => node.id)
}

export function childAddress(agent) {
  if (!agent?.parentId || agent.mode === 'external') return undefined
  return { parentSessionId: agent.parentId, childSessionId: agent.id, mode: agent.mode }
}
