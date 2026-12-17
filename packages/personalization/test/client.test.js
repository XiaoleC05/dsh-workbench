// Main client checks: generated bundle freshness, static contract, standalone
// registration, workbench presence hiding, navigation service, API paths, and
// loading/error/empty/form rendering with a stubbed React.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

function makeReact() {
  return {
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
}

function walk(node, visit, depth = 0) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  assert.ok(depth < 80, 'component tree must terminate')
  if (typeof node === 'string' || typeof node === 'number') { visit(String(node)); return }
  if (Array.isArray(node)) { for (const item of node) walk(item, visit, depth + 1); return }
  if (typeof node !== 'object') return
  if (typeof node.type === 'function') { walk(node.type(node.props), visit, depth + 1); return }
  visit(node)
  walk(node.props?.children, visit, depth + 1)
}
function textOf(node) {
  const parts = []
  walk(node, item => { if (typeof item === 'string') parts.push(item) })
  return parts.join(' ')
}
function findAll(node, predicate) {
  const found = []
  walk(node, item => { if (item && typeof item === 'object' && item.type !== undefined && predicate(item)) found.push(item) })
  return found
}

let latestRegistration = null
let loadSeq = 0
function installWindow(withPresence) {
  const listeners = new Map()
  const win = {
    __ModuleLoader__: { load(definition) { latestRegistration = definition } },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) { if (listeners.has(type)) listeners.get(type).delete(fn) },
    dispatchEvent(event) { for (const fn of [...(listeners.get(event.type) ?? [])]) fn(event) },
  }
  if (withPresence !== undefined) win.__DSH_WORKBENCH_ACTIVE__ = withPresence
  globalThis.window = win
  return win
}
async function loadPlugin(flag) {
  installWindow(flag)
  await import('../client.js?client-test=' + (++loadSeq))
  assert.ok(latestRegistration, 'client.js must register one module')
  assert.equal(latestRegistration.id, 'dsh-personalization')
  return latestRegistration.factory(name => {
    assert.equal(name, 'react')
    return makeReact()
  })
}

function makeContext() {
  const entries = []
  const namespaces = new Map()
  const provided = []
  const selected = []
  const ctx = {
    slots: {
      register(options, component) {
        const duplicate = entries.some(entry => entry.name === options.name && entry.id === options.id && entry.key === options.key)
        if (duplicate) throw new Error('slot "' + options.name + '" already has an entry')
        const entry = { name: options.name, id: options.id, key: options.key, options, component }
        entries.push(entry)
        return () => { const index = entries.indexOf(entry); if (index >= 0) entries.splice(index, 1) }
      },
      inject(name, callback) {
        if (!['main', 'sidebar.panellist'].includes(name)) return () => {}
        const out = callback()
        return typeof out === 'function' ? out : () => {}
      },
      entriesOfSlot(name) { return entries.filter(entry => entry.name === name) },
    },
    locale: {
      register(namespace, strings) {
        if (namespaces.has(namespace)) throw new Error('locale namespace "' + namespace + '" already has locale "zh"')
        namespaces.set(namespace, strings)
        return () => {}
      },
      bind(namespace) {
        return key => (namespaces.get(namespace)?.zh?.[key] ?? key)
      },
    },
    layout: { selectPanel(id) { selected.push(id) } },
    provide(name, value) { provided.push({ name, value }); return () => {} },
    effect(callback) { const out = callback(); return typeof out === 'function' ? out : () => {} },
  }
  return { ctx, entries, namespaces, provided, selected }
}

test('client.js is up to date with its source, builds, and passes syntax checks', () => {
  const build = spawnSync(process.execPath, ['scripts/build-client.mjs', '--check'], { cwd: root, encoding: 'utf8' })
  assert.equal(build.status, 0, build.stderr)
  const syntax = spawnSync(process.execPath, ['scripts/check-syntax.mjs'], { cwd: root, encoding: 'utf8' })
  assert.equal(syntax.status, 0, syntax.stderr)
  const check = spawnSync(process.execPath, ['--check', 'client.js'], { cwd: root, encoding: 'utf8' })
  assert.equal(check.status, 0, check.stderr)
  const shipped = readFileSync(join(root, 'client.js'), 'utf8').replace(/\r\n/g, '\n')
  assert.match(shipped, /^\/\*!\n \* dsh-personalization — standalone browser module/m)
  assert.ok(shipped.includes('window.__ModuleLoader__.load({'))
})

