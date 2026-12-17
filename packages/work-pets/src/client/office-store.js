import { childAddress, collectAgents, pendingRefresh, rootSession } from './agent-tree.js'
import { activityOf, planSeats } from './seat-plan.js'

const CONCURRENCY = 4
const MAX_REFRESH_ATTEMPTS = 3
const RETRY_BASE_MS = 250

function todoCount(items) {
  if (!Array.isArray(items) || !items.length) return null
  let done = 0
  for (const item of items) {
    if (item?.status === 'completed') done++
    else if (item?.status !== 'pending' && item?.status !== 'in_progress') return null
  }
  return { done, total: items.length }
}

function describeOffice(sessionId, list, statuses, previous, failed) {
  const { byId, projectionsBySession } = list
  const rootId = rootSession(sessionId, byId)
  const projection = id => projectionsBySession[id]
  const agents = collectAgents(rootId, projection)
  const pending = pendingRefresh(rootId, projection, id => byId[id], agents)
  const active = []
  const outcomes = new Map()
  let error = false
  let loading = false
  for (const agent of agents) {
    const { id } = agent
    const data = projection(id)
    const values = data?.values
    const view = values?.workPets ?? byId[id]?.projectionValues?.workPets
    const unavailable = data?.state === 'migration-required' || data?.state === 'error'
      || byId[id]?.formatStatus === 'migration-required' || failed.has(id)
    if (unavailable) error = true
    else if (!agent.ready && !view) loading = true
    const status = statuses.get(id)
    const running = status?.running ?? (list.ids?.includes(id) ? byId[id]?.running : undefined)
    const activity = activityOf({ running, pendingInteraction: status?.pendingInteraction }, view)
    if (activity.active) {
      const todos = view?.active ? todoCount(values?.todos) : null
      active.push({ agent, activity, todos })
    } else if (view?.ended) {
      outcomes.set(id, { ended: view.ended, since: view.since })
    }
  }

  const root = active.find(item => item.agent.id === rootId)
  const children = active.filter(item => item !== root)
  const plan = planSeats(previous?.rootId === rootId ? previous.seats : {}, children.map(item => item.agent.id))
  const seats = { main: root?.agent.id ?? null, ...plan.seats }
  const busy = new Map(active.map(item => [item.agent.id, item]))
  const office = { rootId, busy, seats, overflow: plan.overflow, outcomes, loading, error }
  const signature = JSON.stringify([rootId, active, seats, [...outcomes], loading, error])
  return { office, pending, signature }
}

/** Root keeps only outcomes that need user action; subagents keep all results. */
export function shouldShowCompletionNotice(agent, ended) {
  if (agent?.depth !== 0) return true
  return ended === 'failed' || ended === 'blocked'
}

/** Only subagents have a separate session to open. */
export function shouldOfferSessionJump(agent) {
  return childAddress(agent) !== undefined
}

/** Keep only the newest notice per agent, capped to a short stack. */
export function mergeCompletionNotices(current, incoming, limit = 3) {
  if (incoming.length === 0) return current
  const seen = new Set()
  const next = []
  for (const notice of [...incoming, ...current]) {
    const id = notice.agent?.id
    if (id !== undefined) {
      if (seen.has(id)) continue
      seen.add(id)
    }
    next.push(notice)
    if (next.length >= limit) break
  }
  return next
}

/** Drop notices whose agent is busy again or whose outcome has moved on. */
export function pruneCompletionNotices(notices, office) {
  const next = notices.filter(notice => {
    const id = notice.agent?.id
    if (office.busy.has(id)) return false
    const outcome = office.outcomes.get(id)
    return outcome !== undefined && outcome.ended === notice.ended && outcome.since === notice.since
  })
  return next.length === notices.length ? notices : next
}

export function createOfficeStore(sessionId, sessions, statusSource) {
  let snapshot
  let pending = []
  let signature
  const attempted = new Set()
  const attempts = new Map()
  const failed = new Set()
  const retryTimers = new Map()
  let inflight = 0
  const listeners = new Set()
  let dispose

  function clearRefreshState(id) {
    attempted.delete(id)
    attempts.delete(id)
    failed.delete(id)
    const timer = retryTimers.get(id)
    if (timer !== undefined) clearTimeout(timer)
    retryTimers.delete(id)
  }

  function updateSnapshot() {
    const list = sessions.list.getSnapshot()
    for (const id of new Set([...attempted, ...attempts.keys(), ...failed, ...retryTimers.keys()])) {
      if (list.projectionsBySession[id]?.state === 'ready') clearRefreshState(id)
    }
    const model = describeOffice(
      sessionId, list, statusSource.getSnapshot(), snapshot, failed,
    )
    pending = model.pending
    if (signature !== model.signature) {
      snapshot = model.office
      signature = model.signature
    }
  }

  updateSnapshot()

  function getSnapshot() {
    return snapshot
  }

  function refresh() {
    if (!listeners.size) return
    const previous = snapshot
    updateSnapshot()
    if (previous !== snapshot) for (const listener of listeners) listener()
    for (const id of pending) {
      if (inflight >= CONCURRENCY || !listeners.size) break
      if (attempted.has(id) || retryTimers.has(id)) continue
      const attempt = attempts.get(id) ?? 0
      if (attempt >= MAX_REFRESH_ATTEMPTS) continue
      attempted.add(id)
      attempts.set(id, attempt + 1)
      inflight++
      Promise.resolve().then(() => {
        if (listeners.size && pending.includes(id)) return sessions.refreshProjections(id)
        attempted.delete(id)
        attempts.delete(id)
      }).catch(() => {
        failed.add(id)
        attempted.delete(id)
        const count = attempts.get(id) ?? MAX_REFRESH_ATTEMPTS
        if (listeners.size && count < MAX_REFRESH_ATTEMPTS && !retryTimers.has(id)) {
          const timer = setTimeout(() => {
            retryTimers.delete(id)
            refresh()
          }, RETRY_BASE_MS * count)
          retryTimers.set(id, timer)
        }
      }).finally(() => {
        inflight--
        refresh()
      })
    }
  }

  function subscribe(listener) {
    listeners.add(listener)
    if (listeners.size === 1) {
      const offList = sessions.list.subscribe(refresh)
      const offStatus = statusSource.subscribe(refresh)
      dispose = () => { offList(); offStatus() }
      refresh()
    }
    return () => {
      listeners.delete(listener)
      if (!listeners.size) {
        dispose()
        for (const timer of retryTimers.values()) clearTimeout(timer)
        retryTimers.clear()
      }
    }
  }
  return { getSnapshot, subscribe }
}
