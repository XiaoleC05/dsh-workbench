/** Launch a fresh Session from a locked route without reusing the Session it leaves. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'

interface WorkspaceNavigator {
  startSession?(): void
  openSession?(sessionId: SessionId): void
}

interface WorkspaceList {
  readonly items: readonly { readonly workspaceId: string; readonly sessionIds: readonly SessionId[] }[]
}

/**
 * Open a new Session in the current Workspace or directory.
 * A Session locked before its first turn still reads as blank to the Host, so the usual
 * New Session flow could reuse it and keep the lock. Minting without a sessionId avoids that.
 * @param ctx - client root context.
 * @param sessionId - Session whose new-Session entry was used.
 * @returns null on success, 'unsupported' without a workspace UI, or a failure description.
 */
export async function launchNewSession(ctx: Context, sessionId: SessionId): Promise<string | null> {
  const workspace = ctx.get('uiWorkspace' as never) as WorkspaceNavigator | undefined
  if (workspace === undefined) return 'unsupported'
  try {
    const summary = ctx.sessions.list.getSnapshot().byId[sessionId]
    const workspaces = ctx.get('workspaces' as never) as { readonly list?: { getSnapshot(): WorkspaceList } } | undefined
    const items = workspaces?.list?.getSnapshot().items ?? []
    const workspaceId = items.find(item => item.sessionIds.includes(sessionId))?.workspaceId
    const cwd = typeof summary?.cwd === 'string' && summary.cwd.length > 0 ? summary.cwd : undefined
    const preset: unknown = summary?.projectionValues?.agentPreset
    if (typeof workspace.openSession === 'function' && (workspaceId !== undefined || cwd !== undefined)) {
      const id = await ctx.sessions.create({
        ...(workspaceId === undefined ? { cwd: cwd! } : { workspaceId: workspaceId as never }),
        ...(typeof preset === 'string' ? { agentPreset: preset } : {}),
      })
      workspace.openSession(id)
      return null
    }
    if (typeof workspace.startSession !== 'function') return 'unsupported'
    workspace.startSession()
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
