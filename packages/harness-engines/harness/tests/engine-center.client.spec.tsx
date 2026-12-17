// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { EngineCenter, type EngineCenterInjected, type EngineCenterProps } from '../src/client/EngineCenter.tsx'
import {
  ENGINE_CENTER_ENTRIES, ENGINE_CENTER_IDS, engineCenterCopyKey, isEngineCenterDetectable,
} from '../src/client/engine-center-data.ts'
import type { CheckRow } from '../src/preferences.ts'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type Request = NonNullable<EngineCenterInjected['request']>
type Callback = () => void

function makeProps(page?: string, options: { request?: Request | undefined; openConfig?: Callback | undefined; closePage?: Callback } = {}) {
  const install = vi.fn()
  const update = vi.fn()
  const openPackage = vi.fn()
  const openPage = vi.fn()
  const closePage = options.closePage ?? vi.fn()
  const request = 'request' in options ? options.request : vi.fn(async (): Promise<CheckRow[]> => [])
  const openConfig = 'openConfig' in options ? options.openConfig : vi.fn()
  return {
    value: {
      page, install, update, openPackage, openPage, closePage, request, openConfig, t: makeTranslate(zh),
    } as unknown as EngineCenterProps,
    install, update, openPackage, openPage, closePage, request, openConfig,
  }
}

function checkRows(): CheckRow[] {
  return [
    { name: 'DeepSeek Harness', installed: '已加载', auth: '由 DSH 管理', network: '地址可达 (HTTP 200)', models: '目录中有 2 个模型' },
    { name: 'Claude Code', installed: '已安装', auth: '已登录', network: '地址可达 (HTTP 200)', models: '已配置 claude-fable-5-2' },
    { name: 'Codex', installed: '未找到启动程序', auth: '无法确认，请检查登录或命令版本', network: '连接失败，请检查地址、代理或网络', models: '模型不在目录中' },
  ]
}

