import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createMetrics, createAudit } from '../src/observability.js'

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'assist-observability-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('metrics aggregates daily voice, optimize and style counters and persists atomically', async (t) => {
  const directory = await tempDir(t)
  let clock = new Date(2026, 6, 10, 9, 0, 0).getTime()
  const metrics = createMetrics({ directory, now: () => clock })
  const secretText = 'private prompt text never stored'
  await metrics.record({ kind: 'voice.process', ok: true, ms: 1200, asrMs: 900, polishUsed: true, polishSkipped: false, text: secretText })
  await metrics.record({ kind: 'voice.process', ok: false, ms: 50, asrMs: 0, code: 'ASR_TIMEOUT' })
  await metrics.record({ kind: 'optimize', ok: true, ms: 800 })
  await metrics.record({ kind: 'optimize', ok: false, ms: 200 })
  await metrics.record({ kind: 'style.inspected', hits: 2, words: ['赋能', '闭环'], commentHits: 1 })
  await metrics.record({ kind: 'style.inspected', hits: 1, words: ['闭环'], commentHits: 0 })
  await metrics.record({ kind: 'style.inspected', hits: 0, words: [], commentHits: 0 })
  await metrics.record({ kind: 'mode.select' })
  await metrics.record({ kind: 'feature.toggle' })
  await metrics.record({ kind: 'unknown.event' })

  const snapshot = await metrics.snapshot({ days: 7 })
  assert.equal(snapshot.rangeDays, 7)
  assert.equal(snapshot.series.length, 7)
  assert.equal(snapshot.series[0].date, '2026-07-04')
  assert.equal(snapshot.series[6].date, '2026-07-10')
  assert.equal(snapshot.series[0].voiceCalls, 0, 'days without records are zero, not invented')
  const today = snapshot.today
  assert.equal(today.voiceCalls, 2)
  assert.equal(today.voiceErrors, 1)
  assert.equal(today.polishUsed, 1)
  assert.equal(today.voiceMs, 1200, 'failed calls do not inflate latency sums')
  assert.equal(today.voiceAsrMs, 900)
  assert.equal(today.optimizeCalls, 2)
  assert.equal(today.optimizeErrors, 1)
  assert.equal(today.optimizeMs, 800, 'only successful optimize latency is accumulated')
  assert.equal(today.styleInspected, 3)
  assert.equal(today.styleHits, 2, 'messages containing at least one banned word')
  assert.equal(today.styleWords, 3, 'total occurrences across messages')
  assert.equal(today.commentHits, 1)
  assert.equal(today.modeSwitches, 1)
  assert.equal(today.featureToggles, 1)
  assert.equal(snapshot.latency.voiceAvgMs, 1200, 'failed calls are excluded from average latency')
  assert.equal(snapshot.latency.optimizeAvgMs, 800)
  assert.equal(snapshot.latency.asrAvgMs, 900)
  assert.deepEqual(snapshot.topBannedWords, [{ word: '闭环', count: 2 }, { word: '赋能', count: 1 }])
  assert.equal(snapshot.health.ok, true)

  const onDisk = await readFile(join(directory, 'metrics.json'), 'utf8')
  assert.equal(onDisk.includes(secretText), false, 'prompt text is never persisted')
  assert.equal(JSON.parse(onDisk).days['2026-07-01'], undefined, 'retention keeps at most 30 days')

  const reloaded = createMetrics({ directory, now: () => clock })
  const after = await reloaded.snapshot({ days: 1 })
  assert.equal(after.today.voiceCalls, 2, 'a new instance reads the persisted counters')
  assert.equal(after.today.optimizeCalls, 2)
})

test('metrics prunes expired days, resets corrupt storage safely and never throws into callers', async (t) => {
  const directory = await tempDir(t)
  let clock = new Date(2026, 5, 1, 12, 0, 0).getTime()
  const metrics = createMetrics({ directory, now: () => clock })
  await metrics.record({ kind: 'voice.process', ok: true, ms: 10, asrMs: 5 })
  clock = new Date(2026, 6, 15, 12, 0, 0).getTime()
  const later = await metrics.snapshot({ days: 7 })
  assert.equal(later.series.every(day => day.voiceCalls === 0), true, 'old counters fall outside the window')
  await metrics.record({ kind: 'optimize', ok: true, ms: 20 })
  const saved = JSON.parse(await readFile(join(directory, 'metrics.json'), 'utf8'))
  assert.deepEqual(Object.keys(saved.days), ['2026-07-15'], 'expired daily buckets are removed')
  await metrics.flush()

  await writeFile(join(directory, 'metrics.json'), '{broken', 'utf8')
  const recovered = createMetrics({ directory, now: () => clock })
  const snapshot = await recovered.snapshot({ days: 7 })
  assert.equal(snapshot.today.optimizeCalls, 0)
  await recovered.record({ kind: 'mode.select' })
  assert.equal(recovered.file, join(directory, 'metrics.json'))
  assert.equal((await recovered.snapshot({ days: 1 })).today.modeSwitches, 1)
})

test('audit keeps newest entries first, bounds the ring and survives reload', async (t) => {
  const directory = await tempDir(t)
  let clock = new Date(2026, 6, 10, 9, 0, 0).getTime()
  const audit = createAudit({ directory, now: () => clock, limit: 3 })
  for (let index = 1; index <= 5; index += 1) {
    clock += 1000
    await audit.record('feature.toggle', { ok: index !== 4, summary: `记录 ${index}` })
  }
  const page = await audit.list({ limit: 20 })
  assert.equal(page.total, 3, 'the in-memory and persisted ring never exceeds its bound')
  assert.deepEqual(page.entries.map(entry => entry.summary), ['记录 5', '记录 4', '记录 3'])
  assert.equal(page.entries[1].ok, false)
  assert.equal(page.health.ok, true)

  const reloaded = createAudit({ directory, now: () => clock, limit: 3 })
  const restored = await reloaded.list({ limit: 10 })
  assert.deepEqual(restored.entries.map(entry => entry.summary), ['记录 5', '记录 4', '记录 3'])
  await reloaded.record('mode.select', { summary: '记录 6' })
  const next = await reloaded.list({ limit: 2 })
  assert.deepEqual(next.entries.map(entry => entry.summary), ['记录 6', '记录 5'])
  assert.equal(new Set(next.entries.map(entry => entry.id)).size, next.entries.length, 'ids stay unique after reload')
})

test('audit tolerates corrupt storage, ignores empty actions and records failures with codes', async (t) => {
  const directory = await tempDir(t)
  await writeFile(join(directory, 'audit.json'), 'not-json', 'utf8')
  const audit = createAudit({ directory, now: () => Date.now(), limit: 2 })
  await audit.record('', { summary: 'ignored' })
  await audit.record('voice.failed', { ok: false, code: 'ASR_TIMEOUT' })
  const page = await audit.list()
  assert.equal(page.entries.length, 1)
  assert.equal(page.entries[0].action, 'voice.failed')
  assert.equal(page.entries[0].ok, false)
  assert.equal(page.entries[0].code, 'ASR_TIMEOUT')
  assert.equal(page.health.ok, true)
})
