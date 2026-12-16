// 六个原创物种：正面坐姿的头、身、尾和脸部特征。
import { P } from './palette.mjs'

const CX = 15.5 // 32 宽单元的水平中心

export const SPECIES = {
  capybara: {
    base: '#a8754e', shade: '#7f5537', light: '#c99b72', line: '#3b2618',
    head: { rx: 9, ry: 6, cy: 12 }, eyeY: 10, eyeGap: 4,
    face(c, hy, s) {
      c.ellipse(CX, hy + 3, 5, 2.5, s.shade)
      c.rect(14, hy + 2, 1, 1, s.line)
      c.rect(17, hy + 2, 1, 1, s.line)
    },
    ears(c, hy, s) {
      c.ellipse(9, hy - 5, 1.5, 1.5, s.shade)
      c.ellipse(22, hy - 5, 1.5, 1.5, s.shade)
    },
  },
  owl: {
    base: '#8a7563', shade: '#65523f', light: '#e2d3b4', line: '#2e241c', eye: '#ffcf3d', beak: '#e98a2c',
    head: { rx: 9, ry: 7, cy: 12 }, eyeY: 11, eyeGap: 4, bigEyes: true,
    ears(c, hy, s) {
      c.pattern(6, hy - 8, ['x...', 'xx..', 'xxx.'], { x: s.shade })
      c.pattern(22, hy - 8, ['...x', '..xx', '.xxx'], { x: s.shade })
    },
    face(c, hy, s) {
      c.ellipse(11.5, hy - 1, 3, 3, s.light)
      c.ellipse(19.5, hy - 1, 3, 3, s.light)
      c.pattern(15, hy + 2, ['xx', 'xx', '..'], { x: s.beak })
    },
    belly(c, s) {
      c.ellipse(CX, 25, 5, 5, s.light)
      for (const [x, y] of [[13, 23], [17, 23], [15, 26], [19, 26], [12, 26]]) c.px(x, y, s.shade)
    },
  },
  beaver: {
    base: '#8f5a2c', shade: '#673e1c', light: '#d9b58a', line: '#2f1d0e', tooth: '#fbf7ee',
    head: { rx: 8, ry: 6.5, cy: 12 }, eyeY: 10, eyeGap: 3.5,
    ears(c, hy, s) {
      c.ellipse(9, hy - 5, 2, 2, s.shade)
      c.ellipse(22, hy - 5, 2, 2, s.shade)
    },
    face(c, hy, s) {
      c.ellipse(CX, hy + 3, 4, 2.5, s.light)
      c.rect(15, hy + 1, 2, 1, s.line)
      c.rect(15, hy + 4, 2, 2, s.tooth)
    },
    tail(c, s) {
      c.ellipse(26, 24, 3.5, 5, '#4f3a2c')
      for (let y = 20; y <= 28; y += 2) c.hline(24, 28, y, '#3d2c20')
    },
  },
  fox: {
    base: '#e07b2f', shade: '#ad5419', light: '#f6ecdc', line: '#3a1d0c', tip: '#4b2a17',
    head: { rx: 8, ry: 6, cy: 12 }, eyeY: 11, eyeGap: 3.5,
    ears(c, hy, s) {
      c.pattern(7, hy - 10, ['x....', 'xx...', 'xtx..', 'xttx.', 'xxxxx'], { x: s.base, t: s.tip })
      c.pattern(20, hy - 10, ['....x', '...xx', '..xtx', '.xttx', 'xxxxx'], { x: s.base, t: s.tip })
    },
    face(c, hy, s) {
      c.ellipse(11.5, hy + 2, 3.5, 2.5, s.light)
      c.ellipse(19.5, hy + 2, 3.5, 2.5, s.light)
      c.rect(15, hy + 2, 2, 1, s.line)
    },
    tail(c, s) {
      c.ellipse(5, 24, 4, 5, s.base)
      c.ellipse(4, 20, 2.5, 2, s.light)
    },
  },
  frog: {
    base: '#6cb35b', shade: '#457f37', light: '#d3e8a0', line: '#1f3a19', cheek: '#f29a9a',
    head: { rx: 9.5, ry: 5.5, cy: 13 }, eyeY: 8, eyeGap: 4.5, bulge: true,
    ears(c, hy, s) {
      c.ellipse(11, hy - 5, 3, 3, s.base)
      c.ellipse(20, hy - 5, 3, 3, s.base)
    },
    face(c, hy, s) {
      c.hline(12, 19, hy + 2, s.line)
      c.px(11, hy + 1, s.line)
      c.px(20, hy + 1, s.line)
      c.px(9, hy + 1, s.cheek)
      c.px(22, hy + 1, s.cheek)
    },
  },
  duck: {
    base: '#f3d24c', shade: '#cfa425', light: '#fbeaa0', line: '#4a3510', beak: '#f08a24',
    head: { rx: 7, ry: 6.5, cy: 11 }, eyeY: 10, eyeGap: 3,
    ears(c, hy, s) {
      c.pattern(14, hy - 9, ['.x.', 'x.x', '.x.'], { x: s.base })
    },
    face(c, hy, s) {
      c.ellipse(CX, hy + 3, 4, 1.5, s.beak)
      c.hline(13, 18, hy + 3, '#c4661a')
    },
  },
}

// 眼睛：open 加高光，closed 一横，happy 弯眼，sad 下垂。dx/dy 是视线偏移。
export function drawEyes(c, s, hy, eyes = 'open', dx = 0, dy = 0) {
  const y = hy - (s.head.cy - s.eyeY)
  for (const side of [-1, 1]) {
    const x = Math.round(CX + side * s.eyeGap - 0.5)
    if (s.bulge) c.ellipse(x + 0.5, y, 2, 2, P.paper)
    if (s.bigEyes) c.ellipse(x + 0.5, y, 2, 2, s.eye)
    if (eyes === 'open') {
      c.rect(x + dx, y - 1 + dy, 2, 2, s.line)
      if (!s.bigEyes && !s.bulge) continue
      c.px(x + dx, y - 1 + dy, P.paper)
    } else if (eyes === 'closed') {
      c.hline(x - 1, x + 2, y, s.line)
    } else if (eyes === 'happy') {
      c.px(x - 1, y, s.line); c.px(x, y - 1, s.line); c.px(x + 1, y - 1, s.line); c.px(x + 2, y, s.line)
    } else if (eyes === 'sad') {
      c.hline(x, x + 1, y, s.line)
      c.px(side < 0 ? x - 1 : x + 2, y + 1, s.line)
    }
  }
}

export const CENTER_X = CX
