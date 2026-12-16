import assert from 'node:assert/strict'
import { test } from 'node:test'

/**
 * Palette regressions against the tokens the desktop host actually exposes.
 * Values are copied from @deepseek-ai/dsh-client-ui-theme design-platform.css:
 * light body rules and dark body[data-ds-dark-theme] rules are merged.
 */
const THEMES = {
  light: {
    label: '浅色',
    tokens: {
      '--dsw-alias-bg-base': 'rgb(255,255,255)',
      '--dsw-alias-bg-layer-1': 'rgb(255,255,255)',
      '--dsw-alias-bg-layer-2': 'rgb(255,255,255)',
      '--dsw-alias-bg-layer-3': 'rgb(255,255,255)',
      '--dsw-alias-bg-overlay': 'rgb(233,236,242)',
      '--dsw-alias-bg-mask-1': 'rgba(0,0,0,.24)',
      '--dsw-alias-border-l1': 'rgba(0,0,0,.04)',
      '--dsw-alias-border-l2': 'rgba(0,0,0,.1)',
      '--dsw-specific-sidebar-fill': 'rgb(249,250,251)',
      '--dsw-alias-label-primary': 'rgb(15,17,21)',
      '--dsw-alias-label-secondary': 'rgb(97,102,107)',
      '--dsw-alias-label-tertiary': 'rgb(129,133,140)',
      '--dsw-alias-label-primary-foreground': 'rgb(255,255,255)',
      '--dsw-alias-brand-primary': 'rgb(15,17,21)',
      '--dsw-alias-button-primary-fill': 'rgb(15,17,21)',
      '--dsw-alias-button-primary-hover': 'rgb(67,69,74)',
      '--dsw-alias-button-info-fill': 'rgb(65,118,230)',
      '--dsw-alias-state-success-primary': 'rgb(34,197,94)',
      '--dsw-alias-state-warn-primary': 'rgb(245,158,11)',
      '--dsw-alias-state-error-primary': 'rgb(236,19,19)',
      '--dsw-alias-interactive-bg-hover-solid': 'rgb(240,242,245)',
    },
  },
  dark: {
    label: '深色',
    tokens: {
      '--dsw-alias-bg-base': 'rgb(21,21,23)',
      '--dsw-alias-bg-layer-1': 'rgb(35,35,36)',
      '--dsw-alias-bg-layer-2': 'rgb(44,44,46)',
      '--dsw-alias-bg-layer-3': 'rgb(53,53,55)',
      '--dsw-alias-bg-overlay': 'rgb(97,102,107)',
      '--dsw-alias-bg-mask-1': 'rgba(0,0,0,.5)',
      '--dsw-alias-border-l1': 'rgba(255,255,255,.06)',
      '--dsw-alias-border-l2': 'rgba(255,255,255,.12)',
      '--dsw-specific-sidebar-fill': 'rgb(27,27,28)',
      '--dsw-alias-label-primary': 'rgb(249,250,251)',
      '--dsw-alias-label-secondary': 'rgb(207,211,214)',
      '--dsw-alias-label-tertiary': 'rgb(173,178,184)',
      '--dsw-alias-label-primary-foreground': 'rgb(15,17,21)',
      '--dsw-alias-brand-primary': 'rgb(249,250,251)',
      '--dsw-alias-button-primary-fill': 'rgb(249,250,251)',
      '--dsw-alias-button-primary-hover': 'rgb(235,238,242)',
      '--dsw-alias-button-info-fill': 'rgb(122,170,255)',
      '--dsw-alias-state-success-primary': 'rgb(34,197,94)',
      '--dsw-alias-state-warn-primary': 'rgb(245,158,11)',
      '--dsw-alias-state-error-primary': 'rgb(242,90,90)',
      '--dsw-alias-interactive-bg-hover-solid': 'rgb(44,44,46)',
    },
  },
}