test('the built client has no cross-plugin store/route dependency and uses only host theme variables', async () => {
  const shipped = readFileSync(join(root, 'client.js'), 'utf8')
  for (const forbidden of ['pageSources', '__ASSIST_SUITE_FEATURES__', 'assist-hub', '/assist-suite/control', '/assist-suite/metrics', 'document.body', 'iframe']) {
    assert.equal(shipped.includes(forbidden), false, 'client must not depend on ' + forbidden)
  }
  for (const expected of ['/assist-suite/persona', '/assist-suite/style', '/personalization/features', '/personalization/preview', 'personalizationNavigation', 'dsh-workbench:presence', '__DSH_WORKBENCH_ACTIVE__']) {
    assert.ok(shipped.includes(expected), 'client must contain ' + expected)
  }
  const plugin = await loadPlugin()
  const css = plugin.__test.CSS
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'CSS must not use hex colors')
  assert.equal(/\brgba?\(/.test(css), false, 'CSS must not use rgb()/rgba()')
  assert.equal(/\bhsla?\(/.test(css), false, 'CSS must not use hsl()/hsla()')
  const names = [...css.matchAll(/var\((--[a-zA-Z0-9-]+)/g)].map(match => match[1])
  assert.ok(names.length > 30)
  for (const name of names) {
    assert.ok(name.startsWith('--pz-') || name.startsWith('--dsw-alias-'), 'unknown CSS variable ' + name)
  }
  assert.ok(names.some(name => name.startsWith('--dsw-alias-')), 'page must consume host theme tokens')
  assert.equal(new Set(names.filter(name => name.startsWith('--dsw-alias-'))).size > 10, true)
})

test('apply registers the single main panel and sidebar entry with id personalization and tolerates re-apply', async () => {
  const plugin = await loadPlugin()
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout'])
  const { ctx, entries, namespaces, provided, selected } = makeContext()
  plugin.apply(ctx)
  const sidebar = entries.filter(entry => entry.name === 'sidebar.panellist')
  const main = entries.filter(entry => entry.name === 'main')
  assert.equal(sidebar.length, 1)
  assert.equal(sidebar[0].id, 'personalization')
  assert.equal(sidebar[0].options.order, 24)
  assert.equal(sidebar[0].options.locale, 'personalization')
  assert.equal(typeof sidebar[0].component, 'function')
  assert.equal(sidebar[0].options.label(), '个性化')
  assert.equal(main.length, 1)
  assert.equal(main[0].key, 'personalization')
  assert.equal(main[0].options.locale, 'personalization')
  assert.equal(typeof main[0].component, 'function')
  assert.equal(entries.length, 2, 'no extra slots or legacy hub entries')
  assert.ok(namespaces.has('personalization'))
  const strings = namespaces.get('personalization')
  assert.equal(strings.zh.viewPreview, '生效预览')
  assert.equal(strings.en.viewPreview, 'Effective preview')
  assert.ok(strings.zh.panelName && strings.en.panelName)
  for (const key of ['conflictLevelWarn', 'conflictLevelInfo', 'qualityTitle', 'previewStorageNote', 'styleTitle']) {
    assert.ok(strings.zh[key], 'missing zh string ' + key)
    assert.ok(strings.en[key], 'missing en string ' + key)
  }

  const nav = provided.find(item => item.name === 'personalizationNavigation')
  assert.ok(nav, 'personalizationNavigation must be provided when ctx.provide exists')
  assert.deepEqual(nav.value.views, ['overview', 'profile', 'cards', 'style', 'preview', 'quality'])
  nav.value.open('preview')
  assert.equal(plugin.__test.getActiveView(), 'preview')
  assert.deepEqual(selected, ['personalization'])
  nav.value.open('quality')
  assert.equal(plugin.__test.getActiveView(), 'quality')
  assert.deepEqual(selected, ['personalization', 'personalization'])
  nav.value.open('not-a-view')
  assert.equal(plugin.__test.getActiveView(), 'quality', 'unknown views do not change the active view')
  assert.equal(selected.length, 3, 'open still selects the personalization panel')

  assert.doesNotThrow(() => plugin.apply(ctx), 'a re-applied module tolerates its existing locale and slot entries')
  assert.equal(entries.filter(entry => entry.name === 'sidebar.panellist').length, 1)
  assert.equal(entries.filter(entry => entry.name === 'main').length, 1)
})

test('the sidebar entry hides while workbench presence is active and returns when it leaves', async () => {
  const plugin = await loadPlugin(true)
  const { ctx, entries } = makeContext()
  plugin.apply(ctx)
  assert.equal(entries.some(entry => entry.name === 'sidebar.panellist'), false, 'workbench-active page hides the sidebar entry')
  assert.equal(entries.some(entry => entry.name === 'main' && entry.key === 'personalization'), true, 'main panel stays registered for selectPanel')
  delete globalThis.window.__DSH_WORKBENCH_ACTIVE__
  globalThis.window.dispatchEvent(new Event('dsh-workbench:presence'))
  assert.equal(entries.filter(entry => entry.name === 'sidebar.panellist' && entry.id === 'personalization').length, 1)
  globalThis.window.__DSH_WORKBENCH_ACTIVE__ = true
  globalThis.window.dispatchEvent(new Event('dsh-workbench:presence'))
  assert.equal(entries.some(entry => entry.name === 'sidebar.panellist'), false)
  assert.equal(entries.some(entry => entry.name === 'main'), true)

  const standalone = await loadPlugin()
  const plain = makeContext()
  standalone.apply(plain.ctx)
  assert.equal(plain.entries.filter(entry => entry.name === 'sidebar.panellist' && entry.id === 'personalization').length, 1)
})

test('client API paths match the host routes for every persona/style/features/preview call', async () => {
  const plugin = await loadPlugin()
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body === undefined ? undefined : JSON.parse(init.body), credentials: init.credentials, cache: init.cache })
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { marker: calls.length } }) }
  }
  const api = plugin.__test.createApi(fetchImpl)
  await api.persona.list()
  await api.persona.saveFact({ section: 'identity', key: 'role', value: '工程师', confidence: 0.8 })
  await api.persona.deleteFact({ section: 'identity', key: 'role' })
  await api.persona.saveCard({ channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完', examples: [], tags: ['语气'], priority: 60, enabled: true })
  await api.persona.setCardEnabled('chat', 'brief', false)
  await api.persona.removeCard('chat', 'brief')
  await api.style.get()
  await api.style.save({ docs: 'feynman' })
  await api.features.get()
  await api.features.set('styleCards', false)
  await api.preview()

  assert.deepEqual(calls.map(call => call.method + ' ' + call.url), [
    'GET /assist-suite/persona',
    'POST /assist-suite/persona',
    'POST /assist-suite/persona',
    'POST /assist-suite/persona',
    'POST /assist-suite/persona',
    'POST /assist-suite/persona',
    'GET /assist-suite/style',
    'POST /assist-suite/style',
    'GET /personalization/features',
    'POST /personalization/features',
    'GET /personalization/preview',
  ])
  for (const call of calls) { assert.equal(call.credentials, 'same-origin'); assert.equal(call.cache, 'no-store') }
  assert.deepEqual(calls[1].body, { action: 'set', section: 'identity', key: 'role', value: '工程师', confidence: 0.8 })
  assert.deepEqual(calls[2].body, { action: 'forget', section: 'identity', key: 'role' })
  assert.equal(calls[3].body.action, 'set')
  assert.equal(calls[3].body.target, 'style')
  assert.equal(calls[3].body.enabled, true)
  assert.equal(calls[4].body.action, 'disable')
  assert.equal(calls[4].body.target, 'style')
  assert.equal(calls[5].body.action, 'remove')
  assert.deepEqual(calls[7].body, { selections: { docs: 'feynman' } })
  assert.deepEqual(calls[9].body, { id: 'styleCards', enabled: false })

  const failing = async () => ({ ok: false, status: 409, json: async () => ({ ok: false, error: { code: 'FEATURE_LOCKED', message: 'locked in config' } }) })
  const lockedApi = plugin.__test.createApi(failing)
  await assert.rejects(() => lockedApi.features.set('profile', true), error => error.message === 'locked in config' && error.code === 'FEATURE_LOCKED' && error.status === 409)
})

