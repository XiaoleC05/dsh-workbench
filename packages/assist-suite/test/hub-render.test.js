import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

globalThis.window = { __ModuleLoader__: { load() {} }, localStorage: { getItem() { return null }, setItem() {}, removeItem() {} } }
globalThis.document = { head: { appendChild() {} }, createElement() { return { dataset: {} } }, getElementById() { return null }, querySelector() { return null }, activeElement: null }
globalThis.fetch = async () => { throw new Error('offline test') }

const React = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) }
    if (children.length > 0) merged.children = children.length === 1 ? children[0] : children
    return { type, props: merged }
  },
  useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
  useEffect() {},
  useRef(value) { return { current: value } },
  useCallback(fn) { return fn },
  useMemo(fn) { return fn() },
  useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
  Fragment: 'fragment',
}

let registration
globalThis.window.__ModuleLoader__.load = value => { registration = value }
await import('../src/client/hub-assist.js')
const plugin = registration.factory(() => React)
const {
  HubPage, SreWorkspace, AdminWorkspace, InsightsWorkspace, TrendChart, FactForm, CardForm, ConfirmDialog,
  makeT, createHubApi, validateFactForm, validateCardForm, parseTags, formatDuration, formatPercent, formatBytes, STRINGS, CSS,
} = plugin.__test
const t = makeT(key => key)

