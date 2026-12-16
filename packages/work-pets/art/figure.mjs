// 把物种和姿势合成为一个 32×32 帧。每层单独描边，叠出轮廓分层。
import { Canvas } from './lib/canvas.mjs'
import { SPECIES, drawEyes, CENTER_X as CX } from './animals.mjs'
import { P } from './palette.mjs'

const SIZE = 32

function layer(draw, line) {
  const c = new Canvas(SIZE, SIZE)
  draw(c)
  if (line) c.outline(line)
  return c
}

function arm(c, s, from, to) {
  c.line(from[0], from[1], to[0], to[1], s.base, 3)
  c.ellipse(to[0], to[1], 1.5, 1.5, s.shade)
}

// pose: { bob, hy, hx, eyes, look, arms: [left, right], under, over, fx }
export function renderFrame(speciesId, pose) {
  const s = SPECIES[speciesId]
  const bob = pose.bob ?? 0
  const hx = pose.hx ?? 0
  const hy = s.head.cy + (pose.hy ?? 0) + bob
  const ctx = { s, hy, hx, bob }
  const out = new Canvas(SIZE, SIZE)

  if (s.tail) out.blit(layer(c => s.tail(c, s), s.line), 0, bob)

  out.blit(layer(c => {
    c.ellipse(CX, 24, 9, 8, s.base)
    if (s.belly) s.belly(c, s)
    else c.ellipse(CX, 25, 5, 5, s.light)
  }, s.line), 0, bob)

  out.blit(layer(c => {
    s.ears(c, s.head.cy, s)
    c.ellipse(CX, s.head.cy, s.head.rx, s.head.ry, s.base)
    s.face(c, s.head.cy, s)
    const look = pose.look ?? [0, 0]
    drawEyes(c, s, s.head.cy, pose.eyes ?? 'open', look[0], look[1])
  }, s.line), hx, hy - s.head.cy)

  if (pose.under) out.blit(layer(c => pose.under(c, ctx), P.ink))

  const [left, right] = pose.arms ?? [[CX - 6, 26], [CX + 6, 26]]
  out.blit(layer(c => {
    if (left) arm(c, s, [CX - 6, 20 + bob], left)
    if (right) arm(c, s, [CX + 6, 20 + bob], right)
  }, s.line))

  if (pose.over) out.blit(layer(c => pose.over(c, ctx), P.ink))
  if (pose.fx) pose.fx(out, ctx)
  return out
}