test('the page renders tabs with loading, error and empty states and the fact/card forms', async () => {
  const plugin = await loadPlugin()
  const { makeT: rawT, PersonalizationPage, ErrorState, ConflictList, FactsTable, CardsTable, FactForm, CardForm, LoadingState, validateFactForm, validateCardForm, conflictText, statusText, reasonText } = plugin.__test
  const t = rawT(key => key)

  const pageText = textOf(PersonalizationPage({ t }))
  for (const label of ['个性化', '总览', '画像事实', '规则卡', '风格预设', '生效预览', '表达质量', '正在读取…']) {
    assert.ok(pageText.includes(label), 'page must show ' + label)
  }
  assert.ok(textOf(LoadingState({ t, label: 'labelPreview' })).includes('正在读取生效预览…'))
  const errorText = textOf(ErrorState({ t, error: 'boom', onRetry: () => {} }))
  assert.ok(errorText.includes('读取失败：boom') && errorText.includes('重试'))
  assert.ok(textOf(ConflictList({ t, conflicts: [] })).includes('未发现冲突或提示。'))
  assert.ok(textOf(FactsTable({ t, facts: [], excluded: false })).includes('暂无画像事实。'))
  assert.ok(textOf(CardsTable({ t, cards: [], excluded: false })).includes('暂无规则卡。'))

  const factForm = textOf(FactForm({ t, form: { mode: 'new', section: 'identity', key: '', value: '', confidence: '' }, busy: false, onChange: () => {}, onSubmit: () => {}, onCancel: () => {} }))
  for (const label of ['新增画像事实', '分区', '键', '内容', '置信度', '保存']) assert.ok(factForm.includes(label), 'fact form label ' + label)
  const cardForm = textOf(CardForm({ t, form: { mode: 'new', channel: 'chat', area: 'general', key: '', title: '', rule: '', priority: '50', tags: '', enabled: true, examples: [] }, busy: false, onChange: () => {}, onSubmit: () => {}, onCancel: () => {} }))
  for (const label of ['新增规则卡', '渠道', '领域', '标题', '规则', '优先级', '标签', '启用并注入']) assert.ok(cardForm.includes(label), 'card form label ' + label)

  const goodFact = validateFactForm({ section: 'identity', key: 'education', value: '软件工程本科', confidence: '0.9' }, t)
  assert.equal(goodFact.ok, true)
  assert.deepEqual(goodFact.payload, { section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9 })
  assert.equal(validateFactForm({ section: 'identity', key: 'Bad Key', value: 'x', confidence: '' }, t).ok, false)
  assert.ok(validateFactForm({ section: 'identity', key: 'ok', value: 'x', confidence: '2' }, t).error.includes('置信度'))
  const goodCard = validateCardForm({ channel: 'engineering', area: 'comment', key: 'why', title: '', rule: '只写为什么', priority: '80', tags: '注释, why', enabled: false, examples: [{ bad: '初始化变量', good: '避免文件锁' }] }, t)
  assert.equal(goodCard.ok, true)
  assert.equal(goodCard.payload.title, 'why')
  assert.equal(goodCard.payload.priority, 80)
  assert.deepEqual(goodCard.payload.tags, ['注释', 'why'])
  assert.equal(validateCardForm({ channel: 'chat', area: 'comment', key: 'why', rule: 'x', priority: '50', tags: '', enabled: true, examples: [] }, t).ok, false)
  assert.equal(validateCardForm({ channel: 'chat', area: 'tone', key: 'why', rule: 'x', priority: '101', tags: '', enabled: true, examples: [] }, t).ok, false)

  const tie = conflictText(t, { code: 'cards-priority-tie', channel: 'chat', priority: 60, keys: ['a', 'b'] })
  assert.ok(tie.includes('60') && tie.includes('a / b'))
  assert.ok(conflictText(t, { code: 'source-off', source: 'style' }).includes('风格预设'))
  assert.ok(conflictText(t, { code: 'profile-non-core', count: 2 }).includes('2 条'))
  assert.equal(statusText(t, 'locked'), '配置中关闭')
  assert.equal(reasonText(t, 'low-confidence'), '置信度低于阈值')
  assert.ok(reasonText(t, 'non-core').length > 0)
  assert.equal(reasonText(t, ''), '')

  plugin.__test.setActiveView('preview')
  const previewText = textOf(PersonalizationPage({ t }))
  assert.ok(previewText.includes('正在读取生效预览…'))
})

