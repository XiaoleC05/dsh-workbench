window.__ModuleLoader__.load({
  id: '@local/session-control-answer-mode',
  factory(require, shared = {}) {
    const React = require('react')
    const h = React.createElement
    const tooltip = shared.tooltip ?? (typeof createTooltip === 'function' ? createTooltip(React) : null)
    const Tooltip = tooltip ? tooltip.Tooltip : null
    if (shared) shared.createAnswerModeStore = createStore
    const PATH = '/assist-suite/answer-mode'
    const FEATURE_STORE_KEY = '__SESSION_CONTROL_FEATURES__'
    const EMPTY_SNAPSHOT = Object.freeze({ features: [], pending: {} })
    const INERT_STORE = Object.freeze({ getSnapshot: () => EMPTY_SNAPSHOT, subscribe: () => () => {}, isEnabled: () => true })

    /** The shared switch store, or an inert stand-in when this surface runs without it. */
    function featureStore() {
      const store = typeof window !== 'undefined' ? window[FEATURE_STORE_KEY] : undefined
      return store !== undefined && store !== null && typeof store.getSnapshot === 'function' ? store : INERT_STORE
    }
    // The host's Agent can trail the Session it serves by a few hundred milliseconds.
    const NOT_READY_TRIES = 20
    const NOT_READY_DELAY_MS = 250
    const IDLE_POLL_MS = 1000
    const MODES = [
      { id: 'chat', label: '讨论', description: '只读：阅读、搜索与提问，不改文件、不执行命令。' },
      { id: 'agent', label: '执行', description: '保留智能体的全部工具。' },
    ]
    const MODE_ALIASES = { chat: 'chat', plan: 'chat', debug: 'agent', agent: 'agent' }
    const normalizeMode = value => typeof value === 'string' && Object.hasOwn(MODE_ALIASES, value) ? MODE_ALIASES[value] : null
    const modeIds = new Set(MODES.map(mode => mode.id))
    const isSession = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id) && id !== 'new' && id !== 'undefined'

    function createStore(fetchImpl = (...args) => fetch(...args)) {
      const sessions = new Map()
      function forSession(sessionId) {
        const id = String(sessionId ?? '')
        if (sessions.has(id)) return sessions.get(id)
        let state = { status: 'idle', mode: null, modes: MODES, canSwitch: false, error: null, saving: false, reason: '' }
        let generation = 0
        let loading = null
        let pending = 0
        const listeners = new Set()
        const publish = patch => {
          state = { ...state, ...patch }
          for (const listener of listeners) listener()
        }
        async function request(options) {
          const response = await fetchImpl(PATH + (options ? '' : '?sessionId=' + encodeURIComponent(id)), {
            credentials: 'same-origin', cache: 'no-store',
            ...(options ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: id, mode: options.mode }) } : {}),
          })
          const payload = await response.json().catch(() => null)
          if (!response.ok || payload?.ok !== true) {
            const message = payload?.error?.message || '无法读取回答模式，请重试。'
            const failure = new Error(message)
            // Keep both, because a 404 means "not yet" for a Session the host is still composing.
            failure.code = payload?.error?.code
            failure.status = response.status
            throw failure
          }
          const value = payload.data
          const mode = value?.mode === null ? null : normalizeMode(value?.mode)
          if (!value || (value.mode !== null && mode === null) || typeof value.canSwitch !== 'boolean') {
            throw new Error('回答模式状态无效，请刷新重试。')
          }
          const suppliedModes = Array.isArray(value.modes) ? value.modes : []
          const twoModeCatalog = suppliedModes.length === 2
            && suppliedModes.every(entry => entry?.id === 'chat' || entry?.id === 'agent')
          const modes = MODES.map(mode => {
            const supplied = twoModeCatalog ? suppliedModes.find(entry => entry?.id === mode.id) : null
            return supplied && typeof supplied.label === 'string' && typeof supplied.description === 'string' ? { ...mode, label: supplied.label, description: supplied.description } : mode
          })
          return { mode, canSwitch: value.canSwitch, modes, reason: typeof value.reason === 'string' ? value.reason : '' }
        }
        async function load(force = false) {
          if (!isSession(id)) {
            publish({ status: 'error', canSwitch: false, error: '当前会话尚未就绪。' })
            return false
          }
          if (state.saving) return false
          if (loading && !force) return loading
          const current = ++generation
          if (state.status !== 'ready') publish({ status: 'loading', canSwitch: false, error: null })
          loading = (async () => {
            try {
              const value = await request()
              pending = 0
              if (current === generation) publish({ ...value, status: 'ready', error: null })
              return current === generation
            } catch (error) {
              // A Session the host has not composed yet answers 404. That is a
              // "not yet", so stay in loading and ask again instead of showing
              // 模式异常 for a Session that is one poll away from working.
              if (error?.code === 'SESSION_NOT_FOUND' && pending < NOT_READY_TRIES) {
                pending += 1
                if (current === generation) publish({ status: 'loading', canSwitch: false, error: null })
                setTimeout(() => { if (current === generation) void load() }, NOT_READY_DELAY_MS)
                return false
              }
              pending = 0
              if (current === generation) publish({ status: 'error', canSwitch: false, error: error instanceof Error ? error.message : '回答模式加载失败，请重试。' })
              return false
            } finally { if (current === generation) loading = null }
          })()
          return loading
        }
        async function select(mode) {
          const target = normalizeMode(mode)
          if (target === null || !modeIds.has(target) || state.saving || state.status !== 'ready' || !state.canSwitch) return false
          const current = ++generation
          pending = 0
          loading = null
          publish({ saving: true, error: null })
          try {
            const value = await request({ mode: target })
            if (current === generation) publish({ ...value, status: 'ready', saving: false, error: null })
            return current === generation
          } catch (error) {
            if (current === generation) publish({ status: 'error', saving: false, canSwitch: false, error: error instanceof Error ? error.message : '模式保存失败，请重新读取状态。' })
            return false
          }
        }
        const session = {
          subscribe(listener) {
            listeners.add(listener)
            return () => {
              listeners.delete(listener)
              // Evict idle entries so the store does not grow with every
              // conversation opened over the page's lifetime.
              if (listeners.size === 0 && loading === null && !state.saving) sessions.delete(id)
            }
          },
          getSnapshot: () => state, load, select,
        }
        sessions.set(id, session)
        return session
      }
      return { forSession }
    }

    function ModeGlyph({ mode }) {
      const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true }
      const stroke = { stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }
      if (mode === 'agent') return h('svg', common, h('path', { d: 'M9.2 1.8 3.5 9h3.2L6.3 14.2 12.5 7H9.2V1.8Z', ...stroke }))
      return h('svg', common, h('path', { d: 'M3 3.5h10a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H7l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z', ...stroke }))
    }

    function ModeButton(props) {
      const id = String(props.sessionId ?? '')
      const session = props.store.forSession(id)
      const state = React.useSyncExternalStore(session.subscribe, session.getSnapshot)
      // The panel switch: hidden and idle while answer mode is off; every hook
      // still runs so flipping it back on does not change the hook order.
      const features = featureStore()
      React.useSyncExternalStore(features.subscribe, features.getSnapshot)
      const hidden = !features.isEnabled('answerMode')
      const running = typeof props.useSession === 'function' ? props.useSession(snapshot => snapshot?.running === true || snapshot?.removed === true) : false
      const phase = typeof props.useInput === 'function' ? props.useInput(snapshot => snapshot?.phase) : 'plain'
      const busy = running || (typeof phase === 'string' && phase !== 'plain')
      const [open, setOpen] = React.useState(false)
      const root = React.useRef(null)
      const trigger = React.useRef(null)
      const menu = React.useRef(null)
      const currentSession = React.useRef(id)
      currentSession.current = id
      const disabled = busy || state.saving || state.status !== 'ready' || !state.canSwitch
      const selected = state.modes.find(mode => mode.id === state.mode)
      const label = state.saving ? '切换中…' : state.status === 'loading' || state.status === 'idle' ? '加载模式…' : selected?.label ?? '模式异常'
      const reason = busy
        ? '请等待回答完成或停止后切换模式。'
        : state.saving
          ? '正在保存回答模式。'
          : state.error || state.reason
            || (state.status !== 'ready'
              ? '正在读取回答模式。'
              : !state.canSwitch ? '当前暂时无法切换回答模式。' : selected?.description || '选择本会话的回答模式。')

      React.useEffect(() => {
        setOpen(false)
        if (hidden) return undefined
        // 强制刷新以覆盖回答期间发出的旧轮询请求。
        void session.load(true)
        // busy 变化会重置本效果并立即刷新。
        const timer = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) void session.load() }, IDLE_POLL_MS)
        return () => clearInterval(timer)
      }, [session, hidden, busy])

      React.useEffect(() => {
        if (disabled) setOpen(false)
      }, [disabled])

      React.useEffect(() => {
        if (!open) return undefined
        const outside = event => { if (!root.current?.contains(event.target)) setOpen(false) }
        document.addEventListener('pointerdown', outside)
        const active = menu.current?.querySelector('[aria-checked="true"]') || menu.current?.querySelector('[role="menuitemradio"]')
        active?.focus()
        return () => document.removeEventListener('pointerdown', outside)
      }, [open])

      function close() { setOpen(false); trigger.current?.focus() }
      function onMenuKey(event) {
        if (event.key === 'Escape') { event.preventDefault(); close(); return }
        if (event.key === 'Tab') { setOpen(false); return }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const entries = [...(menu.current?.querySelectorAll('[role="menuitemradio"]') || [])]
        if (entries.length === 0) return
        const current = entries.indexOf(document.activeElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length
        entries[next]?.focus()
      }
      async function choose(mode) {
        const origin = id
        setOpen(false)
        await session.select(mode)
        if (currentSession.current === origin) trigger.current?.focus()
      }

      if (hidden) return null
      const triggerWrap = h('span', { className: 'am-trigger-wrap' + (disabled ? ' is-disabled' : '') },
        h('button', {
          ref: trigger, type: 'button', className: 'am-trigger', disabled,
          'aria-label': '回答模式：' + label, 'aria-haspopup': 'menu',
          'aria-expanded': open, 'aria-busy': state.saving || state.status === 'loading',
          onClick: () => { if (!disabled) { setOpen(!open); session.load() } },
          onKeyDown: event => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (!disabled) setOpen(true) }
            else if (event.key === 'Escape') close()
          },
        }, h('span', { className: 'am-glyph', 'aria-hidden': true }, h(ModeGlyph, { mode: state.mode })), h('span', { className: 'am-label' }, label), h('svg', { className: 'am-caret', width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true }, h('path', { d: 'm3 4.5 3 3 3-3', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' }))))
      // 禁用按钮吞悬停，原因放外层；悬停/聚焦提示由共享 Tooltip 渲染。
      const triggerNode = Tooltip
        ? h(Tooltip, { label: reason, side: 'top', align: 'center', delayMs: 250, maxWidth: 300 }, triggerWrap)
        : triggerWrap
      return h('div', { className: 'am-control', ref: root },
        triggerNode,
        open ? h('div', { className: 'am-menu', role: 'menu', 'aria-label': '回答模式', ref: menu, onKeyDown: onMenuKey },
          state.modes.map(mode => h('button', {
            type: 'button', className: 'am-option', role: 'menuitemradio', key: mode.id,
            'aria-checked': state.mode === mode.id, tabIndex: -1,
            title: mode.description,
            onClick: () => choose(mode.id),
          }, h('span', { className: 'am-option-copy' }, h('span', { className: 'am-option-label' }, mode.label), h('span', { className: 'am-description' }, mode.description)), h('span', { className: 'am-check', 'aria-hidden': true }, state.mode === mode.id ? '✓' : ''))),
        ) : null,
        state.status === 'error' ? h('div', { className: 'am-error', role: 'alert' },
          h('span', null, state.error),
          h('button', { type: 'button', className: 'am-retry', onClick: () => session.load() }, '重试'),
        ) : null,
      )
    }

    const CSS = `
.am-control{position:relative;display:inline-flex;align-items:center;flex:none;font:inherit;--am-info:var(--dsw-alias-button-info-fill,#2563eb);--am-text:var(--dsw-alias-label-primary,#1f2328);--am-muted:var(--dsw-alias-label-secondary,#737780);--am-border:var(--dsw-alias-border-l2,rgba(127,127,127,.25));--am-accent:color-mix(in srgb,var(--am-info) 78%,var(--am-text));--am-danger:var(--dsw-alias-state-error-primary,#c43b3b);--am-danger-ink:color-mix(in srgb,var(--am-danger) 60%,var(--am-text));--am-raised:var(--dsw-alias-bg-layer-2,#fff)}
.am-trigger{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 9px;border:1px solid var(--am-border);border-radius:999px;background:transparent;color:var(--am-text);font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
.am-trigger:hover:not(:disabled),.am-option:hover,.am-option:focus-visible{background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.12))}
.am-trigger:focus-visible,.am-option:focus-visible,.am-retry:focus-visible{outline:2px solid var(--am-accent);outline-offset:2px}
.am-trigger-wrap{display:inline-flex;flex:none}.am-trigger-wrap.is-disabled{cursor:default}
.am-trigger:disabled{color:var(--am-muted);cursor:default;pointer-events:none}
.am-glyph{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex:none}.am-label{font-weight:500}.am-caret{flex:none;color:var(--am-muted)}
.am-menu{position:absolute;left:0;bottom:calc(100% + 8px);z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;gap:2px;width:264px;max-width:calc(100vw - 40px);padding:6px;border:1px solid var(--am-border);border-radius:12px;background:var(--am-raised);box-shadow:var(--dsw-elevation-prominent,0 4px 16px rgba(0,0,0,.12))}
.am-option{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:8px 9px;border:0;border-radius:8px;background:transparent;color:var(--am-text);text-align:left;font:inherit;cursor:pointer}
.am-option-copy{display:flex;flex:1;min-width:0;flex-direction:column;gap:1px}.am-option-label{font-size:13px;line-height:18px;font-weight:500}.am-description{font-size:11px;line-height:16px;color:var(--am-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.am-check{width:14px;flex:none;font-size:13px;color:var(--am-accent)}.am-option[aria-checked=true]{background:color-mix(in srgb,var(--am-info) 8%,transparent)}.am-option[aria-checked=true] .am-option-label{font-weight:600}
.am-error{position:absolute;bottom:calc(100% + 8px);left:0;z-index:999;box-sizing:border-box;display:flex;align-items:center;gap:9px;width:264px;max-width:calc(100vw - 40px);padding:9px 11px;border:1px solid var(--am-border);border-radius:10px;background:var(--am-raised);color:var(--am-danger-ink);font-size:12px;line-height:18px;overflow-wrap:anywhere;box-shadow:var(--dsw-elevation-prominent,0 4px 16px rgba(0,0,0,.12))}.am-retry{flex:none;border:0;background:transparent;color:var(--am-accent);font:inherit;cursor:pointer;padding:3px}
@media(max-width:480px){.am-trigger{height:32px;padding:0 9px}.am-menu,.am-error{max-width:calc(100vw - 32px)}}
@media(prefers-reduced-motion:reduce){.am-trigger{transition:none}}
` + (tooltip ? tooltip.CSS : '')
    function ensureStyles() {
      if (typeof document === 'undefined' || document.querySelector('style[data-plugin-css="session-control-answer-mode"]')) return
      const style = document.createElement('style')
      style.dataset.pluginCss = 'session-control-answer-mode'
      style.textContent = CSS
      document.head.appendChild(style)
    }

    return {
      inject: ['slots'],
      __test: { createStore, ModeButton, MODES, CSS, FEATURE_STORE_KEY, Tooltip },
      // Panel 和 Workbench 摘要共用同一个 store（由构建后的模块传入 shared）。
      apply(ctx) {
        ensureStyles()
        if (typeof ctx.slots?.inject !== 'function' || typeof ctx.slots?.register !== 'function') return
        // A re-applied module keeps the composer entry from its earlier run.
        const tolerant = (register) => {
          try {
            return register()
          } catch (error) {
            if (/already has/u.test(String(error && error.message))) return () => {}
            throw error
          }
        }
        const store = shared.answerModeStore ?? createStore()
        shared.answerModeStore = store
        ctx.effect(() => ctx.slots.inject('conversation.input.left', () => tolerant(() => ctx.slots.register({
          name: 'conversation.input.left', id: 'session-control-answer-mode', order: 10,
          inject: sessionId => ({ store, sessionId: String(sessionId) }),
        }, ModeButton))), 'session-control: composer')
      },
    }
  },
})
