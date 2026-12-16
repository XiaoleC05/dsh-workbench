/**
 * 设置 → 通用：重启桌面应用、检查更新。
 *
 * 只调用桌面宿主显式暴露的桥；旧宿主或浏览器缺少能力时禁用按钮并说明原因。
 * 重启确认、更新下载与安装仍由桌面主进程负责。
 */
window.__ModuleLoader__.load({
  id: '@local/assist-desktop-settings',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'assistDesktopSettings'
    const STYLE_ID = 'assist-desktop-settings-styles'

    const STRINGS = {
      zh: {
        restartTitle: '重启 DeepSeek Harness',
        restartDescription: '修改需要重启生效的设置后，在这里重新启动。已保存的会话会保留。',
        restartButton: '重启应用',
        restarting: '正在重启 DeepSeek Harness…',
        restartBusy: '等待确认…',
        restartRequested: '已请求重启 DeepSeek Harness。',
        restartCancelled: '已取消重启。',
        restartBlocked: '当前有更新或安装正在进行，请完成后再试。',
        restartMissing: '当前桌面版本未提供重启入口，请手动退出后重新打开。',
        restartWebOnly: '此入口只在 DeepSeek Harness 桌面应用中提供。',
        updatesTitle: '检查更新',
        updatesDescription: '检查 DeepSeek Harness 是否有可用更新。发现更新后，再决定是否下载并安装。',
        checkButton: '检查更新',
        checking: '正在检查更新…',
        checkRequested: '已发起更新检查，结果会显示在桌面更新提示中。',
        updatesOpened: '已打开桌面更新入口。',
        updatesMissing: '此入口只在 DeepSeek Harness 桌面应用中提供。',
        failed: '操作未完成，请稍后重试。',
      },
      en: {
        restartTitle: 'Restart DeepSeek Harness',
        restartDescription: 'Restart here after changing settings that take effect on launch. Saved sessions are kept.',
        restartButton: 'Restart app',
        restarting: 'Restarting DeepSeek Harness…',
        restartBusy: 'Waiting for confirmation…',
        restartRequested: 'Restart requested.',
        restartCancelled: 'Restart canceled.',
        restartBlocked: 'An update or installation is in progress. Try again when it finishes.',
        restartMissing: 'This desktop version has no restart entry. Quit and reopen the app manually.',
        restartWebOnly: 'This entry is available in the DeepSeek Harness desktop app.',
        updatesTitle: 'Check for updates',
        updatesDescription: 'Check whether a DeepSeek Harness update is available. You decide whether to download and install it.',
        checkButton: 'Check for updates',
        checking: 'Checking for updates…',
        checkRequested: 'Update check started. The result appears in the desktop update prompt.',
        updatesOpened: 'Desktop updates are open.',
        updatesMissing: 'This entry is available in the DeepSeek Harness desktop app.',
        failed: 'The action did not finish. Try again shortly.',
      },
    }

    const CSS = [
      '.ads-row{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.22))}',
      '.ads-copy{min-width:0;display:flex;flex-direction:column;gap:4px}',
      '.ads-title{font-size:14px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary,#1f2328)}',
      '.ads-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}',
      '.ads-hint{font-size:12px;line-height:18px;color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b25e09) 55%,var(--dsw-alias-label-primary,#1f2328))}',
      '.ads-status{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#667085)}',
      '.ads-status--error{color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#c4320a) 60%,var(--dsw-alias-label-primary,#1f2328))}',
      '.ads-status--warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#b25e09) 55%,var(--dsw-alias-label-primary,#1f2328))}',
      '.ads-btn{flex:none;min-width:92px;padding:6px 14px;border-radius:8px;font-size:13px;line-height:20px;cursor:pointer;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-primary,#1f2328);transition:background-color .15s ease}',
      '.ads-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-solid,rgba(127,127,127,.1))}',
      '.ads-btn:focus-visible{outline:2px solid color-mix(in srgb,var(--dsw-alias-button-info-fill,#2563eb) 78%,var(--dsw-alias-label-primary,#1f2328));outline-offset:2px}',
      '.ads-btn:disabled{opacity:.58;cursor:not-allowed}',
      '@media (max-width:640px){.ads-row{flex-direction:column;align-items:stretch;gap:10px}.ads-btn{width:100%}}',
      '@media (prefers-reduced-motion:reduce){.ads-btn{transition:none}}',
    ].join('\n')

    function ensureStyles() {
      if (typeof document === 'undefined' || document === null) return
      if (typeof document.getElementById === 'function' && document.getElementById(STYLE_ID)) return
      if (typeof document.createElement !== 'function' || !document.head) return
      const element = document.createElement('style')
      element.id = STYLE_ID
      element.textContent = CSS
      document.head.appendChild(element)
    }

    function readHost() {
      try {
        const host = globalThis.dshDesktop
        return host !== null && typeof host === 'object' ? host : null
      } catch {
        return null
      }
    }

    function hasRestart(host) {
      return host !== null && typeof host === 'object' && typeof host.lifecycle?.restart === 'function'
    }

    function hasUpdateCheck(host) {
      if (host === null || typeof host !== 'object') return false
      return typeof host.updates?.check === 'function' || typeof host.updates?.open === 'function'
    }

    async function requestRestart(host) {
      if (!hasRestart(host)) return { busy: false, tone: 'warn', key: 'restartMissing' }
      try {
        const result = await host.lifecycle.restart()
        if (result === 'restarting') return { busy: true, tone: 'ok', key: 'restarting' }
        if (result === 'cancelled') return { busy: false, tone: 'info', key: 'restartCancelled' }
        if (result === 'blocked') return { busy: false, tone: 'warn', key: 'restartBlocked' }
        return { busy: false, tone: 'error', key: 'failed' }
      } catch {
        return { busy: false, tone: 'error', key: 'failed' }
      }
    }

    async function requestUpdateCheck(host) {
      const updates = host !== null && typeof host === 'object' ? host.updates : undefined
      try {
        if (updates !== null && typeof updates === 'object' && typeof updates.check === 'function') {
          await updates.check()
          return { busy: false, tone: 'ok', key: 'checkRequested' }
        }
        if (updates !== null && typeof updates === 'object' && typeof updates.open === 'function') {
          await updates.open()
          return { busy: false, tone: 'ok', key: 'updatesOpened' }
        }
      } catch {
        return { busy: false, tone: 'error', key: 'failed' }
      }
      return { busy: false, tone: 'warn', key: 'updatesMissing' }
    }

    function ActionRow({ id, t, title, description, buttonLabel, busyLabel, unavailable, run }) {
      const [state, setState] = React.useState({ phase: 'idle', tone: 'info', key: '' })
      const settledBusy = state.phase === 'done' && state.busy === true
      const busy = state.phase === 'busy' || settledBusy
      const disabled = Boolean(unavailable) || typeof run !== 'function' || busy
      const describedBy = [id + '-desc', unavailable ? id + '-hint' : '', state.phase === 'done' ? id + '-status' : '']
        .filter(Boolean).join(' ')
      const activate = () => {
        if (disabled) return
        setState({ phase: 'busy', tone: 'info', key: '' })
        Promise.resolve().then(run).then(result => {
          if (result === null || typeof result !== 'object') setState({ phase: 'done', busy: false, tone: 'error', key: 'failed' })
          else setState({ phase: 'done', ...result })
        }).catch(() => { setState({ phase: 'done', busy: false, tone: 'error', key: 'failed' }) })
      }
      const statusTone = state.tone === 'error' ? 'error' : state.tone === 'warn' ? 'warn' : 'info'
      return h('div', { className: 'ads-row', 'data-desktop-setting': id },
        h('div', { className: 'ads-copy' },
          h('div', { className: 'ads-title' }, title),
          h('div', { className: 'ads-desc', id: id + '-desc' }, description),
          unavailable ? h('div', { className: 'ads-hint', id: id + '-hint' }, unavailable) : null,
          state.phase === 'busy'
            ? h('div', { className: 'ads-status', role: 'status', 'aria-live': 'polite' }, busyLabel)
            : state.phase === 'done'
              ? h('div', { className: 'ads-status ads-status--' + statusTone, id: id + '-status', role: statusTone === 'error' ? 'alert' : 'status', 'aria-live': statusTone === 'error' ? 'assertive' : 'polite' }, t(state.key))
              : null),
        h('button', {
          type: 'button', className: 'ads-btn', disabled, 'aria-describedby': describedBy, 'aria-busy': busy,
          onClick: activate,
        }, settledBusy && state.key ? t(state.key) : busy ? busyLabel : buttonLabel))
    }

    function RestartRow({ t, host }) {
      const active = host === undefined ? readHost() : host
      const available = hasRestart(active)
      const copy = key => typeof t === 'function' ? t(key) : key
      const unavailable = available ? ''
        : active === null ? copy('restartWebOnly') : copy('restartMissing')
      return h(ActionRow, {
        id: 'restart-app', t: copy, title: copy('restartTitle'), description: copy('restartDescription'),
        buttonLabel: copy('restartButton'), busyLabel: copy('restartBusy'), unavailable,
        run: available ? () => requestRestart(active) : undefined,
      })
    }

    function UpdateCheckRow({ t, host }) {
      const active = host === undefined ? readHost() : host
      const available = hasUpdateCheck(active)
      const copy = key => typeof t === 'function' ? t(key) : key
      return h(ActionRow, {
        id: 'check-updates', t: copy, title: copy('updatesTitle'), description: copy('updatesDescription'),
        buttonLabel: copy('checkButton'), busyLabel: copy('checking'), unavailable: available ? '' : copy('updatesMissing'),
        run: available ? () => requestUpdateCheck(active) : undefined,
      })
    }

    function apply(ctx) {
      ensureStyles()
      const alreadyDone = error => /already has/u.test(String(error && error.message))
      const tolerant = register => {
        try { return register() } catch (error) { if (alreadyDone(error)) return () => {}; throw error }
      }
      if (typeof ctx.locale?.register === 'function') {
        const register = () => ctx.locale.register(NS, STRINGS)
        if (typeof ctx.effect === 'function') tolerant(() => ctx.effect(register, 'assist-desktop-settings:locale'))
        else tolerant(register)
      }
      const t = typeof ctx.locale?.bind === 'function' ? ctx.locale.bind(NS) : key => key
      const slots = ctx.slots
      if (slots === null || slots === undefined || typeof slots.inject !== 'function' || typeof slots.register !== 'function') return
      const mount = (id, order, Component) => {
        const draw = () => tolerant(() => slots.register({ name: 'settings.general.item', id, order, locale: NS }, props => h(Component, { ...(props ?? {}), t, host: readHost() })))
        slots.inject('settings.general.item', draw)
      }
      mount('assist-desktop-restart', 28, RestartRow)
      mount('assist-desktop-check-updates', 29, UpdateCheckRow)
    }

    return {
      inject: ['slots', 'locale'],
      __test: { RestartRow, UpdateCheckRow, ActionRow, requestRestart, requestUpdateCheck, hasRestart, hasUpdateCheck, STRINGS, CSS, STYLE_ID },
      apply,
    }
  },
})