test('data views render the overview, fact/card tables, style picker, effective preview and quality counters', async () => {
  const plugin = await loadPlugin()
  const { makeT, OverviewView, ProfileView, CardsView, StyleView, PreviewView, QualityView } = plugin.__test
  const t = makeT(key => key)
  const styleText = '按产物取风格，不混用：\n- 聊天回复：像资深同行在 IM 私聊：短句，直接给干货。\n- 代码注释：惜字如金，只写关键逻辑、报错和坑。\n- 文档：按 Stripe 文档或 man 手册：客观、只给定义和例子。\n- 网页文案：按 Basecamp 文案：大白话，只说能干什么。\n禁用词：赋能、闭环。\n用户点名风格时按名切换。'
  const styleData = {
    enabled: true,
    selections: { reply: 'im-peer', code: 'senior-engineer', docs: 'manual', webCopy: 'plain-product' },
    bannedWords: ['赋能', '闭环'],
    enforce: 'flag',
    persisted: true,
    section: { name: 'assist-style', order: 900, chars: styleText.length, text: styleText },
    check: { enabled: true, checked: 5, hits: 2, byWord: { 赋能: 2 }, commentHits: 1, recentComments: ['获取用户列表'], recent: [{ at: 1760000000000, words: ['赋能'] }] },
    catalog: {
      groups: [{ id: 'efficiency', name: '极简效率', description: '', styles: [
        { id: 'im-peer', name: '同行私聊', anchor: '像资深同行在 IM 私聊：短句，直接给干货。', rules: ['首句就是结论'] },
        { id: 'senior-engineer', name: '老鸟工程师', anchor: '惜字如金。', rules: ['注释单条不超过 25 字'] },
      ] }],
      scenarios: [
        { id: 'reply', name: '聊天回复', description: '普通对话', trigger: '默认场景', defaultStyle: 'im-peer' },
        { id: 'code', name: '代码注释', description: '源码注释', trigger: '写源码', defaultStyle: 'senior-engineer' },
        { id: 'docs', name: '文档', description: 'README 与手册', trigger: '写 .md', defaultStyle: 'manual' },
        { id: 'webCopy', name: '网页文案', description: '落地页', trigger: '写页面文案', defaultStyle: 'plain-product' },
      ],
    },
  }
  const personaData = {
    ok: true, revision: 'r1',
    sections: [{ id: 'identity', facts: [{ section: 'identity', key: 'education', value: '软件工程本科' }] }],
    facts: [{ section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9, source: 'user' }],
    styles: [{ channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完。', examples: [], tags: ['语气'], enabled: true, priority: 60 }],
    stats: { sections: 1, facts: 1, styles: 1, activeStyles: 1 },
    health: { ready: true, revision: 'r1', error: '' },
  }
  const previewData = {
    generatedAt: '2026-12-16T00:00:00.000Z',
    features: [
      { id: 'profile', group: 'persona', enabled: true, locked: false },
      { id: 'styleCards', group: 'persona', enabled: true, locked: false },
      { id: 'style', group: 'style', enabled: true, locked: false },
    ],
    budgets: { minConfidence: 0.5, profileMaxInjectChars: 1200, profileMaxFacts: 200, profilePerSection: 3, cardsMaxRules: 100, chatMaxInjectChars: 600, engineeringMaxInjectChars: 900 },
    sections: [
      { id: 'style', title: '风格预设', promptName: 'assist-style', order: 900, feature: 'style', route: '/assist-suite/style', status: 'active', locked: false, text: styleText, dataCount: 4 },
      { id: 'profile', title: '用户画像', promptName: 'assist:persona-profile', order: 1400, feature: 'profile', route: '/assist-suite/persona', status: 'active', locked: false, text: '偏好：结论先行', dataCount: 3 },
      { id: 'styleCards', title: '规则卡', promptName: 'assist:persona-style-cards', order: 1420, feature: 'styleCards', route: '/assist-suite/persona', status: 'active', locked: false, text: '<persona-style-cards chat="1" engineering="0">\nchat: - 一句话说完。\n</persona-style-cards>', dataCount: 2 },
    ],
    effective: {
      facts: [
        { section: 'communication', key: 'style', value: '结论先行', confidence: 0.9, source: 'user', included: true, reason: '' },
        { section: 'identity', key: 'education', value: '软件工程本科', confidence: 0.9, source: 'user', included: false, reason: 'non-core' },
        { section: 'taste', key: 'output', value: '可执行步骤', confidence: 0.1, source: 'user', included: false, reason: 'low-confidence' },
      ],
      cards: [
        { channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完。', tags: ['语气'], priority: 60, enabled: true, source: 'user', included: true, reason: '', rank: 0 },
        { channel: 'chat', area: 'tone', key: 'off', title: '停用卡', rule: '不注入。', tags: [], priority: 50, enabled: false, source: 'user', included: false, reason: 'card-disabled', rank: null },
      ],
      presets: [
        { scenario: 'reply', scenarioName: '聊天回复', styleId: 'im-peer', styleName: '同行私聊', groupName: '极简效率', isDefault: true, enabled: true, rules: ['首句就是结论'] },
        { scenario: 'code', scenarioName: '代码注释', styleId: 'senior-engineer', styleName: '老鸟工程师', groupName: '极简效率', isDefault: true, enabled: true },
      ],
      counts: { facts: 3, factsIncluded: 1, cards: 2, cardsEnabled: 1, cardsIncluded: 1, presets: 4 },
    },
    conflicts: [
      { level: 'info', code: 'profile-low-confidence', source: 'profile', count: 1, minConfidence: 0.5, message: 'fallback' },
      { level: 'warn', code: 'card-uses-banned-word', source: 'styleCards', word: '赋能', channel: 'chat', key: 'brief', message: 'fallback' },
    ],
  }

  const overview = textOf(OverviewView({ t, initialData: { features: previewData.features, style: styleData, preview: previewData } }))
  for (const label of ['个性化总览', '功能开关', '用户画像', '规则卡', '风格预设', '表达质量命中', '快捷入口', '2 条冲突/提示', '1 条画像事实的置信度低于 0.5']) {
    assert.ok(overview.includes(label), 'overview should show ' + label)
  }
  const factsView = textOf(ProfileView({ t, initialData: personaData }))
  for (const label of ['画像事实', '软件工程本科', 'education', '身份', '编辑', '删除', '0.90']) assert.ok(factsView.includes(label), 'profile view should show ' + label)
  const cardsView = textOf(CardsView({ t, initialData: personaData }))
  for (const label of ['规则卡', '短句', '一句话说完。', '对话 chat', '编辑', '移除', '60']) assert.ok(cardsView.includes(label), 'cards view should show ' + label)
  const styleView = textOf(StyleView({ t, initialData: styleData }))
  for (const label of ['表达风格预设', '聊天回复', '保存并生效', '禁用词：赋能、闭环', '查看注入的系统提示', 'assist-style', '风格细则：首句就是结论']) assert.ok(styleView.includes(label), 'style view should show ' + label)

  const previewView = textOf(PreviewView({ t, initialData: previewData }))
  for (const label of ['最终生效规则', '提示段顺序（order 升序）', '用户画像', '规则卡', 'assist:persona-profile', '生效的画像事实', '未生效的画像事实', '生效的规则卡', '未生效的规则卡', '风格预设选择', '同行私聊']) {
    assert.ok(previewView.includes(label), 'preview should show ' + label)
  }
  assert.ok(previewView.includes('1 条画像事实的置信度低于 0.5，不会注入。'))
  assert.ok(previewView.includes('规则卡 chat/brief 使用了风格预设的禁用词「赋能」，两处规则相互矛盾。'))
  assert.ok(previewView.includes('规则卡已停用'))
  assert.ok(previewView.includes('chat: - 一句话说完。'))
  assert.ok(previewView.includes('非常驻核心（完整资料见编辑页）'))
  assert.ok(previewView.includes('风格细则（按需查看，不常驻）：'))
  assert.ok(previewView.includes('首句就是结论'))

  const qualityView = textOf(QualityView({ t, initialData: styleData }))
  for (const label of ['表达质量', '已检查回复', '命中禁用词的消息', '注释噪声命中', '消息命中率', '40%', '赋能', '获取用户列表', '不写 assist-suite/metrics.json']) {
    assert.ok(qualityView.includes(label), 'quality should show ' + label)
  }
})

