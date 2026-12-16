/** `workPets` session projection: turn phase and tool category only, no payloads. */
import { CATEGORY_PRIORITY, leadingCategory, toolCategory } from './tool-category.js'

export const PROJECTION_KEY = 'workPets'
export const STATE_VERSION = 1
/** Bounds the call table if results never arrive. */
export const MAX_OPEN_CALLS = 32

const END_KINDS = ['done', 'failed', 'cancelled', 'blocked']
const CALL_ID = /^[\w.:-]{1,128}$/

/** Fold `turn/end.reason.kind` into a coarse outcome. */
export function endKind(reason) {
  switch (reason?.kind) {
    case 'completed':
    case 'forked': return 'done'
    case 'error':
    case 'max-tokens': return 'failed'
    case 'aborted':
    case 'interrupted': return 'cancelled'
    case 'blocked': return 'blocked'
    default: return 'failed'
  }
}

const isTime = value => Number.isSafeInteger(value) && value >= 0
const nullable = check => value => value === null || check(value)

function strictObject(fields, name) {
  return {
    parse(value) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError(`${name}: not an object`)
      for (const key of Object.keys(value)) if (!Object.hasOwn(fields, key)) throw new TypeError(`${name}: unexpected field ${key}`)
      for (const [key, check] of Object.entries(fields)) {
        if (!check(value[key])) throw new TypeError(`${name}: invalid ${key}`)
      }
      return value
    },
  }
}

const isCategory = value => CATEGORY_PRIORITY.includes(value)
const isCalls = value => typeof value === 'object' && value !== null && !Array.isArray(value)
  && Object.keys(value).length <= MAX_OPEN_CALLS
  && Object.entries(value).every(([id, category]) => CALL_ID.test(id) && isCategory(category))

export const stateSchema = strictObject({
  turn: value => typeof value === 'boolean',
  since: nullable(isTime),
  calls: isCalls,
  ended: nullable(value => END_KINDS.includes(value)),
  endedAt: nullable(isTime),
}, 'workPets state')

export const viewSchema = strictObject({
  active: value => typeof value === 'boolean',
  since: nullable(isTime),
  tool: nullable(isCategory),
  parallel: value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_OPEN_CALLS,
  ended: nullable(value => END_KINDS.includes(value)),
  endedAt: nullable(isTime),
}, 'workPets view')

const IDLE = Object.freeze({ turn: false, since: null, calls: Object.freeze({}), ended: null, endedAt: null })

/** Initial state for an empty log. */
export const init = () => IDLE

/**
 * Pure fold. Unrelated events return the same reference.
 * @param {object} state - prior state.
 * @param {{type: string, time: number, data: any}} event - committed event.
 */
export function apply(state, event) {
  const time = isTime(event?.time) ? event.time : 0
  switch (event?.type) {
    case 'turn/start':
      return { turn: true, since: time, calls: {}, ended: null, endedAt: null }
    case 'turn/end':
      // since 保留回合开始时间，便于算本回合耗时。
      return { turn: false, since: state.since, calls: {}, ended: endKind(event.data?.reason), endedAt: time }
    case 'tool/call': {
      const id = event.data?.callId
      if (!state.turn || typeof id !== 'string' || !CALL_ID.test(id) || id in state.calls) return state
      if (Object.keys(state.calls).length >= MAX_OPEN_CALLS) return state
      // Store only the category; the name and arguments stay out of the state.
      return { ...state, calls: { ...state.calls, [id]: toolCategory(event.data.name) } }
    }
    case 'tool/result': {
      const id = event.data?.message?.toolCallId
      if (typeof id !== 'string' || !(id in state.calls)) return state
      const { [id]: _done, ...calls } = state.calls
      return { ...state, calls }
    }
    default:
      return state
  }
}

const views = new WeakMap()

/** State → wire view; same state yields the same view reference. */
export function view(state) {
  const cached = views.get(state)
  if (cached !== undefined) return cached
  const categories = Object.values(state.calls)
  const next = {
    active: state.turn,
    since: state.since,
    tool: state.turn ? leadingCategory(categories) : null,
    parallel: state.turn ? categories.length : 0,
    ended: state.ended,
    endedAt: state.endedAt,
  }
  views.set(state, next)
  return next
}

/** Definition for `ctx.sessionProjections.register`. */
export const workPetsProjection = {
  key: PROJECTION_KEY,
  stateSchema,
  stateVersion: STATE_VERSION,
  init,
  apply,
  wire: { viewSchema, view },
}