function walk(node, visit, depth = 0) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  assert.ok(depth < 80, 'component tree must terminate')
  if (typeof node === 'string' || typeof node === 'number') { visit(node); return }
  if (Array.isArray(node)) { for (const item of node) walk(item, visit, depth + 1); return }
  if (typeof node !== 'object') return
  if (typeof node.type === 'function') { walk(node.type(node.props), visit, depth + 1); return }
  visit(node)
  walk(node.props?.children, visit, depth + 1)
}
function textOf(node) {
  const parts = []
  walk(node, item => { if (typeof item === 'string' || typeof item === 'number') parts.push(String(item)); else if (item && typeof item === 'object' && item.type === 'br') parts.push('\n') })
  return parts.join('')
}
function findAll(node, predicate) {
  const found = []
  walk(node, item => { if (item && typeof item === 'object' && item.type !== undefined && predicate(item)) found.push(item) })
  return found
}
const iso = '2026-07-10T09:30:00.000Z'
const features = [
  { id: 'profile', group: 'persona', name: '用户画像', description: '持久事实', enabled: true, locked: false },
  { id: 'styleCards', group: 'persona', name: '规则卡', description: '书写规则', enabled: true, locked: false },
  { id: 'voice', group: 'input', name: '语音输入', description: '本地转写', enabled: true, locked: false },
  { id: 'optimize', group: 'input', name: '提示词优化', description: '宿主模型优化', enabled: true, locked: false },
  { id: 'quickPrompts', group: 'input', name: '预设提问', description: '一键发送', enabled: false, locked: false },
  { id: 'style', group: 'style', name: '风格预设', description: '表达风格', enabled: true, locked: false },
  { id: 'answerMode', group: 'mode', name: '回答模式', description: '只读限制', enabled: true, locked: true },
  { id: 'grilling', group: 'skills', name: '拷问技能', description: '设计树访谈', enabled: true, locked: false },
]
function controlFixture(patch = {}) {
  return {
    version, generatedAt: iso,
    health: { status: 'degraded', risks: [
      { level: 'warning', code: 'MODEL_MISSING', title: '本地语音模型未准备', detail: '首次使用前需显式下载。' },
      { level: 'info', code: 'PROFILE_OFF', title: '用户画像注入已关闭', detail: '事实仍保留在本机。' },
    ] },
    features,
    proPrompt: { available: true, offlineRecognition: true, asrReady: false, modelState: 'missing',
      asr: { engine: 'sensevoice-local', provider: 'local', model: 'sensevoice-small-int8', modelLabel: 'SenseVoiceSmall', ready: false, state: 'missing', totalBytes: 241357257, error: '', directoryKind: 'managed', download: null, files: [] },
      language: 'auto', maxSeconds: 120, polish: 'auto', polishProvider: '宿主当前会话模型', defaultMode: 'faithful', defaultPersisted: true, version },
    style: { enabled: true, checked: 4, hits: 1, words: 2, commentHits: 0, persisted: true },
    persona: { ready: true, stats: { sections: 3, facts: 2, styles: 1, activeStyles: 1 }, error: '' },
    answerMode: { controller: true, enabled: true },
    usage: { health: { ok: true }, totals: { voiceCalls: 2, optimizeCalls: 1, voiceErrors: 0, optimizeErrors: 0 } },
    audit: { entries: [{ id: 2, at: iso, action: 'feature.toggle', ok: true, summary: 'voice → 开启' }], total: 1, health: { ok: true } },
    ...patch,
  }
}
const personaFixture = {
  ok: true, revision: 7,
  facts: [
    { section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.95, source: 'user' },
    { section: 'communication', key: 'language', value: '中文', confidence: 0.8, source: 'user' },
  ],
  sections: [{ id: 'identity', facts: [] }, { id: 'communication', facts: [] }],
  styles: [
    { channel: 'engineering', area: 'comment', key: 'brief-comments', title: '注释只写关键逻辑', rule: '注释只写为什么，单条不超过 25 字。', examples: [{ bad: '给变量赋值', good: '重试避免 Windows 文件锁' }], tags: ['注释', '精简'], enabled: true, priority: 80 },
    { channel: 'chat', area: 'structure', key: 'conclusion-first', title: '结论先行', rule: '第一句给出结论。', examples: [], tags: ['结构'], enabled: false, priority: 60 },
  ],
  stats: { sections: 2, facts: 2, styles: 2, activeStyles: 1 }, health: { ready: true, revision: 7, error: '' },
}
function metricsFixture(patch = {}) {
  const zeros = { date: '2026-07-09', voiceCalls: 0, voiceErrors: 0, voiceMs: 0, voiceAsrMs: 0, polishUsed: 0, polishSkipped: 0, optimizeCalls: 0, optimizeErrors: 0, optimizeMs: 0, styleInspected: 0, styleHits: 0, styleWords: 0, commentHits: 0, wordHits: {}, modeSwitches: 0, featureToggles: 0, modelDownloads: 0 }
  const day = { ...zeros, date: '2026-07-10', voiceCalls: 4, voiceErrors: 1, voiceMs: 3600, voiceAsrMs: 2800, polishUsed: 2, polishSkipped: 1, optimizeCalls: 3, optimizeErrors: 1, optimizeMs: 1800, styleInspected: 8, styleHits: 2, styleWords: 3, commentHits: 1 }
  return {
    generatedAt: iso, rangeDays: 7, today: day, series: [zeros, day],
    totals: { ...day, date: 'total', wordHits: undefined },
    latency: { voiceAvgMs: 1200, optimizeAvgMs: 900, asrAvgMs: 933 },
    topBannedWords: [{ word: '赋能', count: 2 }, { word: '闭环', count: 1 }], health: { ok: true, file: 'metrics.json' },
    ...patch,
  }
}

test('hub exposes three workspaces plus migrated page tabs without retired memory promises', () => {
  const tabs = [{ id: 'assist-style', label: () => '风格预设', component: () => null, getProps: () => ({}) }]
  const text = textOf(HubPage({ t: key => key, pageTabs: tabs }))
  assert.ok(text.includes('对话助手'))
  assert.ok(text.includes(`v${version}`))
  for (const label of ['运行概览', '画像与规则卡', '用量与质量', '风格预设']) assert.ok(text.includes(label), label)
  const copy = JSON.stringify(STRINGS.zh)
  for (const retired of ['长期记忆', '工作区总线', 'Confluence', 'SiliconFlow', 'output-quality', '高级记忆']) assert.equal(copy.includes(retired), false, retired)
  assert.equal(STRINGS.zh.panelName, '对话助手')
  assert.equal(t('callsBreakdown', { voice: 2, optimize: 1 }), '2 次语音 · 1 次优化')
  assert.match(CSS, /@media \(max-width:640px\)/)
  assert.match(CSS, /prefers-reduced-motion/)
})

