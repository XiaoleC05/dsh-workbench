/**
 * 研发套件的融合插件（包根 Loader 行）。
 *
 * 一个插件主体同时承载：
 *   - GitHub Issue 优先流程（github_workflow 工具与提示词 section）
 *   - 概览页的数据源（/dsh-code-pipeline/api/status）
 *   - 工具耗时统计
 *
 * 代码修正与长期记忆已按需求下线：代码格式交给项目自己的
 * oxfmt / prettier / eslint / biome，这里只保留只读 status 路由给概览页用。
 */
import { readFileSync } from 'node:fs'
import z from '@deepseek-ai/schemastery'
import * as github from './github/index.js'
import { collectStatus } from './code-pipeline/lib/status.js'
import { collectRoots, pickHttpRoot } from './code-pipeline/lib/roots.js'
import { createRequestGuard, REJECTION_HEADERS } from './code-pipeline/lib/trust.js'
import { installToolTiming } from './lib/tool-timing.js'

export const name = 'rd-suite'

/** 成员声明的服务并集。 */
export const inject = ['webServer', 'tools', 'systemPrompt', 'subprocess', 'workingDirectory']

/**
 * 融合配置。
 *
 * 格式审查与 GitHub 流程都是模式的固定流程，不再有开关；这两个字段只为兼容
 * 既有 profile 覆盖（按行 id 传入的旧值）而保留，读入后不使用。
 */
export const Config = z.object({
  githubIssueFirstWorkflow: z.boolean().default(false),
  codePipeline: z.any(),
})

/** 概览页读的状态接口前缀：保持不变，前端无需改。 */
const API_PREFIX = '/dsh-code-pipeline/api'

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

  // The GitHub flow is part of the mode: the member always registers its prompt
  // section and tool, and only keeps accepting the legacy setting for older
  // profile patches.
  github.apply(ctx, {
    githubIssueFirstWorkflow: config?.githubIssueFirstWorkflow === true,
  })
}
