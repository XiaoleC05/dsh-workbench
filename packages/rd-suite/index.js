/**
 * 研发套件的融合插件（包根 Loader 行）。
 *
 * 一个插件主体承载：
 *   - 概览页的数据源（/dsh-code-pipeline/api/status）
 *   - 工具耗时统计
 *
 * GitHub 交付流程已拆到独立插件 dsh-github-workflow；本包只在 preset-rd 里保留交付规范。
 *
 * 代码修正与长期记忆已按需求下线：代码格式交给项目自己的
 * oxfmt / prettier / eslint / biome，这里只保留只读 status 路由给概览页用。
 */
import { readFileSync } from 'node:fs'
import z from '@deepseek-ai/schemastery'
import { collectStatus } from './code-pipeline/lib/status.js'
import { collectRoots, pickHttpRoot } from './code-pipeline/lib/roots.js'
import { createRequestGuard, REJECTION_HEADERS } from './code-pipeline/lib/trust.js'
import { installToolTiming, summarizeToolTiming } from './lib/tool-timing.js'

export const name = 'rd-suite'

/** 成员声明的服务并集。 */
export const inject = ['webServer', 'tools', 'systemPrompt', 'subprocess', 'workingDirectory']

/**
 * 研发套件配置。
 *
 * GitHub 流程已拆到独立插件；githubIssueFirstWorkflow 仍接受旧 profile 的覆盖值，
 * 读入后不使用，也不门控任何能力。codePipeline 同为旧 profile 兼容字段。
 */
export const Config = z.object({
  githubIssueFirstWorkflow: z.boolean().default(false),
  codePipeline: z.any(),
})

/** 概览页读的状态接口前缀：保持不变，前端无需改。 */
const API_PREFIX = '/dsh-code-pipeline/api'

/**
 * Workbench 运行概览的只读摘要：只读进程内状态，不读文件、不写配置。
 * @param {string} version - 本插件版本
 * @returns {Record<string, string | number>} 摘要字段
 */
function workbenchSummary(version) {
  const rows = summarizeToolTiming()
  let toolCalls = 0
  let toolFailures = 0
  for (const row of rows) {
    if (Number.isFinite(row?.calls)) toolCalls += row.calls
    if (Number.isFinite(row?.failures)) toolFailures += row.failures
  }
  return {
    headline: 'PTC 程序化研发 · 分级流水线 · 8 个按需技能',
    version,
    execution: 'PTC (run_code)',
    toolCalls,
    toolFailures,
    trackedTools: rows.length,
  }
}

/**
 * 按 github-workflow 的可选模式向 Workbench 注册摘要；Workbench 不在时无副作用。
 * @param {object} ctx - Host 插件上下文
 * @param {{ version: string }} manifest - 本包 manifest
 * @returns {void}
 */
function registerWorkbenchSummary(ctx, manifest) {
  if (typeof ctx.inject !== 'function') return
  const attach = (scope) => {
    try {
      const service =
        scope?.dshWorkbenchSummaries ??
        (typeof scope?.get === 'function' ? scope.get('dshWorkbenchSummaries') : undefined)
      if (service === null || typeof service !== 'object' || typeof service.register !== 'function') return undefined
      const off = service.register('rd-suite', () => workbenchSummary(String(manifest?.version ?? 'unknown')))
      return () => {
        if (typeof off === 'function') off()
      }
    } catch {
      // Summary is optional; a broken Workbench service must not affect the status route.
      return undefined
    }
  }
  try {
    ctx.inject(['dshWorkbenchSummaries'], attach)
  } catch {
    // Summary registration is best effort; the plugin works without Workbench.
  }
}

/**
 * 组装融合插件。
 * @param ctx - Cordis 宿主上下文
 * @param config - 融合配置
 */
export function apply(ctx, config) {
  // 清理旧版留在共享 tools 服务上的 register 覆盖，避免热重载继续绑定已释放上下文。
  const tools = ctx?.tools
  if (tools !== null && typeof tools === 'object' && Object.hasOwn(tools, 'register')) {
    const prototype = Object.getPrototypeOf(tools)
    if (typeof prototype?.register === 'function') delete tools.register
  }

  const guard = createRequestGuard(() => ctx.get('connection'))
  const jsonResponse = (value, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: REJECTION_HEADERS,
    })
  const effect = typeof ctx.effect === 'function' ? ctx.effect.bind(ctx) : null
  if (effect === null) return
  // 任意工具的耗时都走 tools/execute 事件；没有会话/根目录的样本不会算进某个会话。
  effect(() => installToolTiming(ctx))
  const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  registerWorkbenchSummary(ctx, manifest)
  const statusBase = { ok: true, pluginVersion: manifest.version }
  effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: `${API_PREFIX}/status`,
      auth: 'required',
      resource: async (request, peer) => {
        const rejection = guard(request, peer)
        if (rejection) {
          return jsonResponse({ error: { code: rejection.code } }, rejection.status)
        }
        try {
          const url = new URL(request.url)
          const picked = pickHttpRoot(collectRoots(ctx), url.searchParams.get('root'))
          if (picked.root === null)
            return jsonResponse({ ...statusBase, warnings: [picked.error ?? 'no-workspace'] })
          const rawSession = url.searchParams.get('sessionId')
          const sessionId = typeof rawSession === 'string' ? rawSession.trim() : ''
          return jsonResponse({
            ...statusBase,
            root: picked.root,
            ...await collectStatus({
              root: picked.root,
              ...(sessionId === '' ? {} : { sessionId }),
            }),
          })
        } catch (cause) {
          ctx.logger?.warn?.(
            'rd-suite: status handler failed: ' +
              (cause instanceof Error ? cause.message : String(cause)),
          )
          return jsonResponse({ error: { code: 'internal' } }, 500)
        }
      },
    }),
  )
}