test('SRE console renders aggregate health, risks, module statuses, switches and audit', () => {
  const text = textOf(SreWorkspace({ t, initialData: controlFixture(), onNavigate() {} }))
  for (const expected of ['运行概览', '需要关注', '风险与待办', '本地语音模型未准备', '用户画像注入已关闭', 'MODEL_MISSING', '未准备', 'SenseVoiceSmall', '已启用', '正常写入', '2 条事实 · 1 张生效规则卡', 'voice → 开启', '预设提问', '回答模式', '准备本地模型']) {
    assert.ok(text.includes(expected), expected)
  }
  const switches = findAll(SreWorkspace({ t, initialData: controlFixture(), onNavigate() {} }), node => node.props?.role === 'switch')
  assert.equal(switches.length, 8)
  assert.equal(switches.find(node => node.props['aria-label'] === '预设提问').props['aria-checked'], false)
  assert.equal(switches.find(node => node.props['aria-label'] === '回答模式').props.disabled, true, 'profile-locked feature cannot be flipped')
  assert.equal(findAll(SreWorkspace({ t, initialData: controlFixture(), onNavigate() {} }), node => node.type === 'progressbar').length, 0)
})

test('SRE console shows real download progress and honest loading/error states', () => {
  const base = controlFixture()
  const downloading = controlFixture({ proPrompt: { ...base.proPrompt, modelState: 'downloading', asr: { ...base.proPrompt.asr, state: 'downloading', download: { name: 'model.int8.onnx', percent: 42, receivedBytes: 101000000, totalBytes: 241357257 } } } })
  const tree = SreWorkspace({ t, initialData: downloading, onNavigate() {} })
  const progress = findAll(tree, node => node.props?.role === 'progressbar')
  assert.equal(progress.length, 1)
  assert.equal(progress[0].props['aria-valuenow'], 42)
  assert.ok(textOf(tree).includes('42%'))
  const loading = textOf(SreWorkspace({ t, onNavigate() {} }))
  assert.ok(loading.includes('正在读取'))
  assert.ok(textOf(InsightsWorkspace({ t })).includes('正在读取'))
})

test('admin renders facts with selection, edit and delete controls', () => {
  const tree = AdminWorkspace({ t, initialData: personaFixture })
  const text = textOf(tree)
  for (const expected of ['画像与规则卡', '新增事实', 'education', '软件工程本科', 'communication', '中文', '0.95', '身份', '编辑', '删除', '搜索分区、键或内容']) assert.ok(text.includes(expected), expected)
  const boxes = findAll(tree, node => node.type === 'input' && node.props?.type === 'checkbox')
  assert.equal(boxes.length, 3, 'select-all plus one checkbox per fact')
  assert.equal(boxes[1].props['aria-label'], '选择画像 identity/education')
  assert.equal(boxes[0].props['aria-label'], '选择全部匹配的画像事实')
})

test('admin renders rule cards with channel, priority, tags and examples; empty states are explicit', () => {
  const text = textOf(AdminWorkspace({ t, initialData: personaFixture, initialTab: 'cards' }))
  for (const expected of ['新增规则卡', '注释只写关键逻辑', '注释只写为什么', '精简', '80', 'brief-comments', '工程', '代码注释', '结论先行', '已停用']) assert.ok(text.includes(expected), expected)
  const switches = findAll(AdminWorkspace({ t, initialData: personaFixture, initialTab: 'cards' }), node => node.props?.role === 'switch')
  assert.equal(switches.length, 2)
  assert.equal(switches[1].props['aria-checked'], false)
  const emptyFacts = textOf(AdminWorkspace({ t, initialData: { ...personaFixture, facts: [], styles: [], stats: { sections: 0, facts: 0, styles: 0, activeStyles: 0 } } }))
  assert.ok(emptyFacts.includes('暂无画像事实'))
  const emptyCards = textOf(AdminWorkspace({ t, initialData: { ...personaFixture, facts: [], styles: [] }, initialTab: 'cards' }))
  assert.ok(emptyCards.includes('暂无规则卡'))
  assert.ok(textOf(AdminWorkspace({ t })).includes('正在读取'))
})

