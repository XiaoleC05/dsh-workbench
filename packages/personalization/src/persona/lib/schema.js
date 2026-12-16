// Profile constants and lightweight document helpers retained from the persona schema.

export const PROFILE_DOC_FORMAT = 'confluence.profile/v1'
export const PROFILE_DOC_VERSION = 1
export const PROFILE_DOC_SCOPE = 'global'
export const PROFILE_SCOPE_LABEL = 'All sessions'
export const PROFILE_SECTIONS = Object.freeze(['identity', 'personality', 'communication', 'habits', 'boundaries', 'taste'])
export const PROFILE_RENDER_ORDER = PROFILE_SECTIONS
export const LEGACY_SECTION_ALIASES = Object.freeze({ preferences: 'communication', rules: 'boundaries' })
export const PROFILE_LEGACY_ALIAS_SECTIONS = Object.freeze(Object.keys(LEGACY_SECTION_ALIASES))
export const PROFILE_NON_PERSONA_SECTIONS = Object.freeze(['tech', 'context'])
export const PROFILE_LEGACY_DOC_SECTIONS = Object.freeze(['preferences', 'rules', 'tech', 'context'])
export const PROFILE_SOURCES = Object.freeze(['agent', 'user', 'import'])
export const PROFILE_KEY_PATTERN = '^[a-z0-9][a-z0-9._-]{0,63}$'
export const PROFILE_KEY_RE = new RegExp(PROFILE_KEY_PATTERN)
export const PROFILE_MAX_SECTION_FACTS = 3
export const PROFILE_MAX_VALUE_CHARS = 80
export const PROFILE_DEFAULT_CONFIDENCE = 0.6
export const PROFILE_DEFAULTS = Object.freeze({
  enabled: true,
  inject: true,
  maxFacts: 200,
  maxInjectChars: 1200,
  minConfidence: 0.3,
  maxValueBytes: 1024,
  maxExportBytes: 65536,
})

export function normalizeProfileSection(section) {
  if (typeof section !== 'string') return null
  if (PROFILE_SECTIONS.includes(section)) return section
  const alias = LEGACY_SECTION_ALIASES[section]
  return typeof alias === 'string' ? alias : null
}

export function stripAbsolutePaths(text) {
  let out = typeof text === 'string' ? text : String(text ?? '')
  out = out.replace(/\b[A-Za-z]:[\\/][^\s"'`<>|)]*/gu, '<path>')
  out = out.replace(/(^|[\s"'(])\\\\[^\s"'`<>|)]+/gu, '$1<path>')
  out = out.replace(/(^|[\s"'(])\/(?!\/)[^\s"'`<>|)]+/gu, '$1<path>')
  out = out.replace(/(^|[\s"'(])~\/[^\s"'`<>|)]*/gu, '$1<path>')
  return out
}

export function buildProfileDocument({ facts = [], revision = null } = {}) {
  const sections = PROFILE_SECTIONS.map(id => ({ id, facts: facts.filter(fact => fact.section === id) })).filter(section => section.facts.length > 0)
  return { format: PROFILE_DOC_FORMAT, version: PROFILE_DOC_VERSION, scope: PROFILE_DOC_SCOPE, revision, sections, counts: { facts: facts.length } }
}

export function renderProfileMarkdown(doc) {
  const lines = ['# 用户画像', '']
  for (const section of doc?.sections || []) {
    lines.push('## ' + section.id)
    for (const fact of section.facts || []) lines.push('- ' + fact.key + ': ' + fact.value)
    lines.push('')
  }
  return lines.join('\n')
}

export function validateProfileDocument(doc) {
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.sections)) throw new Error('invalid profile document')
  return doc
}
