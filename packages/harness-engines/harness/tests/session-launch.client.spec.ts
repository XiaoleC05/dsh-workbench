import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { expect, it, vi } from 'vitest'
import { launchNewSession } from '../src/client/session-launch.ts'

const id = brandString<SessionId>('locked-blank')

function makeCtx(options: {
  summary?: { readonly blank?: boolean; readonly cwd?: string; readonly projectionValues?: { readonly agentPreset?: string } }
  workspaceId?: string
  create?: ReturnType<typeof vi.fn>
  openSession?: ReturnType<typeof vi.fn>
  startSession?: ReturnType<typeof vi.fn>
  hasNavigator?: boolean
} = {}) {
  const create = options.create ?? vi.fn(async () => brandString<SessionId>('fresh'))
  const openSession = options.openSession ?? vi.fn()
  const startSession = options.startSession ?? vi.fn()
  const services = new Map<string, unknown>()
  if (options.hasNavigator !== false) services.set('uiWorkspace', { openSession, startSession })
  if (options.workspaceId !== undefined) {
    services.set('workspaces', { list: { getSnapshot: () => ({ items: [{ workspaceId: options.workspaceId, sessionIds: [id] }] }) } })
  }
  const ctx = {
    get: (name: string) => services.get(name),
    sessions: {
      list: { getSnapshot: () => ({ byId: options.summary === undefined ? {} : { [id]: options.summary } }) },
      create,
    },
  } as unknown as Context
  return { ctx, create, openSession, startSession }
}

it('mints a fresh Session instead of letting New Session reuse a locked blank one', async () => {
  const { ctx, create, openSession, startSession } = makeCtx({
    summary: { blank: true, cwd: '/repo', projectionValues: { agentPreset: 'standard' } },
    workspaceId: 'ws-1',
  })
  await expect(launchNewSession(ctx, id)).resolves.toBeNull()
  expect(create).toHaveBeenCalledExactlyOnceWith({ workspaceId: 'ws-1', agentPreset: 'standard' })
  expect(create.mock.calls[0]![0]).not.toHaveProperty('sessionId')
  expect(openSession).toHaveBeenCalledExactlyOnceWith('fresh')
  expect(startSession).not.toHaveBeenCalled()
})

it('falls back to the Session directory when no Workspace owns it and always mints a new blank', async () => {
  const { ctx, create, openSession, startSession } = makeCtx({ summary: { blank: false, cwd: '/repo' } })
  await expect(launchNewSession(ctx, id)).resolves.toBeNull()
  expect(create).toHaveBeenCalledExactlyOnceWith({ cwd: '/repo' })
  expect(openSession).toHaveBeenCalledWith('fresh')
  expect(startSession).not.toHaveBeenCalled()
})

it('uses the host New Session flow only when no Workspace or directory is known', async () => {
  const { ctx, create, openSession, startSession } = makeCtx()
  await expect(launchNewSession(ctx, id)).resolves.toBeNull()
  expect(create).not.toHaveBeenCalled()
  expect(openSession).not.toHaveBeenCalled()
  expect(startSession).toHaveBeenCalledOnce()
})

it('reports an unavailable workspace UI and a failed creation without navigating', async () => {
  const missing = makeCtx({ hasNavigator: false, summary: { cwd: '/repo' } })
  await expect(launchNewSession(missing.ctx, id)).resolves.toBe('unsupported')
  const create = vi.fn(async () => { throw new Error('workspace unavailable') })
  const failed = makeCtx({ summary: { cwd: '/repo' }, create })
  await expect(launchNewSession(failed.ctx, id)).resolves.toBe('workspace unavailable')
  expect(failed.openSession).not.toHaveBeenCalled()
  expect(failed.startSession).not.toHaveBeenCalled()
})
