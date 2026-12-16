export const SUB_SEATS = ['sub1', 'sub2', 'sub3', 'sub4', 'sub5']
const TOOL_ACTIONS = { terminal: 'terminal', write: 'write', read: 'read', net: 'net', work: 'work' }

export function activityOf(status, view) {
  const waiting = status?.pendingInteraction !== undefined && status?.pendingInteraction !== null
  const running = status?.running ?? view?.active ?? false
  const active = waiting || running === true
  const tool = view?.tool ?? null
  let action = 'idle'
  if (waiting) action = 'wait'
  else if (active && !view?.active) action = 'preparing'
  else if (active) action = tool === null ? 'think' : (TOOL_ACTIONS[tool] ?? 'work')
  return {
    active,
    action,
    waiting,
    parallel: active && view?.active ? view.parallel : 0,
    since: active && !view?.active ? null : (view?.since ?? null),
    ended: active ? null : (view?.ended ?? null),
  }
}

export function planSeats(previous, candidates) {
  const wanted = new Set(candidates)
  const seats = {}
  const seated = new Set()
  for (const seat of SUB_SEATS) {
    const id = previous?.[seat] ?? null
    if (id !== null && wanted.has(id) && !seated.has(id)) {
      seats[seat] = id
      seated.add(id)
    } else seats[seat] = null
  }
  const overflow = []
  for (const id of wanted) {
    if (seated.has(id)) continue
    const free = SUB_SEATS.find(seat => seats[seat] === null)
    if (free === undefined) overflow.push(id)
    else {
      seats[free] = id
      seated.add(id)
    }
  }
  return { seats, overflow }
}

export function sameSeats(a, b) {
  return SUB_SEATS.every(seat => (a?.[seat] ?? null) === (b?.[seat] ?? null))
}
