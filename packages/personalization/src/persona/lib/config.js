// Persona configuration: only the profile, style-card, journal and redaction fields that remain.

const RAW_DEFAULTS = {
  enabled: true,
  store: {
    dir: '',
    retentionDays: 90,
    maxBodyBytes: 8192,
    pollMs: 4000,
    watch: true,
    maxOpenWorkspaces: 16,
  },
  profile: {
    enabled: true,
    inject: true,
    maxFacts: 200,
    maxInjectChars: 1200,
    minConfidence: 0.3,
    maxValueBytes: 1024,
    maxExportBytes: 65536,
  },
  style: {
    enabled: true,
    inject: true,
    maxRules: 100,
    maxInjectCharsChat: 600,
    maxInjectCharsEngineering: 900,
  },
  privacy: {
    redact: true,
    redactTitles: true,
    denyPathPatterns: ['**/.env*', '**/*.pem'],
    privateSessions: [],
    redactPatterns: [],
  },
}

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) deepFreeze(item)
    return Object.freeze(value)
  }
  return value
}

export const DEFAULTS = deepFreeze(RAW_DEFAULTS)

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function bool(source, key, fallback) {
  return typeof source[key] === 'boolean' ? source[key] : fallback
}

function integer(source, key, fallback, min, max) {
  const value = source[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(value)))
}

function strings(value, fallback) {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string') : [...fallback]
}

/** Normalise untrusted loader JSON. Unknown sections from removed modules are ignored. */
export function resolveConfig(raw) {
  const source = isObject(raw) ? raw : {}
  const store = isObject(source.store) ? source.store : {}
  const profile = isObject(source.profile) ? source.profile : {}
  const style = isObject(source.style) ? source.style : {}
  const privacy = isObject(source.privacy) ? source.privacy : {}
  return {
    config: {
      enabled: bool(source, 'enabled', DEFAULTS.enabled),
      store: {
        dir: typeof store.dir === 'string' ? store.dir : DEFAULTS.store.dir,
        retentionDays: integer(store, 'retentionDays', DEFAULTS.store.retentionDays, 7, 3650),
        maxBodyBytes: integer(store, 'maxBodyBytes', DEFAULTS.store.maxBodyBytes, 256, 49152),
        pollMs: integer(store, 'pollMs', DEFAULTS.store.pollMs, 1000, 60000),
        watch: bool(store, 'watch', DEFAULTS.store.watch),
        maxOpenWorkspaces: integer(store, 'maxOpenWorkspaces', DEFAULTS.store.maxOpenWorkspaces, 1, 64),
      },
      profile: {
        enabled: bool(profile, 'enabled', DEFAULTS.profile.enabled),
        inject: bool(profile, 'inject', DEFAULTS.profile.inject),
        maxFacts: integer(profile, 'maxFacts', DEFAULTS.profile.maxFacts, 1, 200),
        maxInjectChars: integer(profile, 'maxInjectChars', DEFAULTS.profile.maxInjectChars, 200, 4000),
        minConfidence: typeof profile.minConfidence === 'number' && Number.isFinite(profile.minConfidence)
          ? Math.max(0, Math.min(1, profile.minConfidence)) : DEFAULTS.profile.minConfidence,
        maxValueBytes: integer(profile, 'maxValueBytes', DEFAULTS.profile.maxValueBytes, 128, 4096),
        maxExportBytes: integer(profile, 'maxExportBytes', DEFAULTS.profile.maxExportBytes, 1024, 262144),
      },
      style: {
        enabled: bool(style, 'enabled', DEFAULTS.style.enabled),
        inject: bool(style, 'inject', DEFAULTS.style.inject),
        maxRules: integer(style, 'maxRules', DEFAULTS.style.maxRules, 1, 100),
        maxInjectCharsChat: integer(style, 'maxInjectCharsChat', DEFAULTS.style.maxInjectCharsChat, 100, 2000),
        maxInjectCharsEngineering: integer(style, 'maxInjectCharsEngineering', DEFAULTS.style.maxInjectCharsEngineering, 100, 3000),
      },
      privacy: {
        redact: bool(privacy, 'redact', DEFAULTS.privacy.redact),
        redactTitles: bool(privacy, 'redactTitles', DEFAULTS.privacy.redactTitles),
        denyPathPatterns: strings(privacy.denyPathPatterns, DEFAULTS.privacy.denyPathPatterns),
        privateSessions: strings(privacy.privateSessions, DEFAULTS.privacy.privateSessions),
        redactPatterns: strings(privacy.redactPatterns, DEFAULTS.privacy.redactPatterns),
      },
    },
    warnings: [],
  }
}

export function publicConfig(config) {
  return {
    enabled: config.enabled,
    store: { dir: config.store.dir ? '[configured]' : '', retentionDays: config.store.retentionDays, maxBodyBytes: config.store.maxBodyBytes },
    profile: { enabled: config.profile.enabled, inject: config.profile.inject, maxFacts: config.profile.maxFacts },
    style: { enabled: config.style.enabled, inject: config.style.inject, maxRules: config.style.maxRules },
    privacy: { redact: config.privacy.redact, redactTitles: config.privacy.redactTitles, redactPatterns: config.privacy.redactPatterns.length },
  }
}
