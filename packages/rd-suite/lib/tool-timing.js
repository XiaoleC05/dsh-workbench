/**
 * 工具耗时统计：按 { sessionId, root } 分桶记录每次调用的耗时与成败。
 *
 * 旧的无 scope API 仍可用（wrapToolForTiming 的兼容路径），但带 scope 的汇总
 * 只匹配对应的桶；缺 sessionId 或 root 的样本不会算进某个会话。
 */
import { normalizeRoot } from '../code-pipeline/lib/roots.js'

/** 每个桶最多保留多少条样本。 */
export const SAMPLE_LIMIT = 200

/** 最多保留多少个 scope 桶，避免长时间运行无限涨内存。 */
export const BUCKET_LIMIT = 100

/** @typedef {{ sessionId?: string; root?: string }} ToolTimingScope */

/** 每个 scope 一个环形缓冲。 */
const buckets = new Map()

function textOf(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function normalizedRoot(value) {
  const text = textOf(value)
  if (text === undefined) return undefined
  try {
    return normalizeRoot(text)
  } catch {
    return text
  }
}

function normalizeScope(scope) {
  if (scope === null || typeof scope !== 'object') return { sessionId: undefined, root: undefined }
  return { sessionId: textOf(scope.sessionId), root: normalizedRoot(scope.root) }
}

function bucketKey(sessionId, root) {
  return JSON.stringify([sessionId ?? null, root ?? null])
}

function matchesScope(sample, scope) {
  if (scope.sessionId !== undefined && sample.sessionId !== scope.sessionId) return false
  if (scope.root !== undefined && sample.root !== scope.root) return false
  return true
}

/**
 * 清空统计（测试与热重载用）。
 * @returns {void}
 */
export function resetToolTiming() {
  buckets.clear()
}

/**
 * 记录一次调用。
 * @param {{ tool: string; ms: number; ok?: boolean; sessionId?: string; root?: string }} sample - 样本
 * @returns {number} 该 scope 桶里当前的样本数
 */
export function recordToolCall(sample) {
  const ms = Number(sample?.ms)
  if (typeof sample?.tool !== 'string' || sample.tool === '' || !Number.isFinite(ms) || ms < 0)
    return 0
  const sessionId = textOf(sample?.sessionId)
  const root = normalizedRoot(sample?.root)
  const key = bucketKey(sessionId, root)
  let bucket = buckets.get(key)
  if (bucket !== undefined) {
    buckets.delete(key)
  } else {
    if (buckets.size >= BUCKET_LIMIT) {
      const oldest = buckets.keys().next().value
      if (oldest !== undefined) buckets.delete(oldest)
    }
    bucket = { samples: [] }
  }
  buckets.set(key, bucket)
  const entry = { tool: sample.tool, ms, ok: sample.ok !== false }
  if (sessionId !== undefined) entry.sessionId = sessionId
  if (root !== undefined) entry.root = root
  bucket.samples.push(entry)
  if (bucket.samples.length > SAMPLE_LIMIT) bucket.samples.splice(0, bucket.samples.length - SAMPLE_LIMIT)
  return bucket.samples.length
}

/**
 * 按工具汇总。
 *
 * 旧调用 `summarizeToolTiming(top)` 仍汇总全部桶；传入 scope（对象，或第二参）时
 * 只统计匹配的样本。scope 里一个有效字段都没有时返回空数组，不回退全局。
 * @param {number | ToolTimingScope} [topOrScope] - top 或 scope
 * @param {ToolTimingScope | number} [scopeOrTop] - scope 或 top
 * @returns {{ tool: string; calls: number; meanMs: number; maxMs: number; failures: number }[]} 汇总
 */
export function summarizeToolTiming(topOrScope, scopeOrTop) {
  let top
  let scope
  let scoped = false
  if (typeof topOrScope === 'number') {
    top = topOrScope
    if (scopeOrTop !== undefined) {
      scoped = true
      scope = normalizeScope(scopeOrTop)
    }
  } else if (topOrScope !== null && typeof topOrScope === 'object') {
    scoped = true
    scope = normalizeScope(topOrScope)
    if (typeof scopeOrTop === 'number') top = scopeOrTop
  } else if (scopeOrTop !== undefined) {
    scoped = true
    scope = normalizeScope(scopeOrTop)
  }
  if (scoped && scope.sessionId === undefined && scope.root === undefined) return []
  const byTool = new Map()
  for (const bucket of buckets.values()) {
    for (const sample of bucket.samples) {
      if (scoped && !matchesScope(sample, scope)) continue
      const entry = byTool.get(sample.tool) ?? {
        tool: sample.tool,
        calls: 0,
        totalMs: 0,
        maxMs: 0,
        failures: 0,
      }
      entry.calls += 1
      entry.totalMs += sample.ms
      entry.maxMs = Math.max(entry.maxMs, sample.ms)
      if (!sample.ok) entry.failures += 1
      byTool.set(sample.tool, entry)
    }
  }
  const rows = [...byTool.values()]
    .map((entry) => ({
      tool: entry.tool,
      calls: entry.calls,
      meanMs: Math.round(entry.totalMs / entry.calls),
      maxMs: Math.round(entry.maxMs),
      failures: entry.failures,
    }))
    .sort((left, right) => right.meanMs - left.meanMs)
  return Number.isFinite(top) && top > 0 ? rows.slice(0, Math.floor(top)) : rows
}

/**
 * 包装一个工具定义，让 execute 被计时。
 *
 * 只包裹 execute，其余字段原样透传——包装层不该改变工具的对外形状。
 * 不带 scope 时样本只出现在旧的无 scope 汇总里，不会被当成本会话。
 *
 * @param {object} definition - 工具定义
 * @param {{ now?: () => number; scope?: ToolTimingScope }} [options] - 可注入的时钟与 scope
 * @returns {object} 包装后的定义
 */
export function wrapToolForTiming(definition, options = {}) {
  const now = options.now ?? (() => performance.now())
  const name = String(definition?.name ?? '')
  const execute = definition?.execute
  if (typeof execute !== 'function') return definition
  const scope = options.scope === null || typeof options.scope !== 'object' ? undefined : options.scope
  return {
    ...definition,
    async execute(...args) {
      const startedAt = now()
      let ok = true
      try {
        return await execute.apply(this, args)
      } catch (error) {
        ok = false
        throw error
      } finally {
        recordToolCall({
          tool: name,
          ms: now() - startedAt,
          ok,
          ...(scope?.sessionId === undefined ? {} : { sessionId: scope.sessionId }),
          ...(scope?.root === undefined ? {} : { root: scope.root }),
        })
      }
    },
  }
}

/** tools/execute 的 exec 上取会话 id；Agent 的 id 就是 SessionId。 */
function sessionIdOfExecution(exec) {
  return (
    textOf(exec?.sessionId) ??
    textOf(exec?.agent?.sessionId) ??
    textOf(exec?.agent?.id) ??
    textOf(exec?.agent?.session?.id) ??
    textOf(exec?.agent?.session?.header?.id)
  )
}

/** 取工具调用发生时所在的工作区根：优先 workingDirectory 服务，其次 exec/session 的 cwd。 */
function rootOfExecution(ctx, exec) {
  const session = exec?.agent?.session
  if (session !== undefined && session !== null) {
    let service
    try {
      service = typeof ctx?.get === 'function' ? ctx.get('workingDirectory') : undefined
    } catch {
      service = undefined
    }
    if (service === undefined || service === null) {
      try {
        service = ctx?.workingDirectory
      } catch {
        service = undefined
      }
    }
    try {
      if (service !== undefined && service !== null && typeof service.get === 'function') {
        const value = textOf(service.get(session))
        if (value !== undefined) return value
      }
    } catch {
      // Fall through to the execution's own directory fields.
    }
  }
  const candidates = [
    exec?.workingDirectory,
    exec?.root,
    exec?.cwd,
    exec?.agent?.workingDirectory,
    exec?.agent?.cwd,
    session?.header?.cwd,
    session?.cwd,
    exec?.host?.cwd,
    exec?.workingDirectory?.root,
    exec?.workingDirectory?.path,
  ]
  for (const candidate of candidates) {
    const value = textOf(candidate)
    if (value !== undefined) return value
  }
  return undefined
}

/**
 * 生成 tools/execute 观察器。它只包住 next() 的耗时，不改变参数或结果。
 * @param {object} ctx - Host 插件上下文（读取 workingDirectory）
 * @param {{ now?: () => number }} [options] - 可注入的时钟
 * @returns {(exec: object, next: () => Promise<any>) => Promise<any>} waterfall listener
 */
export function createToolExecuteListener(ctx, options = {}) {
  const now = options.now ?? (() => performance.now())
  return async function toolTimingListener(exec, next) {
    const startedAt = now()
    const name = typeof exec?.name === 'string' ? exec.name : ''
    let ok = true
    try {
      const result = await next()
      ok = result?.isError !== true
      return result
    } catch (error) {
      ok = false
      throw error
    } finally {
      if (name !== '') {
        const sessionId = sessionIdOfExecution(exec)
        const root = rootOfExecution(ctx, exec)
        recordToolCall({
          tool: name,
          ms: now() - startedAt,
          ok,
          ...(sessionId === undefined ? {} : { sessionId }),
          ...(root === undefined ? {} : { root }),
        })
      }
    }
  }
}

/**
 * 把 tools/execute 观察器装到当前 Host 上下文。宿主没有事件总线时是 no-op。
 * @param {object} ctx - Host 插件上下文
 * @param {{ now?: () => number }} [options] - 可注入的时钟
 * @returns {() => void} disposer
 */
export function installToolTiming(ctx, options = {}) {
  if (typeof ctx?.on !== 'function') return () => {}
  const dispose = ctx.on('tools/execute', createToolExecuteListener(ctx, options))
  return typeof dispose === 'function' ? dispose : () => {}
}
