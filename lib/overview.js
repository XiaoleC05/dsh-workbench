// Runtime summary registry shared by Workbench and optional plugin providers.
const DEFAULT_TIMEOUT_MS = 2500
const TIMEOUT = Symbol('timeout')

function timeoutValue(ms) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(TIMEOUT), ms)
  })
}

export function createOverviewRegistry(options = {}) {
  const providers = new Map()
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : DEFAULT_TIMEOUT_MS
  return {
    register(id, read) {
      if (typeof id !== 'string' || !id.trim() || typeof read !== 'function') throw new TypeError('summary provider requires an id and a read function')
      providers.set(id, read)
      return () => { if (providers.get(id) === read) providers.delete(id) }
    },
    list() { return [...providers.keys()] },
    async collect() {
      const rows = await Promise.all([...providers].map(async ([id, read]) => {
        try {
          const data = await Promise.race([Promise.resolve().then(() => read()), timeoutValue(timeoutMs)])
          if (data === TIMEOUT) return { id, ok: false, error: 'timeout' }
          return { id, ok: true, data: data ?? null }
        } catch (error) {
          return { id, ok: false, error: error instanceof Error ? error.message : String(error) }
        }
      }))
      return rows.sort((a, b) => a.id.localeCompare(b.id))
    },
  }
}