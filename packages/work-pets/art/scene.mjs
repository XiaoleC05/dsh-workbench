// 办公室背景 204×160 和 68×30 的桌子。
import { Canvas } from './lib/canvas.mjs'
import { P } from './palette.mjs'

export const SCENE_W = 204
export const SCENE_H = 160
export const CELL_W = 68
export const CELL_H = 62
export const SEATS = [
  { id: 'main', role: 'main', species: 'capybara', x: 0, y: 36 },
  { id: 'sub1', role: 'sub', species: 'owl', x: 68, y: 36 },
  { id: 'sub2', role: 'sub', species: 'beaver', x: 136, y: 36 },
  { id: 'sub3', role: 'sub', species: 'fox', x: 0, y: 98 },
  { id: 'sub4', role: 'sub', species: 'frog', x: 68, y: 98 },
  { id: 'sub5', role: 'sub', species: 'duck', x: 136, y: 98 },
]

const S = {
  wall: '#e8dcc2', wallDot: '#ddd0b3', base: '#8a6142', baseTop: '#a77a55',
  floorA: '#c19566', floorB: '#b38759', seam: '#9c7249',
  frame: '#f6f1e4', frameShade: '#c9bfa8', sky: '#9ed6f0', skyLow: '#c6e8f4', cloud: '#ffffff',
  cork: '#c98f55', corkDark: '#a56f3c', noteA: '#ffe27a', noteB: '#9fe0c4', noteC: '#f7a8b8',
  door: '#9b6438', doorDark: '#6e4425', doorLight: '#b57a4a',
  pot: '#c8643f', potDark: '#9a4a2c', leaf: '#4f9e5a', leafDark: '#357441',
  chair: '#4d5b78', chairDark: '#36405a', chairLight: '#6b7a99',
  clock: '#fbfbf7',
}

function wall(c) {
  c.rect(0, 0, SCENE_W, 33, S.wall)
  for (let y = 3; y < 31; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < SCENE_W; x += 6) c.px(x, y, S.wallDot)
  c.rect(0, 33, SCENE_W, 3, S.base)
  c.hline(0, SCENE_W - 1, 33, S.baseTop)
}

function windowPane(c, x, y, w, h) {
  c.rect(x - 2, y - 2, w + 4, h + 4, S.frame)
  c.rect(x, y, w, h, S.sky)
  c.rect(x, y + h - 5, w, 5, S.skyLow)
  c.rect(x + 4, y + 4, 8, 2, S.cloud); c.rect(x + 6, y + 3, 4, 1, S.cloud)
  c.rect(x + 24, y + 9, 7, 2, S.cloud); c.rect(x + 26, y + 8, 3, 1, S.cloud)
  c.vline(x + w / 2, y, y + h - 1, S.frame)
  c.hline(x, x + w - 1, y + h / 2, S.frame)
  c.hline(x - 3, x + w + 2, y + h + 2, S.frameShade)
}

function board(c, x, y) {
  c.rect(x - 1, y - 1, 46, 20, S.corkDark)
  c.rect(x, y, 44, 18, S.cork)
  for (let i = 0; i < 12; i++) c.px(x + 3 + ((i * 7) % 40), y + 2 + ((i * 5) % 14), S.corkDark)
  const notes = [[3, 3, S.noteA], [14, 5, S.noteB], [26, 2, S.noteC], [35, 7, S.noteA], [8, 11, S.noteC], [21, 11, S.noteA]]
  for (const [dx, dy, col] of notes) {
    c.rect(x + dx, y + dy, 7, 6, col)
    c.hline(x + dx + 1, x + dx + 5, y + dy + 2, S.frameShade)
    c.hline(x + dx + 1, x + dx + 4, y + dy + 4, S.frameShade)
    c.px(x + dx + 3, y + dy, P.red)
  }
}

function clockFace(c, x, y) {
  c.ellipse(x, y, 5, 5, S.doorDark)
  c.ellipse(x, y, 4, 4, S.clock)
  c.vline(x, y - 3, y, P.ink)
  c.hline(x, x + 2, y, P.ink)
}

function door(c, x) {
  c.rect(x - 2, 3, 26, 30, S.doorDark)
  c.rect(x, 5, 22, 28, S.door)
  c.rect(x + 3, 8, 7, 10, S.doorLight); c.rect(x + 12, 8, 7, 10, S.doorLight)
  c.rect(x + 3, 21, 7, 9, S.doorLight); c.rect(x + 12, 21, 7, 9, S.doorLight)
  c.rect(x + 18, 19, 2, 2, P.brass)
}

