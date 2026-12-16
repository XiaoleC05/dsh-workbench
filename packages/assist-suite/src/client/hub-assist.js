/**
 * 对话助手 — 唯一侧栏入口与主区页。
 * 三个工作区：运维控制台（健康、风险、开关、审计）、画像与规则卡管理、用量与质量看板。
 */
window.__ModuleLoader__.load({
  id: '@local/assist-hub',
  factory(require, pageSources) {
    const React = require('react')
    const h = React.createElement
    const NS = 'assistHub'
    const PANEL_ID = 'assist-hub'
    const FEATURE_STORE_KEY = '__ASSIST_SUITE_FEATURES__'
    const STYLE_ID = 'assist-hub-styles'

    const zh = {
      panelName: '对话助手', subtitle: '运维控制台 · 画像与规则卡 · 用量看板',
      localBadge: '本地优先', overviewTab: '运行概览', adminTab: '画像与规则卡', insightsTab: '用量与质量',
      retry: '重试', refresh: '刷新', refreshing: '刷新中…', loading: '正在读取…', save: '保存', saving: '保存中…',
      cancel: '取消', close: '关闭', edit: '编辑', add: '新增', all: '全部',
      readFailed: '读取失败：{error}', saveFailed: '保存失败：{error}',
      sreTitle: '运行概览', sreEyebrow: 'SRE CONSOLE', sreDesc: '看服务现在能不能用，先处理挡住输入与注入的问题。',
      healthOk: '运行正常', healthDegraded: '需要关注', healthError: '存在故障',
      risksTitle: '风险与待办', risksEmpty: '当前没有需要处理的风险。', risksError: '无法读取状态，请重试。',
      risk_error: '错误', risk_warning: '警告', risk_info: '提示',
      serviceHealth: '服务状态', localInference: '本地语音模型', styleCheck: '风格检查', localStorage: '本机存储',
      available: '可用', unavailable: '未就绪', enabled: '已启用', disabled: '已关闭', writing: '正常写入', memoryOnly: '仅内存',
      model_ready: '已就绪', model_missing: '未准备', model_downloading: '下载中', model_error: '不可用', model_invalid: '校验未通过',
      quickActions: '快捷操作', refreshStatus: '刷新状态', prepareModel: '准备本地模型', reprepareModel: '重新准备模型',
      modelPreparing: '正在下载并校验…', modelReadyDone: '模型已就绪',
      prepareHint: '模型只从固定来源下载，校验通过后才用于本地转写；转写过程不联网。',
      modelProgress: '模型下载进度', managePersona: '管理画像与规则卡', openInsights: '打开用量看板',
      featuresTitle: '功能开关', featuresSubtitle: '每项能力独立开关，关闭后从下一次回复或输入生效。', enableAll: '启用可开启项', allOn: '已全部开启',
      lockedFeature: '已在 profile 配置中关闭', savedRunOnly: '已生效，未写入配置（仅本次运行）', toggleFailed: '保存失败：{error}',
      auditTitle: '最近操作', auditEmpty: '暂无操作记录。', auditSubtitle: '只记录固定动作与结果，不保存正文、音频或画像内容。',
      'group.persona': '画像与注入', 'group.input': '输入增强', 'group.style': '表达风格', 'group.mode': '回答模式', 'group.skills': '运行时技能',
      adminTitle: '画像与规则卡', adminEyebrow: 'MANAGEMENT', adminDesc: '管理会注入后续会话的事实与书写规则；批量操作逐条执行并报告失败数。',
      statSections: '画像分区', statFacts: '画像事实', statCards: '规则卡', statActive: '生效规则卡',
      factsTab: '画像事实', cardsTab: '规则卡', addFact: '新增事实', addCard: '新增规则卡',
      factsEmpty: '暂无画像事实', factsEmptyHint: '新增一条事实，整理你希望助手长期遵守的个人背景。', factsNoMatch: '没有匹配的画像事实',
      cardsEmpty: '暂无规则卡', cardsEmptyHint: '新增一张规则卡，说明你希望助手怎样写。', cardsNoMatch: '没有匹配的规则卡',
      searchFacts: '搜索分区、键或内容', searchCards: '搜索渠道、标题、规则或标签', allSections: '全部分区', allChannels: '全部渠道',
      allStatus: '全部状态', onlyEnabled: '仅已启用', onlyDisabled: '仅已停用',
      colSection: '分区', colKey: '键', colValue: '内容', colConfidence: '置信度', colSource: '来源', colActions: '操作',
      colState: '状态', colChannel: '渠道', colArea: '领域', colTitle: '标题', colRule: '规则', colPriority: '优先级', colTags: '标签',
      statusOn: '已启用', statusOff: '已停用', enable: '启用', disable: '停用', remove: '移除', delete: '删除',
      selectAllFacts: '选择全部匹配的画像事实', selectAllCards: '选择全部匹配的规则卡',
      deleteFactTitle: '删除这条画像事实？', deleteFactBody: '{section} / {key}：删除后不再注入后续会话。',
      batchFactsTitle: '删除选中的 {count} 条画像事实？', batchFactsBody: '删除后这些事实不再注入后续会话；逐条执行，失败的条目会保留。',
      removeCardTitle: '移除这张规则卡？', removeCardBody: '{channel} / {key}：移除后会停用并停止注入，可稍后重新启用。',
      batchCardsTitle: '批量{action} {count} 张规则卡？', batchCardsBody: '逐张执行，结果会报告成功与失败数量。',
      confirmDelete: '确认删除', confirmRemove: '确认移除', confirmAction: '确认{action}',
      batchEnable: '批量启用', batchDisable: '批量停用', batchRemove: '批量移除', selectedCount: '已选 {count} 项', clearSelection: '取消选择',
      newFactTitle: '新增画像事实', editFactTitle: '编辑画像事实', factSection: '分区', factKey: '键', factValue: '内容', factConfidence: '置信度（0–1，可留空）',
      newCardTitle: '新增规则卡', editCardTitle: '编辑规则卡', cardChannel: '渠道', cardArea: '领域', cardKey: '键', cardTitleLabel: '标题', cardRule: '规则', cardPriority: '优先级（0–100）', cardTags: '标签（逗号分隔）', cardExamples: '示例（最多 3 组）', cardEnabledLabel: '启用并注入',
      badExample: '反例', goodExample: '正例', addExample: '添加一组示例', removeExample: '移除示例 {index}', exampleLimit: '最多 3 组示例',
      keyHint: '小写字母或数字开头，可含 . _ -，最多 64 个字符', identityLocked: '编辑时分区、渠道和键保持不变',
      factSaved: '画像事实已保存。', factUpdated: '画像事实已更新。', factDeleted: '已删除画像事实。', cardSaved: '规则卡已保存。', cardUpdated: '规则卡已更新。', cardStateUpdated: '规则卡状态已更新。', cardRemoved: '规则卡已移除并停用。',
      batchFactsDone: '已删除 {deleted} 项，失败 {failed} 项。', batchCardsDone: '成功 {updated} 项，失败 {failed} 项。',
      invalidKey: '键必须以小写字母或数字开头，只能包含小写字母、数字、点、下划线和连字符，最长 64 个字符。',
      invalidValue: '内容需填写，且不超过 80 个字符。', invalidConfidence: '置信度需在 0 到 1 之间。', required: '请填写必填项。',
      ruleTooLong: '规则不能超过 1024 字节。', titleTooLong: '标题不能超过 120 个字符。', priorityInvalid: '优先级需为 0 到 100 的整数。',
      tagsInvalid: '最多 8 个标签；每个以字母或数字开头，只含字母、数字、下划线或连字符，最长 32 个字符。', exampleTooLong: '每条示例不能超过 512 字节。', examplesTooMany: '最多 3 组示例。',
      insightsTitle: '用量与质量', insightsEyebrow: 'ANALYTICS', insightsDesc: '来自本机插件自写计数，不做云端上报，也不回填升级前的历史。',
      days7: '近 7 天', days14: '近 14 天', days30: '近 30 天',
      totalCalls: '输入增强调用', successRate: '成功率', voiceAvg: '语音平均耗时', optimizeAvg: '优化平均耗时', styleInspected: '风格检查覆盖',
      callsBreakdown: '{voice} 次语音 · {optimize} 次优化', successBreakdown: '成功 {ok} · 失败 {failed}', latencyBreakdown: '本地识别平均 {asr}',
      noSamples: '暂无成功调用，平均值留空', inspectedBreakdown: '命中 {hits} 条 · 命中率 {rate}',
      trendTitle: '每日调用趋势', trendSubtitle: '按本地日期聚合；柱体下段为提示词优化，上段为语音输入。', legendOptimize: '提示词优化', legendVoice: '语音输入',
      noUsage: '暂无调用记录', noUsageHint: '完成一次语音处理或提示词优化后，这里会出现趋势。',
      latencyTitle: '耗时分布', latencySubtitle: '仅统计成功调用；失败和取消只计入错误数。', latencyAsr: '本地识别', latencyVoice: '语音全链路', latencyOptimize: '提示词优化',
      qualityTitle: '表达质量', qualitySubtitle: '只计数，不改写回复；代码块与行内代码不计入禁用词。', qualityChecked: '已检查回复', qualityHits: '命中禁用词的消息', qualityWords: '禁用词出现次数', qualityComments: '注释噪声命中', qualityRate: '消息命中率',
      topWords: '高频命中词', noWords: '统计窗口内没有命中禁用词。', callsUnit: '次', messagesUnit: '条',
      dailyTitle: '每日明细', colDate: '日期', colVoice: '语音', colVoiceErrors: '语音错误', colOptimize: '优化', colOptimizeErrors: '优化错误', colPolish: '宿主润色', colPolishSkipped: '跳过润色', colInspected: '检查消息', colHits: '命中消息', colMode: '模式切换', colFeatures: '开关变更', colDownloads: '模型下载',
      generatedAt: '生成于 {time}', refreshData: '刷新数据', metricsUnavailable: '用量数据暂不可用。', privacyNote: '统计只含次数、耗时和禁用词计数；不保存提示词、转写文本或回复正文。',
      polishCount: '润色 {n}', noDataDash: '—', versionLabel: 'v0.6.0',
    }
    const en = {
      panelName: 'Assistant', subtitle: 'Operations · Persona & cards · Usage', localBadge: 'Local first',
      overviewTab: 'Operations', adminTab: 'Persona & cards', insightsTab: 'Usage & quality', retry: 'Retry', refresh: 'Refresh', refreshStatus: 'Refresh status',
      loading: 'Loading…', save: 'Save', cancel: 'Cancel', close: 'Close', edit: 'Edit', add: 'Add', all: 'All',
    }
    const STRINGS = { zh, en }

    function makeT(t) {
      return (key, params) => {
        let value = null
        try { value = t(key) } catch { value = null }
        if (typeof value !== 'string' || value === '' || value === key) value = zh[key]
        if (typeof value !== 'string') return key
        if (params === undefined || params === null) return value
        return value.replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match))
      }
    }

    // ---------------------------------------------------------------- API

    async function callApi(fetchImpl, url, options = {}) {
      const init = { method: options.method || 'GET', credentials: 'same-origin', cache: 'no-store' }
      if (options.body !== undefined) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(options.body)
      }
      if (options.signal !== undefined) init.signal = options.signal
      let response
      try {
        response = await fetchImpl(url, init)
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : String(error))
      }
      let payload = null
      try { payload = await response.json() } catch { payload = null }
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload !== null && payload.error !== null && typeof payload.error === 'object' && typeof payload.error.message === 'string'
          ? payload.error.message : 'HTTP ' + response.status
        const error = new Error(message)
        error.code = payload !== null && payload.error !== null && typeof payload.error === 'object' ? payload.error.code || '' : ''
        error.status = response.status
        throw error
      }
      return payload.data
    }

    function createHubApi(fetchImpl) {
      const request = typeof fetchImpl === 'function' ? fetchImpl : (...args) => fetch(...args)
      const get = (url) => callApi(request, url)
      const post = (url, body) => callApi(request, url, { method: 'POST', body })
      return {
        control: () => get('/assist-suite/control'),
        metrics: (days) => get('/assist-suite/metrics?days=' + encodeURIComponent(String(days))),
        prepareModel: () => post('/pro-prompt/local-asr/prepare', {}),
        persona: {
          list: () => get('/assist-suite/persona'),
          saveFact: (fact) => post('/assist-suite/persona', { action: 'set', section: fact.section, key: fact.key, value: fact.value, confidence: fact.confidence }),
          deleteFact: (fact) => post('/assist-suite/persona', { action: 'forget', section: fact.section, key: fact.key }),
          deleteFacts: (items) => post('/assist-suite/persona', { action: 'batch-forget', target: 'profile', items: items.map(item => ({ section: item.section, key: item.key })) }),
          saveCard: (card) => post('/assist-suite/persona', { action: 'set', target: 'style', channel: card.channel, area: card.area, key: card.key, title: card.title, rule: card.rule, examples: card.examples, tags: card.tags, priority: card.priority, enabled: card.enabled }),
          setCardEnabled: (channel, key, enabled) => post('/assist-suite/persona', { action: enabled ? 'enable' : 'disable', target: 'style', channel, key }),
          removeCard: (channel, key) => post('/assist-suite/persona', { action: 'remove', target: 'style', channel, key }),
          batchCards: (action, items) => post('/assist-suite/persona', { action: 'batch-' + action, target: 'style', items: items.map(item => ({ channel: item.channel, key: item.key })) }),
        },
      }
    }

    function useRemote(loader, deps, initialData) {
      const [state, setState] = React.useState(initialData === undefined
        ? { status: 'loading', data: null, error: '', refreshing: false }
        : { status: 'ready', data: initialData, error: '', refreshing: false })
      const [nonce, setNonce] = React.useState(0)
      React.useEffect(() => {
        let alive = true
        setState(prev => ({ ...prev, status: prev.data === null ? 'loading' : 'refreshing', error: '', refreshing: true }))
        Promise.resolve().then(loader).then(data => {
          if (alive) setState({ status: 'ready', data, error: '', refreshing: false })
        }).catch(error => {
          if (alive) setState(prev => ({ ...prev, status: prev.data === null ? 'error' : 'ready', error: error instanceof Error ? error.message : String(error), refreshing: false }))
        })
        return () => { alive = false }
      }, [...deps, nonce])
      return {
        ...state,
        reload: () => setNonce(value => value + 1),
        setData: (data) => setState({ status: 'ready', data, error: '', refreshing: false }),
      }
    }

    // ------------------------------------------------------------ utilities

    const pad = value => String(value).padStart(2, '0')
    function formatTime(value) {
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return '—'
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    }
    function formatDuration(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '—'
      return ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms) + ' ms'
    }
    function formatBytes(bytes) {
      if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '0 MB'
      return Math.round(bytes / 1024 / 1024) + ' MB'
    }
    function formatPercent(value) {
      return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) + '%' : '—'
    }
    function utf8Bytes(text) {
      if (typeof TextEncoder === 'function') return new TextEncoder().encode(text).length
      return unescape(encodeURIComponent(text)).length
    }
    function errorText(error) {
      return error instanceof Error ? error.message : String(error)
    }
    function featureStore() {
      const store = typeof window !== 'undefined' ? window[FEATURE_STORE_KEY] : undefined
      return store !== undefined && store !== null && typeof store.getSnapshot === 'function' ? store : null
    }
    function useStoreSnapshot() {
      const store = featureStore()
      const empty = { status: 'idle', features: [], pending: {} }
      const snapshot = typeof React.useSyncExternalStore === 'function' && store !== null
        ? React.useSyncExternalStore(store.subscribe, store.getSnapshot) : empty
      return { store, snapshot: snapshot || empty }
    }

    const SECTIONS = [
      { id: 'identity', name: '身份' }, { id: 'personality', name: '性格' }, { id: 'communication', name: '沟通' },
      { id: 'habits', name: '习惯' }, { id: 'boundaries', name: '边界' }, { id: 'taste', name: '品味' },
    ]
    const SECTION_NAMES = Object.fromEntries(SECTIONS.map(item => [item.id, item.name]))
    const CHANNELS = [
      { id: 'chat', name: '对话 chat', areas: [['general', '通用'], ['tone', '语气'], ['structure', '结构']] },
      { id: 'engineering', name: '工程产物 engineering', areas: [['commit', '提交信息'], ['comment', '代码注释'], ['docs', '文档'], ['naming', '命名'], ['error', '报错'], ['log', '日志'], ['ui', '网页文案']] },
    ]
    const CHANNEL_NAMES = Object.fromEntries(CHANNELS.map(item => [item.id, item.name]))
    const AREA_NAMES = Object.fromEntries(CHANNELS.flatMap(item => item.areas))
    const AREAS_BY_CHANNEL = Object.fromEntries(CHANNELS.map(item => [item.id, item.areas.map(area => area[0])]))
    const KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/
    const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*$/u
    const FACT_LIMIT = 80

    function Icon({ name, size = 16 }) {
      const paths = {
        pulse: 'M1.5 8h3l2-4.5L10 12l1.8-4H14.5',
        refresh: 'M13 4.5V2m0 0H10.5M13 2.5A5.5 5.5 0 1 0 14.3 9',
        plus: 'M8 3v10M3 8h10', close: 'M4 4l8 8M12 4l-8 8', check: 'M3 8.5l3 3 7-7', alert: 'M8 2.5l6 11H2l6-11Zm0 4v3.5m0 1.8v.2',
        info: 'M8 7v4m0-6.2v.2M2.5 8a5.5 5.5 0 1 0 11 0 5.5 5.5 0 0 0-11 0Z', wave: 'M2 9V7m3 4V5m3 6V5m3 4V7m3 2V6', database: 'M3 4c0-1 2.2-1.8 5-1.8S13 3 13 4s-2.2 1.8-5 1.8S3 5 3 4Zm0 0v4c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4m-10 4v4c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V8',
      }
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: paths[name] || paths.info }))
    }

    // ------------------------------------------------------------- shared UI

    function Notice({ notice, onClose }) {
      if (notice === null || notice === undefined) return null
      return h('div', { className: 'ah-notice ah-notice--' + (notice.tone || 'ok'), role: notice.tone === 'error' ? 'alert' : 'status' },
        h('span', null, notice.text),
        onClose ? h('button', { type: 'button', className: 'ah-icon-btn', 'aria-label': '关闭提示', onClick: onClose }, h(Icon, { name: 'close', size: 12 })) : null)
    }

    function ConfirmDialog({ confirm, busy, onCancel, onConfirm }) {
      if (confirm === null || confirm === undefined) return null
      return h('div', { className: 'ah-overlay', role: 'presentation' },
        h('div', { className: 'ah-dialog', role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'ah-confirm-title' },
          h('h3', { id: 'ah-confirm-title' }, confirm.title),
          h('p', null, confirm.body),
          h('div', { className: 'ah-dialog-actions' },
            h('button', { type: 'button', className: 'ah-btn', disabled: busy, onClick: onCancel }, '取消'),
            h('button', { type: 'button', className: 'ah-btn ah-btn--danger', disabled: busy, onClick: onConfirm }, confirm.confirmLabel))))
    }

    function LoadingOrError({ remote, t, onRetry, label }) {
      if (remote.data === null || remote.data === undefined) {
        if (remote.status === 'error') {
          return h('div', { className: 'ah-panel ah-empty', role: 'alert' },
            h('strong', null, t('readFailed', { error: remote.error || '—' })),
            h('button', { type: 'button', className: 'ah-btn', onClick: onRetry }, t('retry')))
        }
        return h('div', { className: 'ah-panel ah-empty', role: 'status', 'aria-busy': true }, t('loading') + (label ? ' ' + label : ''))
      }
      return null
    }

    function PageHead({ eyebrow, title, desc, children }) {
      return h('div', { className: 'ah-page-head' },
        h('div', { className: 'ah-page-head__text' },
          h('p', { className: 'ah-eyebrow' }, eyebrow),
          h('h2', null, title),
          h('p', { className: 'ah-page-desc' }, desc)),
        h('div', { className: 'ah-page-head__actions' }, children))
    }

    function StatTile({ label, value, detail, tone = 'neutral' }) {
      return h('article', { className: 'ah-stat ah-stat--' + tone },
        h('p', { className: 'ah-stat__label' }, label),
        h('p', { className: 'ah-stat__value' }, value),
        detail ? h('p', { className: 'ah-stat__detail' }, detail) : null)
    }

    // --------------------------------------------------------- SRE workspace

    const MODEL_LABELS = { ready: '已就绪', missing: '未准备', downloading: '下载中', error: '不可用', invalid: '校验未通过' }
    const GROUP_NAMES = { persona: '画像与注入', input: '输入增强', style: '表达风格', mode: '回答模式', skills: '运行时技能' }
    const GROUP_ORDER = ['persona', 'input', 'style', 'mode', 'skills']

    function SwitchRow({ feature, t, pending, note, onToggle }) {
      const locked = feature.locked === true
      const enabled = feature.enabled !== false
      return h('div', { className: 'ah-row' },
        h('div', { className: 'ah-row__text' },
          h('span', { className: 'ah-row__name' }, feature.name || feature.id),
          h('span', { className: 'ah-row__desc' }, feature.description || ''),
          note ? h('span', { className: 'ah-row__note' + (note.warn ? ' is-warn' : ''), role: note.warn ? 'status' : 'alert' }, note.text) : null),
        h('button', {
          type: 'button', className: 'ah-switch', role: 'switch', 'aria-checked': enabled, 'aria-label': feature.name || feature.id,
          'aria-busy': pending, title: locked ? t('lockedFeature') : enabled ? t('enabled') : t('disabled'), disabled: locked || pending,
          onClick: () => onToggle(feature.id, !enabled),
        }, h('span', { className: 'ah-switch__thumb', 'aria-hidden': true })))
    }

    function SreWorkspace({ t, onNavigate, initialData }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createHubApi()
      const api = apiRef.current
      const remote = useRemote(() => api.control(), [], initialData)
      const { store, snapshot } = useStoreSnapshot()
      const [notes, setNotes] = React.useState({})
      const [modelJob, setModelJob] = React.useState({ busy: false, error: '', percent: 0 })
      const [enabling, setEnabling] = React.useState(false)
      const data = remote.data
      const downloading = data?.proPrompt?.asr?.state === 'downloading'

      React.useEffect(() => {
        if (!downloading) return undefined
        const timer = setInterval(() => remote.reload(), 1000)
        return () => clearInterval(timer)
      }, [downloading])
      if (initialData !== undefined && remote.data === null) remote.setData(initialData)

      const reload = remote.reload
      const toggleOne = async (id, enabled) => {
        setNotes(current => { const next = { ...current }; delete next[id]; return next })
        if (store === null) {
          setNotes(current => ({ ...current, [id]: { text: t('toggleFailed', { error: '功能开关服务未加载' }), warn: false } }))
          return false
        }
        const result = await store.toggle(id, enabled)
        if (result?.ok !== true) {
          setNotes(current => ({ ...current, [id]: { text: t('toggleFailed', { error: result?.error || '—' }), warn: false } }))
          return false
        }
        if (typeof result.warning === 'string' && result.warning !== '') {
          setNotes(current => ({ ...current, [id]: { text: result.warning || t('savedRunOnly'), warn: true } }))
        }
        reload()
        return true
      }
      const enableAll = async () => {
        if (store === null || data === null || data === undefined) return
        setEnabling(true)
        try {
          for (const feature of data.features || []) {
            if (feature.enabled === false && feature.locked !== true) await toggleOne(feature.id, true)
          }
        } finally { setEnabling(false) }
      }
      const prepareModel = async () => {
        setModelJob({ busy: true, error: '', percent: 0 })
        const timer = typeof setInterval === 'function'
          ? setInterval(() => {
            api.control().then(fresh => {
              const download = fresh?.proPrompt?.asr?.download
              if (download && typeof download.percent === 'number') setModelJob(current => ({ ...current, percent: download.percent }))
            }).catch(() => {})
          }, 1000) : null
        try {
          await api.prepareModel()
          setModelJob({ busy: false, error: '', percent: 100 })
          reload()
        } catch (error) {
          setModelJob({ busy: false, error: errorText(error), percent: 0 })
        } finally { if (timer !== null) clearInterval(timer) }
      }

      if (remote.data === null || remote.data === undefined) {
        return h('div', { className: 'ah-workspace' }, h(LoadingOrError, { remote, t, onRetry: reload, label: '运行概览' }))
      }
      const prompt = data.proPrompt || { available: false }
      const asr = prompt.asr || {}
      const modelState = prompt.modelState || asr.state || 'missing'
      const voiceFeature = (data.features || []).find(item => item.id === 'voice')
      const voiceEnabled = voiceFeature !== undefined && voiceFeature.enabled !== false
      const metricsOk = data.usage !== null && data.usage !== undefined && data.usage.health?.ok === true
      const auditOk = data.audit?.health?.ok !== false
      const storeOk = metricsOk && auditOk
      const facts = data.persona?.stats?.facts ?? 0
      const activeStyles = data.persona?.stats?.activeStyles ?? 0
      const style = data.style || null
      const pending = snapshot.pending !== null && typeof snapshot.pending === 'object' && !Array.isArray(snapshot.pending) ? snapshot.pending : {}
      const features = Array.isArray(data.features) ? data.features : []
      const offCount = features.filter(item => item.enabled === false && item.locked !== true).length
      const anyPending = Object.keys(pending).length > 0 || enabling
      const health = data.health || { status: 'degraded', risks: [] }
      const healthLabel = health.status === 'ok' ? t('healthOk') : health.status === 'error' ? t('healthError') : t('healthDegraded')
      const risks = Array.isArray(health.risks) ? health.risks : []
      const usage = data.usage
      const totalCalls = usage ? (usage.totals.optimizeCalls + usage.totals.voiceCalls) : 0
      const percent = modelJob.busy ? Math.max(modelJob.percent, asr.download?.percent || 0) : (asr.download?.percent || 0)
      const groups = GROUP_ORDER.map(group => ({ group, rows: features.filter(item => item.group === group) })).filter(entry => entry.rows.length > 0)

      return h('div', { className: 'ah-workspace', 'aria-busy': remote.refreshing === true },
        h(PageHead, { eyebrow: t('sreEyebrow'), title: t('sreTitle'), desc: t('sreDesc') },
          h('button', { type: 'button', className: 'ah-btn', disabled: remote.refreshing, onClick: reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refreshStatus'))),
        remote.error ? h('div', { className: 'ah-banner ah-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        h('section', { className: 'ah-hero ah-hero--' + health.status, 'aria-label': '总体健康' },
          h('div', { className: 'ah-hero__main' },
            h('span', { className: 'ah-hero__dot', 'aria-hidden': true }),
            h('div', null,
              h('p', { className: 'ah-hero__label' }, '服务总体状态'),
              h('h3', null, healthLabel),
              h('p', { className: 'ah-hero__time' }, t('generatedAt', { time: formatTime(data.generatedAt) })))),
          h('div', { className: 'ah-hero__counts' },
            h('span', null, `风险 ${risks.filter(item => item.level !== 'info').length}`),
            h('span', null, `提示 ${risks.filter(item => item.level === 'info').length}`),
            h('span', null, `版本 ${data.version || '0.6.0'}`))),
        h('div', { className: 'ah-stats ah-stats--4' },
          h(StatTile, { label: '画像存储', value: data.persona?.ready ? t('available') : t('unavailable'), detail: `${facts} 条事实 · ${activeStyles} 张生效规则卡`, tone: data.persona?.ready ? 'ok' : 'warn' }),
          h(StatTile, { label: t('localInference'), value: t('model_' + modelState), detail: prompt.available ? `${asr.modelLabel || 'SenseVoiceSmall'} · ${formatBytes(asr.totalBytes)}` : 'pro-prompt 未挂载', tone: asr.ready ? 'ok' : modelState === 'error' || modelState === 'invalid' ? 'danger' : 'warn' }),
          h(StatTile, { label: t('styleCheck'), value: style?.enabled ? t('enabled') : t('disabled'), detail: style ? `已检查 ${style.checked} 条 · 命中 ${style.hits} 条` : '状态不可用', tone: style?.enabled ? 'ok' : 'muted' }),
          h(StatTile, { label: t('localStorage'), value: storeOk ? t('writing') : t('memoryOnly'), detail: `用量 ${totalCalls} 次调用 · 审计 ${data.audit?.total ?? 0} 条`, tone: storeOk ? 'ok' : 'warn' })),

        h('div', { className: 'ah-sre-grid' },
          h('div', { className: 'ah-stack' },
            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-risks-title' },
              h('div', { className: 'ah-panel__head' }, h('h3', { id: 'ah-risks-title' }, t('risksTitle')), h('span', { className: 'ah-count' }, risks.length)),
              risks.length === 0
                ? h('p', { className: 'ah-muted ah-pad' }, t('risksEmpty'))
                : h('ul', { className: 'ah-risks' }, risks.map((risk, index) => h('li', { key: risk.code + index, className: 'ah-risk ah-risk--' + risk.level },
                  h('span', { className: 'ah-risk__badge' }, t('risk_' + risk.level)),
                  h('div', { className: 'ah-risk__body' }, h('strong', null, risk.title), h('p', null, risk.detail), h('code', null, risk.code)))))),
            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-quick-title' },
              h('div', { className: 'ah-panel__head' }, h('h3', { id: 'ah-quick-title' }, t('quickActions'))),
              h('div', { className: 'ah-quick' },
                h('button', { type: 'button', className: 'ah-btn ah-btn--primary', disabled: !prompt.available || !voiceEnabled || asr.ready || downloading || modelJob.busy,
                  onClick: prepareModel }, modelJob.busy || downloading ? t('modelPreparing') : asr.ready ? t('modelReadyDone') : modelState === 'missing' ? t('prepareModel') : t('reprepareModel')),
                h('button', { type: 'button', className: 'ah-btn', onClick: () => onNavigate && onNavigate('admin') }, t('managePersona')),
                h('button', { type: 'button', className: 'ah-btn', onClick: () => onNavigate && onNavigate('insights') }, t('openInsights'))),
              prompt.available && voiceEnabled && !asr.ready
                ? h('div', { className: 'ah-model-job' },
                  h('p', null, modelState === 'downloading' || modelJob.busy ? `${t('modelProgress')} · ${percent}%` : asr.error || t('prepareHint')),
                  (modelState === 'downloading' || modelJob.busy)
                    ? h('div', { className: 'ah-progress', role: 'progressbar', 'aria-label': t('modelProgress'), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent }, h('span', { style: { width: Math.max(0, Math.min(100, percent)) + '%' } }))
                    : null)
                : null,
              modelJob.error ? h('p', { className: 'ah-inline-error', role: 'alert' }, modelJob.error) : null,
              !asr.ready && prompt.available && voiceEnabled ? h('p', { className: 'ah-hint' }, t('prepareHint')) : null),

            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-audit-title' },
              h('div', { className: 'ah-panel__head' }, h('div', null, h('h3', { id: 'ah-audit-title' }, t('auditTitle')), h('p', { className: 'ah-panel__sub' }, t('auditSubtitle'))), h('span', { className: 'ah-count' }, data.audit?.total ?? 0)),
              (data.audit?.entries || []).length === 0
                ? h('p', { className: 'ah-muted ah-pad' }, t('auditEmpty'))
                : h('ul', { className: 'ah-audit' }, data.audit.entries.map(entry => h('li', { key: entry.id, className: entry.ok === false ? 'is-failed' : '' },
                  h('span', { className: 'ah-audit__dot', 'aria-label': entry.ok === false ? '失败' : '成功' }),
                  h('div', { className: 'ah-audit__text' }, h('span', null, entry.summary || entry.action), h('code', null, entry.action + (entry.code ? ' · ' + entry.code : ''))),
                  h('time', { dateTime: entry.at }, formatTime(entry.at)))))))

          ,
          h('div', { className: 'ah-stack' },
            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-features-title' },
              h('div', { className: 'ah-panel__head' },
                h('div', null, h('h3', { id: 'ah-features-title' }, t('featuresTitle')), h('p', { className: 'ah-panel__sub' }, t('featuresSubtitle'))),
                h('button', { type: 'button', className: 'ah-btn', disabled: offCount === 0 || anyPending, onClick: enableAll }, offCount === 0 ? t('allOn') : t('enableAll'))),
              groups.map(section => h('div', { key: section.group, className: 'ah-feature-group' },
                h('p', { className: 'ah-group-label' }, GROUP_NAMES[section.group] || section.group),
                section.rows.map(feature => h(SwitchRow, { key: feature.id, feature, t, pending: pending[feature.id] === true || (enabling && feature.enabled !== true), note: notes[feature.id] || null, onToggle: toggleOne })))))))
      )
    }

    // ------------------------------------------------------- Admin workspace

    function factKeyOf(fact) { return fact.section + '\u0000' + fact.key }
    function cardKeyOf(card) { return card.channel + '\u0000' + card.key }
    function parseTags(value) {
      const seen = new Set()
      const tags = []
      for (const raw of String(value || '').split(/[,，]/)) {
        const tag = raw.trim().toLowerCase()
        if (tag === '' || seen.has(tag)) continue
        seen.add(tag)
        tags.push(tag)
      }
      return tags
    }

    function validateFactForm(form) {
      if (!SECTION_NAMES[form.section]) return '请选择有效的画像分区。'
      if (!KEY_PATTERN.test(form.key)) return zh.invalidKey
      const value = String(form.value || '').trim()
      if (value === '' || value.length > FACT_LIMIT) return zh.invalidValue
      let confidence
      if (form.confidence !== '' && form.confidence !== null && form.confidence !== undefined) {
        confidence = Number(form.confidence)
        if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return zh.invalidConfidence
      }
      return { ok: true, payload: { section: form.section, key: form.key, value, ...(confidence === undefined ? {} : { confidence }) } }
    }

    function validateCardForm(form) {
      const channel = form.channel
      const area = form.area
      if (!CHANNEL_NAMES[channel] || !(AREAS_BY_CHANNEL[channel] || []).includes(area)) return '渠道与领域不匹配。'
      if (!KEY_PATTERN.test(form.key)) return zh.invalidKey
      const title = String(form.title || '').trim()
      if (title.length > 120) return zh.titleTooLong
      const rule = String(form.rule || '').trim()
      if (rule === '') return zh.required
      if (utf8Bytes(rule) > 1024) return zh.ruleTooLong
      const rawPriority = String(form.priority === null || form.priority === undefined ? '' : form.priority).trim()
      if (!/^\d+$/.test(rawPriority) || Number(rawPriority) > 100) return zh.priorityInvalid
      const tags = parseTags(form.tags)
      if (tags.length > 8 || tags.some(tag => Array.from(tag).length > 32 || !TAG_PATTERN.test(tag))) return zh.tagsInvalid
      const examples = []
      for (const example of Array.isArray(form.examples) ? form.examples : []) {
        const bad = String(example.bad || '').trim()
        const good = String(example.good || '').trim()
        if (bad === '' && good === '') continue
        if (utf8Bytes(bad) > 512 || utf8Bytes(good) > 512) return zh.exampleTooLong
        examples.push({ ...(bad === '' ? {} : { bad }), ...(good === '' ? {} : { good }) })
        if (examples.length > 3) return zh.examplesTooMany
      }
      return { ok: true, payload: { channel, area, key: form.key, title: title || form.key, rule, examples, tags, priority: Number(rawPriority), enabled: form.enabled === true } }
    }

    function blankFact() { return { mode: 'new', section: 'identity', key: '', value: '', confidence: '' } }
    function blankCard() { return { mode: 'new', channel: 'chat', area: 'general', key: '', title: '', rule: '', priority: '50', tags: '', enabled: true, examples: [] } }

    function FactForm({ t, form, busy, onChange, onSubmit, onCancel }) {
      if (form === null || form === undefined) return null
      const editing = form.mode === 'edit'
      return h('form', { className: 'ah-form', onSubmit: event => { event.preventDefault(); onSubmit() } },
        h('div', { className: 'ah-form__head' }, h('h3', null, editing ? t('editFactTitle') : t('newFactTitle')), h('button', { type: 'button', className: 'ah-icon-btn', 'aria-label': t('close'), onClick: onCancel }, h(Icon, { name: 'close' }))),
        editing ? h('p', { className: 'ah-hint' }, t('identityLocked')) : null,
        h('div', { className: 'ah-form__grid' },
          h('label', { className: 'ah-field' }, h('span', null, t('factSection')), h('select', { value: form.section, disabled: editing || busy, onChange: event => onChange({ section: event.target.value }) }, SECTIONS.map(item => h('option', { key: item.id, value: item.id }, item.name + ' · ' + item.id)))),
          h('label', { className: 'ah-field' }, h('span', null, t('factKey')), h('input', { value: form.key, disabled: editing || busy, placeholder: 'e.g. education', autoComplete: 'off', spellCheck: false, onChange: event => onChange({ key: event.target.value }) }))),
        !editing ? h('p', { className: 'ah-hint' }, t('keyHint')) : null,
        h('label', { className: 'ah-field' }, h('span', null, t('factValue'), h('small', { className: 'ah-counter' }, `${String(form.value || '').length}/${FACT_LIMIT}`)), h('textarea', { rows: 2, value: form.value, disabled: busy, onChange: event => onChange({ value: event.target.value }) })),
        h('label', { className: 'ah-field ah-field--short' }, h('span', null, t('factConfidence')), h('input', { type: 'number', min: 0, max: 1, step: '0.05', value: form.confidence, disabled: busy, placeholder: '0.6', onChange: event => onChange({ confidence: event.target.value }) })),
        h('div', { className: 'ah-form__actions' }, h('button', { type: 'button', className: 'ah-btn', disabled: busy, onClick: onCancel }, t('cancel')), h('button', { type: 'submit', className: 'ah-btn ah-btn--primary', disabled: busy }, busy ? t('saving') : t('save'))))
    }

    function CardForm({ t, form, busy, onChange, onSubmit, onCancel }) {
      if (form === null || form === undefined) return null
      const editing = form.mode === 'edit'
      const areas = CHANNELS.find(item => item.id === form.channel)?.areas || []
      const changeChannel = (channel) => onChange({ channel, area: AREAS_BY_CHANNEL[channel]?.[0] || 'general' })
      const changeExample = (index, patch) => onChange({ examples: form.examples.map((item, at) => at === index ? { ...item, ...patch } : item) })
      return h('form', { className: 'ah-form', onSubmit: event => { event.preventDefault(); onSubmit() } },
        h('div', { className: 'ah-form__head' }, h('h3', null, editing ? t('editCardTitle') : t('newCardTitle')), h('button', { type: 'button', className: 'ah-icon-btn', 'aria-label': t('close'), onClick: onCancel }, h(Icon, { name: 'close' }))),
        editing ? h('p', { className: 'ah-hint' }, t('identityLocked')) : null,
        h('div', { className: 'ah-form__grid ah-form__grid--3' },
          h('label', { className: 'ah-field' }, h('span', null, t('cardChannel')), h('select', { value: form.channel, disabled: editing || busy, onChange: event => changeChannel(event.target.value) }, CHANNELS.map(item => h('option', { key: item.id, value: item.id }, item.name)))),
          h('label', { className: 'ah-field' }, h('span', null, t('cardArea')), h('select', { value: form.area, disabled: busy, onChange: event => onChange({ area: event.target.value }) }, areas.map(item => h('option', { key: item[0], value: item[0] }, item[1] + ' · ' + item[0])))),
          h('label', { className: 'ah-field' }, h('span', null, t('cardKey')), h('input', { value: form.key, disabled: editing || busy, placeholder: 'e.g. conclusion-first', autoComplete: 'off', spellCheck: false, onChange: event => onChange({ key: event.target.value }) }))),
        !editing ? h('p', { className: 'ah-hint' }, t('keyHint')) : null,
        h('div', { className: 'ah-form__grid ah-form__grid--title' },
          h('label', { className: 'ah-field' }, h('span', null, t('cardTitleLabel')), h('input', { value: form.title, disabled: busy, maxLength: 120, placeholder: '先给结论', onChange: event => onChange({ title: event.target.value }) })),
          h('label', { className: 'ah-field ah-field--short' }, h('span', null, t('cardPriority')), h('input', { type: 'number', min: 0, max: 100, step: 1, value: form.priority, disabled: busy, onChange: event => onChange({ priority: event.target.value }) }))),
        h('label', { className: 'ah-field' }, h('span', null, t('cardRule'), h('small', { className: 'ah-counter' }, `${utf8Bytes(form.rule || '')}/1024 B`)), h('textarea', { rows: 3, value: form.rule, disabled: busy, onChange: event => onChange({ rule: event.target.value }) })),
        h('label', { className: 'ah-field' }, h('span', null, t('cardTags')), h('input', { value: form.tags, disabled: busy, placeholder: '语气, 结构', autoComplete: 'off', onChange: event => onChange({ tags: event.target.value }) })),
        h('div', { className: 'ah-examples' },
          h('div', { className: 'ah-examples__head' }, h('span', null, `${t('cardExamples')} · ${form.examples.length}/3`), form.examples.length < 3 ? h('button', { type: 'button', className: 'ah-link', disabled: busy, onClick: () => onChange({ examples: [...form.examples, { bad: '', good: '' }] }) }, t('addExample')) : null),
          form.examples.map((example, index) => h('div', { key: index, className: 'ah-example' },
            h('label', { className: 'ah-field' }, h('span', null, `${t('badExample')} ${index + 1}`), h('textarea', { rows: 2, value: example.bad, disabled: busy, onChange: event => changeExample(index, { bad: event.target.value }) })),
            h('label', { className: 'ah-field' }, h('span', null, `${t('goodExample')} ${index + 1}`), h('textarea', { rows: 2, value: example.good, disabled: busy, onChange: event => changeExample(index, { good: event.target.value }) })),
            h('button', { type: 'button', className: 'ah-icon-btn ah-example__remove', disabled: busy, 'aria-label': t('removeExample', { index: index + 1 }), onClick: () => onChange({ examples: form.examples.filter((_, at) => at !== index) }) }, h(Icon, { name: 'close', size: 12 })))),
          form.examples.length === 0 ? h('p', { className: 'ah-hint' }, t('exampleLimit')) : null),
        h('label', { className: 'ah-check' }, h('input', { type: 'checkbox', checked: form.enabled === true, disabled: busy, onChange: event => onChange({ enabled: event.target.checked }) }), t('cardEnabledLabel')),
        h('div', { className: 'ah-form__actions' }, h('button', { type: 'button', className: 'ah-btn', disabled: busy, onClick: onCancel }, t('cancel')), h('button', { type: 'submit', className: 'ah-btn ah-btn--primary', disabled: busy }, busy ? t('saving') : t('save'))))
    }

    function AdminWorkspace({ t, initialData, initialTab }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createHubApi()
      const api = apiRef.current
      const remote = useRemote(() => api.persona.list(), [], initialData)
      if (initialData !== undefined && remote.data === null) remote.setData(initialData)
      const data = remote.data
      const [tab, setTab] = React.useState(initialTab || 'facts')
      const [query, setQuery] = React.useState('')
      const [sectionFilter, setSectionFilter] = React.useState('all')
      const [channelFilter, setChannelFilter] = React.useState('all')
      const [statusFilter, setStatusFilter] = React.useState('all')
      const [selected, setSelected] = React.useState([])
      const [factForm, setFactForm] = React.useState(null)
      const [cardForm, setCardForm] = React.useState(null)
      const [confirm, setConfirm] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [busy, setBusy] = React.useState('')
      const changingTab = (next) => { setTab(next); setQuery(''); setSelected([]); setNotice(null) }
      const mutate = async (label, task, successText) => {
        setBusy(label)
        setNotice(null)
        try {
          const result = await task()
          if (result !== null && typeof result === 'object') remote.setData(result)
          setNotice({ tone: 'ok', text: typeof successText === 'function' ? successText(result) : successText })
          return result
        } catch (error) {
          setNotice({ tone: 'error', text: errorText(error) })
          return null
        } finally { setBusy('') }
      }
      const facts = Array.isArray(data?.facts) ? data.facts : []
      const cards = Array.isArray(data?.styles) ? data.styles : []
      const stats = data?.stats || { sections: 0, facts: facts.length, styles: cards.length, activeStyles: cards.filter(card => card.enabled !== false).length }
      const needle = query.trim().toLowerCase()
      const visibleFacts = facts.filter(fact => (sectionFilter === 'all' || fact.section === sectionFilter)
        && (needle === '' || [fact.section, SECTION_NAMES[fact.section] || '', fact.key, fact.value, fact.source || ''].some(value => String(value).toLowerCase().includes(needle))))
      const visibleCards = cards.filter(card => (channelFilter === 'all' || card.channel === channelFilter)
        && (statusFilter === 'all' || (statusFilter === 'enabled' ? card.enabled !== false : card.enabled === false))
        && (needle === '' || [card.channel, card.title, card.key, card.rule, ...(card.tags || [])].some(value => String(value).toLowerCase().includes(needle))))
      const selectedFacts = facts.filter(fact => selected.includes(factKeyOf(fact)))
      const selectedCards = cards.filter(card => selected.includes(cardKeyOf(card)))
      const visibleFactSelected = visibleFacts.length > 0 && visibleFacts.every(fact => selected.includes(factKeyOf(fact)))
      const visibleCardSelected = visibleCards.length > 0 && visibleCards.every(card => selected.includes(cardKeyOf(card)))
      const toggleKey = (key) => setSelected(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key])
      const toggleManyFacts = () => setSelected(visibleFactSelected ? [] : visibleFacts.map(factKeyOf))
      const toggleManyCards = () => setSelected(visibleCardSelected ? [] : visibleCards.map(cardKeyOf))

      const saveFact = async () => {
        const checked = validateFactForm(factForm)
        if (checked.ok !== true) { setNotice({ tone: 'error', text: checked }); return }
        const wasEdit = factForm.mode === 'edit'
        const saved = await mutate('fact', () => api.persona.saveFact(checked.payload), wasEdit ? t('factUpdated') : t('factSaved'))
        if (saved !== null) { setFactForm(null); setSelected([]) }
      }
      const deleteFact = async () => {
        const result = await mutate('fact', () => api.persona.deleteFact(confirm.item), t('factDeleted'))
        if (result !== null) { setSelected([]); if (factForm?.mode === 'edit' && factForm.key === confirm.item.key && factForm.section === confirm.item.section) setFactForm(null) }
      }
      const deleteFactsBatch = async () => {
        setBusy('facts'); setNotice(null)
        try {
          const result = await api.persona.deleteFacts(selectedFacts)
          remote.setData(result)
          const outcome = result.result || {}
          const failed = Number(outcome.failed) || 0
          setNotice({ tone: failed > 0 ? 'warn' : 'ok', text: t('batchFactsDone', { deleted: outcome.deleted ?? 0, failed }) + (outcome.error ? ' ' + outcome.error : '') })
          setSelected([])
        } catch (error) { setNotice({ tone: 'error', text: t('saveFailed', { error: errorText(error) }) }) } finally { setBusy('') }
      }
      const saveCard = async () => {
        const checked = validateCardForm(cardForm)
        if (checked.ok !== true) { setNotice({ tone: 'error', text: checked }); return }
        const wasEdit = cardForm.mode === 'edit'
        const saved = await mutate('card', () => api.persona.saveCard(checked.payload), wasEdit ? t('cardUpdated') : t('cardSaved'))
        if (saved !== null) { setCardForm(null); setSelected([]) }
      }
      const setCardState = async (card, enabled) => {
        await mutate('card', () => api.persona.setCardEnabled(card.channel, card.key, enabled), t('cardStateUpdated'))
      }
      const removeCard = async (card) => {
        await mutate('card', () => api.persona.removeCard(card.channel, card.key), t('cardRemoved'))
      }
      const batchCards = async (action) => {
        const actionLabel = action === 'enable' ? t('enable') : action === 'disable' ? t('disable') : t('remove')
        setBusy('cards'); setNotice(null)
        try {
          const result = await api.persona.batchCards(action, selectedCards)
          remote.setData(result)
          const outcome = result.result || {}
          const failed = Number(outcome.failed) || 0
          setNotice({ tone: failed > 0 ? 'warn' : 'ok', text: t('batchCardsDone', { updated: outcome.updated ?? 0, failed }) + (outcome.error ? ' ' + outcome.error : '') })
          setSelected([])
        } catch (error) { setNotice({ tone: 'error', text: t('saveFailed', { error: errorText(error) }) }) } finally { setBusy('') }
      }
      const ask = (title, body, confirmLabel, run) => setConfirm({ title, body, confirmLabel, run })
      const runConfirm = () => { const action = confirm?.run; setConfirm(null); if (typeof action === 'function') action() }

      if (data === null || data === undefined) {
        return h('div', { className: 'ah-workspace' }, h(LoadingOrError, { remote, t, onRetry: remote.reload, label: '画像与规则卡' }))
      }
      const sectionCount = (id) => facts.filter(fact => fact.section === id).length
      const factsPanel = h('section', { className: 'ah-panel', role: 'tabpanel', 'aria-label': t('factsTab') },
            h('div', { className: 'ah-toolbar' },
              h('label', { className: 'ah-search' }, h('span', { className: 'ah-sr' }, t('searchFacts')), h('input', { type: 'search', value: query, placeholder: t('searchFacts'), disabled: busy !== '', onChange: event => { setQuery(event.target.value); setSelected([]) } })),
              h('label', { className: 'ah-select' }, h('span', { className: 'ah-sr' }, t('allSections')), h('select', { value: sectionFilter, disabled: busy !== '', onChange: event => { setSectionFilter(event.target.value); setSelected([]) } }, h('option', { value: 'all' }, t('allSections')), SECTIONS.map(item => h('option', { key: item.id, value: item.id }, item.name + ` (${sectionCount(item.id)})`)))),
              h('button', { type: 'button', className: 'ah-btn ah-btn--primary', disabled: busy !== '', onClick: () => { setNotice(null); setFactForm(blankFact()) } }, h(Icon, { name: 'plus', size: 13 }), t('addFact'))),
            selected.length > 0 ? h('div', { className: 'ah-batch' },
              h('span', null, t('selectedCount', { count: selected.length })),
              h('button', { type: 'button', className: 'ah-btn ah-btn--danger', disabled: busy !== '', onClick: () => ask(t('batchFactsTitle', { count: selectedFacts.length }), t('batchFactsBody'), t('confirmDelete'), deleteFactsBatch) }, t('delete')),
              h('button', { type: 'button', className: 'ah-btn', disabled: busy !== '', onClick: () => setSelected([]) }, t('clearSelection'))) : null,
            factForm ? h(FactForm, { t, form: factForm, busy: busy !== '', onChange: patch => setFactForm(current => ({ ...current, ...patch })), onSubmit: saveFact, onCancel: () => setFactForm(null) }) : null,
            facts.length === 0
              ? h('div', { className: 'ah-empty ah-empty--table' }, h('strong', null, t('factsEmpty')), h('p', null, t('factsEmptyHint')))
              : visibleFacts.length === 0
                ? h('div', { className: 'ah-empty ah-empty--table' }, h('strong', null, t('factsNoMatch')))
                : h('div', { className: 'ah-table-wrap' }, h('table', { className: 'ah-table' },
                  h('thead', null, h('tr', null,
                    h('th', { className: 'ah-col-check' }, h('input', { type: 'checkbox', checked: visibleFactSelected, 'aria-label': t('selectAllFacts'), onChange: toggleManyFacts })),
                    h('th', null, t('colSection')), h('th', null, t('colKey')), h('th', null, t('colValue')), h('th', null, t('colConfidence')), h('th', null, t('colSource')), h('th', null, t('colActions')))),
                  h('tbody', null, visibleFacts.map((fact, index) => {
                    const key = factKeyOf(fact)
                    return h('tr', { key, className: selected.includes(key) ? 'is-selected' : '' },
                      h('td', { className: 'ah-col-check' }, h('input', { type: 'checkbox', checked: selected.includes(key), 'aria-label': `选择画像 ${fact.section}/${fact.key}`, disabled: busy !== '', onChange: () => toggleKey(key) })),
                      h('td', null, h('span', { className: 'ah-tag' }, SECTION_NAMES[fact.section] || fact.section), h('code', { className: 'ah-subtle-code' }, fact.section)),
                      h('td', null, h('code', { className: 'ah-key' }, fact.key)),
                      h('td', { className: 'ah-cell-value' }, fact.value),
                      h('td', null, h('span', { className: 'ah-mono' }, typeof fact.confidence === 'number' ? fact.confidence.toFixed(2) : '—')),
                      h('td', null, fact.source || '—'),
                      h('td', null, h('div', { className: 'ah-row-actions' },
                        h('button', { type: 'button', className: 'ah-btn ah-btn--small', disabled: busy !== '', onClick: () => { setNotice(null); setFactForm({ mode: 'edit', section: fact.section, key: fact.key, value: fact.value, confidence: typeof fact.confidence === 'number' ? String(fact.confidence) : '' }) } }, t('edit')),
                        h('button', { type: 'button', className: 'ah-btn ah-btn--small ah-btn--danger-ghost', disabled: busy !== '', onClick: () => ask(t('deleteFactTitle'), t('deleteFactBody', { section: SECTION_NAMES[fact.section] || fact.section, key: fact.key }), t('confirmDelete'), () => deleteFact(fact)) }, t('delete')))))
                  }))))
      )
      const cardsPanel = h('section', { className: 'ah-panel', role: 'tabpanel', 'aria-label': t('cardsTab') },
            h('div', { className: 'ah-toolbar' },
              h('label', { className: 'ah-search' }, h('span', { className: 'ah-sr' }, t('searchCards')), h('input', { type: 'search', value: query, placeholder: t('searchCards'), disabled: busy !== '', onChange: event => { setQuery(event.target.value); setSelected([]) } })),
              h('label', { className: 'ah-select' }, h('span', { className: 'ah-sr' }, t('allChannels')), h('select', { value: channelFilter, disabled: busy !== '', onChange: event => { setChannelFilter(event.target.value); setSelected([]) } }, h('option', { value: 'all' }, t('allChannels')), CHANNELS.map(item => h('option', { key: item.id, value: item.id }, item.name)))),
              h('label', { className: 'ah-select' }, h('span', { className: 'ah-sr' }, t('allStatus')), h('select', { value: statusFilter, disabled: busy !== '', onChange: event => { setStatusFilter(event.target.value); setSelected([]) } }, h('option', { value: 'all' }, t('allStatus')), h('option', { value: 'enabled' }, t('onlyEnabled')), h('option', { value: 'disabled' }, t('onlyDisabled')))),
              h('button', { type: 'button', className: 'ah-btn ah-btn--primary', disabled: busy !== '', onClick: () => { setNotice(null); setCardForm(blankCard()) } }, h(Icon, { name: 'plus', size: 13 }), t('addCard'))),
            selected.length > 0 ? h('div', { className: 'ah-batch' },
              h('span', null, t('selectedCount', { count: selectedCards.length })),
              h('button', { type: 'button', className: 'ah-btn', disabled: busy !== '', onClick: () => batchCards('enable') }, t('batchEnable')),
              h('button', { type: 'button', className: 'ah-btn', disabled: busy !== '', onClick: () => batchCards('disable') }, t('batchDisable')),
              h('button', { type: 'button', className: 'ah-btn ah-btn--danger', disabled: busy !== '', onClick: () => ask(t('batchCardsTitle', { action: t('remove'), count: selectedCards.length }), t('batchCardsBody'), t('confirmRemove'), () => batchCards('remove')) }, t('batchRemove')),
              h('button', { type: 'button', className: 'ah-btn', disabled: busy !== '', onClick: () => setSelected([]) }, t('clearSelection'))) : null,
            cardForm ? h(CardForm, { t, form: cardForm, busy: busy !== '', onChange: patch => setCardForm(current => ({ ...current, ...patch })), onSubmit: saveCard, onCancel: () => setCardForm(null) }) : null,
            cards.length === 0
              ? h('div', { className: 'ah-empty ah-empty--table' }, h('strong', null, t('cardsEmpty')), h('p', null, t('cardsEmptyHint')))
              : visibleCards.length === 0
                ? h('div', { className: 'ah-empty ah-empty--table' }, h('strong', null, t('cardsNoMatch')))
                : h('div', { className: 'ah-table-wrap' }, h('table', { className: 'ah-table ah-table--cards' },
                  h('thead', null, h('tr', null,
                    h('th', { className: 'ah-col-check' }, h('input', { type: 'checkbox', checked: visibleCardSelected, 'aria-label': t('selectAllCards'), onChange: toggleManyCards })),
                    h('th', null, t('colState')), h('th', null, t('colChannel')), h('th', null, t('colArea')), h('th', null, t('colKey')), h('th', null, t('colTitle')), h('th', null, t('colRule')), h('th', null, t('colPriority')), h('th', null, t('colTags')), h('th', null, t('colActions')))),
                  h('tbody', null, visibleCards.map(card => {
                    const key = cardKeyOf(card)
                    const active = card.enabled !== false
                    return h('tr', { key, className: selected.includes(key) ? 'is-selected' : '' },
                      h('td', { className: 'ah-col-check' }, h('input', { type: 'checkbox', checked: selected.includes(key), 'aria-label': `选择规则卡 ${card.channel}/${card.key}`, disabled: busy !== '', onChange: () => toggleKey(key) })),
                      h('td', null, h('button', { type: 'button', className: 'ah-switch ah-switch--small', role: 'switch', 'aria-checked': active, 'aria-label': `${active ? t('disable') : t('enable')} ${card.title}`, disabled: busy !== '', onClick: () => setCardState(card, !active) }, h('span', { className: 'ah-switch__thumb', 'aria-hidden': true }))),
                      h('td', null, h('span', { className: 'ah-tag' }, card.channel === 'chat' ? '对话' : '工程')),
                      h('td', null, AREA_NAMES[card.area] || card.area),
                      h('td', null, h('code', { className: 'ah-key' }, card.key)),
                      h('td', null, card.title || card.key),
                      h('td', { className: 'ah-cell-rule' }, card.rule),
                      h('td', null, h('span', { className: 'ah-mono' }, String(card.priority ?? 50))),
                      h('td', null, (card.tags || []).length > 0 ? h('div', { className: 'ah-tags' }, card.tags.map(tag => h('span', { key: tag, className: 'ah-tag ah-tag--soft' }, tag))) : '—'),
                      h('td', null, h('div', { className: 'ah-row-actions' },
                        h('button', { type: 'button', className: 'ah-btn ah-btn--small', disabled: busy !== '', onClick: () => { setNotice(null); setCardForm({ mode: 'edit', channel: card.channel, area: card.area, key: card.key, title: card.title || '', rule: card.rule || '', priority: String(card.priority ?? 50), tags: (card.tags || []).join(', '), enabled: active, examples: (card.examples || []).map(example => ({ bad: example.bad || '', good: example.good || '' })) }) } }, t('edit')),
                        h('button', { type: 'button', className: 'ah-btn ah-btn--small ah-btn--danger-ghost', disabled: busy !== '', onClick: () => ask(t('removeCardTitle'), t('removeCardBody', { channel: CHANNEL_NAMES[card.channel] || card.channel, key: card.key }), t('confirmRemove'), () => removeCard(card)) }, t('remove')))))
                  }))))
      )
      return h('div', { className: 'ah-workspace', 'aria-busy': remote.refreshing === true || busy !== '' },
        h(PageHead, { eyebrow: t('adminEyebrow'), title: t('adminTitle'), desc: t('adminDesc') },
          h('button', { type: 'button', className: 'ah-btn', disabled: remote.refreshing || busy !== '', onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refresh'))),
        remote.error ? h('div', { className: 'ah-banner ah-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        notice ? h(Notice, { notice, onClose: () => setNotice(null) }) : null,
        h('div', { className: 'ah-stats ah-stats--4' },
          h(StatTile, { label: t('statSections'), value: String(stats.sections ?? 0), detail: '身份 · 性格 · 沟通 · 习惯 · 边界 · 品味' }),
          h(StatTile, { label: t('statFacts'), value: String(stats.facts ?? 0), detail: '注入后续会话的本机事实', tone: 'info' }),
          h(StatTile, { label: t('statCards'), value: String(stats.styles ?? 0), detail: `${stats.activeStyles ?? 0} 张已启用`, tone: 'info' }),
          h(StatTile, { label: t('statActive'), value: String(stats.activeStyles ?? 0), detail: '优先级高的规则先进入提示词', tone: stats.activeStyles > 0 ? 'ok' : 'muted' })),
        h('div', { className: 'ah-subnav', role: 'tablist', 'aria-label': '管理对象' },
          h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'facts', className: tab === 'facts' ? 'is-active' : '', onClick: () => changingTab('facts') }, t('factsTab'), h('span', { className: 'ah-count' }, stats.facts ?? 0)),
          h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'cards', className: tab === 'cards' ? 'is-active' : '', onClick: () => changingTab('cards') }, t('cardsTab'), h('span', { className: 'ah-count' }, stats.styles ?? 0))),

        tab === 'facts' ? factsPanel : cardsPanel,
        h(ConfirmDialog, { confirm, busy: busy !== '', onCancel: () => { if (busy === '') setConfirm(null) }, onConfirm: runConfirm }))
    }

    // ------------------------------------------------------ Insights workspace

    function TrendChart({ t, series }) {
      const width = 720, height = 200, left = 38, right = 14, top = 14, bottom = 30
      const plotW = width - left - right, plotH = height - top - bottom
      const max = Math.max(1, ...series.map(day => day.voiceCalls + day.optimizeCalls))
      const slot = plotW / Math.max(1, series.length)
      const barW = Math.max(2, Math.min(30, slot * 0.56))
      const labelEvery = series.length <= 7 ? 1 : Math.ceil(series.length / 7)
      const ticks = [1, 0.5, 0]
      return h('svg', { className: 'ah-chart', viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': t('trendTitle') },
        ticks.map(ratio => {
          const y = top + plotH * (1 - ratio)
          return h('g', { key: ratio },
            h('line', { x1: left, x2: width - right, y1: y, y2: y, className: 'ah-chart__grid' }),
            h('text', { x: left - 8, y: y + 4, textAnchor: 'end', className: 'ah-chart__tick' }, String(Math.round(max * ratio))))
        }),
        series.map((day, index) => {
          const x = left + index * slot + (slot - barW) / 2
          const optimizeH = day.optimizeCalls / max * plotH
          const voiceH = day.voiceCalls / max * plotH
          const optimizeY = top + plotH - optimizeH
          const voiceY = optimizeY - voiceH
          return h('g', { key: day.date },
            h('title', null, `${day.date} · 语音 ${day.voiceCalls} · 优化 ${day.optimizeCalls}`),
            optimizeH > 0 ? h('rect', { x, y: optimizeY, width: barW, height: optimizeH, rx: Math.min(3, optimizeH / 2), className: 'ah-chart__bar ah-chart__bar--optimize' }) : null,
            voiceH > 0 ? h('rect', { x, y: voiceY, width: barW, height: voiceH, rx: Math.min(3, voiceH / 2), className: 'ah-chart__bar ah-chart__bar--voice' }) : null,
            (index % labelEvery === 0 || index === series.length - 1)
              ? h('text', { x: x + barW / 2, y: height - 9, textAnchor: 'middle', className: 'ah-chart__tick' }, day.date.slice(5))
              : null)
        }))
    }

    function InsightsWorkspace({ t, initialData, initialDays }) {
      const apiRef = React.useRef(null)
      if (apiRef.current === null) apiRef.current = createHubApi()
      const api = apiRef.current
      const [days, setDays] = React.useState(initialDays || 7)
      const remote = useRemote(() => api.metrics(days), [days], initialData)
      if (initialData !== undefined && remote.data === null) remote.setData(initialData)
      const data = remote.data
      const range = [{ days: 7, key: 'days7' }, { days: 14, key: 'days14' }, { days: 30, key: 'days30' }]
      const controls = h('div', { className: 'ah-range', role: 'group', 'aria-label': '统计范围' }, range.map(item => h('button', {
        key: item.days, type: 'button', 'aria-pressed': days === item.days, className: days === item.days ? 'is-active' : '',
        disabled: remote.refreshing, onClick: () => setDays(item.days),
      }, t(item.key))))
      if (data === null || data === undefined) {
        return h('div', { className: 'ah-workspace' }, h(PageHead, { eyebrow: t('insightsEyebrow'), title: t('insightsTitle'), desc: t('insightsDesc') }, controls),
          h(LoadingOrError, { remote, t, onRetry: remote.reload, label: '用量与质量' }))
      }
      const totals = data.totals || { voiceCalls: 0, voiceErrors: 0, optimizeCalls: 0, optimizeErrors: 0, styleInspected: 0, styleHits: 0, styleWords: 0, commentHits: 0, polishUsed: 0 }
      const series = Array.isArray(data.series) ? data.series : []
      const latency = data.latency || {}
      const calls = totals.voiceCalls + totals.optimizeCalls
      const okCount = (totals.voiceCalls - totals.voiceErrors) + (totals.optimizeCalls - totals.optimizeErrors)
      const failed = totals.voiceErrors + totals.optimizeErrors
      const voiceOk = totals.voiceCalls - totals.voiceErrors
      const optimizeOk = totals.optimizeCalls - totals.optimizeErrors
      const successRate = calls > 0 ? okCount / calls : null
      const inspected = totals.styleInspected || 0
      const hitRate = inspected > 0 ? (totals.styleHits || 0) / inspected : null
      const topWords = Array.isArray(data.topBannedWords) ? data.topBannedWords : []
      const maxWord = Math.max(1, ...topWords.map(item => item.count))
      const healthOk = data.health?.ok !== false
      return h('div', { className: 'ah-workspace ah-workspace--analytics', 'aria-busy': remote.refreshing === true || remote.status === 'refreshing' },
        h(PageHead, { eyebrow: t('insightsEyebrow'), title: t('insightsTitle'), desc: t('insightsDesc') },
          controls,
          h('button', { type: 'button', className: 'ah-btn', disabled: remote.refreshing, onClick: remote.reload }, h(Icon, { name: 'refresh', size: 13 }), remote.refreshing ? t('refreshing') : t('refreshData'))),
        remote.error ? h('div', { className: 'ah-banner ah-banner--warn', role: 'alert' }, t('readFailed', { error: remote.error })) : null,
        !healthOk ? h('div', { className: 'ah-banner ah-banner--warn', role: 'status' }, '统计暂未落盘，以下为本次运行的内存计数，重启后可能丢失。') : null,
        h('div', { className: 'ah-stats ah-stats--5' },
          h(StatTile, { label: t('totalCalls'), value: String(calls), detail: t('callsBreakdown', { voice: totals.voiceCalls, optimize: totals.optimizeCalls }), tone: 'info' }),
          h(StatTile, { label: t('successRate'), value: formatPercent(successRate), detail: t('successBreakdown', { ok: okCount, failed }), tone: calls === 0 ? 'muted' : failed > 0 ? 'warn' : 'ok' }),
          h(StatTile, { label: t('voiceAvg'), value: voiceOk > 0 ? formatDuration(latency.voiceAvgMs) : '—', detail: voiceOk > 0 ? t('latencyBreakdown', { asr: formatDuration(latency.asrAvgMs) }) : t('noSamples'), tone: 'neutral' }),
          h(StatTile, { label: t('optimizeAvg'), value: optimizeOk > 0 ? formatDuration(latency.optimizeAvgMs) : '—', detail: optimizeOk > 0 ? `成功 ${optimizeOk} 次` : t('noSamples'), tone: 'neutral' }),
          h(StatTile, { label: t('styleInspected'), value: String(inspected), detail: t('inspectedBreakdown', { hits: totals.styleHits || 0, rate: formatPercent(hitRate) }), tone: inspected === 0 ? 'muted' : 'neutral' })),
        h('div', { className: 'ah-analytics-grid' },
          h('section', { className: 'ah-panel ah-panel--chart', 'aria-labelledby': 'ah-trend-title' },
            h('div', { className: 'ah-panel__head' }, h('div', null, h('h3', { id: 'ah-trend-title' }, t('trendTitle')), h('p', { className: 'ah-panel__sub' }, t('trendSubtitle'))),
              h('div', { className: 'ah-legend' }, h('span', null, h('i', { className: 'ah-legend__dot ah-legend__dot--optimize' }), t('legendOptimize')), h('span', null, h('i', { className: 'ah-legend__dot ah-legend__dot--voice' }), t('legendVoice')))),
            calls === 0
              ? h('div', { className: 'ah-empty ah-empty--chart' }, h(Icon, { name: 'pulse', size: 22 }), h('strong', null, t('noUsage')), h('p', null, t('noUsageHint')))
              : h('div', { className: 'ah-chart-wrap' }, h(TrendChart, { t, series })),
            h('p', { className: 'ah-panel__foot' }, t('generatedAt', { time: formatTime(data.generatedAt) }) + ` · ${data.rangeDays || days} 天`)),
          h('div', { className: 'ah-stack' },
            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-latency-title' },
              h('div', { className: 'ah-panel__head' }, h('div', null, h('h3', { id: 'ah-latency-title' }, t('latencyTitle')), h('p', { className: 'ah-panel__sub' }, t('latencySubtitle')))),
              h('dl', { className: 'ah-latency' },
                h('div', null, h('dt', null, t('latencyAsr')), h('dd', null, voiceOk > 0 ? formatDuration(latency.asrAvgMs) : '—')),
                h('div', null, h('dt', null, t('latencyVoice')), h('dd', null, voiceOk > 0 ? formatDuration(latency.voiceAvgMs) : '—')),
                h('div', null, h('dt', null, t('latencyOptimize')), h('dd', null, optimizeOk > 0 ? formatDuration(latency.optimizeAvgMs) : '—')))),
            h('section', { className: 'ah-panel', 'aria-labelledby': 'ah-quality-title' },
              h('div', { className: 'ah-panel__head' }, h('div', null, h('h3', { id: 'ah-quality-title' }, t('qualityTitle')), h('p', { className: 'ah-panel__sub' }, t('qualitySubtitle')))),
              h('div', { className: 'ah-quality-grid' },
                h('div', null, h('span', { className: 'ah-quality__label' }, t('qualityChecked')), h('strong', null, inspected), h('small', null, t('messagesUnit'))),
                h('div', null, h('span', { className: 'ah-quality__label' }, t('qualityHits')), h('strong', null, totals.styleHits || 0), h('small', null, t('messagesUnit'))),
                h('div', null, h('span', { className: 'ah-quality__label' }, t('qualityWords')), h('strong', null, totals.styleWords || 0), h('small', null, '次')),
                h('div', null, h('span', { className: 'ah-quality__label' }, t('qualityComments')), h('strong', null, totals.commentHits || 0), h('small', null, '次'))),
              h('div', { className: 'ah-words' }, h('h4', null, t('topWords')),
                topWords.length === 0 ? h('p', { className: 'ah-muted' }, t('noWords')) : topWords.map(item => h('div', { key: item.word, className: 'ah-word' },
                  h('span', { className: 'ah-word__name' }, item.word),
                  h('span', { className: 'ah-word__track' }, h('i', { style: { width: Math.max(4, item.count / maxWord * 100) + '%' } })),
                  h('span', { className: 'ah-word__count' }, String(item.count)))))))),
        h('section', { className: 'ah-panel ah-daily' },
          h('details', null, h('summary', null, t('dailyTitle'), h('span', { className: 'ah-count' }, series.length)),
            h('div', { className: 'ah-table-wrap' }, h('table', { className: 'ah-table ah-table--compact' },
              h('thead', null, h('tr', null, [t('colDate'), t('colVoice'), t('colVoiceErrors'), t('colOptimize'), t('colOptimizeErrors'), t('colPolish'), t('colPolishSkipped'), t('colInspected'), t('colHits'), t('colMode'), t('colFeatures'), t('colDownloads')].map(label => h('th', { key: label }, label)))),
              h('tbody', null, [...series].reverse().map(day => h('tr', { key: day.date },
                h('td', null, h('code', { className: 'ah-key' }, day.date)), h('td', null, String(day.voiceCalls)), h('td', null, String(day.voiceErrors)), h('td', null, String(day.optimizeCalls)), h('td', null, String(day.optimizeErrors)), h('td', null, String(day.polishUsed)), h('td', null, String(day.polishSkipped)), h('td', null, String(day.styleInspected)), h('td', null, String(day.styleHits)), h('td', null, String(day.modeSwitches)), h('td', null, String(day.featureToggles)), h('td', null, String(day.modelDownloads))))))))),
        h('p', { className: 'ah-footnote' }, t('privacyNote')))
    }

    // -------------------------------------------------------------- hub shell

    function PanelIcon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2v-7Z', stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round' }))
    }

    function HubPage(props) {
      const t = makeT(typeof props?.t === 'function' ? props.t : key => key)
      const tabs = Array.isArray(props?.pageTabs) ? props.pageTabs : []
      const [active, setActive] = React.useState('overview')
      const nav = React.useRef(null)
      const entries = [
        { id: 'overview', label: t('overviewTab') }, { id: 'admin', label: t('adminTab') }, { id: 'insights', label: t('insightsTab') },
        ...tabs.map((tab, index) => ({ id: 'extra-' + index, label: String(tab.label()) })),
      ]
      const navigate = (id) => {
        if (id === 'style') {
          const index = tabs.findIndex(tab => tab.id === 'assist-style')
          if (index >= 0) { setActive('extra-' + index); return }
        }
        if (entries.some(entry => entry.id === id)) setActive(id)
      }
      const onTabKeyDown = (event) => {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
        if (!keys.includes(event.key)) return
        event.preventDefault()
        const index = Math.max(0, entries.findIndex(entry => entry.id === active))
        const count = entries.length
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + count) % count
        setActive(entries[next].id)
        const buttons = nav.current !== null ? nav.current.querySelectorAll('[role="tab"]') : []
        const target = buttons[next]
        if (target !== undefined && typeof target.focus === 'function') target.focus()
      }
      let body
      if (active === 'overview') body = h(SreWorkspace, { t, onNavigate: navigate })
      else if (active === 'admin') body = h(AdminWorkspace, { t })
      else if (active === 'insights') body = h(InsightsWorkspace, { t })
      else {
        const index = Number(active.slice('extra-'.length))
        const current = tabs[index]
        if (current === undefined) body = h(SreWorkspace, { t, onNavigate: navigate })
        else {
          let pageProps = {}
          try { pageProps = current.getProps() } catch { pageProps = { t } }
          body = h(current.component, pageProps)
        }
      }
      return h('div', { className: 'ah-root', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
        h('header', { className: 'ah-header' },
          h('div', { className: 'ah-brand' },
            h('div', { className: 'ah-brand__mark', 'aria-hidden': true }, h('span', null), h('span', null), h('span', null)),
            h('div', { className: 'ah-brand__text' }, h('h1', null, t('panelName'), h('span', { className: 'ah-version' }, t('versionLabel'))), h('p', null, t('subtitle')))),
          h('nav', { ref: nav, role: 'tablist', 'aria-label': t('panelName'), className: 'ah-nav', onKeyDown: onTabKeyDown },
            entries.map((entry, index) => h('button', {
              key: entry.id, id: 'ah-tab-' + entry.id, type: 'button', role: 'tab', 'aria-selected': active === entry.id, 'aria-controls': 'ah-tabpanel',
              tabIndex: active === entry.id ? 0 : -1, className: active === entry.id ? 'ah-tab is-active' : 'ah-tab', onClick: () => setActive(entry.id),
            }, entry.label)))),
        h('main', { id: 'ah-tabpanel', role: 'tabpanel', 'aria-labelledby': 'ah-tab-' + active, className: 'ah-content' }, body))
    }

    const CSS = `
.ah-root,.ah-overlay{
  --ah-border:var(--dsw-alias-border-l2,rgba(127,127,127,.28));
  --ah-line:var(--dsw-alias-border-l1,rgba(127,127,127,.16));
  --ah-surface:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.055));
  --ah-raised:var(--dsw-alias-bg-layer-2,#fff);
  --ah-muted:var(--dsw-alias-label-secondary,#6b7280);
  --ah-text:var(--dsw-alias-label-primary,#1f2937);
  /* 原始色只作填充，文字向主文字色靠拢保对比。 */
  --ah-info:var(--dsw-alias-button-info-fill,#2563eb);
  --ah-ok:var(--dsw-alias-state-success-primary,#12805c);
  --ah-warn:var(--dsw-alias-state-warn-primary,#a15c07);
  --ah-danger:var(--dsw-alias-state-error-primary,#c43b3b);
  --ah-accent:color-mix(in srgb,var(--ah-info) 78%,var(--ah-text));
  --ah-ok-ink:color-mix(in srgb,var(--ah-ok) 60%,var(--ah-text));
  --ah-warn-ink:color-mix(in srgb,var(--ah-warn) 55%,var(--ah-text));
  --ah-danger-ink:color-mix(in srgb,var(--ah-danger) 60%,var(--ah-text));
  --ah-action-fill:var(--dsw-alias-button-primary-fill,#111827);
  --ah-action-hover:var(--dsw-alias-button-primary-hover,#1f2937);
  --ah-action-ink:var(--dsw-alias-label-primary-foreground,#fff);
  --ah-danger-fill:color-mix(in srgb,var(--ah-danger) 80%,var(--ah-text));
  --ah-danger-fill-hover:color-mix(in srgb,var(--ah-danger) 75%,var(--ah-text));
  --ah-control-off:var(--dsw-alias-label-tertiary,#8a8f98);
  --ah-series-optimize:#1f8f83;
  --ah-series-voice:var(--ah-info);
  --ah-soft:rgba(127,127,127,.1);
  --ah-mono:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;
}
.ah-root{color:var(--ah-text);font-size:13px;line-height:20px}
.ah-root *,.ah-overlay *{box-sizing:border-box}
.ah-header{flex:none;display:flex;flex-direction:column;gap:14px;padding:20px 28px 0;border-bottom:0.5px solid var(--ah-line)}
.ah-brand{display:flex;align-items:center;gap:12px}
.ah-brand__mark{width:36px;height:36px;border-radius:10px;background:var(--ah-action-fill);display:flex;align-items:flex-end;justify-content:center;gap:3px;padding-bottom:9px;flex:none;box-shadow:0 4px 12px color-mix(in srgb,var(--ah-info) 24%,transparent)}
.ah-brand__mark span{display:block;width:4px;border-radius:2px;background:var(--ah-action-ink)}
.ah-brand__mark span:nth-child(1){height:8px;opacity:.72}.ah-brand__mark span:nth-child(2){height:15px}.ah-brand__mark span:nth-child(3){height:11px;opacity:.86}
.ah-brand__text{min-width:0}
.ah-brand h1{margin:0;font-size:19px;line-height:26px;font-weight:650;display:flex;align-items:center;gap:8px;color:var(--ah-text)}
.ah-version{font:500 10.5px/16px var(--ah-mono);padding:0 6px;border-radius:5px;border:0.5px solid var(--ah-border);color:var(--ah-muted)}
.ah-brand p{margin:1px 0 0;color:var(--ah-muted);font-size:12px;line-height:18px}
.ah-nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
.ah-nav::-webkit-scrollbar{display:none}
.ah-tab{position:relative;border:0;background:transparent;color:var(--ah-muted);font:inherit;font-size:13px;padding:8px 12px 11px;border-radius:8px 8px 0 0;cursor:pointer;white-space:nowrap}
.ah-tab:hover{color:var(--ah-text);background:var(--ah-soft)}
.ah-tab.is-active{color:var(--ah-accent);font-weight:600}
.ah-tab.is-active::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:var(--ah-accent)}
.ah-tab:focus-visible,.ah-btn:focus-visible,.ah-icon-btn:focus-visible,.ah-link:focus-visible,.ah-switch:focus-visible,.ah-subnav button:focus-visible,.ah-range button:focus-visible{outline:2px solid var(--ah-accent);outline-offset:2px}
.ah-content{flex:1;min-height:0;overflow:auto;padding:20px 28px 36px}
.ah-workspace{max-width:1240px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.ah-page-head{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap}
.ah-page-head__text{flex:1;min-width:220px}
.ah-eyebrow{margin:0 0 4px;font:600 10px/14px var(--ah-mono);letter-spacing:.12em;color:var(--ah-accent)}
.ah-page-head h2{margin:0;font-size:20px;line-height:28px;font-weight:650;letter-spacing:-.01em}
.ah-page-desc{margin:4px 0 0;color:var(--ah-muted);font-size:12.5px;max-width:720px}
.ah-page-head__actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ah-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:0 12px;border-radius:8px;border:0.5px solid var(--ah-border);background:transparent;color:var(--ah-text);font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
.ah-btn:hover:not(:disabled){background:var(--ah-soft)}
.ah-btn:disabled{opacity:.58;cursor:default}
.ah-btn--primary{background:var(--ah-action-fill);border-color:var(--ah-action-fill);color:var(--ah-action-ink)}
.ah-btn--primary:hover:not(:disabled){background:var(--ah-action-hover);border-color:var(--ah-action-hover)}
.ah-btn--danger{background:var(--ah-danger-fill);border-color:var(--ah-danger-fill);color:var(--ah-action-ink)}
.ah-btn--danger:hover:not(:disabled){background:var(--ah-danger-fill-hover);border-color:var(--ah-danger-fill-hover)}
.ah-btn--danger-ghost{color:var(--ah-danger-ink)}
.ah-btn--small{min-height:26px;padding:0 9px;font-size:11.5px}
.ah-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:var(--ah-muted);cursor:pointer;flex:none}
.ah-icon-btn:hover:not(:disabled){background:var(--ah-soft);color:var(--ah-text)}
.ah-icon-btn:disabled{opacity:.58;cursor:default}
.ah-link{border:0;background:transparent;color:var(--ah-accent);font:inherit;font-size:12px;cursor:pointer;padding:0}
.ah-link:hover:not(:disabled){text-decoration:underline}.ah-link:disabled{opacity:.58}
.ah-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.ah-muted{color:var(--ah-muted)}.ah-pad{padding:12px 16px;margin:0}.ah-mono{font-family:var(--ah-mono);font-size:11.5px}
.ah-hint{color:var(--ah-muted);font-size:11.5px;margin:6px 0 0;line-height:17px}
.ah-inline-error{color:var(--ah-danger-ink);font-size:12px;margin:8px 0 0}
.ah-notice{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-radius:9px;border:0.5px solid var(--ah-border);background:var(--ah-surface);font-size:12.5px}
.ah-notice--ok{border-color:color-mix(in srgb,var(--ah-ok) 40%,transparent);color:var(--ah-ok-ink)}
.ah-notice--warn{border-color:color-mix(in srgb,var(--ah-warn) 42%,transparent);color:var(--ah-warn-ink)}
.ah-notice--error{border-color:color-mix(in srgb,var(--ah-danger) 42%,transparent);color:var(--ah-danger-ink)}
.ah-banner{padding:10px 12px;border-radius:9px;font-size:12.5px;border:0.5px solid var(--ah-border);background:var(--ah-surface)}
.ah-banner--warn{color:var(--ah-warn-ink);border-color:color-mix(in srgb,var(--ah-warn) 40%,transparent)}
.ah-hero{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 18px;border-radius:14px;border:0.5px solid var(--ah-border);background:var(--ah-surface);position:relative;overflow:hidden}
.ah-hero::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--ah-ok-ink)}
.ah-hero--degraded::before{background:var(--ah-warn-ink)}.ah-hero--error::before{background:var(--ah-danger-ink)}
.ah-hero__main{display:flex;align-items:center;gap:12px}
.ah-hero__dot{width:10px;height:10px;border-radius:50%;background:var(--ah-ok-ink);box-shadow:0 0 0 4px color-mix(in srgb,var(--ah-ok-ink) 18%,transparent);flex:none}
.ah-hero--degraded .ah-hero__dot{background:var(--ah-warn-ink);box-shadow:0 0 0 4px color-mix(in srgb,var(--ah-warn-ink) 18%,transparent)}
.ah-hero--error .ah-hero__dot{background:var(--ah-danger-ink);box-shadow:0 0 0 4px color-mix(in srgb,var(--ah-danger-ink) 18%,transparent)}
.ah-hero__label{margin:0;font-size:11px;color:var(--ah-muted)}
.ah-hero h3{margin:1px 0 0;font-size:17px;line-height:24px;font-weight:650}
.ah-hero__time{margin:1px 0 0;font:11px/16px var(--ah-mono);color:var(--ah-muted)}
.ah-hero__counts{display:flex;gap:6px;flex-wrap:wrap}
.ah-hero__counts span,.ah-count{display:inline-flex;align-items:center;justify-content:center;min-width:22px;padding:1px 7px;border-radius:999px;background:var(--ah-soft);color:var(--ah-muted);font-size:11px;line-height:18px;font-weight:500}
.ah-stats{display:grid;gap:10px}.ah-stats--4{grid-template-columns:repeat(4,minmax(0,1fr))}.ah-stats--5{grid-template-columns:repeat(5,minmax(0,1fr))}
.ah-stat{border:0.5px solid var(--ah-border);border-radius:12px;padding:13px 14px;background:var(--dsw-alias-bg-base,var(--ah-surface));min-width:0;position:relative}
.ah-stat__label{margin:0;color:var(--ah-muted);font-size:11.5px;line-height:17px}
.ah-stat__value{margin:4px 0 2px;font-size:20px;line-height:27px;font-weight:650;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ah-stat__detail{margin:0;color:var(--ah-muted);font-size:11px;line-height:16px}
.ah-stat--ok .ah-stat__value{color:var(--ah-ok-ink)}.ah-stat--warn .ah-stat__value{color:var(--ah-warn-ink)}.ah-stat--danger .ah-stat__value{color:var(--ah-danger-ink)}.ah-stat--info .ah-stat__value{color:var(--ah-accent)}
.ah-stat--muted .ah-stat__value{color:var(--ah-muted)}
.ah-sre-grid{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:14px;align-items:start}
.ah-analytics-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:14px;align-items:start}
.ah-stack{display:flex;flex-direction:column;gap:14px;min-width:0}
.ah-panel{border:0.5px solid var(--ah-border);border-radius:13px;background:var(--dsw-alias-bg-base,var(--ah-surface));min-width:0;padding:14px 16px}
.ah-panel__head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px}
.ah-panel__head h3{margin:0;font-size:13.5px;line-height:20px;font-weight:620}
.ah-panel__sub{margin:2px 0 0;color:var(--ah-muted);font-size:11.5px;line-height:17px}
.ah-panel__foot{margin:8px 0 0;color:var(--ah-muted);font:11px/16px var(--ah-mono)}
.ah-risks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.ah-risk{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:0.5px solid var(--ah-line)}
.ah-risk:first-child{border-top:0;padding-top:2px}
.ah-risk__badge{flex:none;font-size:10.5px;font-weight:600;line-height:18px;padding:1px 7px;border-radius:5px;background:var(--ah-soft);color:var(--ah-muted)}
.ah-risk--error .ah-risk__badge{color:var(--ah-danger-ink);background:color-mix(in srgb,var(--ah-danger) 12%,transparent)}
.ah-risk--warning .ah-risk__badge{color:var(--ah-warn-ink);background:color-mix(in srgb,var(--ah-warn) 13%,transparent)}
.ah-risk--info .ah-risk__badge{color:var(--ah-accent);background:color-mix(in srgb,var(--ah-info) 11%,transparent)}
.ah-risk__body{min-width:0;flex:1}.ah-risk__body strong{display:block;font-size:12.5px;font-weight:600}
.ah-risk__body p{margin:1px 0 3px;color:var(--ah-muted);font-size:12px}
.ah-risk__body code{font:10.5px/16px var(--ah-mono);color:var(--ah-muted)}
.ah-quick{display:flex;gap:8px;flex-wrap:wrap}
.ah-model-job{margin-top:10px}.ah-model-job p{margin:0 0 6px;color:var(--ah-muted);font-size:12px}
.ah-progress{height:6px;border-radius:999px;background:var(--ah-soft);overflow:hidden}
.ah-progress span{display:block;height:100%;background:var(--ah-info);border-radius:inherit;transition:width .25s ease}
.ah-audit{list-style:none;margin:0;padding:0}
.ah-audit li{display:flex;align-items:center;gap:9px;padding:8px 0;border-top:0.5px solid var(--ah-line)}
.ah-audit li:first-child{border-top:0;padding-top:2px}
.ah-audit__dot{width:6px;height:6px;border-radius:50%;background:var(--ah-ok-ink);flex:none}
.ah-audit li.is-failed .ah-audit__dot{background:var(--ah-danger-ink)}
.ah-audit__text{display:flex;flex-direction:column;min-width:0;flex:1}
.ah-audit__text span{font-size:12px;line-height:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ah-audit__text code{font:10px/15px var(--ah-mono);color:var(--ah-muted)}
.ah-audit time{font:10.5px/16px var(--ah-mono);color:var(--ah-muted);white-space:nowrap}
.ah-group-label{margin:12px 0 2px;font-size:10.5px;font-weight:600;letter-spacing:.06em;color:var(--ah-muted);text-transform:uppercase}
.ah-feature-group:first-of-type .ah-group-label{margin-top:4px}
.ah-row{display:flex;align-items:center;gap:14px;padding:9px 0;border-top:0.5px solid var(--ah-line)}
.ah-row:first-of-type{border-top:0}
.ah-row__text{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.ah-row__name{font-size:12.5px;line-height:18px;font-weight:500;color:var(--ah-text)}
.ah-row__desc{font-size:11.5px;line-height:17px;color:var(--ah-muted)}
.ah-row__note{font-size:11.5px;line-height:17px;color:var(--ah-danger-ink)}.ah-row__note.is-warn{color:var(--ah-warn-ink)}
.ah-switch{position:relative;flex:none;width:38px;height:22px;padding:0;border:0;border-radius:999px;background:var(--ah-control-off);cursor:pointer;transition:background-color .16s ease}
.ah-switch[aria-checked="true"]{background:var(--ah-info)}
.ah-switch:disabled{cursor:default;opacity:.58}
.ah-switch__thumb{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--ah-action-ink);box-shadow:0 1px 2px rgba(0,0,0,.22);transition:transform .16s ease}
.ah-switch[aria-checked="true"] .ah-switch__thumb{transform:translateX(16px)}
.ah-switch--small{width:32px;height:19px}.ah-switch--small .ah-switch__thumb{width:13px;height:13px;top:3px;left:3px}.ah-switch--small[aria-checked="true"] .ah-switch__thumb{transform:translateX(13px)}
.ah-subnav{display:flex;gap:4px;border-bottom:0.5px solid var(--ah-line);margin-bottom:-4px}
.ah-subnav button{display:inline-flex;align-items:center;gap:7px;border:0;background:transparent;color:var(--ah-muted);font:inherit;font-size:13px;padding:8px 12px;border-radius:8px 8px 0 0;cursor:pointer;position:relative}
.ah-subnav button.is-active{color:var(--ah-text);font-weight:600}
.ah-subnav button.is-active::after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:2px;background:var(--ah-accent);border-radius:2px 2px 0 0}
.ah-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.ah-search{flex:1;min-width:180px}.ah-search input,.ah-select select,.ah-field input,.ah-field select,.ah-field textarea{width:100%;box-sizing:border-box;border:0.5px solid var(--ah-border);border-radius:8px;background:var(--dsw-alias-bg-base,transparent);color:var(--ah-text);font:inherit;font-size:12px;line-height:18px;padding:6px 9px;outline:none}
.ah-search input::placeholder,.ah-field input::placeholder,.ah-field textarea::placeholder{color:var(--ah-muted)}
.ah-search input:focus,.ah-select select:focus,.ah-field input:focus,.ah-field select:focus,.ah-field textarea:focus{border-color:var(--ah-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--ah-info) 24%,transparent)}
.ah-field input:disabled,.ah-field select:disabled,.ah-field textarea:disabled,.ah-search input:disabled,.ah-select select:disabled{opacity:.58;cursor:default}
.ah-field textarea{resize:vertical;min-height:54px}
.ah-batch{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;margin-bottom:10px;border-radius:9px;background:color-mix(in srgb,var(--ah-info) 8%,transparent);font-size:12px;color:var(--ah-text)}
.ah-batch>span{margin-right:auto;color:var(--ah-muted)}
.ah-table-wrap{overflow-x:auto;border:0.5px solid var(--ah-line);border-radius:10px}
.ah-table{width:100%;border-collapse:collapse;font-size:12px;text-align:left}
.ah-table th{font-weight:500;color:var(--ah-muted);font-size:11px;white-space:nowrap;padding:8px 10px;background:var(--ah-surface);border-bottom:0.5px solid var(--ah-line)}
.ah-table td{padding:9px 10px;border-top:0.5px solid var(--ah-line);vertical-align:top;line-height:18px}
.ah-table tbody tr:first-child td{border-top:0}
.ah-table tbody tr:hover{background:color-mix(in srgb,var(--ah-text) 3%,transparent)}
.ah-table tbody tr.is-selected{background:color-mix(in srgb,var(--ah-info) 7%,transparent)}
.ah-col-check{width:34px;padding-right:0!important}.ah-col-check input{width:14px;height:14px;accent-color:var(--ah-info);vertical-align:middle}
.ah-table--cards{min-width:980px}.ah-table--compact{font-size:11.5px}
.ah-cell-value,.ah-cell-rule{min-width:180px;max-width:360px;white-space:pre-wrap;overflow-wrap:anywhere}
.ah-key{font:11.5px/17px var(--ah-mono);color:var(--ah-text);overflow-wrap:anywhere}
.ah-subtle-code{display:block;font:10px/15px var(--ah-mono);color:var(--ah-muted);margin-top:2px}
.ah-tag{display:inline-flex;align-items:center;padding:1px 7px;border-radius:5px;font-size:11px;line-height:17px;white-space:nowrap;background:color-mix(in srgb,var(--ah-info) 10%,transparent);color:var(--ah-accent)}
.ah-tag--soft{background:var(--ah-soft);color:var(--ah-muted)}
.ah-tags{display:flex;gap:4px;flex-wrap:wrap;max-width:150px}
.ah-row-actions{display:flex;gap:6px;white-space:nowrap}
.ah-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;padding:28px 16px;color:var(--ah-muted)}
.ah-empty strong{font-size:13px;color:var(--ah-text);font-weight:600}.ah-empty p{margin:0;font-size:12px}
.ah-empty--table{border:0.5px dashed var(--ah-border);border-radius:10px;min-height:140px}
.ah-empty--chart{min-height:190px}
.ah-form{border:0.5px solid var(--ah-border);border-radius:11px;background:var(--ah-surface);padding:14px;margin:0 0 12px;display:flex;flex-direction:column;gap:10px}
.ah-form__head{display:flex;align-items:center;justify-content:space-between}
.ah-form__head h3{margin:0;font-size:13.5px;font-weight:620}
.ah-form__grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}
.ah-form__grid--3{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr)}
.ah-form__grid--title{grid-template-columns:minmax(0,1.8fr) minmax(100px,.4fr)}
.ah-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:11.5px;color:var(--ah-muted)}
.ah-field>span{display:flex;justify-content:space-between;align-items:center;gap:8px}
.ah-field--short{max-width:none}
.ah-counter{font:10.5px var(--ah-mono);color:var(--ah-muted)}
.ah-form__actions{display:flex;justify-content:flex-end;gap:8px;padding-top:2px}
.ah-check{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--ah-text)}.ah-check input{accent-color:var(--ah-info);width:14px;height:14px}
.ah-examples{display:flex;flex-direction:column;gap:8px;padding:10px;border:0.5px dashed var(--ah-border);border-radius:9px}
.ah-examples__head{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:var(--ah-muted)}
.ah-example{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 26px;gap:8px;align-items:end}
.ah-example__remove{margin-bottom:4px}
.ah-dialog{width:min(420px,calc(100vw - 32px));border-radius:14px;border:0.5px solid var(--ah-border);background:var(--ah-raised);color:var(--ah-text);padding:18px;box-shadow:var(--dsw-elevation-prominent,0 18px 50px rgba(0,0,0,.22));font-size:13px}
.ah-dialog h3{margin:0 0 6px;font-size:15px;line-height:22px}.ah-dialog p{margin:0;color:var(--ah-muted);line-height:20px}
.ah-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.ah-overlay{position:fixed;inset:0;z-index:1000;background:var(--dsw-alias-bg-mask-1,rgba(15,23,42,.36));display:flex;align-items:center;justify-content:center;padding:16px;color:var(--ah-text);font-size:13px}
.ah-range{display:inline-flex;padding:2px;gap:2px;border-radius:9px;background:var(--ah-soft)}
.ah-range button{border:0;background:transparent;color:var(--ah-muted);font:inherit;font-size:11.5px;padding:4px 10px;border-radius:7px;cursor:pointer;white-space:nowrap}
.ah-range button.is-active{background:var(--ah-raised);color:var(--ah-text);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.1)}
.ah-range button:disabled{opacity:.6;cursor:default}
.ah-legend{display:flex;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--ah-muted);padding-top:2px}
.ah-legend span{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.ah-legend__dot{width:8px;height:8px;border-radius:2px;display:inline-block}
.ah-legend__dot--optimize{background:var(--ah-series-optimize)}.ah-legend__dot--voice{background:var(--ah-series-voice)}
.ah-chart-wrap{width:100%;overflow:hidden}.ah-chart{display:block;width:100%;height:auto;min-height:170px}
.ah-chart__grid{stroke:var(--ah-line);stroke-width:1}
.ah-chart__tick{fill:var(--ah-muted);font:10px var(--ah-mono)}
.ah-chart__bar--optimize{fill:var(--ah-series-optimize)}.ah-chart__bar--voice{fill:var(--ah-series-voice)}
.ah-latency{margin:0;display:flex;flex-direction:column}
.ah-latency>div{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:9px 0;border-top:0.5px solid var(--ah-line)}
.ah-latency>div:first-child{border-top:0;padding-top:2px}
.ah-latency dt{color:var(--ah-muted);font-size:12px}.ah-latency dd{margin:0;font:600 12.5px var(--ah-mono);color:var(--ah-text)}
.ah-quality-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}
.ah-quality-grid>div{display:flex;flex-direction:column;padding:9px 10px;border-radius:9px;background:var(--ah-surface)}
.ah-quality__label{color:var(--ah-muted);font-size:10.5px;line-height:15px}
.ah-quality-grid strong{font:650 17px/24px var(--ah-mono)}.ah-quality-grid small{font-size:10.5px;color:var(--ah-muted)}
.ah-words h4{margin:0 0 6px;font-size:11.5px;font-weight:600;color:var(--ah-muted)}
.ah-word{display:flex;align-items:center;gap:8px;padding:3px 0;font-size:12px}
.ah-word__name{width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:none}
.ah-word__track{flex:1;height:7px;border-radius:999px;background:var(--ah-soft);overflow:hidden}
.ah-word__track i{display:block;height:100%;border-radius:inherit;background:var(--ah-series-optimize)}
.ah-word__count{width:26px;text-align:right;font:11px var(--ah-mono);color:var(--ah-muted);flex:none}
.ah-daily{padding:0}.ah-daily details{padding:12px 16px}.ah-daily summary{cursor:pointer;font-size:12.5px;font-weight:600;display:flex;align-items:center;gap:8px;list-style:none}
.ah-daily summary::-webkit-details-marker{display:none}.ah-daily summary::before{content:"▸";color:var(--ah-muted);font-size:11px}.ah-daily details[open] summary::before{content:"▾"}.ah-daily details[open] summary{margin-bottom:10px}
.ah-footnote{margin:0;color:var(--ah-muted);font-size:11px;line-height:17px}
@media (max-width:1040px){.ah-stats--5{grid-template-columns:repeat(3,minmax(0,1fr))}.ah-analytics-grid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:860px){.ah-sre-grid{grid-template-columns:minmax(0,1fr)}.ah-stats--4{grid-template-columns:repeat(2,minmax(0,1fr))}.ah-form__grid--3{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.ah-header{padding:14px 14px 0}.ah-content{padding:14px 14px 28px}.ah-brand__mark{width:32px;height:32px}.ah-brand h1{font-size:17px}.ah-stats--4,.ah-stats--5{grid-template-columns:repeat(2,minmax(0,1fr))}.ah-form__grid,.ah-form__grid--3,.ah-form__grid--title,.ah-example{grid-template-columns:minmax(0,1fr)}.ah-example__remove{margin:0}.ah-quality-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ah-hero{padding:13px 14px}.ah-panel{padding:12px}.ah-row-actions{flex-wrap:wrap}.ah-daily details{padding:10px 12px}}
@media (prefers-reduced-motion:reduce){.ah-switch,.ah-switch__thumb,.ah-progress span{transition:none}}
`
    function ensureStyles() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return
      const element = document.createElement('style')
      element.id = STYLE_ID
      element.textContent = CSS
      document.head.appendChild(element)
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      __test: { HubPage, SreWorkspace, AdminWorkspace, InsightsWorkspace, TrendChart, SwitchRow, FactForm, CardForm, ConfirmDialog, Notice, PageHead, makeT, createHubApi, callApi, validateFactForm, validateCardForm, parseTags, formatTime, formatDuration, formatBytes, formatPercent, STRINGS, CSS },
      apply(ctx) {
        ensureStyles()
        const alreadyDone = (error) => /already has/u.test(String(error && error.message))
        const tolerant = (register) => {
          try { return register() } catch (error) { if (alreadyDone(error)) return () => {}; throw error }
        }
        if (typeof ctx.locale?.register === 'function') {
          const register = () => ctx.locale.register(NS, STRINGS)
          if (typeof ctx.effect === 'function') tolerant(() => ctx.effect(register, 'assist-hub:locale'))
          else tolerant(register)
        }
        const t = typeof ctx.locale?.bind === 'function' ? ctx.locale.bind(NS) : (key) => key
        const pageTabs = []
        const seen = new Set()
        for (const pages of Array.isArray(pageSources) ? pageSources : []) {
          if (!Array.isArray(pages)) continue
          for (const page of pages) {
            if (page === null || typeof page !== 'object' || page.component === undefined) continue
            const pageId = String(page.id ?? page.labelKey ?? pageTabs.length)
            if (seen.has(pageId)) continue
            seen.add(pageId)
            let pageT = t
            try { if (typeof ctx.locale?.bind === 'function' && typeof page.locale === 'string') pageT = ctx.locale.bind(page.locale) } catch { pageT = t }
            pageTabs.push({
              id: pageId,
              label: () => { try { return String(pageT(page.labelKey)) } catch { return String(page.labelKey) } },
              component: page.component,
              getProps: () => { let extra = {}; try { extra = typeof page.props === 'function' ? (page.props() ?? {}) : {} } catch { extra = {} } return { ...extra, t: pageT } },
            })
          }
        }
        const slots = ctx.slots
        if (slots === null || slots === undefined || typeof slots.register !== 'function') return
        // A loaded workbench owns the single sidebar entry; standalone installs keep this one.
        ctx.slots.inject('sidebar.panellist', () => {
          let dispose = null
          const sync = () => {
            const managed = typeof window !== 'undefined' && window.__DSH_WORKBENCH_ACTIVE__ === true
            if (managed) {
              if (dispose) { try { dispose() } catch {} dispose = null }
            } else if (dispose === null) {
              dispose = tolerant(() => ctx.slots.register(
                { name: 'sidebar.panellist', id: PANEL_ID, order: 25, locale: NS, label: () => t('panelName') }, PanelIcon))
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
        ctx.slots.inject('main', function* () {
          yield tolerant(() => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({ pageTabs }) }, HubPage))
        })
      },
    }
  },
})