test('forms and confirmation expose accessible fields for facts and rule cards', () => {
  const fact = FactForm({ t, form: { mode: 'new', section: 'identity', key: '', value: '', confidence: '' }, busy: false, onChange() {}, onSubmit() {}, onCancel() {} })
  assert.ok(textOf(fact).includes('新增画像事实'))
  assert.equal(findAll(fact, node => node.type === 'textarea').length, 1)
  assert.ok(findAll(fact, node => node.type === 'select')[0].props.children.some(option => textOf(option).includes('identity')))
  const card = CardForm({ t, form: { mode: 'new', channel: 'chat', area: 'general', key: '', title: '', rule: '', priority: '50', tags: '', enabled: true, examples: [{ bad: '', good: '' }] }, busy: false, onChange() {}, onSubmit() {}, onCancel() {} })
  assert.ok(textOf(card).includes('添加一组示例'))
  assert.equal(findAll(card, node => node.type === 'select').length, 2)
  assert.equal(findAll(card, node => node.props?.type === 'checkbox').length, 1)
  const dialog = ConfirmDialog({ confirm: { title: '删除这条画像事实？', body: '删除后不再注入。', confirmLabel: '确认删除' }, busy: false, onCancel() {}, onConfirm() {} })
  assert.equal(findAll(dialog, node => node.props?.role === 'dialog')[0].props['aria-modal'], true)
  assert.ok(textOf(dialog).includes('确认删除'))
})

test('analytics renders measured KPIs, latency, quality counts and daily detail; no samples stay dashes', () => {
  const text = textOf(InsightsWorkspace({ t, initialData: metricsFixture(), initialDays: 7 }))
  for (const expected of ['用量与质量', '近 7 天', '近 14 天', '近 30 天', '输入增强调用', '4 次语音 · 3 次优化', '成功率', '71%', '1.2 s', '900 ms', '933 ms', '71%', '命中 2 条 · 命中率 25%', '每日调用趋势', '提示词优化', '语音输入', '高频命中词', '赋能', '每日明细', '2026-07-10', '不保存提示词']) assert.ok(text.includes(expected), expected)
  assert.ok(findAll(InsightsWorkspace({ t, initialData: metricsFixture(), initialDays: 7 }), node => node.type === 'svg' && node.props['aria-label'] === '每日调用趋势').length >= 1)
  assert.equal(findAll(InsightsWorkspace({ t, initialData: metricsFixture(), initialDays: 14 }), node => node.type === 'button' && node.props['aria-pressed'] === true)[0].props.children, '近 14 天')
  const empty = metricsFixture({ series: [], totals: { voiceCalls: 0, optimizeCalls: 0, voiceErrors: 0, optimizeErrors: 0, styleInspected: 0, styleHits: 0, styleWords: 0, commentHits: 0, polishUsed: 0 }, topBannedWords: [], latency: { voiceAvgMs: 0, optimizeAvgMs: 0, asrAvgMs: 0 } })
  const emptyText = textOf(InsightsWorkspace({ t, initialData: empty, initialDays: 7 }))
  assert.ok(emptyText.includes('暂无调用记录'))
  assert.ok(emptyText.includes('统计窗口内没有命中禁用词'))
  assert.ok(emptyText.includes('—'), 'no success samples never render as 0 ms or 100%')
  assert.equal(findAll(InsightsWorkspace({ t, initialData: empty }), node => node.type === 'progressbar').length, 0)
  const chart = textOf(TrendChart({ t, series: metricsFixture().series }))
  assert.ok(chart.includes('2026-07-10 · 语音 4 · 优化 3'))
})

