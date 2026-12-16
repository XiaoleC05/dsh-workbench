/**
 * 发版前的一致性校验：tag 与版本号、CHANGELOG 条目对不对得上。
 *
 * 纯函数：调用方负责把 package.json 的 version 与 CHANGELOG 文本读进来，
 * 读不到就传 undefined，这一项自动跳过（校验不了不等于通过，会记进 warnings）。
 */

/**
 * 去掉 tag 的 v 前缀与构建后缀，得到用于比较的版本号。
 * @param {unknown} tag - 版本标签，如 v1.4.0 / 1.4.0
 * @returns {string} 规范化版本号
 */
export function normalizeVersion(tag) {
  return String(tag ?? '')
    .trim()
    .replace(/^v/iu, '')
    .split(/[+-]/u)[0]
    .trim()
}

/** Full SemVer including prerelease/build identifiers (no leading v). */
export const RELEASE_SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u

/**
 * Parse a module release tag: `<tagPrefix><full-semver>`. Unlike
 * normalizeVersion, the hyphen in a module prefix or a prerelease identifier is
 * never treated as a metadata separator.
 * @param {unknown} tag - e.g. `github-workflow-v0.1.1`.
 * @param {unknown} tagPrefix - e.g. `github-workflow-v`.
 * @returns {string | null} full version suffix, or null when invalid.
 */
export function moduleTagVersion(tag, tagPrefix) {
  if (typeof tag !== 'string' || typeof tagPrefix !== 'string') return null
  const prefix = tagPrefix.trim()
  const value = tag.trim()
  if (prefix === '' || !value.startsWith(prefix)) return null
  const suffix = value.slice(prefix.length)
  return RELEASE_SEMVER_PATTERN.test(suffix) ? suffix : null
}

/**
 * 校验 tag、package.json 版本与 CHANGELOG 标题是否一致。
 * @param {{ tag?: unknown; version?: unknown; changelog?: unknown }} input - 待校验值；undefined 表示该项不可用
 * @returns {{ ok: boolean; errors: string[]; warnings: string[]; version: string }} 结论
 */
export function checkReleaseConsistency(input = {}) {
  const version = normalizeVersion(input.tag)
  const errors = []
  const warnings = []

  if (version === '') {
    errors.push('tag 规范化后为空：需要一个形如 v1.4.0 的语义化版本号')
    return { ok: false, errors, warnings, version }
  }

  if (typeof input.version === 'string' && input.version.trim() !== '') {
    const declared = normalizeVersion(input.version)
    if (declared !== version)
      errors.push(`package.json 版本是 ${declared}，与 tag ${version} 不一致`)
  } else {
    warnings.push('没有读到 package.json 的 version，跳过版本一致性校验')
  }

  if (typeof input.changelog === 'string' && input.changelog.trim() !== '') {
    // 标题形如 `## 1.4.0 — 2026-11-27` 或 `## v1.4.0`，允许带日期与补充说明。
    const escaped = version.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    const heading = new RegExp(`^#{2,3}\\s*v?${escaped}(?:[\\s—–-]|$)`, 'mu')
    if (!heading.test(input.changelog)) errors.push(`CHANGELOG 里没有 ${version} 的版本标题`)
  } else {
    warnings.push('没有读到 CHANGELOG，跳过条目校验')
  }

  return { ok: errors.length === 0, errors, warnings, version }
}

/**
 * Strict consistency check for a module release: exact module prefix + full
 * SemVer (prerelease included), a required module package.json version and a
 * required module CHANGELOG heading. Missing facts are errors, never warnings.
 * @param {{ tag?: unknown; tagPrefix?: unknown; version?: unknown; changelog?: unknown }} input - module release facts.
 * @returns {{ ok: boolean; errors: string[]; warnings: string[]; version: string }} conclusion.
 */
export function checkModuleReleaseConsistency(input = {}) {
  const tagPrefix = typeof input.tagPrefix === 'string' ? input.tagPrefix.trim() : ''
  const tag = typeof input.tag === 'string' ? input.tag.trim() : ''
  const errors = []
  const warnings = []
  const fromTag = moduleTagVersion(tag, tagPrefix)
  const declared = typeof input.version === 'string' ? input.version.trim() : ''
  if (tagPrefix === '') {
    errors.push('tag_prefix 不能为空：需要形如 github-workflow-v 的模块 tag 前缀')
  } else if (fromTag === null) {
    errors.push(`tag ${tag || '(empty)'} 必须等于 tag_prefix ${tagPrefix} + 完整 SemVer（如 github-workflow-v0.1.1）`)
  }
  if (declared === '') errors.push('没有读到模块 package.json 的 version')
  else if (fromTag !== null && declared !== fromTag)
    errors.push(`模块 package.json 版本是 ${declared}，与 tag 的版本 ${fromTag} 不一致`)

  if (typeof input.changelog === 'string' && input.changelog.trim() !== '') {
    const expected = fromTag ?? declared
    if (expected !== '') {
      const escaped = expected.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
      const heading = new RegExp(`^#{2,3}\\s*v?${escaped}(?=[\\s—–-]|$)`, 'mu')
      if (!heading.test(input.changelog)) errors.push(`模块 CHANGELOG 里没有 ${expected} 的版本标题`)
    }
  } else {
    errors.push('没有读到模块 CHANGELOG')
  }
  return { ok: errors.length === 0, errors, warnings, version: fromTag ?? declared }
}

/**
 * 从仓库根读取 package.json 版本与 CHANGELOG 文本。
 * @param {string} repositoryRoot - 仓库根
 * @param {(path: string) => string} readText - 读取文件（缺失时抛错）
 * @returns {{ name?: string; version?: string; changelog?: string; warnings: string[] }} 读到的值
 */
export function readReleaseFacts(repositoryRoot, readText) {
  const warnings = []
  let name
  let version
  let changelog
  for (const candidate of ['package.json']) {
    try {
      const parsed = JSON.parse(readText(`${repositoryRoot}/${candidate}`))
      if (typeof parsed?.name === 'string') name = parsed.name
      if (typeof parsed?.version === 'string') version = parsed.version
    } catch {
      warnings.push(`读不到 ${candidate}，跳过版本一致性校验`)
    }
  }
  for (const candidate of ['CHANGELOG.md', 'docs/CHANGELOG.md']) {
    try {
      changelog = readText(`${repositoryRoot}/${candidate}`)
      break
    } catch {
      // 换下一个候选路径。
    }
  }
  if (changelog === undefined) warnings.push('读不到 CHANGELOG，跳过条目校验')
  return { name, version, changelog, warnings }
}
