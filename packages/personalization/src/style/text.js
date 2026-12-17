// Build the system-prompt section for the current style selection.
//
// One section, ~194 characters on the defaults: one brief anchor per artifact,
// the banned words, and the named-style switch. The host already supplies a
// model identity and the catalog keeps per-style special rules for on-demand
// reading, so neither is repeated in the always-on prompt.
//
// The section is rebuilt whenever the selection changes, so a saved choice
// reaches the very next model step.

import { SCENARIOS, STYLE_BY_ID } from './catalog.js'

export const SECTION_NAME = 'assist-style'
export const SECTION_ORDER = 900
export const MAX_SECTION_CHARS = 1200

function anchorLines(config) {
  return SCENARIOS.map((scenario) => {
    const style = STYLE_BY_ID.get(config.selections[scenario.id]) ?? STYLE_BY_ID.get(scenario.defaultStyle)
    return '- ' + scenario.name + '：' + (style.brief ?? style.anchor)
  })
}

/**
 * Compose the section for one normalized style config.
 * @param {{enabled: boolean, selections: Record<string,string>, bannedWords: readonly string[]}} config
 * @returns {{name: string, order: number, text: string, chars: number}}
 */
export function buildStyleSection(config) {
  if (config.enabled === false) {
    return { name: SECTION_NAME, order: SECTION_ORDER, text: '', chars: 0 }
  }
  const lines = ['按产物取风格，不混用：', ...anchorLines(config)]
  if (config.bannedWords.length > 0) lines.push('禁用词：' + config.bannedWords.join('、') + '。')
  lines.push('用户点名风格时按名切换。')
  let text = lines.join('\n').trim()
  if (text.length > MAX_SECTION_CHARS) text = text.slice(0, MAX_SECTION_CHARS)
  return { name: SECTION_NAME, order: SECTION_ORDER, text, chars: text.length }
}
