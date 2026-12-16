// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { DockStatus, type DockStatusProps } from '../src/client/DockStatus.tsx'
import type { ModelCatalogSnapshot, RouteSelection } from '../src/client/route.ts'
import type { ProcessSnapshot } from '../src/client/processes.ts'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

const engines = [
  { id: 'deepseek-harness', name: 'DeepSeek Harness', provider: 'deepseek-official', model: 'deepseek-chat' },
  { id: 'claude-code', name: 'Claude Code', provider: 'claude-code', model: 'MiniMax-M4[1m]', reasoningEffort: 'high' },
]

const catalog: ModelCatalogSnapshot = {
  groups: [{
    id: 'claude-code',
    models: [{ id: 'MiniMax-M4[1m]', name: 'MiniMax-M4', reasoning: { efforts: [{ id: 'high', name: 'High' }] } }],
  }],
}

const idle: ProcessSnapshot = { engine: null, status: 'idle', error: null, updatedAt: null, retrying: false }
const selected: RouteSelection = { provider: 'claude-code', model: 'MiniMax-M4[1m]', reasoningEffort: 'high' }

interface Options {
  readonly selection?: RouteSelection | null
  readonly lock?: { readonly selection: RouteSelection } | null
  readonly process?: ProcessSnapshot
  readonly subagent?: boolean
  readonly listed?: boolean
  readonly missing?: boolean
  readonly newSession?: () => Promise<string | null>
  readonly retryProcesses?: () => void
}

function makeProps(options: Options = {}) {
  const newSession = vi.fn(options.newSession ?? (async () => null as string | null))
  const retryProcesses = vi.fn(options.retryProcesses ?? (() => {}))
  const props = {
    sessionId: 'root',
    useProjection: (key: string) => {
      if (options.missing === true) return undefined
      if (key === 'harnessEngines') return { engines }
      if (key === 'modelSelectionLock') return options.lock ?? null
      if (key === 'modelSelection') {
        const next = options.selection === undefined ? selected : options.selection
        return { lastUsed: null, next }
      }
      return undefined
    },
    useCatalog: (select: (value: ModelCatalogSnapshot | null) => unknown) => select(options.missing === true ? null : catalog),
    useProcesses: (select: (value: ProcessSnapshot) => unknown) => select(options.process ?? idle),
    useSession: (pick: (value: { subagent: object | null }) => unknown) => pick({ subagent: options.subagent === true ? {} : null }),
    useSessions: (pick: (value: { byId: { root?: { origin?: string } } }) => unknown) => pick({
      byId: options.listed === true ? { root: { origin: 'subagent' } } : {},
    }),
    newSession,
    retryProcesses,
    t: makeTranslate(zh),
  } as unknown as DockStatusProps
  return { props, newSession, retryProcesses }
}

it('reserves a stable placeholder while the route catalog is still unavailable', () => {
  const { props } = makeProps({ missing: true })
  render(<DockStatus {...props} />)
  const placeholder = screen.getByRole('status', { name: '正在读取模型信息' })
  expect(placeholder.closest('[data-dock-state]')?.getAttribute('data-dock-state')).toBe('selected')
  expect(screen.queryByRole('button')).toBeNull()
  expect(document.querySelector('[data-process-status]')).toBeNull()
})

it('shows the selected route read-only and offers a new Session once locked', async () => {
  const first = makeProps()
  const view = render(<DockStatus {...first.props} />)
  const selectedGroup = screen.getByRole('group', { name: '当前引擎 Claude Code，模型 MiniMax-M4，推理档位 High，已选择' })
  expect(selectedGroup.textContent).toContain('Claude Code · MiniMax-M4 · High')
  expect(selectedGroup.textContent).toContain('已选择')
  expect(screen.queryByRole('button', { name: '新建会话' })).toBeNull()
  view.unmount()
  const locked = makeProps({ lock: { selection: selected } })
  render(<DockStatus {...locked.props} />)
  const lockedGroup = screen.getByRole('group', { name: '当前引擎 Claude Code，模型 MiniMax-M4，推理档位 High，已锁定' })
  expect(lockedGroup.textContent).toContain('已锁定')
  expect(lockedGroup.title).toBe(zh['panel.locked'])
  expect(screen.queryByRole('status', { name: '已选择' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '新建会话' }))
  await waitFor(() => expect(locked.newSession).toHaveBeenCalledOnce())
  cleanup()
  const failed = makeProps({ lock: { selection: selected }, newSession: async () => 'workspace unavailable' })
  render(<DockStatus {...failed.props} />)
  fireEvent.click(screen.getByRole('button', { name: '新建会话' }))
  expect((await screen.findByRole('alert')).textContent).toBe('无法新建会话：workspace unavailable')
})

it('names the unselected route after the catalog loads without a selection', () => {
  const { props } = makeProps({ selection: null })
  render(<DockStatus {...props} />)
  expect(screen.getByText('未选择模型')).toBeTruthy()
  expect(screen.queryByRole('group')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

it('distinguishes loading, empty, live, failed-stale, and recovered process states', () => {
  const { props, retryProcesses } = makeProps({
    selection: selected,
    lock: { selection: selected },
    process: { engine: null, status: 'loading', error: null, updatedAt: null, retrying: false },
  })
  const view = render(<DockStatus {...props} />)
  const process = () => document.querySelector('[data-process-status]') as HTMLElement
  expect(process().getAttribute('data-process-status')).toBe('loading')
  expect(process().textContent).toContain('正在读取进程状态…')
  view.rerender(<DockStatus {...props} />)
  return (async () => {
    const rerender = (next: ProcessSnapshot) => view.rerender(<DockStatus {...makeProps({
      selection: selected, lock: { selection: selected }, process: next, retryProcesses: () => retryProcesses(),
    }).props} />)
    rerender({ engine: null, status: 'ready', error: null, updatedAt: 1, retrying: false })
    expect(process().getAttribute('data-process-status')).toBe('ready')
    expect(process().textContent).toContain('暂无外部进程数据')
    const live = { engine: 'Claude Code', busy: true, children: 2, subagents: [{ id: 'agent', status: 'running' as const }] }
    rerender({ engine: live, status: 'ready', error: null, updatedAt: 2, retrying: false })
    expect(process().textContent).toContain('Claude Code · 运行中')
    expect(process().getAttribute('title')).toBeNull()
    rerender({ engine: live, status: 'error', error: 'disconnected', updatedAt: 2, retrying: true })
    expect(process().textContent).toContain('Claude Code · 运行中（上次状态）')
    expect(process().textContent).toContain('正在重试…')
    expect(process().getAttribute('title')).toBe('进程状态读取失败：disconnected')
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    rerender({ engine: live, status: 'error', error: 'disconnected', updatedAt: 2, retrying: false })
    expect(process().textContent).toContain('Claude Code · 运行中（上次状态）')
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(retryProcesses).toHaveBeenCalledOnce()
    rerender({ engine: null, status: 'error', error: 'unavailable', updatedAt: null, retrying: false })
    expect(process().textContent).toContain('进程状态读取失败')
    expect(process().getAttribute('title')).toBe('进程状态读取失败：unavailable')
    rerender({ engine: null, status: 'ready', error: null, updatedAt: 3, retrying: false })
    expect(process().textContent).toContain('暂无外部进程数据')
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    rerender(idle)
    expect(process()).toBeNull()
  })()
})

it('stays out of subagent Sessions', () => {
  for (const variant of [{ subagent: true }, { listed: true }]) {
    const { props } = makeProps(variant)
    const view = render(<DockStatus {...props} />)
    expect(view.container.textContent).toBe('')
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
  }
})