test('hub API emits exact local paths and persona payloads', async () => {
  const calls = []
  const api = createHubApi(async (url, init) => {
    calls.push({ url, method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body) })
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { revision: 1 } }) }
  })
  assert.deepEqual(await api.control(), { revision: 1 })
  await api.metrics(30)
  await api.prepareModel()
  const fact = { section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9 }
  await api.persona.saveFact(fact)
  await api.persona.deleteFact(fact)
  await api.persona.deleteFacts([fact, { section: 'taste', key: 'output', value: 'ignored' }])
  const card = { channel: 'engineering', area: 'comment', key: 'brief', title: '精简注释', rule: '只写为什么。', examples: [{ bad: '赋值', good: '避开锁' }], tags: ['精简'], priority: 80, enabled: true }
  await api.persona.saveCard(card)
  await api.persona.setCardEnabled('engineering', 'brief', false)
  await api.persona.removeCard('engineering', 'brief')
  await api.persona.batchCards('enable', [{ channel: 'chat', key: 'a' }, { channel: 'chat', key: 'b' }])
  await api.persona.batchCards('disable', [{ channel: 'chat', key: 'a' }])
  await api.persona.batchCards('remove', [{ channel: 'chat', key: 'a' }])
  assert.equal(calls[0].url, '/assist-suite/control')
  assert.equal(calls[1].url, '/assist-suite/metrics?days=30')
  assert.deepEqual(calls[2], { url: '/pro-prompt/local-asr/prepare', method: 'POST', body: {} })
  const personaCalls = calls.slice(3)
  assert.ok(personaCalls.every(call => call.url === '/assist-suite/persona' && call.method === 'POST'))
  assert.deepEqual(personaCalls[0].body, { action: 'set', section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9 })
  assert.equal('target' in personaCalls[0].body, false, 'profile writes omit target')
  assert.deepEqual(personaCalls[1].body, { action: 'forget', section: 'identity', key: 'education' })
  assert.deepEqual(personaCalls[2].body, { action: 'batch-forget', target: 'profile', items: [{ section: 'identity', key: 'education' }, { section: 'taste', key: 'output' }] })
  assert.equal(personaCalls[3].body.action, 'set')
  assert.equal(personaCalls[3].body.target, 'style')
  for (const field of ['channel', 'area', 'key', 'title', 'rule', 'examples', 'tags', 'priority', 'enabled']) assert.ok(field in personaCalls[3].body, field)
  assert.deepEqual(personaCalls[4].body, { action: 'disable', target: 'style', channel: 'engineering', key: 'brief' })
  assert.deepEqual(personaCalls[5].body, { action: 'remove', target: 'style', channel: 'engineering', key: 'brief' })
  assert.deepEqual(personaCalls[6].body, { action: 'batch-enable', target: 'style', items: [{ channel: 'chat', key: 'a' }, { channel: 'chat', key: 'b' }] })
  assert.equal(personaCalls[7].body.action, 'batch-disable')
  assert.equal(personaCalls[8].body.action, 'batch-remove')
})

test('API errors keep backend code and message instead of claiming success', async () => {
  const api = createHubApi(async () => ({ ok: false, status: 400, json: async () => ({ ok: false, error: { code: 'BAD_ARGUMENT', message: '样式键无效' } }) }))
  await assert.rejects(() => api.persona.saveCard({}), error => error.message === '样式键无效' && error.code === 'BAD_ARGUMENT' && error.status === 400)
  const offline = createHubApi(async () => { throw new Error('network down') })
  await assert.rejects(() => offline.metrics(7), /network down/)
})

