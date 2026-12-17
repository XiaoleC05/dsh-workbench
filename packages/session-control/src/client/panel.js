/**
 * 会话控制 — 主面板、协作桥、新会话默认设置与 Workbench 摘要。
 *
 * 与运行中的 DSH 0.3.0-rc.3 对齐：
 *   - 当前会话由 sessions.list 快照中 retainedBy.mainView>0 的行确定；
 *   - 团队状态读 agentTeam 投影，切换调用 remote.agentTeams.setEnabled(sessionId, enabled)；
 *   - 当前 preset 读 agentPreset 投影（列表摘要或 projectionsBySession），只读；
 *   - 新会话默认走 /harness-settings 的 load / save-session-defaults（revision CAS）。
 */
window.__ModuleLoader__.load({
  id: '@local/session-control-panel',
  factory(require, shared = {}) {
    const React = require('react')
    const h = React.createElement
    const NS = 'session-control'
    const PANEL_ID = 'session-control'
    const RD_PANEL_ID = 'rd-hub'
    const FEATURE_STORE_KEY = '__SESSION_CONTROL_FEATURES__'
    const HARNESS_CHANNEL = '/harness-settings'
    const NAV_VIEWS = ['overview', 'answer-mode', 'team', 'defaults']
    const MODE_LABELS = { chat: '讨论', agent: '执行', plan: '讨论', debug: '执行' }

    const STRINGS = {
      zh: {
        panelName: '会话控制',
        title: '会话控制',
        subtitle: '一个地方查看工作预设、回答模式、协作方式和新会话默认。',
        sessionLabel: '当前会话',
        noSession: '没有当前会话。先在左侧打开或新建一个会话。',
        noSessionShort: '没有当前会话',
        presetTitle: '工作预设',
        presetIntro: '标准：使用 DSH 的 standard preset，处理日常对话和通用工程任务。研发：配合研发工作台，按 GitHub Issue 优先流程推进需求、实现与验收。',
        presetStandard: '标准',
        presetCurrent: '当前 preset：{preset}',
        presetUnknown: '当前会话没有可读的 preset 记录。',
        presetReadOnly: '预设由 DSH 的新会话入口选择；这里只读显示，不改写。',
        openRd: '打开研发面板',
        openRdFailed: '无法打开研发面板：{message}',
        modeTitle: '回答模式',
        modeIntro: '回答模式决定当前会话能用哪些工具。讨论只读，执行保留全部工具。',
        modeLoading: '正在读取回答模式…',
        modeSaving: '正在保存回答模式…',
        modeCurrent: '当前模式：{mode}',
        modeBusy: '请等待本轮及子任务完成或停止回答后再切换模式。',
        modeFeatureOff: '回答模式已在功能开关中关闭；已保存的只读模式不再生效。',
        modeUnavailable: '无法读取回答模式。',
        modeComposerNote: '输入框左侧的模式胶囊使用同一个 store 和 /assist-suite/answer-mode 路由，两处状态一致。',
        retry: '重试',
        teamTitle: '协作方式',
        teamIntro: '单智能体：当前会话自行完成任务。团队协作：根会话及其子代理共享任务板、分工协作。',
        teamSingle: '单智能体',
        teamTeam: '团队协作',
        teamSingleDesc: '当前会话独立完成本轮任务。',
        teamTeamDesc: '根会话与子代理可以共享任务板并分工。',
        teamUnknown: '当前会话没有团队协作状态（宿主未启用 Agent Teams，或会话尚未同步）。',
        teamLockUnknown: '正在等待当前会话的引擎与模型锁定状态，确认前无法切换协作方式。',
        teamChild: '当前会话是子代理，协作方式由所属根会话决定。',
        teamNoApi: '当前宿主未提供 remote.agentTeams 接口，这里只读；输入框下方的协作开关保持不变。',
        teamSaved: '协作方式已更新。',
        teamFailed: '切换协作方式失败：{message}',
        teamBusy: '正在保存协作方式…',
        teamNote: '输入框下方的现有协作开关保持不变，两处修改的是同一份会话状态。',
        teamLocked: '当前会话已锁定引擎与模型，无法切换协作方式。请新建会话。',
        defaultsTitle: '新会话默认',
        defaultsIntro: '来自 Harness 的 /harness-settings（load / save-session-defaults）。仅应用到之后新建的空白根会话一次；已有的、复用的、恢复的与已绑定的会话均不改动。',
        defaultsLoading: '正在读取新会话默认设置…',
        defaultsUnavailable: '无法读取 Harness 的新会话默认设置：{message}。此处只读。',
        defaultsReadOnly: '默认设置只读：当前 profile 的配置不可写，或宿主没有返回可用的 revision。',
        defaultsModel: '默认模型',
        defaultsModelUnset: '未设置（跟随宿主默认）',
        defaultsCollab: '默认协作',
        defaultsCollabUnset: '未设置（跟随宿主默认）',
        defaultsCollabSingle: '单智能体',
        defaultsCollabTeam: '团队协作',
        defaultsCollabToggle: '新会话默认开启团队协作',
        defaultsSaved: '新会话默认已保存。',
        defaultsSaveFailed: '保存新会话默认失败：{message}',
        refresh: '刷新',
        errReadonly: '当前 profile 不可写',
        errConflict: '默认设置已被别处修改，正在重新读取',
        errInvalid: '宿主拒绝了这次修改',
        errUnavailable: '设置通道暂不可用',
        featuresTitle: '功能开关',
        featuresIntro: '只影响本插件。关闭回答模式后输入框胶囊隐藏；关闭拷问技能后 grilling 与 grill-me 从技能目录移除。',
        featureAnswerMode: '回答模式',
        featureGrilling: '拷问技能',
        featureOn: '开启',
        featureOff: '关闭',
        featuresUnavailable: '功能开关读取失败，暂时按开启处理。',
        footerNote: '回答模式沿用 /assist-suite/answer-mode 与 storages/assist-suite/answer-modes；旧 assist-suite 的其它能力不受影响。',
      },
      en: {
        panelName: 'Session control',
        title: 'Session control',
        subtitle: 'Work presets, answer mode, collaboration and new-session defaults in one place.',
        sessionLabel: 'Current session',
        noSession: 'No current session. Open or create one from the sidebar.',
        noSessionShort: 'No current session',
        presetTitle: 'Work preset',
        presetIntro: 'Standard uses the DSH standard preset for everyday chat and general engineering. R&D pairs with the R&D workbench: an issue-first workflow from request to verification.',
        presetStandard: 'Standard',
        presetCurrent: 'Current preset: {preset}',
        presetUnknown: 'This session has no readable preset record.',
        presetReadOnly: 'Presets are chosen at DSH new-session entry points; this page only displays the current one.',
        openRd: 'Open R&D panel',
        openRdFailed: 'Could not open the R&D panel: {message}',
        modeTitle: 'Answer mode',
        modeIntro: 'Answer mode decides which tools this session can use. Discuss is read-only; Execute keeps every tool.',
        modeLoading: 'Loading answer mode…',
        modeSaving: 'Saving answer mode…',
        modeCurrent: 'Current mode: {mode}',
        modeBusy: 'Wait for this turn and its subagents to finish or stop before switching mode.',
        modeFeatureOff: 'Answer mode is off in the feature switches; saved read-only modes no longer apply.',
        modeUnavailable: 'Could not read answer mode.',
        modeComposerNote: 'The composer mode pill shares this store and the /assist-suite/answer-mode route, so both stay in sync.',
        retry: 'Retry',
        teamTitle: 'Collaboration',
        teamIntro: 'Single agent: the session works alone. Team: the root session and its subagents share a task board and divide work.',
        teamSingle: 'Single agent',
        teamTeam: 'Team',
        teamSingleDesc: 'This session finishes the turn on its own.',
        teamTeamDesc: 'The root session and subagents can share a task board and split the work.',
        teamUnknown: 'No team state for this session (Agent Teams is not enabled, or the session has not synced yet).',
        teamLockUnknown: 'Waiting for the engine and model lock state of this session; collaboration cannot be changed until it is confirmed.',
        teamChild: 'This session is a subagent; its root session decides collaboration.',
        teamNoApi: 'This host does not expose remote.agentTeams; this section is read-only and the composer switch is unchanged.',
        teamSaved: 'Collaboration updated.',
        teamFailed: 'Could not switch collaboration: {message}',
        teamBusy: 'Saving collaboration…',
        teamNote: 'The existing composer switch is unchanged; both edit the same session state.',
        teamLocked: 'This session is locked to an engine and model; collaboration cannot be changed. Create a new session.',
        defaultsTitle: 'New-session defaults',
        defaultsIntro: 'Read and saved through Harness /harness-settings (load / save-session-defaults). Applied once only to newly created blank root sessions; existing, reused, resumed and bound sessions are left unchanged.',
        defaultsLoading: 'Loading new-session defaults…',
        defaultsUnavailable: 'Could not read Harness new-session defaults: {message}. This section is read-only.',
        defaultsReadOnly: 'Defaults are read-only: this profile is not writable, or the host returned no usable revision.',
        defaultsModel: 'Default model',
        defaultsModelUnset: 'Not set (follows the host)',
        defaultsCollab: 'Default collaboration',
        defaultsCollabUnset: 'Not set (follows the host)',
        defaultsCollabSingle: 'Single agent',
        defaultsCollabTeam: 'Team',
        defaultsCollabToggle: 'New sessions use Team by default',
        defaultsSaved: 'New-session defaults saved.',
        defaultsSaveFailed: 'Could not save new-session defaults: {message}',
        refresh: 'Refresh',
        errReadonly: 'this profile is read-only',
        errConflict: 'defaults changed elsewhere; reloading',
        errInvalid: 'the host refused this change',
        errUnavailable: 'the settings channel is unavailable',
        featuresTitle: 'Feature switches',
        featuresIntro: 'These affect only this plugin. Turning answer mode off hides the composer pill; turning grilling off removes grilling and grill-me from the skill catalog.',
        featureAnswerMode: 'Answer mode',
        featureGrilling: 'Grilling skills',
        featureOn: 'On',
        featureOff: 'Off',
        featuresUnavailable: 'Feature switches could not load; they read as on for now.',
        footerNote: 'Answer mode keeps /assist-suite/answer-mode and storages/assist-suite/answer-modes; other assist-suite features are untouched.',
      },
    }

    function makeT(dict) {
      return (key, params) => {
        let text = typeof dict[key] === 'string' ? dict[key] : key
        if (params && typeof params === 'object') {
          for (const name of Object.keys(params)) {
            const value = params[name] === undefined ? '' : String(params[name])
            text = text.replaceAll('{' + name + '}', value)
          }
        }
        return text
      }
    }
    const fallbackT = makeT(STRINGS.zh)

    const EMPTY_FEATURE_SNAPSHOT = Object.freeze({ status: 'idle', error: '', features: [], catalog: [], persisted: true, pending: {} })
    const INERT_FEATURES = Object.freeze({
      getSnapshot: () => EMPTY_FEATURE_SNAPSHOT,
      subscribe: () => () => {},
      isEnabled: () => true,
      isLocked: () => false,
      toggle: async () => ({ ok: false, error: '功能开关不可用。' }),
    })
    function featureStore() {
      const store = typeof window !== 'undefined' ? window[FEATURE_STORE_KEY] : undefined
      return store !== undefined && store !== null && typeof store.getSnapshot === 'function' ? store : INERT_FEATURES
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : (typeof error === 'string' ? error : 'unknown error')
    }

    // ----- pure derivations, exported through __test -----
    function normalizeView(view) {
      return NAV_VIEWS.includes(view) ? view : 'overview'
    }

    function createNavigationStore() {
      let state = { view: 'overview', nonce: 0 }
      const listeners = new Set()
      return {
        getSnapshot: () => state,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        show(view) {
          state = { view: normalizeView(view), nonce: state.nonce + 1 }
          for (const listener of [...listeners]) { try { listener() } catch {} }
          return state.view
        },
      }
    }

    function createValueBridge() {
      let value = null
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        set(next) {
          const resolved = next === undefined ? null : next
          if (value === resolved) return
          value = resolved
          for (const listener of [...listeners]) { try { listener() } catch {} }
        },
      }
    }

    function currentSessionId(list) {
      if (!list || !list.byId || typeof list.byId !== 'object') return undefined
      for (const row of Object.values(list.byId)) {
        if (row && row.retainedBy && (row.retainedBy.mainView ?? 0) > 0) return row.id
      }
      return undefined
    }

    function sessionRowOf(list, sessionId) {
      return sessionId && list && list.byId ? list.byId[sessionId] : undefined
    }

    function presetOf(list, sessionId) {
      if (!sessionId) return null
      const values = sessionRowOf(list, sessionId)?.projectionValues
      if (values && typeof values.agentPreset === 'string' && values.agentPreset !== '') return values.agentPreset
      const projected = list?.projectionsBySession?.[sessionId]?.values?.agentPreset
      if (typeof projected === 'string' && projected !== '') return projected
      return null
    }

    function teamEnabledOf(list, sessionId) {
      if (!sessionId) return null
      const projected = list?.projectionsBySession?.[sessionId]?.values?.agentTeam
      if (projected && typeof projected.enabled === 'boolean') return projected.enabled
      const summary = sessionRowOf(list, sessionId)?.projectionValues?.agentTeam
      if (summary && typeof summary.enabled === 'boolean') return summary.enabled
      return null
    }

    function isSubagentSession(sessionsService, list, sessionId) {
      if (!sessionId) return false
      try {
        if (typeof sessionsService?.subagentAddress === 'function' && sessionsService.subagentAddress(sessionId) !== undefined) return true
      } catch {}
      const row = sessionRowOf(list, sessionId)
      return row?.origin === 'subagent'
    }

    function teamLockedOf(list, sessionId) {
      if (!sessionId) return false
      const values = list?.projectionsBySession?.[sessionId]?.values
      if (!values || typeof values !== 'object' || !Object.hasOwn(values, 'modelSelectionLock')) return null
      const lock = values.modelSelectionLock
      if (lock === null) return false
      if (lock === undefined) return null
      if (typeof lock !== 'object' || Array.isArray(lock)) return null
      return lock.selection !== null && lock.selection !== undefined
    }

    function resumeStateOf(list, sessionId) {
      const row = sessionRowOf(list, sessionId)
      return Boolean(row && row.running === true)
    }

    function normalizeHarnessDoc(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
      if (!Array.isArray(raw.engines)) return null
      const defaults = raw.sessionDefaults
      if (defaults === null || typeof defaults !== 'object' || Array.isArray(defaults)) return null
      const revision = Number.isInteger(raw.revision) && raw.revision >= 0 ? raw.revision : null
      return { defaults, revision }
    }

    function composeDefaults(defaults, patch = {}) {
      const source = defaults !== null && typeof defaults === 'object' && !Array.isArray(defaults) ? defaults : {}
      const next = {}
      if (source.selection !== null && typeof source.selection === 'object' && !Array.isArray(source.selection)) {
        next.selection = { ...source.selection }
      }
      if (typeof source.collaboration === 'boolean') next.collaboration = source.collaboration
      if (typeof patch.collaboration === 'boolean') next.collaboration = patch.collaboration
      return next
    }

    function modelOf(defaults) {
      const selection = defaults?.selection
      if (!selection || typeof selection !== 'object') return ''
      const provider = typeof selection.provider === 'string' ? selection.provider : ''
      const model = typeof selection.model === 'string' ? selection.model : ''
      if (!model) return ''
      const base = (provider ? provider + '/' : '') + model
      return typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== '' ? base + ' · ' + selection.reasoningEffort : base
    }

    function summaryModelOf(defaults) {
      const selection = defaults?.selection
      if (!selection || typeof selection !== 'object') return ''
      const provider = typeof selection.provider === 'string' ? selection.provider : ''
      const model = typeof selection.model === 'string' ? selection.model : ''
      if (!model) return ''
      return (provider ? provider + '/' : '') + model
    }

    function collaborationOf(defaults) {
      return typeof defaults?.collaboration === 'boolean' ? defaults.collaboration : undefined
    }

    function harnessErrorText(state, t) {
      const code = state?.errorCode
      if (code === 'readonly') return t('errReadonly')
      if (code === 'conflict') return t('errConflict')
      if (code === 'invalid') return t('errInvalid')
      if (code === 'unavailable' || code === 'UNAVAILABLE' || code === 'gateway/invocation-unavailable') return t('errUnavailable')
      if (/transport failure|HTTP 404|HTTP 405/i.test(state?.error || '')) return t('errUnavailable')
      return state?.error || t('errUnavailable')
    }

    // ----- new-session defaults store (Harness RPC) -----
    function createDefaultsStore(connection) {
      let state = { status: 'idle', doc: null, error: '', errorCode: '', pending: false, notice: '' }
      const listeners = new Set()
      let loading = null
      let generation = 0
      const publish = (patch) => {
        state = { ...state, ...patch }
        for (const listener of [...listeners]) { try { listener() } catch {} }
      }
      async function rpc(method, data, signal) {
        const call = connection && connection.rpc && typeof connection.rpc.call === 'function' ? connection.rpc.call.bind(connection.rpc) : null
        if (call === null) {
          const error = new Error('connection.rpc unavailable')
          error.code = 'UNAVAILABLE'
          throw error
        }
        const result = await call(HARNESS_CHANNEL, method, data === undefined ? null : data, signal)
        if (!result || result.ok !== true) {
          const failure = new Error(result && result.error ? (result.error.message || result.error.code || 'RPC failed') : 'RPC failed')
          failure.code = result && result.error ? result.error.code : 'RPC_FAILED'
          throw failure
        }
        return result.value
      }
      async function load(options = {}) {
        const force = options === true || (options && options.force === true)
        if (loading !== null && !force) return loading
        if (!force && state.status === 'ready') return undefined
        const current = ++generation
        publish({ status: 'loading', error: '', errorCode: '' })
        loading = (async () => {
          try {
            const raw = await rpc('load', null)
            if (current !== generation) return
            const doc = normalizeHarnessDoc(raw)
            if (!doc) { publish({ status: 'invalid', doc: null, error: 'unexpected Harness document shape', errorCode: 'invalid' }); return }
            publish({ status: 'ready', doc, error: '', errorCode: '' })
          } catch (error) {
            if (current === generation) publish({ status: 'unavailable', doc: null, error: messageOf(error), errorCode: error?.code || '' })
          } finally {
            if (current === generation) loading = null
          }
        })()
        return loading
      }
      async function setCollaboration(enabled) {
        if (typeof enabled !== 'boolean' || state.pending) return false
        if (state.status !== 'ready' || !state.doc || state.doc.revision === null) return false
        publish({ pending: true, error: '', errorCode: '', notice: '' })
        try {
          const raw = await rpc('save-session-defaults', {
            revision: state.doc.revision,
            sessionDefaults: composeDefaults(state.doc.defaults, { collaboration: enabled }),
          })
          const doc = normalizeHarnessDoc(raw)
          if (!doc) throw new Error('unexpected Harness document shape')
          publish({ doc, pending: false, error: '', errorCode: '', notice: 'saved' })
          return true
        } catch (error) {
          publish({ pending: false, error: messageOf(error), errorCode: error?.code || '', notice: '' })
          if (error?.code === 'conflict') void load({ force: true })
          return false
        }
      }
      return {
        getSnapshot: () => state,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        ensureLoaded: () => (state.status === 'ready' ? Promise.resolve() : load({ force: false })),
        refresh: () => load({ force: true }),
        setCollaboration,
      }
    }

    // ----- styles -----
    const S = {
      page: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: 'calc(var(--dsh-frame-top-clearance, 0px) + 26px) 28px 36px', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' },
      wrap: { maxWidth: 980, margin: '0 auto' },
      header: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 16 },
      h1: { margin: 0, fontSize: 24, lineHeight: '32px', fontWeight: 650, letterSpacing: '-0.01em' },
      sub: { margin: '6px 0 0', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: '20px', maxWidth: 620 },
      sessionChip: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', maxWidth: '100%' },
      sessionValue: { color: 'var(--dsw-alias-label-primary)', fontWeight: 550, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 },
      grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14, alignItems: 'start' },
      card: { display: 'flex', flexDirection: 'column', gap: 11, padding: 18, borderRadius: 14, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', minWidth: 0 },
      subCard: { display: 'flex', flexDirection: 'column', gap: 8, padding: 13, borderRadius: 11, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-1)', marginTop: 4 },
      h2: { margin: 0, fontSize: 17, lineHeight: '24px', fontWeight: 650 },
      h3: { margin: 0, fontSize: 14, lineHeight: '20px', fontWeight: 650 },
      text: { margin: 0, fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },
      note: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
      row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      options: { display: 'flex', flexDirection: 'column', gap: 6 },
      option: { display: 'flex', alignItems: 'flex-start', gap: 9, width: '100%', boxSizing: 'border-box', padding: '9px 10px', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 10, background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', font: 'inherit', textAlign: 'left', cursor: 'pointer' },
      optionSelected: { borderColor: 'var(--dsw-alias-state-business-primary)', background: 'var(--dsw-alias-state-business-tertiary)' },
      optionBody: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 },
      optionLabel: { fontSize: 13, lineHeight: '18px', fontWeight: 600 },
      optionDesc: { fontSize: 11.5, lineHeight: '17px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' },
      check: { width: 16, flex: '0 0 auto', fontSize: 13, lineHeight: '18px', color: 'var(--dsw-alias-state-business-primary)' },
      badge: { display: 'inline-flex', alignItems: 'center', padding: '3px 8px', borderRadius: 999, fontSize: 12, lineHeight: '16px', fontWeight: 550, border: '1px solid transparent', color: 'var(--dsw-alias-state-business-primary)', background: 'var(--dsw-alias-state-business-tertiary)' },
      badgeMuted: { display: 'inline-flex', alignItems: 'center', padding: '3px 8px', borderRadius: 999, fontSize: 12, lineHeight: '16px', fontWeight: 550, border: '1px solid transparent', color: 'var(--dsw-alias-label-secondary)', background: 'var(--dsw-alias-bg-layer-1)' },
      actions: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 2 },
      btn: { border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 8, padding: '6px 11px', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', fontSize: 12.5, lineHeight: '18px', fontFamily: 'inherit' },
      btnPrimary: { border: '1px solid var(--dsw-alias-state-business-primary)', borderRadius: 8, padding: '6px 11px', background: 'var(--dsw-alias-state-business-primary)', color: 'var(--dsw-alias-label-on-color)', cursor: 'pointer', fontSize: 12.5, lineHeight: '18px', fontWeight: 600, fontFamily: 'inherit' },
      linkBtn: { border: 0, padding: 0, background: 'transparent', color: 'var(--dsw-alias-state-business-primary)', cursor: 'pointer', font: 'inherit', fontSize: 12, lineHeight: '18px' },
      error: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere' },
      ok: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-state-success-primary)', overflowWrap: 'anywhere' },
      hint: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)', overflowWrap: 'anywhere' },
      meta: { display: 'flex', flexDirection: 'column', gap: 5, margin: 0, padding: 0, listStyle: 'none', fontSize: 12.5, lineHeight: '18px' },
      metaRow: { display: 'flex', justifyContent: 'space-between', gap: 10 },
      metaKey: { color: 'var(--dsw-alias-label-tertiary)', flex: '0 0 auto' },
      metaVal: { color: 'var(--dsw-alias-label-primary)', textAlign: 'right', overflowWrap: 'anywhere' },
      features: { marginTop: 14, padding: 15, borderRadius: 13, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)', display: 'flex', flexDirection: 'column', gap: 10 },
      featureRow: { display: 'flex', gap: 8, flexWrap: 'wrap' },
      switch: { display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-card-fill)', color: 'var(--dsw-alias-label-primary)', cursor: 'pointer', font: 'inherit', fontSize: 12.5, lineHeight: '18px' },
      switchOn: { borderColor: 'var(--dsw-alias-state-business-primary)', background: 'var(--dsw-alias-state-business-tertiary)', color: 'var(--dsw-alias-state-business-primary)' },
      switchState: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5 },
      footer: { margin: '16px 0 0', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
    }

    const CSS = [
      '.sc-btn:hover:not(:disabled){filter:brightness(0.97)}',
      '.sc-option:hover:not(:disabled){border-color:var(--dsw-alias-border-l3)}',
      '.sc-btn:focus-visible,.sc-option:focus-visible,.sc-switch:focus-visible,.sc-link:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}',
      '.sc-option:disabled{opacity:0.55;cursor:default}',
      '.sc-btn:disabled,.sc-switch:disabled{opacity:0.55;cursor:not-allowed}',
      '.sc-section:focus{outline:none}',
      '@media (prefers-reduced-motion:reduce){.sc-section{scroll-behavior:auto}}',
    ].join('\n')

    function selectedLabel(mode) { return MODE_LABELS[mode] || String(mode ?? '') }

    function radioOption(key, selected, disabled, label, description, onClick) {
      return h('button', {
        key, type: 'button', role: 'radio', className: 'sc-option', 'aria-checked': selected, disabled,
        style: { ...S.option, cursor: disabled ? 'default' : 'pointer', ...(selected ? S.optionSelected : {}) },
        onClick,
      },
      h('span', { style: S.optionBody },
        h('span', { style: S.optionLabel }, label),
        description ? h('span', { style: S.optionDesc }, description) : null),
      h('span', { style: S.check, 'aria-hidden': true }, selected ? '✓' : ''))
    }

    function metaRow(key, label, value) {
      return h('li', { key, style: S.metaRow },
        h('span', { style: S.metaKey }, label),
        h('span', { style: S.metaVal }, value))
    }

    // ----- main page -----
    function SessionControlPage(props) {
      const api = props.api
      const store = props.store
      const navigation = props.navigation
      const defaults = props.defaults
      const t = typeof props.t === 'function' ? props.t : (typeof props.fallbackT === 'function' ? props.fallbackT : makeT(STRINGS.zh))
      const select = typeof props.useSessions === 'function' ? props.useSessions : (pick) => pick(api.getListSnapshot())

      const sessionId = select(currentSessionId)
      const sessionTitle = select(state => {
        const row = sessionId ? sessionRowOf(state, sessionId) : undefined
        return row ? (row.displayTitle || row.title || '') : ''
      })
      const running = select(state => resumeStateOf(state, sessionId))
      const presetId = select(state => presetOf(state, sessionId))
      const teamEnabled = select(state => teamEnabledOf(state, sessionId))
      const teamLocked = select(state => teamLockedOf(state, sessionId))
      const childSession = select(state => isSubagentSession(api.sessions, state, sessionId))
      const nav = React.useSyncExternalStore(navigation.subscribe, navigation.getSnapshot)
      const features = featureStore()
      const featureSnapshot = React.useSyncExternalStore(features.subscribe, features.getSnapshot)
      const featureOn = features.isEnabled('answerMode') !== false
      const modeSession = store.forSession(sessionId ? String(sessionId) : '')
      const modeState = React.useSyncExternalStore(modeSession.subscribe, modeSession.getSnapshot)
      const defaultsState = React.useSyncExternalStore(defaults.subscribe, defaults.getSnapshot)
      const teamService = React.useSyncExternalStore(api.teamBridge.subscribe, api.teamBridge.getSnapshot)
      const presetService = React.useSyncExternalStore(api.presetBridge.subscribe, api.presetBridge.getSnapshot)
      const [teamPending, setTeamPending] = React.useState(false)
      const [teamError, setTeamError] = React.useState('')
      const [teamNotice, setTeamNotice] = React.useState('')
      const [openError, setOpenError] = React.useState('')
      const [presetNames, setPresetNames] = React.useState({})

      React.useEffect(() => {
        if (!sessionId) return undefined
        void modeSession.load(true)
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || !document.hidden) void modeSession.load()
        }, 3000)
        return () => clearInterval(timer)
      }, [modeSession, sessionId, running, featureOn])

      React.useEffect(() => {
        void defaults.refresh()
      }, [defaults])

      React.useEffect(() => {
        if (!presetId || !presetService || typeof presetService.list !== 'function') return undefined
        if (presetNames[presetId]) return undefined
        let cancelled = false
        Promise.resolve().then(() => presetService.list()).then(result => {
          if (cancelled || !result || result.ok !== true) return
          const presets = result.value && Array.isArray(result.value.presets) ? result.value.presets : []
          const names = {}
          for (const preset of presets) {
            if (preset && typeof preset.id === 'string' && typeof preset.name === 'string' && preset.name !== '') names[preset.id] = preset.name
          }
          setPresetNames(names)
        }).catch(() => {})
        return () => { cancelled = true }
      }, [presetId, presetService])

      React.useEffect(() => {
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return
        const target = document.getElementById(nav.view === 'overview' ? 'sc-section-overview' : 'sc-section-' + nav.view)
        if (!target) return
        if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start', behavior: 'smooth' })
        if (nav.view !== 'overview' && typeof target.focus === 'function') target.focus({ preventScroll: true })
      }, [nav.view, nav.nonce])

      async function chooseTeam(enabled) {
        if (teamPending || !sessionId || teamLocked !== false) return
        setTeamPending(true)
        setTeamError('')
        setTeamNotice('')
        try {
          const result = await api.setTeamMode(sessionId, enabled)
          if (result && result.ok === true) setTeamNotice(t('teamSaved'))
          else {
            const code = result && result.code
            const reason = code === 'TEAM_LEAD_REQUIRED' ? t('teamChild') : ((result && result.error) || t('teamUnknown'))
            setTeamError(t('teamFailed', { message: reason }))
          }
        } catch (error) {
          setTeamError(t('teamFailed', { message: messageOf(error) }))
        } finally {
          setTeamPending(false)
        }
      }

      function openRd() {
        setOpenError('')
        const result = api.openPanel(RD_PANEL_ID)
        if (!result || result.ok !== true) setOpenError(t('openRdFailed', { message: (result && result.error) || '' }))
      }

      async function toggleFeature(id) {
        if (!features || typeof features.toggle !== 'function') return
        try { await features.toggle(id, !features.isEnabled(id)) } catch {}
      }

      async function saveDefaultCollaboration(next) {
        if (next === undefined) return
        await defaults.setCollaboration(next)
      }

      function describeDefaultsError() {
        return harnessErrorText(defaultsState, t)
      }

      const selectedMode = modeState.modes.find(mode => mode.id === modeState.mode)
      const modeDisabled = !sessionId || !featureOn || running || modeState.saving || modeState.status !== 'ready' || modeState.canSwitch !== true
      let modeReason = ''
      if (!sessionId) modeReason = t('noSession')
      else if (!featureOn) modeReason = t('modeFeatureOff')
      else if (running) modeReason = t('modeBusy')
      else if (modeState.saving) modeReason = t('modeSaving')
      else if (modeState.status === 'idle' || modeState.status === 'loading') modeReason = t('modeLoading')
      else if (modeState.status === 'error') modeReason = modeState.error || t('modeUnavailable')
      else modeReason = modeState.error || modeState.reason || (selectedMode ? selectedMode.description : '')
      const modeTitleText = selectedMode && modeState.status === 'ready' ? t('modeCurrent', { mode: selectedMode.label }) : (modeState.status === 'error' ? t('modeUnavailable') : t('modeLoading'))

      const teamActionable = Boolean(sessionId) && !childSession && teamLocked === false && typeof teamEnabled === 'boolean' && teamService && typeof teamService.setEnabled === 'function'
      let teamReason = ''
      if (!sessionId) teamReason = t('noSession')
      else if (childSession) teamReason = t('teamChild')
      else if (teamLocked === true) teamReason = t('teamLocked')
      else if (teamLocked === null) teamReason = t('teamLockUnknown')
      else if (typeof teamEnabled !== 'boolean') teamReason = t('teamUnknown')
      else if (!teamService || typeof teamService.setEnabled !== 'function') teamReason = t('teamNoApi')
      else if (teamPending) teamReason = t('teamBusy')

      const presetName = presetId ? (presetNames[presetId] || presetId) : ''
      const presetText = presetId
        ? t('presetCurrent', { preset: presetName === presetId ? presetId : presetName + '（' + presetId + '）' })
        : t('presetUnknown')

      const defaultsView = defaultsState
      const defaultsDoc = defaultsView.status === 'ready' && defaultsView.doc ? defaultsView.doc : null
      const defaultModel = defaultsDoc ? (modelOf(defaultsDoc.defaults) || t('defaultsModelUnset')) : ''
      const defaultCollab = defaultsDoc ? collaborationOf(defaultsDoc.defaults) : undefined
      const defaultCollabText = defaultCollab === true ? t('defaultsCollabTeam') : defaultCollab === false ? t('defaultsCollabSingle') : t('defaultsCollabUnset')

      const featureEntries = [
        { id: 'answerMode', label: t('featureAnswerMode') },
        { id: 'grilling', label: t('featureGrilling') },
      ]

      const header = h('header', { id: 'sc-section-overview', tabIndex: -1, className: 'sc-section', style: { ...S.header, marginBottom: 16 } },
        h('div', null,
          h('h1', { style: S.h1 }, t('title')),
          h('p', { style: S.sub }, t('subtitle'))),
        h('span', { style: S.sessionChip, title: sessionId || '' },
          h('span', null, t('sessionLabel') + '：'),
          h('span', { style: S.sessionValue }, sessionTitle || sessionId || t('noSessionShort'))))

      const presetCard = h('section', { 'aria-labelledby': 'sc-title-preset', style: S.card },
        h('h2', { id: 'sc-title-preset', style: S.h2 }, t('presetTitle')),
        h('p', { style: S.text }, t('presetIntro')),
        h('div', { style: S.row },
          h('span', { style: S.badge, 'data-current-preset': presetId || '' }, presetText),
          presetId === 'standard' ? h('span', { style: S.badgeMuted }, t('presetStandard')) : null),
        h('p', { style: S.note }, t('presetReadOnly')),
        h('div', { style: S.actions },
          h('button', { type: 'button', className: 'sc-btn', style: S.btn, onClick: openRd }, t('openRd'))),
        openError ? h('p', { style: S.error, role: 'alert' }, openError) : null)

      const modeOptions = modeState.modes.map(mode => radioOption(mode.id, modeState.mode === mode.id, modeDisabled, mode.label, mode.description, () => {
        if (!modeDisabled) void modeSession.select(mode.id)
      }))
      const modeCard = h('section', { id: 'sc-section-answer-mode', tabIndex: -1, className: 'sc-section', 'aria-labelledby': 'sc-title-mode', style: S.card },
        h('h2', { id: 'sc-title-mode', style: S.h2 }, t('modeTitle')),
        h('p', { style: S.text }, t('modeIntro')),
        sessionId ? h('div', { role: 'radiogroup', 'aria-label': t('modeTitle'), style: S.options }, modeOptions) : h('p', { style: S.note }, t('noSession')),
        h('p', { style: S.hint, role: modeState.status === 'error' ? 'alert' : 'status' }, modeTitleText + (modeReason ? ' · ' + modeReason : '')),
        modeState.status === 'error' ? h('div', { style: S.actions },
          h('button', { type: 'button', className: 'sc-btn', style: S.btn, onClick: () => { void modeSession.load() } }, t('retry'))) : null,
        h('p', { style: S.note }, t('modeComposerNote')))

      const teamOptions = [
        radioOption('single', teamEnabled === false, teamPending || !teamActionable, t('teamSingle'), t('teamSingleDesc'), () => { if (!teamPending && teamActionable) void chooseTeam(false) }),
        radioOption('team', teamEnabled === true, teamPending || !teamActionable, t('teamTeam'), t('teamTeamDesc'), () => { if (!teamPending && teamActionable) void chooseTeam(true) }),
      ]
      const defaultsBody = []
      if (defaultsView.status === 'idle' || defaultsView.status === 'loading') {
        defaultsBody.push(h('p', { key: 'loading', style: S.hint, role: 'status' }, t('defaultsLoading')))
      } else if (defaultsView.status === 'ready' && defaultsDoc) {
        defaultsBody.push(h('ul', { key: 'meta', style: S.meta },
          metaRow('model', t('defaultsModel'), defaultModel),
          metaRow('collab', t('defaultsCollab'), defaultCollabText)))
        if (defaultsDoc.revision === null) {
          defaultsBody.push(h('p', { key: 'readonly', style: S.note }, t('defaultsReadOnly')))
        } else {
          const checked = defaultCollab === true
          defaultsBody.push(h('button', {
            key: 'toggle', type: 'button', role: 'switch', className: 'sc-switch', 'aria-checked': checked,
            disabled: defaultsView.pending, style: { ...S.switch, ...(checked ? S.switchOn : {}) },
            onClick: () => { void saveDefaultCollaboration(!checked) },
          }, h('span', null, t('defaultsCollabToggle')), h('span', { style: S.switchState }, checked ? t('featureOn') : t('featureOff'))))
        }
        if (defaultsView.notice === 'saved') defaultsBody.push(h('p', { key: 'saved', style: S.ok, role: 'status' }, t('defaultsSaved')))
        if (defaultsView.error) defaultsBody.push(h('p', { key: 'error', style: S.error, role: 'alert' }, t('defaultsSaveFailed', { message: describeDefaultsError() })))
      } else {
        defaultsBody.push(h('p', { key: 'error', style: S.error, role: 'alert' }, t('defaultsUnavailable', { message: describeDefaultsError() })))
      }
      const defaultsRefresh = h('button', { type: 'button', className: 'sc-btn sc-link', style: S.linkBtn, disabled: defaultsView.pending, onClick: () => { void defaults.refresh() } }, t('refresh'))
      const defaultsBlock = h('section', { id: 'sc-section-defaults', tabIndex: -1, className: 'sc-section', 'aria-labelledby': 'sc-title-defaults', style: S.subCard },
        h('div', { style: { ...S.row, justifyContent: 'space-between' } },
          h('h3', { id: 'sc-title-defaults', style: S.h3 }, t('defaultsTitle')),
          defaultsRefresh),
        h('p', { style: S.note }, t('defaultsIntro')),
        ...defaultsBody)

      const teamCard = h('section', { id: 'sc-section-team', tabIndex: -1, className: 'sc-section', 'aria-labelledby': 'sc-title-team', style: S.card },
        h('h2', { id: 'sc-title-team', style: S.h2 }, t('teamTitle')),
        h('p', { style: S.text }, t('teamIntro')),
        sessionId ? h('div', { role: 'radiogroup', 'aria-label': t('teamTitle'), style: S.options }, teamOptions) : null,
        teamReason ? h('p', { style: S.hint, role: 'status' }, teamReason) : null,
        teamError ? h('p', { style: S.error, role: 'alert' }, teamError) : null,
        teamNotice ? h('p', { style: S.ok, role: 'status' }, teamNotice) : null,
        h('p', { style: S.note }, t('teamNote')),
        defaultsBlock)

      const featureError = featureSnapshot.error
        ? (featureSnapshot.status === 'error' ? t('featuresUnavailable') + '（' + featureSnapshot.error + '）' : featureSnapshot.error)
        : ''
      const featureStrip = h('section', { 'aria-label': t('featuresTitle'), style: S.features },
        h('div', null,
          h('h2', { style: S.h3 }, t('featuresTitle')),
          h('p', { style: S.note }, t('featuresIntro'))),
        h('div', { style: S.featureRow }, featureEntries.map(entry => {
          const enabled = features.isEnabled(entry.id) !== false
          const pending = featureSnapshot.pending && featureSnapshot.pending[entry.id] === true
          return h('button', {
            key: entry.id, type: 'button', role: 'switch', className: 'sc-switch', 'aria-checked': enabled, disabled: pending,
            'data-feature': entry.id, style: { ...S.switch, ...(enabled ? S.switchOn : {}) }, onClick: () => { void toggleFeature(entry.id) },
          }, h('span', null, entry.label), h('span', { style: S.switchState }, enabled ? t('featureOn') : t('featureOff')))
        })),
        featureError ? h('p', { style: S.error, role: 'alert' }, featureError) : null)

      return h('div', { style: S.page },
        h('style', null, CSS),
        h('div', { style: S.wrap },
          header,
          h('div', { style: S.grid }, presetCard, modeCard, teamCard),
          featureStrip,
          h('p', { style: S.footer }, t('footerNote'))))
    }

    // ----- plugin -----
    function apply(ctx) {
      const navigation = createNavigationStore()
      const teamBridge = createValueBridge()
      const presetBridge = createValueBridge()
      const slots = ctx.slots ?? (typeof ctx.get === 'function' ? ctx.get('slots') : undefined)
      const locale = typeof ctx.get === 'function' ? ctx.get('locale') : ctx.locale
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions
      const connection = typeof ctx.get === 'function' ? ctx.get('connection') : ctx.connection
      const layout = typeof ctx.get === 'function' ? ctx.get('layout') : ctx.layout
      const defaults = createDefaultsStore(connection)
      void defaults.ensureLoaded()

      let t = makeT(STRINGS.zh)
      try {
        if (locale && typeof locale.register === 'function') {
          const registerLocale = () => locale.register(NS, STRINGS)
          if (typeof ctx.effect === 'function') ctx.effect(registerLocale, 'session-control: locale')
          else registerLocale()
        }
        if (locale && typeof locale.bind === 'function') {
          const bound = locale.bind(NS)
          if (typeof bound === 'function') t = bound
        }
      } catch {}

      function getAnswerStore() {
        if (!shared.answerModeStore && typeof shared.createAnswerModeStore === 'function') shared.answerModeStore = shared.createAnswerModeStore()
        return shared.answerModeStore
      }

      function openPanel(panelId) {
        if (!layout || typeof layout.selectPanel !== 'function') return { ok: false, error: 'layout service unavailable' }
        try { layout.selectPanel(panelId); return { ok: true } } catch (error) { return { ok: false, error: messageOf(error) } }
      }

      function openView(view) {
        const next = normalizeView(view)
        navigation.show(next)
        const opened = openPanel(PANEL_ID)
        return opened.ok === true
      }

      async function setTeamMode(sessionId, enabled) {
        const service = teamBridge.getSnapshot()
        if (!service || typeof service.setEnabled !== 'function') return { ok: false, error: t('teamNoApi'), code: 'TEAM_API_UNAVAILABLE' }
        try {
          const response = await service.setEnabled(sessionId, enabled)
          if (response && response.ok === true) return { ok: true }
          return {
            ok: false,
            code: response && response.error ? response.error.code : undefined,
            error: response && response.error ? (response.error.message || response.error.code || '') : '',
          }
        } catch (error) { return { ok: false, error: messageOf(error), code: error?.code } }
      }

      const api = {
        sessions,
        teamBridge,
        presetBridge,
        setTeamMode,
        openPanel,
        getListSnapshot: () => { try { return sessions && sessions.list ? sessions.list.getSnapshot() : null } catch { return null } },
      }

      if (typeof ctx.inject === 'function') {
        ctx.inject(['remote', 'remote.agentTeams'], (scope) => {
          const service = scope.remote && scope.remote.agentTeams ? scope.remote.agentTeams : null
          teamBridge.set(service)
          return () => { if (teamBridge.getSnapshot() === service) teamBridge.set(null) }
        })
        ctx.inject(['remote', 'remote.agentPresets'], (scope) => {
          const service = scope.remote && scope.remote.agentPresets ? scope.remote.agentPresets : null
          presetBridge.set(service)
          return () => { if (presetBridge.getSnapshot() === service) presetBridge.set(null) }
        })
      }

      function summary() {
        try {
          const list = api.getListSnapshot()
          const sessionId = currentSessionId(list)
          const features = featureStore()
          const available = features.isEnabled('answerMode') !== false
          const out = { headline: '', answerModeAvailable: available }
          let currentMode = null
          const modeStore = shared.answerModeStore
          if (sessionId && modeStore) {
            const modeSession = modeStore.forSession(sessionId)
            const snapshot = modeSession.getSnapshot()
            if (snapshot && snapshot.status === 'ready' && typeof snapshot.mode === 'string') currentMode = snapshot.mode
            if (snapshot && snapshot.status === 'idle') void modeSession.load()
          }
          if (currentMode) out.answerModeCurrent = currentMode
          const team = sessionId ? teamEnabledOf(list, sessionId) : null
          if (typeof team === 'boolean') out.teamEnabled = team
          const hs = defaults.getSnapshot()
          if (hs.status === 'ready' && hs.doc) {
            const model = summaryModelOf(hs.doc.defaults)
            if (model) out.defaultModel = model
            const collab = collaborationOf(hs.doc.defaults)
            if (typeof collab === 'boolean') out.defaultCollaboration = collab ? 'team' : 'single'
          }
          const parts = []
          if (currentMode) parts.push('回答模式 ' + selectedLabel(currentMode))
          if (typeof team === 'boolean') parts.push(team ? '团队协作' : '单智能体')
          if (out.defaultCollaboration) parts.push('新会话默认 ' + (out.defaultCollaboration === 'team' ? '团队协作' : '单智能体'))
          out.headline = parts.length > 0 ? parts.join(' · ') : (available ? '回答模式可用' : '回答模式已关闭')
          return out
        } catch { return { headline: '会话控制' } }
      }

      if (typeof ctx.inject === 'function') {
        ctx.inject(['dshWorkbenchSummaries'], (scope) => {
          const service = scope.dshWorkbenchSummaries
          if (!service || typeof service.register !== 'function') return undefined
          const off = service.register(PANEL_ID, summary)
          return typeof off === 'function' ? () => off() : undefined
        })
      }

      try {
        if (typeof ctx.provide === 'function') ctx.provide('sessionControlNavigation', { open: openView })
      } catch {}

      if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') return
      const tolerant = (register) => {
        try { return register() } catch (error) {
          if (/already has/u.test(String(error && error.message))) return () => {}
          throw error
        }
      }

      slots.inject('sidebar.panellist', () => {
        let dispose = null
        const sync = () => {
          const managed = typeof window !== 'undefined' && window.__DSH_WORKBENCH_ACTIVE__ === true
          if (managed) {
            if (dispose) { try { dispose() } catch {} dispose = null }
          } else if (dispose === null) {
            dispose = tolerant(() => slots.register({
              name: 'sidebar.panellist', id: PANEL_ID, order: 24, locale: NS,
              label: () => { try { return t('panelName') } catch { return STRINGS.zh.panelName } },
            }, PanelIcon))
          }
        }
        const onPresence = () => sync()
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('dsh-workbench:presence', onPresence)
        sync()
        return () => {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('dsh-workbench:presence', onPresence)
          if (dispose) { try { dispose() } catch {} dispose = null }
        }
      })

      slots.inject('main', () => tolerant(() => slots.register({
        name: 'main', key: PANEL_ID, locale: NS,
        inject: () => ({ api, navigation, store: getAnswerStore(), defaults, fallbackT: makeT(STRINGS.zh) }),
      }, SessionControlPage)))
    }

    function PanelIcon(props) {
      const size = props && props.size ? props.size : 18
      const stroke = { stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1', ...stroke }),
        h('circle', { cx: 15, cy: 7, r: 2, ...stroke }),
        h('circle', { cx: 9, cy: 12, r: 2, ...stroke }),
        h('circle', { cx: 17, cy: 17, r: 2, ...stroke }))
    }

    return {
      inject: ['slots', 'locale', 'layout', 'sessions', 'connection'],
      __test: {
        STRINGS, CSS, S, NS, PANEL_ID, RD_PANEL_ID, FEATURE_STORE_KEY, NAV_VIEWS,
        makeT, normalizeView, createNavigationStore, createValueBridge, createDefaultsStore,
        currentSessionId, presetOf, teamEnabledOf, teamLockedOf, isSubagentSession, resumeStateOf,
        normalizeHarnessDoc, composeDefaults, modelOf, summaryModelOf, collaborationOf, harnessErrorText,
        SessionControlPage, PanelIcon, featureStore,
      },
      apply,
    }
  },
})
