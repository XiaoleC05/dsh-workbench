#!/usr/bin/env node
// 生成 assets/ 与 art/preview/。--check 只比对不写盘，有差异退出 1。
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Canvas } from '../art/lib/canvas.mjs'
import { encodePng } from '../art/lib/png.mjs'
import { renderFrame } from '../art/figure.mjs'
import { ACTIONS } from '../art/actions.mjs'
import { SPECIES } from '../art/animals.mjs'
import { renderScene, renderDesk, SEATS, SCENE_W, SCENE_H, CELL_W, CELL_H } from '../art/scene.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS = join(ROOT, 'assets')
const PREVIEW = join(ROOT, 'art', 'preview')
const FRAME = 32
const COLS = 6
const BUDGET = 450 * 1024
const MAX_COLORS = 24
const SPRITE_DX = 18
const SPRITE_DY = 4
const DESK_DY = 32

function sheet(speciesId) {
  const c = new Canvas(FRAME * COLS, FRAME * ACTIONS.length)
  ACTIONS.forEach((action, row) => {
    action.frames.forEach((pose, col) => c.blit(renderFrame(speciesId, pose), col * FRAME, row * FRAME))
    if (action.loop) c.blit(renderFrame(speciesId, action.frames[0]), 4 * FRAME, row * FRAME)
  })
  return c
}

function manifest() {
  return {
    version: 1,
    frame: { width: FRAME, height: FRAME },
    scene: {
      width: SCENE_W,
      height: SCENE_H,
      back: 'scene-back.png',
      seats: SEATS.map(s => ({
        id: s.id,
        role: s.role,
        species: s.species,
        x: s.x,
        y: s.y,
        width: CELL_W,
        height: CELL_H,
        sprite: { x: s.x + SPRITE_DX, y: s.y + SPRITE_DY },
        desk: {
          x: s.x, y: s.y + DESK_DY, width: CELL_W, height: 30,
          off: `desk-${s.role}-off.png`, on: `desk-${s.role}-on.png`,
        },
      })),
    },
    actions: Object.fromEntries(ACTIONS.map((a, row) => [a.id, { row, frames: a.frames.length, fps: a.fps, loop: a.loop }])),
    animals: Object.fromEntries(Object.keys(SPECIES).map(id => [id, { sheet: `animals/${id}.png` }])),
  }
}

// 预览：全员亮灯 + 动作样例，放大 4 倍。
function previewOffice(sheets, desks, back) {
  const demo = ['write', 'read', 'terminal', 'net', 'wait', 'cheer']
  const c = new Canvas(SCENE_W, SCENE_H).blit(back)
  SEATS.forEach((s, i) => {
    const row = ACTIONS.findIndex(a => a.id === demo[i])
    const cell = new Canvas(FRAME, FRAME)
    const src = sheets[s.species]
    for (let y = 0; y < FRAME; y++) for (let x = 0; x < FRAME; x++) {
      const k = ((row * FRAME + y) * src.width + x) * 4
      cell.data.set(src.data.subarray(k, k + 4), (y * FRAME + x) * 4)
    }
    c.blit(cell, s.x + SPRITE_DX, s.y + SPRITE_DY)
    c.blit(desks[`${s.role}-on`], s.x, s.y + DESK_DY)
  })
  return c.scaled(4)
}

function build() {
  const files = new Map()
  const errors = []
  const back = renderScene()
  files.set('assets/scene-back.png', encodePng(back))
  const desks = {}
  for (const role of ['main', 'sub']) for (const lit of [false, true]) {
    const key = `${role}-${lit ? 'on' : 'off'}`
    desks[key] = renderDesk(role, lit)
    files.set(`assets/desk-${key}.png`, encodePng(desks[key]))
  }
  const sheets = {}
  for (const id of Object.keys(SPECIES)) {
    sheets[id] = sheet(id)
    const n = sheets[id].colors().size
    if (n > MAX_COLORS) errors.push(`${id}: ${n} colors > ${MAX_COLORS}`)
    files.set(`assets/animals/${id}.png`, encodePng(sheets[id]))
  }
  files.set('assets/manifest.json', Buffer.from(JSON.stringify(manifest(), null, 2) + '\n'))
  files.set('art/preview/office.png', encodePng(previewOffice(sheets, desks, back)))
  const sheetPreview = new Canvas(FRAME * COLS * 6, FRAME * ACTIONS.length)
  Object.keys(SPECIES).forEach((id, i) => sheetPreview.blit(sheets[id], i * FRAME * COLS, 0))
  files.set('art/preview/sheets.png', encodePng(sheetPreview.scaled(2)))
  return { files, errors }
}

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

const check = process.argv.includes('--check')
const { files, errors } = build()
let total = 0
for (const [rel, buf] of files) if (rel.startsWith('assets/')) total += buf.length
if (total > BUDGET) errors.push(`assets total ${total} B > ${BUDGET} B`)

if (check) {
  for (const [rel, buf] of files) {
    const p = join(ROOT, rel)
    if (!existsSync(p) || !readFileSync(p).equals(buf)) errors.push(`stale: ${rel}`)
  }
  const expected = new Set([...files.keys()].filter(k => k.startsWith('assets/')))
  for (const p of walk(ASSETS)) {
    const rel = relative(ROOT, p).replaceAll('\\', '/')
    if (!expected.has(rel)) errors.push(`unexpected: ${rel}`)
  }
} else {
  for (const [rel, buf] of files) {
    const p = join(ROOT, rel)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, buf)
  }
  mkdirSync(PREVIEW, { recursive: true })
}

console.log(`assets: ${[...files.keys()].filter(k => k.startsWith('assets/')).length} files, ${total} B / ${BUDGET} B`)
if (errors.length) {
  for (const e of errors) console.error(e)
  process.exit(1)
}