test('fact and card validation mirror backend limits before sending writes', () => {
  assert.deepEqual(validateFactForm({ section: 'identity', key: 'education', value: ' 软件工程 ', confidence: '' }), { ok: true, payload: { section: 'identity', key: 'education', value: '软件工程' } })
  assert.equal(typeof validateFactForm({ section: 'unknown', key: 'a', value: 'x' }), 'string')
  assert.match(validateFactForm({ section: 'identity', key: 'Bad Key', value: 'x' }), /小写字母/)
  assert.match(validateFactForm({ section: 'identity', key: 'a', value: 'x'.repeat(81) }), /80/)
  assert.match(validateFactForm({ section: 'identity', key: 'a', value: 'x', confidence: '1.2' }), /0 到 1/)
  const valid = validateCardForm({ channel: 'chat', area: 'tone', key: 'direct', title: '', rule: '直接说结论。', priority: '75', tags: '直接，简短, 直接', enabled: true, examples: [{ bad: '', good: '' }, { bad: '或许可以', good: '直接这样做' }] })
  assert.equal(valid.ok, true)
  assert.equal(valid.payload.title, 'direct', 'blank title falls back to key')
  assert.equal(valid.payload.priority, 75)
  assert.deepEqual(valid.payload.tags, ['直接', '简短'])
  assert.deepEqual(valid.payload.examples, [{ good: '直接这样做', bad: '或许可以' }].map(item => ({ bad: item.bad, good: item.good })))
  assert.match(validateCardForm({ channel: 'chat', area: 'component', key: 'x', title: '', rule: 'r', priority: '50', tags: '', enabled: true, examples: [] }), /不匹配/)
  assert.match(validateCardForm({ channel: 'chat', area: 'tone', key: 'x', title: '', rule: '汉'.repeat(400), priority: '50', tags: '', enabled: true, examples: [] }), /1024/)
  assert.match(validateCardForm({ channel: 'chat', area: 'tone', key: 'x', title: '', rule: 'r', priority: '101', tags: '', enabled: true, examples: [] }), /0 到 100/)
  assert.match(validateCardForm({ channel: 'chat', area: 'tone', key: 'x', title: '', rule: 'r', priority: '50', tags: Array.from({ length: 9 }, (_, i) => 't' + i).join(','), enabled: true, examples: [] }), /最多 8 个/)
  assert.match(validateCardForm({ channel: 'chat', area: 'tone', key: 'x', title: '', rule: 'r', priority: '50', tags: '', enabled: true, examples: [{ bad: 'b', good: 'g' }, { bad: 'b', good: 'g' }, { bad: 'b', good: 'g' }, { bad: 'b', good: 'g' }] }), /最多 3 组/)
  assert.deepEqual(parseTags('a, b，a,  '), ['a', 'b'])
  assert.deepEqual(parseTags('Tone，tone, 语气, 结构, 方式-2, e\u0301'), ['tone', '语气', '结构', '方式-2', 'e\u0301'])
  const cardBase = { channel: 'chat', area: 'tone', key: 'x', title: '中文', rule: '直接说。', priority: '50', enabled: true, examples: [] }
  assert.match(validateCardForm({ ...cardBase, tags: '语气, 含 空格' }), /标签/)
  assert.match(validateCardForm({ ...cardBase, tags: 'emoji😀' }), /标签/)
  assert.match(validateCardForm({ ...cardBase, tags: '汉'.repeat(33) }), /标签/)
  assert.match(validateCardForm({ ...cardBase, tags: Array.from({ length: 9 }, (_, index) => `标签${index}`).join(',') }), /最多 8 个/)
  assert.equal(validateCardForm({ ...cardBase, tags: ' 语气，结构, 结构, ' + '汉字'.repeat(16) }).ok, true, 'trimmed lowercase dedupe and 32-code-point boundary are accepted')
  assert.equal(formatDuration(0), '—')
  assert.equal(formatDuration(1250), '1.3 s')
  assert.equal(formatPercent(null), '—')
  assert.equal(formatBytes(241357257), '230 MB')
})
