// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { CollaborationToggle, type CollaborationToggleProps } from '../src/client/CollaborationToggle.tsx'
import { zh } from '../src/client/locales.ts'

afterEach(cleanup)

function props(options: { enabled?: boolean; locked?: boolean; subagent?: boolean; listed?: boolean; hidden?: boolean; setTeamMode?: CollaborationToggleProps['setTeamMode'] } = {}): CollaborationToggleProps {
  const select = (options.subagent || options.listed) ? { subagent: options.subagent ? {} : null } : null
  return {
    sessionId: 'root',
    useProjection: (key: string) => key === 'agentTeam'
      ? options.hidden === true ? undefined : { enabled: options.enabled === true, tasks: [] }
      : key === 'modelSelectionLock' && options.locked === true ? { selection: { provider: 'alpha', model: 'a' } } : null,
    useSession: (pick: (value: { subagent: object | null }) => unknown) => pick({ subagent: select?.subagent ?? null }),
    useSessions: (pick: (value: { byId: { root?: { origin?: string } } }) => unknown) => pick({
      byId: options.listed === true ? { root: { origin: 'subagent' } } : {},
    }),
    setTeamMode: options.setTeamMode ?? vi.fn(async () => null),
    t: makeTranslate(zh),
  } as unknown as CollaborationToggleProps
}

it('shows only an icon switch while off and expands the state while enabled', async () => {
  const setTeamMode = vi.fn(async () => null as string | null)
  render(<CollaborationToggle {...props({ enabled: false, setTeamMode })} />)
  const off = screen.getByRole('switch', { name: '协作模式：关闭' }) as HTMLButtonElement
  expect(off.textContent).toBe('')
  expect(off.title).toBe(zh['team.turnOn'])
  expect(screen.queryByText(zh['team.label'])).toBeNull()
  fireEvent.click(off)
  await waitFor(() => expect(setTeamMode).toHaveBeenCalledExactlyOnceWith('root', true))
  await waitFor(() => expect(off.disabled).toBe(false))
  cleanup()
  render(<CollaborationToggle {...props({ enabled: true, setTeamMode })} />)
  const on = screen.getByRole('switch', { name: '协作模式：开启' })
  expect(on.textContent).toContain('协作模式')
  expect(on.textContent).toContain('已开启')
  expect(on.title).toBe(zh['team.turnOff'])
  fireEvent.click(on)
  await waitFor(() => expect(setTeamMode).toHaveBeenLastCalledWith('root', false))
})

it('replaces the switch with a readable locked badge whether teamwork is on or off', () => {
  const on = props({ locked: true, enabled: true })
  render(<CollaborationToggle {...on} />)
  expect(screen.queryByRole('switch')).toBeNull()
  const badge = screen.getByRole('status', { name: '协作模式：开启，已锁定' })
  expect(badge.tagName).toBe('SPAN')
  expect(badge.textContent).toContain('协作模式')
  expect(badge.textContent).toContain('已开启')
  expect(badge.title).toBe(zh['team.locked'])
  expect(badge.querySelectorAll('svg')).toHaveLength(2)
  const description = document.getElementById(badge.getAttribute('aria-describedby') ?? '')
  expect(description?.textContent).toBe(zh['team.locked'])
  expect(on.setTeamMode).not.toHaveBeenCalled()
  cleanup()
  const off = props({ locked: true, enabled: false })
  render(<CollaborationToggle {...off} />)
  expect(screen.queryByRole('switch')).toBeNull()
  const offBadge = screen.getByRole('status', { name: '协作模式：关闭，已锁定' })
  expect(offBadge.textContent).toContain('协作模式')
  expect(offBadge.textContent).toContain('已关闭')
  expect(offBadge.title).toBe(zh['team.locked'])
  expect(offBadge.querySelectorAll('svg')).toHaveLength(2)
  expect(off.setTeamMode).not.toHaveBeenCalled()
})

it('renders a stable placeholder while the teamwork projection is unavailable', () => {
  render(<CollaborationToggle {...props({ hidden: true })} />)
  const placeholder = screen.getByRole('status', { name: '正在读取协作状态' })
  expect(placeholder.textContent).toBe('')
  expect(placeholder.closest('[data-team-state]')?.getAttribute('data-team-state')).toBe('loading')
  expect(screen.queryByRole('switch')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

it('keeps the last valid teamwork state when the projection temporarily disappears', async () => {
  const setTeamMode = vi.fn(async () => null as string | null)
  const view = render(<CollaborationToggle {...props({ enabled: true, setTeamMode })} />)
  const on = screen.getByRole('switch', { name: '协作模式：开启' }) as HTMLButtonElement
  expect(on.disabled).toBe(false)
  view.rerender(<CollaborationToggle {...props({ hidden: true, setTeamMode })} />)
  const stale = screen.getByRole('switch', { name: '协作模式：开启' }) as HTMLButtonElement
  expect(stale.textContent).toContain('已开启')
  expect(stale.disabled).toBe(true)
  expect(stale.title).toBe(zh['team.loading'])
  expect(stale.getAttribute('aria-busy')).toBe('true')
  fireEvent.click(stale)
  expect(setTeamMode).not.toHaveBeenCalled()
  view.rerender(<CollaborationToggle {...props({ enabled: false, setTeamMode })} />)
  expect(screen.getByRole('switch', { name: '协作模式：关闭' }).hasAttribute('disabled')).toBe(false)
})

it('hides the control for subagent Sessions', () => {
  for (const variant of [{ subagent: true }, { listed: true }]) {
    render(<CollaborationToggle {...props(variant)} />)
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
  }
})

it('keeps the last state and reports the full failure text when saving fails', async () => {
  const setTeamMode = vi.fn(async () => 'team/locked: leave this Session')
  render(<CollaborationToggle {...props({ enabled: false, setTeamMode })} />)
  fireEvent.click(screen.getByRole('switch', { name: '协作模式：关闭' }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toBe('无法保存协作模式：team/locked: leave this Session')
  expect(alert.title).toBe('无法保存协作模式：team/locked: leave this Session')
  expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false')
  // 再次点击会重试保存。
  fireEvent.click(screen.getByRole('switch', { name: '协作模式：关闭' }))
  await waitFor(() => expect(setTeamMode).toHaveBeenCalledTimes(2))
})
