// Local-only usage counters and a bounded action audit trail.
// Nothing here stores prompt text, transcripts, audio, credentials or file paths.

import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

export const METRICS_VERSION = 1
export const AUDIT_LIMIT = 100
export const METRICS_RETENTION_DAYS = 30

function localDay(timestamp) {
  const date = new Date(timestamp)
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function emptyDay(date) {
  return {
    date, voiceCalls: 0, voiceErrors: 0, voiceMs: 0, voiceAsrMs: 0, polishUsed: 0, polishSkipped: 0,
    optimizeCalls: 0, optimizeErrors: 0, optimizeMs: 0,
    styleInspected: 0, styleHits: 0, styleWords: 0, commentHits: 0, wordHits: {},
    modeSwitches: 0, featureToggles: 0, modelDownloads: 0,
  }
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
}

function normalizeDay(raw, date) {
  const base = emptyDay(date)
  if (raw === null || typeof raw !== 'object') return base
  for (const key of Object.keys(base)) {
    if (key === 'date' || key === 'wordHits') continue
    base[key] = Math.floor(finite(raw[key]))
  }
  if (raw.wordHits !== null && typeof raw.wordHits === 'object' && !Array.isArray(raw.wordHits)) {
    for (const [word, count] of Object.entries(raw.wordHits)) {
      const value = Math.floor(finite(count))
      if (value > 0 && word.length > 0 && word.length <= 80) base.wordHits[word] = value
    }
  }
  return base
}

async function atomicWrite(file, value) {
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  try {
    await writeFile(temp, JSON.stringify(value), 'utf8')
    // Windows can briefly lock the destination (indexers, antivirus); retry the swap.
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(temp, file)
        break
      } catch (error) {
        if (attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw error
        await new Promise(resolve => setTimeout(resolve, 8 * (attempt + 1)))
      }
    }
  } catch (error) {
    try { await unlink(temp) } catch { /* temp may not exist */ }
    throw error
  }
}

/** Own the local usage store. All failures are swallowed and surfaced as health, never thrown into features. */
export function createMetrics({ directory, now = () => Date.now(), retentionDays = METRICS_RETENTION_DAYS, logger = () => {} } = {}) {
  if (typeof directory !== 'string' || directory.trim() === '') throw new Error('metrics directory is required')
  const file = join(directory, 'metrics.json')
  let days = {}
  let updatedAt = 0
  let health = { ok: true, error: '' }
  let chain = Promise.resolve()

  async function load() {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'))
      if (parsed !== null && typeof parsed === 'object' && parsed.days !== null && typeof parsed.days === 'object') {
        for (const [date, raw] of Object.entries(parsed.days)) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(date)) days[date] = normalizeDay(raw, date)
        }
        updatedAt = finite(parsed.updatedAt)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') logger('warn', 'metrics.load-failed', { code: error?.code || 'PARSE_ERROR' })
    }
  }

  const ready = load()

  function prune(today) {
    const keep = Math.max(1, Math.floor(finite(retentionDays)) || METRICS_RETENTION_DAYS)
    const cutoff = new Date(now())
    cutoff.setHours(0, 0, 0, 0)
    cutoff.setDate(cutoff.getDate() - (keep - 1))
    const oldest = localDay(cutoff.getTime())
    for (const date of Object.keys(days)) if (date < oldest || date > today) delete days[date]
  }

  function mutate(event) {
    const at = finite(event.at) || now()
    const today = localDay(now())
    prune(today)
    const date = localDay(at)
    const day = days[date] ?? (days[date] = emptyDay(date))
    const ok = event.ok !== false
    const ms = finite(event.ms)
    switch (event.kind) {
      case 'voice.process':
        day.voiceCalls += 1
        if (ok) {
          day.voiceMs += ms
          day.voiceAsrMs += finite(event.asrMs)
          if (event.polishUsed === true) day.polishUsed += 1
          if (event.polishSkipped === true) day.polishSkipped += 1
        } else day.voiceErrors += 1
        break
      case 'optimize':
        day.optimizeCalls += 1
        if (ok) day.optimizeMs += ms
        else day.optimizeErrors += 1
        break
      case 'style.inspected':
        day.styleInspected += 1
        if (finite(event.hits) > 0) day.styleHits += 1
        day.styleWords += finite(event.hits)
        day.commentHits += finite(event.commentHits)
        if (Array.isArray(event.words)) {
          for (const word of event.words) {
            if (typeof word !== 'string' || word === '' || word.length > 80) continue
            day.wordHits[word] = (day.wordHits[word] ?? 0) + 1
          }
        }
        break
      case 'mode.select': day.modeSwitches += 1; break
      case 'feature.toggle': day.featureToggles += 1; break
      case 'model.download': day.modelDownloads += 1; break
      default: return false
    }
    updatedAt = now()
    return true
  }

  async function persist() {
    try {
      await mkdir(directory, { recursive: true })
      await atomicWrite(file, { version: METRICS_VERSION, updatedAt, days })
      health = { ok: true, error: '' }
    } catch (error) {
      health = { ok: false, error: error?.code || 'WRITE_FAILED' }
      logger('warn', 'metrics.write-failed', { code: health.error })
    }
  }

  /** Queue one local counter update. Never rejects and never blocks the caller. */
  function record(event) {
    const copy = event !== null && typeof event === 'object' ? { ...event } : {}
    chain = chain.then(ready).then(async () => {
      if (mutate(copy)) await persist()
    }).catch((error) => {
      health = { ok: false, error: error?.code || 'RECORD_FAILED' }
      logger('warn', 'metrics.record-failed', { code: health.error })
    })
    return chain
  }

  async function snapshot(options = {}) {
    await ready
    await chain
    const rangeDays = Math.max(1, Math.min(METRICS_RETENTION_DAYS, Math.floor(finite(options.days)) || 7))
    const current = new Date(now())
    current.setHours(0, 0, 0, 0)
    const series = []
    const wordTotals = new Map()
    const totals = emptyDay('total')
    delete totals.date
    delete totals.wordHits
    for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
      const cursor = new Date(current.getTime())
      cursor.setDate(cursor.getDate() - offset)
      const date = localDay(cursor.getTime())
      const raw = days[date]
      const entry = emptyDay(date)
      if (raw !== undefined) {
        for (const key of Object.keys(entry)) {
          if (key === 'date' || key === 'wordHits') continue
          entry[key] = raw[key]
          if (key in totals) totals[key] += raw[key]
        }
        entry.wordHits = { ...raw.wordHits }
        for (const [word, count] of Object.entries(raw.wordHits)) wordTotals.set(word, (wordTotals.get(word) ?? 0) + count)
      }
      series.push(entry)
    }
    const avg = (sum, count) => (count > 0 ? Math.round(sum / count) : 0)
    return {
      generatedAt: new Date(now()).toISOString(),
      rangeDays,
      today: series[series.length - 1],
      totals,
      series,
      latency: {
        voiceAvgMs: avg(totals.voiceMs, totals.voiceCalls - totals.voiceErrors),
        optimizeAvgMs: avg(totals.optimizeMs, totals.optimizeCalls - totals.optimizeErrors),
        asrAvgMs: avg(totals.voiceAsrMs, totals.voiceCalls - totals.voiceErrors),
      },
      topBannedWords: [...wordTotals.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || a.word.localeCompare(b.word)).slice(0, 8),
      health: { ...health, file: 'metrics.json' },
    }
  }

  async function flush() { await ready; await chain }

  return { record, snapshot, flush, file }
}