function plant(c, x, y) {
  c.ellipse(x + 3, y - 6, 4, 5, S.leafDark)
  c.ellipse(x + 1, y - 8, 3, 4, S.leaf)
  c.ellipse(x + 6, y - 9, 3, 4, S.leaf)
  c.ellipse(x + 4, y - 13, 2, 3, S.leaf)
  c.rect(x, y - 2, 8, 7, S.pot)
  c.rect(x - 1, y - 3, 10, 2, S.potDark)
}

function floor(c) {
  for (let y = 36; y < SCENE_H; y++) {
    const band = Math.floor((y - 36) / 6)
    const col = band % 2 ? S.floorB : S.floorA
    c.hline(0, SCENE_W - 1, y, (y - 36) % 6 === 5 ? S.seam : col)
  }
  for (let band = 0; band < 21; band++) {
    const y0 = 36 + band * 6
    for (let x = band % 2 ? 17 : 40; x < SCENE_W; x += 47) c.vline(x, y0, y0 + 4, S.seam)
  }
}

function chair(c, seat) {
  const x = seat.x + 19
  const y = seat.y + 10
  c.rect(x - 1, y - 1, 32, 27, S.chairDark)
  c.rect(x, y, 30, 25, S.chair)
  c.hline(x + 2, x + 27, y + 2, S.chairLight)
  c.vline(x + 2, y + 2, y + 20, S.chairLight)
}

export function renderScene() {
  const c = new Canvas(SCENE_W, SCENE_H)
  wall(c)
  windowPane(c, 12, 6, 40, 20)
  board(c, 78, 7)
  clockFace(c, 140, 14)
  door(c, 174)
  floor(c)
  plant(c, 157, 31)
  for (const seat of SEATS) chair(c, seat)
  return c
}

const D = {
  top: '#d7a56d', topEdge: '#e8bf8a', front: '#a8713f', frontDark: '#83542c', leg: '#6b4424',
  lampOff: '#7c7f86', lampOn: '#ffd75e', laptop: '#c3c9d3', laptopDark: '#8a919d',
  logoOff: '#9aa1ac', logoOn: '#8ff0ff', ledOff: '#4a3a2a', ledOn: '#6be38a',
  plate: '#f2e3b3', star: '#e9a21c',
}

export function renderDesk(role, lit) {
  const c = new Canvas(CELL_W, 30)
  c.rect(1, 0, 66, 9, D.top)
  c.hline(1, 66, 8, D.topEdge)
  c.rect(1, 9, 66, 15, D.front)
  c.hline(1, 66, 9, D.frontDark)
  c.rect(4, 12, 16, 9, D.frontDark); c.rect(5, 13, 14, 7, D.front); c.hline(9, 14, 16, D.frontDark)
  c.rect(48, 12, 16, 9, D.frontDark); c.rect(49, 13, 14, 7, D.front); c.hline(54, 59, 16, D.frontDark)
  c.rect(2, 24, 4, 6, D.leg); c.rect(62, 24, 4, 6, D.leg)
  c.outline('#4a2e17')

  // 台灯：左侧低矮
  c.rect(5, 6, 6, 1, D.laptopDark)
  c.vline(8, 2, 5, D.laptopDark)
  c.rect(4, 0, 8, 2, lit ? D.lampOn : D.lampOff)
  if (lit) { c.px(3, 3, D.lampOn); c.px(12, 3, D.lampOn); c.px(2, 5, D.lampOn); c.px(13, 5, D.lampOn) }

  // 笔记本背面：右侧，屏幕朝向动物
  c.rect(53, 0, 12, 7, D.laptop)
  c.rect(53, 7, 12, 1, D.laptopDark)
  c.rect(58, 2, 2, 2, lit ? D.logoOn : D.logoOff)

  c.rect(31, 21, 6, 2, lit ? D.ledOn : D.ledOff)
  if (role === 'main') {
    c.rect(26, 11, 16, 8, D.frontDark)
    c.rect(27, 12, 14, 6, D.plate)
    c.pattern(31, 12, ['..x..', '.xxx.', 'xxxxx', '.x.x.', '.....'], { x: D.star })
    c.px(30, 16, D.star); c.px(38, 16, D.star)
  }
  return c
}
