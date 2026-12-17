// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { EngineCenter, type EngineCenterProps } from '../src/client/EngineCenter.tsx'
import {
  ENGINE_CENTER_ENTRIES, ENGINE_CENTER_IDS, engineCenterCopyKey,
} from '../src/client/engine-center-data.ts'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function makeProps(page?: string) {
  const install = vi.fn()
  const update = vi.fn()
  const openPackage = vi.fn()
  const openPage = vi.fn()
  const closePage = vi.fn()
  return {
    value: { page, install, update, openPackage, openPage, closePage, t: makeTranslate(zh) } as unknown as EngineCenterProps,
    install, update, openPackage, openPage, closePage,
  }
}

describe('engine center', () => {
  it('lists all eleven engines as unchecked without calling Host callbacks or network', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { value, install, update, openPackage, openPage, closePage } = makeProps()
    const { container } = render(<EngineCenter {...value} />)
    expect(container.querySelector('[data-engine-center="list"]')).not.toBeNull()
    expect(ENGINE_CENTER_ENTRIES.map(entry => entry.name)).toEqual([
      'DeepSeek Harness', 'Claude Code', 'Codex', 'Pi', 'Antigravity', 'Grok Build',
      'OpenCode', 'Oh My Pi', 'Kimi Code CLI', 'MiniMax Code', 'ZCode',
    ])
    const cards = screen.getAllByRole('button', { name: /^查看 .+ 介绍$/u })
    expect(cards).toHaveLength(11)
    for (const entry of ENGINE_CENTER_ENTRIES) {
      expect(screen.getByRole('button', { name: `查看 ${entry.name} 介绍` })).toBeTruthy()
      expect(screen.getByText(zh[engineCenterCopyKey(entry.id, 'summary')])).toBeTruthy()
    }
    expect(screen.getAllByText(zh['center.status.unchecked'])).toHaveLength(11)
    expect(screen.queryByText(/已检测|已安装/u)).toBeNull()
    for (const spy of [install, update, openPackage, openPage, closePage, fetchMock]) expect(spy).not.toHaveBeenCalled()
  })

  it('opens an introduction through openPage and returns through closePage', () => {
    const list = makeProps()
    const view = render(<EngineCenter {...list.value} />)
    fireEvent.click(screen.getByRole('button', { name: '查看 Claude Code 介绍' }))
    expect(list.openPage).toHaveBeenCalledExactlyOnceWith('claude-code')
    for (const spy of [list.install, list.update, list.openPackage, list.closePage]) expect(spy).not.toHaveBeenCalled()
    view.unmount()

    const detail = makeProps('claude-code')
    const { container } = render(<EngineCenter {...detail.value} />)
    expect(container.querySelector('[data-engine-center="detail"]')?.getAttribute('data-engine-id')).toBe('claude-code')
    expect(screen.getByRole('heading', { level: 2, name: 'Claude Code' })).toBeTruthy()
    expect(screen.getByText(zh['center.engine.claude-code.intro'])).toBeTruthy()
    expect(screen.getByRole('heading', { name: zh['center.section.features'] })).toBeTruthy()
    expect(screen.getByRole('heading', { name: zh['center.section.scenarios'] })).toBeTruthy()
    expect(screen.getByRole('heading', { name: zh['center.section.capabilities'] })).toBeTruthy()
    expect(screen.getByRole('heading', { name: zh['center.section.limits'] })).toBeTruthy()
    expect(screen.getByText(zh['center.engine.claude-code.feature.1'])).toBeTruthy()
    expect(screen.getByText(zh['center.engine.claude-code.scenario.1'])).toBeTruthy()
    expect(screen.getByText(zh['center.engine.claude-code.capability.1'])).toBeTruthy()
    expect(screen.getByText(zh['center.engine.claude-code.limit.1'])).toBeTruthy()
    expect(screen.getByText(zh['center.detailNote'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: zh['center.back'] }))
    expect(detail.closePage).toHaveBeenCalledOnce()
    for (const spy of [detail.install, detail.update, detail.openPackage, detail.openPage]) expect(spy).not.toHaveBeenCalled()
  })

  it('shows static install guidance without invoking Host installation or any command', () => {
    const { value, install, update, openPackage, openPage, closePage } = makeProps('codex')
    render(<EngineCenter {...value} />)
    const open = screen.getByRole('button', { name: zh['center.action.installOpen'] })
    expect(open.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('npm install -g @openai/codex')).toBeNull()
    fireEvent.click(open)
    expect(open.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('npm install -g @openai/codex')).toBeTruthy()
    expect(screen.getByText('codex --version')).toBeTruthy()
    expect(screen.getByText(zh['center.action.installSafety'])).toBeTruthy()
    for (const spy of [install, update, openPackage, openPage, closePage]) expect(spy).not.toHaveBeenCalled()
  })

  it('keeps configuration, detection and model test disabled with separate reasons', () => {
    const { value, install, openPage, closePage } = makeProps('claude-code')
    render(<EngineCenter {...value} />)
    expect((screen.getByRole('button', { name: zh['center.action.configure'] }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(true)
    const testButton = screen.getByRole('button', { name: zh['center.action.test'] }) as HTMLButtonElement
    expect(testButton.disabled).toBe(true)
    expect(testButton.getAttribute('aria-describedby')).toBe('harness-engine-center-test-reason')
    expect(screen.getByText(zh['center.action.configureHint'])).toBeTruthy()
    expect(screen.getByText(zh['center.action.detectHint'])).toBeTruthy()
    expect(screen.getByText(zh['center.action.testHint'])).toBeTruthy()
    expect(screen.getByText(zh['center.action.testStates'])).toBeTruthy()
    expect(screen.getByText(/检测状态.*未检测/u)).toBeTruthy()
    fireEvent.click(testButton)
    for (const spy of [install, openPage, closePage]) expect(spy).not.toHaveBeenCalled()
  })

  it('does not offer an install command for a catalog-only engine', () => {
    const { value, install } = makeProps('kimi-code-cli')
    render(<EngineCenter {...value} />)
    expect(screen.getByText(zh['center.badge.catalog'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.installOpen'] }))
    expect(screen.getByText(zh['center.action.installUnavailable'])).toBeTruthy()
    expect(screen.queryByText(/npm install|curl /u)).toBeNull()
    expect(install).not.toHaveBeenCalled()
  })

  it('provides complete bilingual copy for every engine and renders every detail page', () => {
    for (const dictionary of [zh, en]) {
      const t = makeTranslate(dictionary)
      for (const id of ENGINE_CENTER_IDS) {
        const fields = [
          'summary', 'intro', 'feature.1', 'feature.2', 'feature.3',
          'scenario.1', 'scenario.2', 'capability.1', 'capability.2', 'limit.1', 'limit.2',
        ] as const
        for (const field of fields) {
          const key = engineCenterCopyKey(id, field)
          const text = t(key)
          expect(text.trim(), `${id} ${field}`).not.toBe('')
          expect(text, `${id} ${field}`).not.toBe(key)
        }
      }
    }
    for (const entry of ENGINE_CENTER_ENTRIES) {
      const { value } = makeProps(entry.id)
      render(<EngineCenter {...value} />)
      expect(screen.getByRole('heading', { level: 2, name: entry.name })).toBeTruthy()
      expect(screen.getByText(zh['center.detailNote'])).toBeTruthy()
      cleanup()
    }
  })
})