// Node does not provide the browser module loader used by client surfaces.
const registrations = []
globalThis.window = {
  __ModuleLoader__: { load(definition) { registrations.push(definition) } },
  isSecureContext: true,
  localStorage: { removeItem() {} },
  addEventListener() {},
  removeEventListener() {},
}
globalThis.document = {
  querySelector() { return null },
  getElementById() { return null },
  createElement() { return { dataset: {}, textContent: '' } },
  head: { appendChild() {} },
  addEventListener() {},
  removeEventListener() {},
}
const React = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) { return { type, props: props ?? {}, children } },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
  useEffect() {},
  useRef(initial) { return { current: initial } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
}
function requireStub(name) {
  if (name === 'react') return React
  if (name === 'react-dom') return { createPortal() { return null } }
  throw new Error(`unexpected browser dependency: ${name}`)
}
async function load(path) {
  const before = registrations.length
  await import(path)
  const definition = registrations[before]
  assert.ok(definition, `missing module registration: ${path}`)
  return definition.factory(requireStub)
}

const hub = await load('../src/client/hub-assist.js')
const answer = await load('../src/client/answer-mode.js')
const desktop = await load('../src/client/desktop-settings.js')
const pro = await load('../src/pro-prompt/client.js')
const CSS = {
  hub: hub.__test.CSS,
  answer: answer.__test.CSS,
  desktop: desktop.__test.CSS,
  pro: pro.__test.CSS,
}

function splitTopLevel(text, separator = ',') {
  const parts = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1
    else if (text[index] === ')') depth -= 1
    else if (text[index] === separator && depth === 0) {
      parts.push(text.slice(start, index).trim())
      start = index + 1
    }
  }
  parts.push(text.slice(start).trim())
  return parts
}

const ruleCache = new Map()
function declarations(css) {
  if (ruleCache.has(css)) return ruleCache.get(css)
  const rules = new Map()
  const variables = {}
  for (const match of css.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const entries = {}
    for (const part of match[2].split(';')) {
      const colon = part.indexOf(':')
      if (colon < 0) continue
      const name = part.slice(0, colon).trim()
      const value = part.slice(colon + 1).trim()
      if (!name) continue
      entries[name] = value
      if (/^--(?:ah|pp|am)-/u.test(name)) variables[name] = value
    }
    for (const raw of splitTopLevel(match[1])) {
      const selector = raw.trim()
      if (!selector || selector.startsWith('@')) continue
      rules.set(selector, { ...(rules.get(selector) ?? {}), ...entries })
    }
  }
  const cached = { rules, variables }
  ruleCache.set(css, cached)
  return cached
}

function channel(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) throw new Error(`not a color channel: ${value}`)
  return number
}

function parseColor(value) {
  const text = value.trim().toLowerCase()
  if (text === 'transparent') return [0, 0, 0, 0]
  if (text === 'black') return [0, 0, 0, 1]
  if (text === 'white') return [255, 255, 255, 1]
  if (/^#[0-9a-f]{3,8}$/u.test(text)) {
    const hex = text.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      return [...[...hex].map(char => parseInt(char + char, 16)), hex.length === 4 ? parseInt([...hex][3] + [...hex][3], 16) / 255 : 1]
    }
    if (hex.length === 6 || hex.length === 8) {
      return [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16)).concat(hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1)
    }
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/u)
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/u).filter(Boolean)
    if (parts.length < 3) throw new Error(`invalid rgb: ${value}`)
    return [channel(parts[0]), channel(parts[1]), channel(parts[2]), parts[3] === undefined ? 1 : channel(parts[3])]
  }
  throw new Error(`unsupported color: ${value}`)
}

