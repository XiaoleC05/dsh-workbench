// 九个动作行，每行 4 帧姿势。道具和手只画在 y 0–27。
import { P } from './palette.mjs'

const L = 10 // 左手默认 x
const R = 21 // 右手默认 x

const keyboard = c => {
  c.rect(7, 25, 18, 3, P.keys)
  for (let x = 8; x < 24; x += 2) c.px(x, 26, P.metal)
}

const book = (c, page) => {
  c.rect(8, 21, 7, 6, P.paper)
  c.rect(16, 21, 7, 6, P.paper)
  c.vline(15, 21, 27, P.woodDark)
  for (let y = 22; y <= 25; y += 2) {
    c.hline(9, 13, y, P.paperLine)
    c.hline(17, 21, y, P.paperLine)
  }
  if (page) c.rect(16, 21, 3, 6, '#e3ddcb')
}

const magnifier = (c, x, y) => {
  c.ellipse(x, y, 2.5, 2.5, P.brass)
  c.ellipse(x, y, 1.5, 1.5, P.glass)
  c.line(x + 2, y + 2, x + 4, y + 4, P.woodDark, 2)
}

const hammer = (c, x, y, up) => {
  c.line(x, y, x + (up ? 2 : 4), y - (up ? 5 : 2), P.wood, 1)
  c.rect(x + (up ? 0 : 3), y - (up ? 7 : 4), 4, 3, P.metalDark)
}

const controlBox = c => {
  c.rect(4, 22, 9, 6, P.metalDark)
  c.rect(5, 23, 7, 3, '#1d2b24')
}

const telescope = (c, dir, y) => {
  const x0 = dir < 0 ? 12 : 19
  c.line(x0, y, x0 + dir * 9, y - 3, P.brass, 3)
  c.line(x0 + dir * 9, y - 3, x0 + dir * 11, y - 4, P.metalDark, 3)
}

const crate = (c, y) => {
  c.rect(10, y, 12, 8, P.wood)
  c.hline(10, 21, y + 3, P.woodDark)
  c.vline(15, y, y + 7, P.woodDark)
  c.vline(16, y, y + 7, P.woodDark)
}

const sign = (c, x, y) => {
  c.vline(x + 3, y + 7, y + 12, P.woodDark)
  c.rect(x, y, 8, 7, P.paper)
  c.rect(x + 3, y + 1, 2, 3, P.red)
  c.rect(x + 3, y + 5, 2, 1, P.red)
}

const sparkle = (c, x, y, big) => {
  c.px(x, y, P.yellow)
  if (!big) return
  c.px(x - 1, y, P.yellow); c.px(x + 1, y, P.yellow)
  c.px(x, y - 1, P.yellow); c.px(x, y + 1, P.yellow)
}

const drop = (c, x, y) => {
  c.px(x, y, P.glass)
  c.rect(x - 1, y + 1, 3, 2, P.glass)
}

export const ACTIONS = [
  {
    id: 'think', fps: 3, loop: true,
    frames: [0, 1, 2, 3].map(f => ({
      bob: f === 2 ? 1 : 0,
      eyes: f === 3 ? 'closed' : 'open',
      look: [1, -1],
      hx: f === 1 || f === 2 ? 1 : 0,
      arms: [[L, 26], [R - 1, 18]],
      fx: c => { for (let i = 0; i <= Math.min(f, 2); i++) c.rect(23 + i * 3, 4 - i * 1, 2, 2, P.paper) },
    })),
  },
  {
    id: 'read', fps: 4, loop: true,
    frames: [0, 1, 2, 3].map(f => ({
      look: [0, 1],
      under: c => book(c, f === 3),
      arms: [[8, 25], [R, 22]],
      over: c => magnifier(c, 10 + f * 3, 22),
    })),
  },
  {
    id: 'write', fps: 6, loop: true,
    frames: [0, 1, 2, 3].map(f => ({
      look: [0, 1],
      bob: f % 2,
      under: keyboard,
      arms: [[L, f % 2 ? 23 : 25], [R, f % 2 ? 25 : 23]],
    })),
  },
  {
    id: 'terminal', fps: 6, loop: true,
    frames: [0, 1, 2, 3].map(f => ({
      look: [-1, 1],
      under: controlBox,
      arms: [[8, 23], [R + 1, f < 2 ? 18 : 22]],
      over: c => {
        hammer(c, R + 1, f < 2 ? 18 : 22, f < 2)
        if (f === 3) { c.px(27, 15, P.yellow); c.px(29, 17, P.yellow); c.px(28, 13, P.yellow) }
        if (f % 2) c.rect(6, 24, 3, 1, P.green)
      },
    })),
  },
  {
    id: 'net', fps: 4, loop: true,
    frames: [0, 1, 2, 3].map(f => {
      const dir = f < 2 ? -1 : 1
      return {
        hx: dir,
        look: [dir, 0],
        arms: dir < 0 ? [[6, 15], [13, 17]] : [[18, 17], [25, 15]],
        over: c => telescope(c, dir, 15 - (f % 2)),
      }
    }),
  },
  {
    id: 'work', fps: 5, loop: true,
    frames: [0, 1, 2, 3].map(f => {
      const y = [23, 21, 20, 21][f]
      return {
        bob: f === 0 ? 1 : 0,
        arms: [[10, y + 3], [21, y + 3]],
        under: c => crate(c, y),
      }
    }),
  },
  {
    id: 'wait', fps: 3, loop: true,
    frames: [0, 1, 2, 3].map(f => {
      const sway = [0, 1, 0, -1][f]
      return {
        look: [0, -1],
        arms: [[L, 26], [R + 2 + sway, 9]],
        over: c => sign(c, 20 + sway, 0),
      }
    }),
  },
  {
    id: 'cheer', fps: 6, loop: false,
    frames: [0, 1, 2, 3].map(f => {
      const up = [20, 13, 8, 8][f]
      return {
        bob: f === 1 ? -1 : 0,
        hy: f >= 2 ? -1 : 0,
        eyes: f >= 1 ? 'happy' : 'open',
        arms: [[5, up], [26, up]],
        fx: c => {
          if (f >= 2) { sparkle(c, 3, 3, true); sparkle(c, 28, 3, true) }
          if (f === 3) { sparkle(c, 15, 1, false); sparkle(c, 8, 1, false); sparkle(c, 23, 1, false) }
        },
      }
    }),
  },
  {
    id: 'fail', fps: 4, loop: false,
    frames: [0, 1, 2, 3].map(f => ({
      hy: [0, 1, 2, 2][f],
      eyes: f === 0 ? 'open' : 'sad',
      look: [0, 1],
      arms: [[9, 26], [22, 26]],
      fx: c => { if (f >= 2) drop(c, 25, f === 2 ? 4 : 6) },
    })),
  },
]