/** Bounded newest-first audit list. Summaries are fixed labels, never user content. */
export function createAudit({ directory, now = () => Date.now(), limit = AUDIT_LIMIT, logger = () => {} } = {}) {
  if (typeof directory !== 'string' || directory.trim() === '') throw new Error('audit directory is required')
  const file = join(directory, 'audit.json')
  const max = Math.max(1, Math.min(500, Math.floor(finite(limit)) || AUDIT_LIMIT))
  let entries = []
  let nextId = 1
  let health = { ok: true, error: '' }
  let chain = Promise.resolve()

  const ready = (async () => {
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8'))
      if (parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.entries)) {
        entries = parsed.entries.filter(entry => entry !== null && typeof entry === 'object'
          && typeof entry.action === 'string' && typeof entry.at === 'string').slice(0, max)
        nextId = Math.max(Number.isInteger(parsed.nextId) ? parsed.nextId : 1, entries.length + 1)
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') logger('warn', 'audit.load-failed', { code: error?.code || 'PARSE_ERROR' })
    }
  })()

  async function persist() {
    try {
      await mkdir(directory, { recursive: true })
      await atomicWrite(file, { version: 1, nextId, entries })
      health = { ok: true, error: '' }
    } catch (error) {
      health = { ok: false, error: error?.code || 'WRITE_FAILED' }
      logger('warn', 'audit.write-failed', { code: health.error })
    }
  }

  function record(action, { ok = true, summary = '', code = '' } = {}) {
    const label = typeof action === 'string' ? action.slice(0, 80) : ''
    if (label === '') return chain
    chain = chain.then(ready).then(async () => {
      entries.unshift({
        id: nextId++, at: new Date(now()).toISOString(), action: label, ok: ok !== false,
        summary: typeof summary === 'string' ? summary.slice(0, 160) : '',
        ...(typeof code === 'string' && code !== '' ? { code: code.slice(0, 40) } : {}),
      })
      if (entries.length > max) entries.length = max
      await persist()
    }).catch((error) => {
      health = { ok: false, error: error?.code || 'RECORD_FAILED' }
      logger('warn', 'audit.record-failed', { code: health.error })
    })
    return chain
  }

  async function list({ limit: count } = {}) {
    await ready
    await chain
    const size = Math.max(1, Math.min(max, Math.floor(finite(count)) || 20))
    return { entries: entries.slice(0, size).map(entry => ({ ...entry })), total: entries.length, health: { ...health, file: 'audit.json' } }
  }

  async function flush() { await ready; await chain }

  return { record, list, flush, file }
}