describe('engine center', () => {
  it('lists all eleven engines as unchecked without calling Host callbacks, request, or network', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { value, install, update, openPackage, openPage, closePage, request, openConfig } = makeProps()
    const { container } = render(<EngineCenter {...value} />)
    expect(container.querySelector('[data-engine-center="list"]')).not.toBeNull()
    expect(ENGINE_CENTER_ENTRIES.map(entry => entry.name)).toEqual([
      'DeepSeek Harness', 'Claude Code', 'Codex', 'Pi', 'Antigravity', 'Grok Build',
      'OpenCode', 'Oh My Pi', 'Kimi Code CLI', 'MiniMax Code', 'ZCode',
    ])
    expect(ENGINE_CENTER_ENTRIES.filter(isEngineCenterDetectable).map(entry => entry.name)).toEqual([
      'DeepSeek Harness', 'Claude Code', 'Codex', 'Pi', 'Antigravity', 'Grok Build',
    ])
    const cards = screen.getAllByRole('button', { name: /^查看 .+ 介绍$/u })
    expect(cards).toHaveLength(11)
    for (const entry of ENGINE_CENTER_ENTRIES) {
      expect(screen.getByRole('button', { name: `查看 ${entry.name} 介绍` })).toBeTruthy()
      expect(screen.getByText(zh[engineCenterCopyKey(entry.id, 'summary')])).toBeTruthy()
    }
    expect(screen.getAllByText(zh['center.status.unchecked'])).toHaveLength(11)
    expect(screen.queryByText(/已检测|已安装/u)).toBeNull()
    for (const spy of [install, update, openPackage, openPage, closePage, request, openConfig, fetchMock]) expect(spy).not.toHaveBeenCalled()
  })

  it('opens an introduction through openPage, returns through closePage, and does not auto-check', () => {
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
    expect(screen.getByText(zh['center.detect.notRun'])).toBeTruthy()
    expect(screen.getByText(/检测状态.*未检测/u)).toBeTruthy()
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(false)
    expect(detail.request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: zh['center.back'] }))
    expect(detail.closePage).toHaveBeenCalledOnce()
    for (const spy of [detail.install, detail.update, detail.openPackage, detail.openPage, detail.request]) expect(spy).not.toHaveBeenCalled()
  })

  it('shows static install guidance without invoking Host installation or any command', () => {
    const { value, install, update, openPackage, openPage, closePage, request } = makeProps('codex')
    render(<EngineCenter {...value} />)
    const open = screen.getByRole('button', { name: zh['center.action.installOpen'] })
    expect(open.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('npm install -g @openai/codex')).toBeNull()
    fireEvent.click(open)
    expect(open.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('npm install -g @openai/codex')).toBeTruthy()
    expect(screen.getByText('codex --version')).toBeTruthy()
    expect(screen.getByText(zh['center.action.installSafety'])).toBeTruthy()
    for (const spy of [install, update, openPackage, openPage, closePage, request]) expect(spy).not.toHaveBeenCalled()
  })

  it('opens the existing Harness console for registered engines, closes the plugin page first, and keeps detection state', async () => {
    const order: string[] = []
    const openConfig = vi.fn(() => { order.push('open-config') })
    const closePage = vi.fn(() => { order.push('close-page') })
    const request = vi.fn(async () => checkRows())
    const { value, install, update, openPackage, openPage } = makeProps('claude-code', { openConfig, closePage, request })
    const { container } = render(<EngineCenter {...value} />)
    expect((screen.getByRole('button', { name: zh['center.action.configure'] }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText(zh['center.action.configureHint'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(container.querySelector('[data-status="checked"]')).not.toBeNull())
    const detectionCalls = request.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.configure'] }))
    expect(closePage).toHaveBeenCalledOnce()
    expect(openConfig).toHaveBeenCalledOnce()
    expect(order).toEqual(['close-page', 'open-config'])
    expect(request).toHaveBeenCalledTimes(detectionCalls)
    expect(container.querySelector('[data-status="checked"]')).not.toBeNull()
    expect(container.querySelector('[data-check-row="installed"]')).not.toBeNull()
    expect(screen.getByText(zh['center.action.configureHint'])).toBeTruthy()
    for (const spy of [install, update, openPackage, openPage]) expect(spy).not.toHaveBeenCalled()
    const testButton = screen.getByRole('button', { name: zh['center.action.test'] }) as HTMLButtonElement
    expect(testButton.disabled).toBe(true)
    fireEvent.click(testButton)
    expect(request).toHaveBeenCalledTimes(detectionCalls)
  })

  it('keeps model test disabled with its own reason and without side effects', () => {
    const { value, install, openPage, closePage, request, openConfig } = makeProps('claude-code')
    render(<EngineCenter {...value} />)
    const testButton = screen.getByRole('button', { name: zh['center.action.test'] }) as HTMLButtonElement
    expect(testButton.disabled).toBe(true)
    expect(testButton.getAttribute('aria-describedby')).toBe('harness-engine-center-test-reason')
    expect(screen.getByText(zh['center.action.testHint'])).toBeTruthy()
    expect(screen.getByText(zh['center.action.testStates'])).toBeTruthy()
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText(/检测状态.*未检测/u)).toBeTruthy()
    fireEvent.click(testButton)
    for (const spy of [install, openPage, closePage, request, openConfig]) expect(spy).not.toHaveBeenCalled()
  })

  it('disables configuration when the Host exposes no panel navigation callback', () => {
    const { value, request, closePage } = makeProps('claude-code', { openConfig: undefined })
    render(<EngineCenter {...value} />)
    expect((screen.getByRole('button', { name: zh['center.action.configure'] }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(zh['center.action.configureUnsupported'])).toBeTruthy()
    expect(request).not.toHaveBeenCalled()
    expect(closePage).not.toHaveBeenCalled()
  })

  it('calls only the check diagnostic after an explicit click and renders its four fields', async () => {
    const rows = checkRows()
    const request = vi.fn(async (_method: string, _data?: unknown, _signal?: AbortSignal) => rows)
    const { value, install, update, openPackage, openPage, closePage } = makeProps('claude-code', { request })
    const { container } = render(<EngineCenter {...value} />)
    expect(request).not.toHaveBeenCalled()
    expect(screen.queryByText('已安装')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(container.querySelector('[data-check-row="installed"]')).not.toBeNull())
    expect(request).toHaveBeenCalledTimes(1)
    const call = request.mock.calls[0]!
    expect(call[0]).toBe('check')
    expect(call[1]).toBeUndefined()
    expect(call[2]).toBeInstanceOf(AbortSignal)
    expect(request.mock.calls.map(item => item[0])).toEqual(['check'])
    for (const [field, value] of [
      ['installed', '已安装'], ['auth', '已登录'],
      ['network', '地址可达 (HTTP 200)'], ['models', '已配置 claude-fable-5-2'],
    ] as const) {
      const row = container.querySelector(`[data-check-row="${field}"]`)
      expect(row?.textContent).toContain(value)
    }
    expect(container.querySelector('[data-status="checked"]')).not.toBeNull()
    expect(container.querySelector('[data-checked-at]')?.textContent).toMatch(/^检测时间：\d{2}:\d{2}:\d{2}$/u)
    expect(screen.queryByText(/实测成功|模型已回复|probeModel/u)).toBeNull()
    for (const spy of [install, update, openPackage, openPage, closePage]) expect(spy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
    expect(request.mock.calls.map(item => item[0])).toEqual(['check', 'check'])
  })

  it('updates the list card status after a successful per-engine check', async () => {
    const request = vi.fn(async () => checkRows())
    const { value } = makeProps('claude-code', { request })
    const view = render(<EngineCenter {...value} />)
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(view.container.querySelector('[data-status="checked"]')).not.toBeNull())
    view.rerender(<EngineCenter {...value} page={undefined} />)
    const card = view.container.querySelector('[data-engine-id="claude-code"]')
    expect(card?.textContent).toContain(zh['center.status.checked'])
    expect(screen.getByRole('button', { name: '查看 Codex 介绍' }).textContent).toContain(zh['center.status.unchecked'])
  })

  it('reports a missing diagnostic row without fabricating installed or model success', async () => {
    const request = vi.fn(async () => [checkRows()[0]!])
    const { value } = makeProps('claude-code', { request })
    const { container } = render(<EngineCenter {...value} />)
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(screen.getByText(zh['center.detect.missing'])).toBeTruthy())
    expect(container.querySelector('[data-check-row]')).toBeNull()
    expect(container.querySelector('[data-status="missing"]')).not.toBeNull()
    expect(container.querySelector('[data-checked-at]')).not.toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('shows an error, releases loading, and allows a retry with a new check', async () => {
    const request = vi.fn(async () => { throw new Error('diagnostic-down') })
    const { value } = makeProps('codex', { request })
    const { container } = render(<EngineCenter {...value} />)
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('diagnostic-down'))
    expect(screen.queryByRole('button', { name: zh['center.detect.cancel'] })).toBeNull()
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByRole('alert').textContent).toBe(zh['center.detect.error'].replace('{message}', 'diagnostic-down'))
    expect(container.querySelector('[data-status="error"]')).not.toBeNull()
    expect(container.querySelector('[data-checked-at]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  })

  it('cancels an in-flight check immediately and ignores a late result', async () => {
    let resolveCheck: (rows: CheckRow[]) => void = () => {}
    let receivedSignal: AbortSignal | undefined
    const request = vi.fn((_method: string, _data?: unknown, signal?: AbortSignal) => {
      receivedSignal = signal
      return new Promise<CheckRow[]>(resolve => { resolveCheck = resolve })
    })
    const { value } = makeProps('claude-code', { request })
    const { container } = render(<EngineCenter {...value} />)
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.detect'] }))
    await waitFor(() => expect(screen.getByRole('button', { name: zh['center.detect.cancel'] })).toBeTruthy())
    expect(screen.getByText(zh['center.detect.checking'])).toBeTruthy()
    expect(receivedSignal).toBeInstanceOf(AbortSignal)
    fireEvent.click(screen.getByRole('button', { name: zh['center.detect.cancel'] }))
    expect(receivedSignal?.aborted).toBe(true)
    expect(screen.getByText(zh['center.detect.cancelled'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: zh['center.detect.cancel'] })).toBeNull()
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(false)
    expect(container.querySelector('[data-checked-at]')).not.toBeNull()
    resolveCheck(checkRows())
    await Promise.resolve()
    await Promise.resolve()
    expect(screen.queryByText('已安装')).toBeNull()
    expect(screen.getByText(zh['center.detect.cancelled'])).toBeTruthy()
  })

  it('disables detection and configuration for catalog-only engines and explains that they are not integrated', () => {
    const { value, install, request, openConfig, closePage } = makeProps('kimi-code-cli')
    render(<EngineCenter {...value} />)
    const detect = screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement
    expect(detect.disabled).toBe(true)
    const configure = screen.getByRole('button', { name: zh['center.action.configure'] }) as HTMLButtonElement
    expect(configure.disabled).toBe(true)
    expect(screen.getByText(zh['center.action.configureCatalog'])).toBeTruthy()
    expect(screen.getByText(zh['center.action.configureCatalog']).textContent).toContain('尚未接入')
    expect(screen.getByText(zh['center.detect.catalog'])).toBeTruthy()
    expect(screen.getByText(zh['center.detect.catalog']).textContent).toContain('仅介绍，尚未接入')
    expect(screen.queryByText(zh['center.detect.notRun'])).toBeNull()
    expect(screen.getByText(zh['center.badge.catalog'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: zh['center.action.installOpen'] }))
    expect(screen.getByText(zh['center.action.installUnavailable'])).toBeTruthy()
    expect(screen.queryByText(/npm install|curl /u)).toBeNull()
    expect(install).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
    expect(openConfig).not.toHaveBeenCalled()
    expect(closePage).not.toHaveBeenCalled()
  })

  it('disables detection with a reason when the Host exposes no diagnostic request', () => {
    const { value } = makeProps('codex', { request: undefined })
    render(<EngineCenter {...value} />)
    expect((screen.getByRole('button', { name: zh['center.action.detect'] }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(zh['center.detect.unsupported'])).toBeTruthy()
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
      for (const key of [
        'center.detect.notRun', 'center.detect.checking', 'center.detect.cancel',
        'center.detect.checkedAt', 'center.detect.cancelled', 'center.detect.error',
        'center.detect.missing', 'center.detect.catalog', 'center.detect.unsupported',
        'center.action.configureHint', 'center.action.configureCatalog', 'center.action.configureUnsupported',
      ] as const) {
        const text = t(key)
        expect(text.trim(), key).not.toBe('')
        expect(text, key).not.toBe(key)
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
