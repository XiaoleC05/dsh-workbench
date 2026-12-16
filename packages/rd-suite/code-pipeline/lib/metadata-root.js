/**
 * 在传入的工作区根内发现 dsh-rd-suite 的元数据根。
 *
 * 只按 pnpm-workspace.yaml / package.json workspaces 声明的包目录查找，
 * 不接受绝对路径或 `..`，也不跟随目录符号链接，保证不会越出 root。
 */
import { lstat, readFile, readdir } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

/** 文档所在包的固定名字。 */
export const METADATA_PACKAGE = 'dsh-rd-suite'

const SKIP_DIRS = new Set(['node_modules', '.git'])

function isWithin(root, candidate) {
  const rel = relative(root, candidate)
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))
}

function stripQuotes(value) {
  const text = String(value).trim()
  if (text.length >= 2) {
    const first = text[0]
    const last = text[text.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return text.slice(1, -1)
  }
  return text
}

/** 去掉行尾注释；引号里的 # 保留。 */
function stripComment(line) {
  let quote = ''
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (quote !== '') {
      if (char === quote) quote = ''
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '#' && (index === 0 || /\s/u.test(line[index - 1]))) return line.slice(0, index)
  }
  return line
}

function parseInlineArray(text) {
  const body = text.startsWith('[') ? text.slice(1, text.lastIndexOf(']') < 0 ? undefined : text.lastIndexOf(']')) : text
  return body
    .split(',')
    .map((item) => stripQuotes(item))
    .filter((item) => item !== '')
}

/**
 * Minimal `packages:` list reader for pnpm-workspace.yaml.
 * Supports block lists (`- packages/*`) and inline arrays; no YAML dependency.
 * @param {string} text - pnpm-workspace.yaml content
 * @returns {string[]} workspace glob patterns
 */
export function parsePnpmWorkspacePackages(text) {
  const patterns = []
  let inPackages = false
  for (const raw of String(text ?? '').split(/\r?\n/u)) {
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) continue
    const line = stripComment(raw)
    if (line.trim() === '') continue
    const indent = line.length - line.trimStart().length
    const trimmed = line.trim()
    if (!inPackages) {
      if (indent !== 0) continue
      const match = /^packages\s*:\s*(.*)$/u.exec(trimmed)
      if (match === null) continue
      const inline = match[1].trim()
      if (inline.startsWith('[')) {
        patterns.push(...parseInlineArray(inline))
        continue
      }
      inPackages = true
      continue
    }
    if (indent === 0) {
      inPackages = false
      continue
    }
    if (!trimmed.startsWith('-')) continue
    const value = stripQuotes(trimmed.slice(1).trim())
    if (value !== '') patterns.push(value)
  }
  return patterns.filter((value) => value !== '' && !value.startsWith('#'))
}

/** Treat `/` as the only separator so the same patterns work on Windows and POSIX. */
function normalizePattern(raw) {
  if (typeof raw !== 'string') return null
  let text = raw.trim().replaceAll('\\', '/')
  let negated = false
  if (text.startsWith('!')) {
    negated = true
    text = text.slice(1).trim()
  }
  if (text === '' || text.startsWith('/') || /^[A-Za-z]:/u.test(text)) return { negated, segments: null }
  text = text.replace(/^\.\//u, '').replace(/\/+$/u, '')
  if (text === '' || text === '.') return { negated, segments: [] }
  const segments = text.split('/').filter((segment) => segment !== '' && segment !== '.')
  if (segments.some((segment) => segment === '..')) return { negated, segments: null }
  return { negated, segments }
}

function segmentRegex(segment) {
  const escaped = segment.replace(/[.+^${}()|[\]\\]/gu, '\\$&').replaceAll('*', '[^/]*').replaceAll('?', '[^/]')
  return new RegExp('^' + escaped + '$', 'u')
}

async function expandPattern(root, segments) {
  const results = new Set()
  async function walk(dir, index) {
    if (index === segments.length) {
      results.add(dir)
      return
    }
    const segment = segments[index]
    if (segment === '**') {
      await walk(dir, index + 1)
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
        await walk(join(dir, entry.name), index)
      }
      return
    }
    if (segment.includes('*') || segment.includes('?')) {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      const matcher = segmentRegex(segment)
      for (const entry of entries) {
        if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
        if (entry.name.startsWith('.') && !segment.startsWith('.')) continue
        if (!matcher.test(entry.name)) continue
        await walk(join(dir, entry.name), index + 1)
      }
      return
    }
    const next = join(dir, segment)
    if (!isWithin(root, next)) return
    try {
      const info = await lstat(next)
      if (!info.isDirectory()) return
    } catch {
      return
    }
    await walk(next, index + 1)
  }
  await walk(root, 0)
  return results
}

async function readWorkspacePatterns(root) {
  const patterns = []
  let attempted = false
  try {
    const yaml = await readFile(join(root, 'pnpm-workspace.yaml'), 'utf8')
    attempted = true
    patterns.push(...parsePnpmWorkspacePackages(yaml))
  } catch {
    // Optional workspace manifest.
  }
  try {
    const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
    const workspaces = manifest?.workspaces
    const list = Array.isArray(workspaces) ? workspaces : workspaces?.packages
    if (Array.isArray(list)) {
      attempted = true
      for (const item of list) if (typeof item === 'string') patterns.push(item)
    }
  } catch {
    // Missing or malformed root manifest: no workspaces to follow.
  }
  return { attempted, patterns: [...new Set(patterns)] }
}

/**
 * Find the unique package with name dsh-rd-suite inside root's workspace globs.
 * @param {string} root - workspace root; discovery never leaves it
 * @returns {Promise<{ root: string | undefined; attempted: boolean; warnings: string[] }>}
 */
export async function discoverMetadataRoot(root) {
  const absoluteRoot = resolve(root)
  const { attempted, patterns } = await readWorkspacePatterns(absoluteRoot)
  if (!attempted) return { root: undefined, attempted: false, warnings: [] }
  const positive = []
  const negative = []
  for (const raw of patterns) {
    const parsed = normalizePattern(raw)
    if (parsed === null || parsed.segments === null) continue
    if (parsed.negated) negative.push(parsed.segments)
    else positive.push(parsed.segments)
  }
  const candidates = new Set()
  for (const segments of positive) {
    for (const dir of await expandPattern(absoluteRoot, segments)) {
      if (isWithin(absoluteRoot, dir)) candidates.add(dir)
    }
  }
  for (const segments of negative) {
    for (const dir of await expandPattern(absoluteRoot, segments)) candidates.delete(dir)
  }
  const matches = []
  for (const dir of [...candidates].sort()) {
    let manifest
    try {
      manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    } catch {
      continue
    }
    if (manifest?.name === METADATA_PACKAGE) matches.push(dir)
  }
  if (matches.length === 1) return { root: matches[0], attempted: true, warnings: [] }
  if (matches.length === 0) {
    return {
      root: undefined,
      attempted: true,
      warnings: ['未找到 dsh-rd-suite 元数据根：pnpm-workspace.yaml / workspaces 声明的包中没有该包'],
    }
  }
  return {
    root: undefined,
    attempted: true,
    warnings: [`找到多个 dsh-rd-suite 元数据根（不唯一）：${matches.join('、')}`],
  }
}

