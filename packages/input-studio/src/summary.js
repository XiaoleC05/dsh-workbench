// In-memory call counters for the optional Workbench summary.
// Events carry outcomes only; no prompt text, transcript or audio is counted.

const KINDS = Object.freeze({
  optimize: 'optimize',
  'voice.process': 'voice',
  'model.download': 'modelPrepare',
})

/**
 * Simple counters fed by the host's observe callback.
 * @returns {{record: (event: unknown) => void, snapshot: () => {optimize: number, voice: number, modelPrepare: number, total: number, lastKind: string, lastAt: number|null}, reset: () => void}}
 */
export function createCallCounters() {
  const counts = { optimize: 0, voice: 0, modelPrepare: 0, total: 0 }
  let lastKind = ''
  let lastAt = null
  return {
    record(event) {
      if (event === null || typeof event !== 'object') return
      const key = KINDS[event.kind]
      if (key === undefined) return
      counts[key] += 1
      counts.total += 1
      lastKind = key
      lastAt = Date.now()
    },
    snapshot() {
      return { ...counts, lastKind, lastAt }
    },
    reset() {
      counts.optimize = 0
      counts.voice = 0
      counts.modelPrepare = 0
      counts.total = 0
      lastKind = ''
      lastAt = null
    },
  }
}