function resolve(value, env, depth = 0) {
  if (depth > 30) throw new Error(`color expression too deep: ${value}`)
  const text = value.trim()
  if (/^(?:var|color-mix)\(/u.test(text) === false) return parseColor(text)
  if (text.startsWith('var(')) {
    assert.ok(text.endsWith(')'), `unclosed var(): ${value}`)
    const inner = text.slice(4, -1)
    const args = splitTopLevel(inner)
    const name = args[0]
    if (Object.hasOwn(env, name)) return resolve(env[name], env, depth + 1)
    if (args.length > 1) return resolve(args.slice(1).join(','), env, depth + 1)
    throw new Error(`undefined color token: ${name}`)
  }
  assert.ok(text.startsWith('color-mix(') && text.endsWith(')'), `invalid color-mix: ${value}`)
  const args = splitTopLevel(text.slice(10, -1))
  assert.equal(args[0].replace(/\s+/gu, ' ').trim(), 'in srgb', `unsupported color space: ${args[0]}`)
  assert.equal(args.length, 3, `color-mix needs two colors: ${value}`)
  const operands = args.slice(1).map(part => {
    const percent = part.match(/\s+([0-9.]+)%\s*$/u)
    return { text: percent ? part.slice(0, percent.index) : part, weight: percent ? Number(percent[1]) / 100 : undefined }
  })
  let first = operands[0].weight
  let second = operands[1].weight
  if (first === undefined && second === undefined) {
    first = 0.5
    second = 0.5
  } else if (first === undefined) first = 1 - second
  else if (second === undefined) second = 1 - first
  const total = first + second
  assert.ok(total > 0 && Math.abs(total - 1) < 1e-6, `unsupported color-mix weights: ${value}`)
  const a = resolve(operands[0].text, env, depth + 1)
  const b = resolve(operands[1].text, env, depth + 1)
  const alpha = first * a[3] + second * b[3]
  if (alpha === 0) return [0, 0, 0, 0]
  return [0, 1, 2].map(index => (first * a[3] * a[index] + second * b[3] * b[index]) / alpha).concat(alpha)
}

function envFor(css, theme) {
  return { ...theme.tokens, ...declarations(css).variables }
}

function resolved(css, theme, selector, property) {
  const rule = declarations(css).rules.get(selector)
  assert.ok(rule, `missing CSS rule: ${selector}`)
  assert.ok(Object.hasOwn(rule, property), `missing ${property} on ${selector}`)
  return resolve(rule[property], envFor(css, theme))
}

function over(foreground, background) {
  const alpha = foreground[3]
  return [0, 1, 2].map(index => foreground[index] * alpha + background[index] * (1 - alpha)).concat(1)
}

function opaque(color, underneath) {
  return color[3] >= 1 - 1e-9 ? color : over(color, underneath)
}

function luminance(color) {
  const channels = color.slice(0, 3).map(value => {
    const v = value / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function ratio(foreground, background) {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function formatted(color) {
  return `rgba(${color.map(value => Math.round(value * 100) / 100).join(', ')})`
}

function assertContrast(css, theme, foregroundSelector, backgroundSelector, minimum, options = {}) {
  const {
    foregroundProperty = 'color',
    backgroundProperty = 'background',
    under = '--dsw-alias-bg-base',
    opacity = 1,
  } = options
  const base = resolve(`var(${under})`, envFor(css, theme))
  let background = resolved(css, theme, backgroundSelector, backgroundProperty)
  background = opaque(background, base)
  let foreground = resolved(css, theme, foregroundSelector, foregroundProperty)
  if (opacity !== 1) foreground = [...foreground.slice(0, 3), foreground[3] * opacity]
  foreground = opaque(foreground, background)
  const result = ratio(foreground, background)
  const where = `${theme.label} ${foregroundSelector} ${foregroundProperty} on ${backgroundSelector} ${backgroundProperty}`
  assert.ok(result + 1e-9 >= minimum, `${where}: ${result.toFixed(2)}:1 < ${minimum}:1 (${formatted(foreground)} on ${formatted(background)})`)
}

function assertHostContrast(css, theme, selector, property, hostToken, minimum) {
  const background = resolve(`var(${hostToken})`, envFor(css, theme))
  const foreground = opaque(resolved(css, theme, selector, property), background)
  const result = ratio(foreground, background)
  assert.ok(result + 1e-9 >= minimum, `${theme.label} ${selector} ${property} on ${hostToken}: ${result.toFixed(2)}:1 < ${minimum}:1 (${formatted(foreground)} on ${formatted(background)})`)
}

function assertBlue(color, label) {
  const dominance = color[2] - Math.max(color[0], color[1])
  assert.ok(color[3] > 0.99 && dominance >= 40, `${label} must use the host info accent, got ${formatted(color)}`)
}

test('pro-prompt 独立挂载的面板、输入框和提示层携带局部配色变量', () => {
  const rules = declarations(CSS.pro).rules
  const carriers = ['.pp-panel', '.pp-toast', '.pp-suggestion', '.pp-composer-btn', '.pp-input', '.pp-rec-label', '.pp-voice-status']
  for (const selector of carriers) {
    const rule = rules.get(selector)
    assert.ok(rule, `missing carrier: ${selector}`)
    for (const token of ['--pp-info', '--pp-accent', '--pp-ok-ink', '--pp-warn-ink', '--pp-danger-ink', '--pp-action-fill', '--pp-action-ink']) {
      assert.ok(rule[token], `${selector} must define ${token}`)
    }
  }
})

for (const theme of Object.values(THEMES)) {
  test(`${theme.label}：hub 主操作、Logo 与危险按钮使用成对色`, () => {
    const css = CSS.hub
    assertContrast(css, theme, '.ah-btn--primary', '.ah-btn--primary', 4.5)
    assertContrast(css, theme, '.ah-btn--primary', '.ah-btn--primary:hover:not(:disabled)', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-btn--danger', '.ah-btn--danger', 4.5)
    assertContrast(css, theme, '.ah-btn--danger', '.ah-btn--danger:hover:not(:disabled)', 4.5, { backgroundProperty: 'background' })
    assert.equal(resolved(css, theme, '.ah-brand__mark', 'background')[3], 1, `${theme.label} Logo 必须有实色底`)
    assertContrast(css, theme, '.ah-brand__mark span', '.ah-brand__mark', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-btn--primary', '.ah-btn--primary', 4.5)
  })

  test(`${theme.label}：hub 强调色保持蓝色，状态文字按实际底色验收`, () => {
    const css = CSS.hub
    for (const selector of ['.ah-tab.is-active', '.ah-eyebrow', '.ah-link', '.ah-stat--info .ah-stat__value']) {
      const color = resolved(css, theme, selector, 'color')
      assertBlue(color, `${theme.label} ${selector}`)
      assertHostContrast(css, theme, selector, 'color', '--dsw-alias-bg-base', 4.5)
    }
    for (const selector of ['.ah-stat--ok .ah-stat__value', '.ah-stat--warn .ah-stat__value', '.ah-stat--danger .ah-stat__value']) {
      assertHostContrast(css, theme, selector, 'color', '--dsw-alias-bg-base', 4.5)
    }
    for (const [modifier, minimum] of [['--ok', 4.5], ['--warn', 4.5], ['--error', 4.5]]) {
      assertContrast(css, theme, `.ah-notice${modifier}`, '.ah-notice', minimum)
    }
    assertContrast(css, theme, '.ah-banner--warn', '.ah-banner', 4.5)
    assertContrast(css, theme, '.ah-inline-error', '.ah-panel', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-btn--danger-ghost', '.ah-btn', 4.5, { backgroundProperty: 'background' })
    for (const kind of ['error', 'warning', 'info']) {
      const selector = `.ah-risk--${kind} .ah-risk__badge`
      assertContrast(css, theme, selector, selector, 4.5)
      if (kind === 'info') assertBlue(resolved(css, theme, selector, 'color'), `${theme.label} ${selector}`)
    }
    assertContrast(css, theme, '.ah-tag', '.ah-tag', 4.5)
    assertBlue(resolved(css, theme, '.ah-tag', 'color'), `${theme.label} .ah-tag`)
    assertContrast(css, theme, '.ah-row__note', '.ah-panel', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-row__note.is-warn', '.ah-panel', 4.5, { backgroundProperty: 'background' })
  })

  test(`${theme.label}：hub 辅助字不被透明度削弱，开关与图形达到 3:1`, () => {
    const css = CSS.hub
    const placeholder = declarations(css).rules.get('.ah-search input::placeholder')
    assertContrast(css, theme, '.ah-search input::placeholder', '.ah-search input', 4.5, { opacity: placeholder.opacity === undefined ? 1 : Number(placeholder.opacity) })
    const code = declarations(css).rules.get('.ah-risk__body code')
    assertContrast(css, theme, '.ah-risk__body code', '.ah-panel', 4.5, { backgroundProperty: 'background', opacity: code.opacity === undefined ? 1 : Number(code.opacity) })
    const counter = declarations(css).rules.get('.ah-counter')
    assertContrast(css, theme, '.ah-counter', '.ah-form', 4.5, { backgroundProperty: 'background', opacity: counter.opacity === undefined ? 1 : Number(counter.opacity) })
    assertContrast(css, theme, '.ah-dialog p', '.ah-dialog', 4.5)
    assertContrast(css, theme, '.ah-range button', '.ah-range', 4.5)
    assertContrast(css, theme, '.ah-range button.is-active', '.ah-range button.is-active', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-tag--soft', '.ah-tag--soft', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-switch__thumb', '.ah-switch', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-switch__thumb', '.ah-switch[aria-checked="true"]', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-hero__dot', '.ah-hero', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-hero--degraded .ah-hero__dot', '.ah-hero', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-hero--error .ah-hero__dot', '.ah-hero', 3, { foregroundProperty: 'background' })
    assertContrast(css, theme, '.ah-audit__dot', '.ah-panel', 3, { foregroundProperty: 'background', backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-audit li.is-failed .ah-audit__dot', '.ah-panel', 3, { foregroundProperty: 'background', backgroundProperty: 'background' })
    for (const selector of ['.ah-progress span', '.ah-legend__dot--voice', '.ah-chart__bar--voice']) {
      const property = selector === '.ah-chart__bar--voice' ? 'fill' : 'background'
      assertBlue(resolved(css, theme, selector, property), `${theme.label} ${selector}`)
    }
    assertContrast(css, theme, '.ah-progress span', '.ah-progress', 3, { foregroundProperty: 'background', backgroundProperty: 'background' })
    assertContrast(css, theme, '.ah-word__track i', '.ah-word__track', 3, { foregroundProperty: 'background', backgroundProperty: 'background' })
    for (const surface of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2']) {
      assertHostContrast(css, theme, '.ah-chart__bar--voice', 'fill', surface, 3)
      assertHostContrast(css, theme, '.ah-chart__bar--optimize', 'fill', surface, 3)
      assertHostContrast(css, theme, '.ah-legend__dot--optimize', 'background', surface, 3)
    }
  })

  test(`${theme.label}：回答模式浮层与错误条可读，重试入口保持蓝色`, () => {
    const css = CSS.answer
    assertHostContrast(css, theme, '.am-trigger', 'color', '--dsw-alias-bg-base', 4.5)
    assertHostContrast(css, theme, '.am-trigger:disabled', 'color', '--dsw-alias-bg-base', 4.5)
    assertContrast(css, theme, '.am-option', '.am-menu', 4.5)
    assertContrast(css, theme, '.am-description', '.am-menu', 4.5)
    assertContrast(css, theme, '.am-check', '.am-menu', 4.5)
    assertContrast(css, theme, '.am-error', '.am-error', 4.5)
    assertContrast(css, theme, '.am-retry', '.am-error', 4.5)
    assertBlue(resolved(css, theme, '.am-retry', 'color'), `${theme.label} .am-retry`)
  })

  test(`${theme.label}：桌面设置警告与错误说明使用可读文字色`, () => {
    const css = CSS.desktop
    assertHostContrast(css, theme, '.ads-desc', 'color', '--dsw-alias-bg-base', 4.5)
    assertHostContrast(css, theme, '.ads-hint', 'color', '--dsw-alias-bg-base', 4.5)
    assertHostContrast(css, theme, '.ads-status--warn', 'color', '--dsw-alias-bg-base', 4.5)
    assertHostContrast(css, theme, '.ads-status--error', 'color', '--dsw-alias-bg-base', 4.5)
    assertHostContrast(css, theme, '.ads-btn', 'color', '--dsw-alias-bg-base', 4.5)
    assertContrast(css, theme, '.ads-btn', '.ads-btn', 4.5)
  })

  test(`${theme.label}：pro-prompt 状态字、浮层与按钮按真实底色验收`, () => {
    const css = CSS.pro
    assertContrast(css, theme, '.pp-btn-primary', '.pp-btn-primary', 4.5)
    assertContrast(css, theme, '.pp-btn-danger', '.pp-btn-danger', 4.5, { under: '--dsw-alias-bg-layer-1' })
    assertContrast(css, theme, '.pp-toast', '.pp-toast', 4.5)
    assertContrast(css, theme, '.pp-toast-error', '.pp-toast', 4.5)
    assertContrast(css, theme, '.pp-suggestion', '.pp-suggestion', 4.5)
    assertContrast(css, theme, '.pp-composer-btn', '.pp-composer-btn', 4.5)
    assertContrast(css, theme, '.pp-composer-btn:disabled', '.pp-composer-btn:disabled', 4.5)
    assertContrast(css, theme, '.pp-warn', '.pp-warn', 4.5, { under: '--dsw-specific-sidebar-fill' })
    assertContrast(css, theme, '.pp-warn-detail', '.pp-warn', 4.5, { under: '--dsw-specific-sidebar-fill' })
    assertContrast(css, theme, '.pp-warn > svg', '.pp-warn', 3, { under: '--dsw-specific-sidebar-fill' })
    for (const selector of ['.pp-card-note-warn', '.pp-hint-warn', '.pp-badge-on', '.pp-badge-off', '.pp-key-error', '.pp-model-ok']) {
      assertHostContrast(css, theme, selector, 'color', '--dsw-alias-bg-layer-1', 4.5)
    }
    for (const selector of ['.pp-key-error', '.pp-model-ok']) assertHostContrast(css, theme, selector, 'color', '--dsw-alias-bg-base', 4.5)
    assertContrast(css, theme, '.pp-composer-btn-recording', '.pp-composer-btn-recording', 4.5, { backgroundProperty: 'background' })
    assertContrast(css, theme, '.pp-composer-btn-recording', '.pp-composer-btn-recording', 4.5, { backgroundProperty: 'background', under: '--dsw-alias-bg-layer-1' })
    for (const tone of ['ready', 'warn', 'error']) {
      const selector = `.pp-chip-${tone} .pp-dot`
      assertContrast(css, theme, selector, `.pp-chip-${tone}`, 3, { foregroundProperty: 'background', backgroundProperty: 'background', under: '--dsw-specific-sidebar-fill' })
      assertContrast(css, theme, '.pp-panel', `.pp-chip-${tone}`, 4.5, { backgroundProperty: 'background', under: '--dsw-specific-sidebar-fill' })
    }
    assertContrast(css, theme, '.pp-dot', '.pp-chip-loading', 3, { foregroundProperty: 'background', backgroundProperty: 'background', under: '--dsw-specific-sidebar-fill' })
    assertHostContrast(css, theme, '.pp-rec-dot', 'background', '--dsw-alias-bg-base', 3)
  })

  test(`${theme.label}：pro-prompt 的链接、选中态与进度使用蓝色强调`, () => {
    const css = CSS.pro
    for (const selector of ['.pp-account-link', '.pp-composer-btn-busy', '.pp-linkbtn']) {
      const color = resolved(css, theme, selector, 'color')
      assertBlue(color, `${theme.label} ${selector}`)
      for (const token of ['--dsw-alias-bg-base', '--dsw-alias-bg-layer-1', '--dsw-specific-sidebar-fill']) {
        assertHostContrast(css, theme, selector, 'color', token, 4.5)
      }
    }
    const badge = resolved(css, theme, '.pp-mode-badge', 'color')
    assertBlue(badge, `${theme.label} .pp-mode-badge`)
    assertContrast(css, theme, '.pp-mode-badge', '.pp-mode-option-on', 4.5)
    assertBlue(resolved(css, theme, '.pp-mode-option-on .pp-mode-glyph', 'background'), `${theme.label} 选中模式字形`)
    assertContrast(css, theme, '.pp-mode-option-on .pp-mode-glyph', '.pp-mode-option-on .pp-mode-glyph', 4.5)
    const checked = '.pp-seg-btn[aria-checked="true"]'
    assertBlue(resolved(css, theme, checked, 'color'), `${theme.label} ${checked}`)
    assertContrast(css, theme, checked, checked, 4.5, { under: '--dsw-alias-bg-layer-2' })
    assertBlue(resolved(css, theme, '.pp-model-fill', 'background'), `${theme.label} .pp-model-fill`)
  })

  test(`${theme.label}：pro-prompt 页脚版本号不被额外透明度削弱`, () => {
    const css = CSS.pro
    const version = declarations(css).rules.get('.pp-foot-version') ?? {}
    const opacity = version.opacity === undefined ? 1 : Number(version.opacity)
    assertContrast(css, theme, '.pp-foot', '.pp-panel', 4.5, { backgroundProperty: 'background', under: '--dsw-specific-sidebar-fill', opacity })
  })
}
