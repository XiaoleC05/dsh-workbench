// 无抗锯齿 RGBA 画布。颜色一律 '#rrggbb'，只有全透明和全不透明。

export function rgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export class Canvas {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.data = new Uint8Array(width * height * 4)
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height
  }

  opaque(x, y) {
    return this.inside(x, y) && this.data[(y * this.width + x) * 4 + 3] !== 0
  }

  px(x, y, color) {
    x = Math.round(x)
    y = Math.round(y)
    if (!this.inside(x, y)) return
    const i = (y * this.width + x) * 4
    if (color === null) {
      this.data.fill(0, i, i + 4)
      return
    }
    const [r, g, b] = rgb(color)
    this.data[i] = r
    this.data[i + 1] = g
    this.data[i + 2] = b
    this.data[i + 3] = 255
  }

  rect(x, y, w, h, color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, color)
  }

  hline(x0, x1, y, color) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.px(x, y, color)
  }

  vline(x, y0, y1, color) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.px(x, y, color)
  }

  // 中心可为半像素，便于偶数宽度对称。
  ellipse(cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx - 0.5) / (rx + 0.5)
        const dy = (y + 0.5 - cy - 0.5) / (ry + 0.5)
        if (dx * dx + dy * dy <= 1) this.px(x, y, color)
      }
    }
  }

  line(x0, y0, x1, y1, color, size = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1)
    const dx = Math.abs(x1 - x0)
    const dy = -Math.abs(y1 - y0)
    const sx = x0 < x1 ? 1 : -1
    const sy = y0 < y1 ? 1 : -1
    let err = dx + dy
    const off = Math.floor((size - 1) / 2)
    for (;;) {
      this.rect(x0 - off, y0 - off, size, size, color)
      if (x0 === x1 && y0 === y1) break
      const e2 = 2 * err
      if (e2 >= dy) { err += dy; x0 += sx }
      if (e2 <= dx) { err += dx; y0 += sy }
    }
  }

  // 按字符图绘制，'.' 和空格透明。
  pattern(x, y, rows, colors) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]]
        if (c) this.px(x + i, y + j, c)
      }
    })
  }

  // 四邻域描边：透明像素若邻接不透明像素则涂成描边色。
  outline(color) {
    const marks = []
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.opaque(x, y)) continue
        if (this.opaque(x - 1, y) || this.opaque(x + 1, y) || this.opaque(x, y - 1) || this.opaque(x, y + 1)) marks.push([x, y])
      }
    }
    for (const [x, y] of marks) this.px(x, y, color)
    return this
  }

  blit(src, dx = 0, dy = 0) {
    for (let y = 0; y < src.height; y++) {
      for (let x = 0; x < src.width; x++) {
        const i = (y * src.width + x) * 4
        if (src.data[i + 3] === 0) continue
        const tx = x + dx
        const ty = y + dy
        if (!this.inside(tx, ty)) continue
        const j = (ty * this.width + tx) * 4
        this.data.set(src.data.subarray(i, i + 4), j)
      }
    }
    return this
  }

  scaled(k) {
    const out = new Canvas(this.width * k, this.height * k)
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const i = (Math.floor(y / k) * this.width + Math.floor(x / k)) * 4
        out.data.set(this.data.subarray(i, i + 4), (y * out.width + x) * 4)
      }
    }
    return out
  }

  colors() {
    const set = new Set()
    for (let i = 0; i < this.data.length; i += 4) {
      if (this.data[i + 3]) set.add((this.data[i] << 16) | (this.data[i + 1] << 8) | this.data[i + 2])
    }
    return set
  }
}
