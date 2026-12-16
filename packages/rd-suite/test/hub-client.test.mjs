/**
 * 研发工作台入口页的无浏览器校验。
 *
 * 直接加载 client-sources/hub-rd.js（模块加载器的原始形态），用最小 React 替身执行
 * 建树，再核对侧栏注册、标签契约与概览内容。任何契约断裂都会在这里失败，而不是表现成
 * 页面空白。运行：node --test test/
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client-sources', 'hub-rd.js'), 'utf8')

/** 最小 React 替身：建树为普通对象，hooks 无状态。 */
const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat(Infinity),
  }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useCallback: (fn) => fn,
  useRef: (value) => ({ current: value }),
  useEffect: () => {},
}

/** 把建好的元素树摊平成字符串，函数组件按普通函数调用。 */
function render(node) {
  if (node === null || node === undefined || node === false) return []
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap(render)
  if (typeof node.type === 'function')
    return render(node.type({ ...node.props, children: node.children }))
  return (node.children ?? []).flatMap(render)
}

/** 收集树里所有元素，便于按 type / props 断言。 */
function elements(node, found = []) {
  if (node === null || node === undefined || node === false) return found
  if (typeof node === 'string' || typeof node === 'number') return found
  if (Array.isArray(node)) {
    for (const child of node) elements(child, found)
    return found
  }
  if (typeof node.type === 'function') {
    elements(node.type({ ...node.props, children: node.children }), found)
    return found
  }
  found.push(node)
  for (const child of node.children ?? []) elements(child, found)
  return found
}

function load() {
  let captured = null
  const fakeWindow = {
    __ModuleLoader__: {
      load: (entry) => {
        captured = entry
      },
    },
  }
  // eslint-disable-next-line no-new-func
  new Function('window', source)(fakeWindow)
  assert.ok(captured, 'hub-rd.js 没有调用 __ModuleLoader__.load')
  assert.equal(captured.id, '@local/rd-hub')
  return captured.factory
}

/** 起一个假 ctx，记录槽位与字典注册。 */
function boot(pageSources, dictionaries = []) {
  const registrations = []
  const injections = []
  const cleanups = []
  const slots = {
    inject(key, callback) {
      injections.push(key)
      const effect = callback()
      if (effect && typeof effect[Symbol.iterator] === 'function') for (const _ of effect) void _
      return () => {}
    },
    register(config, component) {
      registrations.push({ config, component })
      return () => {}
    },
  }
  const locale = {
    register(namespace, dicts) {
      assert.ok(!dictionaries.some((item) => item.namespace === namespace), `重复注册语言包 ${namespace}`)
      const entry = { namespace, dicts }
      dictionaries.push(entry)
      return () => {
        const index = dictionaries.indexOf(entry)
        if (index !== -1) dictionaries.splice(index, 1)
      }
    },
    bind(namespace) {
      const entry = dictionaries.find((item) => item.namespace === namespace)
      return (key) => (entry ? entry.dicts.zh[key] : key)
    },
  }
  const ctx = {
    slots,
    locale,
    layout: {},
    effect(callback) {
      const cleanup = callback()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
  }
  const plugin = load()((name) => {
    if (name === 'react') return React
    throw new Error('unexpected require: ' + name)
  }, pageSources)
  plugin.apply(ctx)
  const dispose = () => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  }
  return { plugin, registrations, injections, dictionaries, dispose }
}

const fakePages = [[{ id: 'demo', labelKey: 'panelName', locale: 'rdHub', component: () => null }]]

test('卸载工作台后可用同一语言服务重新加载侧栏入口', () => {
  const dictionaries = []
  const first = boot(fakePages, dictionaries)
  assert.equal(dictionaries.length, 1)
  first.dispose()

  const second = boot(fakePages, dictionaries)
  const sidebar = second.registrations.find(({ config }) => config.name === 'sidebar.panellist')
  assert.ok(sidebar)
  assert.equal(sidebar.config.label(), '研发工作台')
  second.dispose()
  assert.deepEqual(dictionaries, [])
})

test('侧栏只有一个入口，并登记同名主区页', () => {
  const { registrations } = boot(fakePages)
  const sidebar = registrations.filter((item) => item.config.name === 'sidebar.panellist')
  const main = registrations.filter((item) => item.config.name === 'main')
  assert.equal(sidebar.length, 1, '侧栏入口应当只有一个')
  assert.equal(main.length, 1, '主区页应当只有一个')
  assert.equal(sidebar[0].config.id, 'rd-hub')
  assert.equal(main[0].config.key, 'rd-hub', '主区 key 必须与侧栏 id 相同')
  assert.equal(sidebar[0].config.order, 20)
  assert.equal(sidebar[0].config.locale, 'rdHub')
  assert.equal(typeof sidebar[0].component, 'function', '侧栏需要图标组件')
})

test('字典 zh/en 键集一致，且没有冒用占位符', () => {
  const { dictionaries } = boot(fakePages)
  const entry = dictionaries.find((item) => item.namespace === 'rdHub')
  assert.ok(entry, '缺少 rdHub 字典')
  const zh = Object.keys(entry.dicts.zh).sort()
  const en = Object.keys(entry.dicts.en).sort()
  assert.deepEqual(zh, en, 'zh 与 en 必须同键集')
  for (const key of zh) {
    const value = entry.dicts.zh[key]
    const shape = Array.isArray(value) ? 'array' : typeof value
    const other = Array.isArray(entry.dicts.en[key]) ? 'array' : typeof entry.dicts.en[key]
    assert.equal(shape, other, `${key} 在两种语言里类型要一致`)
    if (shape === 'array')
      assert.equal(value.length, entry.dicts.en[key].length, `${key} 条目数要一致`)
  }
  const text = JSON.stringify(entry.dicts)
  assert.ok(
    !/\{\{\s*(?!model|provider)[^}]+\}\}/.test(text),
    '字典里只允许 model / provider 占位符',
  )
})

test('标签把成员页面按需挂载并保留其状态', () => {
  const { registrations } = boot(fakePages)
  const main = registrations.find((item) => item.config.name === 'main')
  const pageTabs = main.config.inject().pageTabs
  assert.equal(pageTabs.length, 1, '成员页面应当进入标签')
  assert.equal(pageTabs[0].label(), '研发工作台', '标签标题走成员页面的 locale')
  assert.equal(pageTabs[0].getProps().embedded, true, '成员页面被告知自己已内嵌，避免重复标题')
  assert.deepEqual(main.config.inject().pageTabs, main.config.inject().pageTabs.slice(0, 1))
})

test('概览按「横幅 → 三步开始 → 流水线 → 折叠明细」排列，低频内容默认收起', () => {
  const { registrations, dictionaries } = boot(fakePages)
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts.zh
  const main = registrations.find((item) => item.config.name === 'main')
  const element = React.createElement(main.component, {
    pageTabs: main.config.inject().pageTabs,
    t: (key) => dict[key],
  })
  const tree = render(element)
  const text = tree.join(' ')

  const headings = elements(element)
    .filter((node) => node.type === 'h1' || node.type === 'h2')
    .map((node) => render(node).join(''))
  assert.equal(headings[0], dict.panelName, 'h1 必须是工作台标题且只有一个')
  assert.deepEqual(
    headings.slice(1),
    [dict.startTitle, dict.flowTitle, dict.ghTitle, dict.guardTitle, dict.timingTitle, dict.capTitle, dict.diffTitle],
    '分区顺序：三步开始 → 流水线 → GitHub 流程 → 分级关卡 → 耗时 → 能力 → 差异',
  )

  const toggles = elements(element).filter(
    (node) => node.type === 'button' && node.props['aria-expanded'] !== undefined,
  )
  assert.ok(toggles.length >= 5, '五个折叠区都要有展开/收起按钮')
  for (const toggle of toggles)
    assert.equal(toggle.props['aria-expanded'], false, '低频明细默认收起')

  assert.equal(tree.filter((item) => item === dict.gateBadge).length, 2, 'S5 与 S6 两步要标出关卡')
  assert.ok(text.includes('PTC'), '概览要说明 PTC 执行方式')
  assert.ok(text.includes(dict.bannerRefresh), '横幅要有手动刷新')
  assert.ok(!text.includes(dict.emptyTabs), '成员页面已就绪时不该提示缺失')
})

test('成员页面缺失时给出明确提示', () => {
  const { registrations, dictionaries } = boot([])
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts.zh
  const main = registrations.find((item) => item.config.name === 'main')
  const text = render(
    React.createElement(main.component, { pageTabs: [], t: (key) => dict[key] }),
  ).join(' ')
  assert.ok(text.includes(dict.emptyTabs), '没有成员页面时要说明面板不可用')
})

test('面板错误边界：实现存在、包在每个 pane 里、有重试文案', () => {
  const source = readFileSync(join(here, '..', 'client-sources', 'hub-rd.js'), 'utf8')
  assert.match(source, /static getDerivedStateFromError/u, '必须实现错误边界')
  assert.match(source, /componentDidCatch/u, '要留一份控制台日志')
  assert.match(source, /typeof React\.Component/u, '没有 Component 的环境要退化')

  const boundaryUses = source.match(/h\(\s*PanelBoundary,/gu) ?? []
  assert.ok(boundaryUses.length >= 2, '概览与成员页面都要被包住')
  assert.ok(source.includes('pane(\n          OVERVIEW'), '概览要经 pane 渲染')
  const overviewStart = source.indexOf('const bodies = [')
  const boundaryStart = source.indexOf('PanelBoundary,')
  assert.ok(boundaryStart > overviewStart, '边界要出现在 bodies 构建之后，而不是整页外层')
})

test('替身环境（无 React.Component）下仍能渲染概览', () => {
  const { registrations, dictionaries } = boot(fakePages)
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts.zh
  assert.equal(typeof dict.retry, 'string', '字典要有重试文案')
  const main = registrations.find((item) => item.config.name === 'main')
  const text = render(
    React.createElement(main.component, {
      pageTabs: main.config.inject().pageTabs,
      t: (key) => dict[key],
    }),
  ).join(' ')
  assert.match(text, /研发工作台/u)
})

test('概览在拿到状态数据时显示真实数字，拿不到时保持静态文案', () => {
  const { registrations, dictionaries } = boot(fakePages)
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts.zh
  const main = registrations.find((item) => item.config.name === 'main')

  const withStatus = render(
    React.createElement(main.component, {
      pageTabs: main.config.inject().pageTabs,
      t: (key) => dict[key],
      status: {
        root: 'D:/work/widgets',
        version: '0.27.0',
        pluginVersion: '2.0.42',
        rounds: { rows: 25, lastRound: 25 },
        changelogVersion: '0.27.0',
        toolTiming: [{ tool: 'github_workflow', calls: 4, meanMs: 3200, maxMs: 5000, failures: 1 }],
      },
    }),
  ).join(' ')
  assert.match(withStatus, /当前状态/u)
  assert.match(withStatus, /2\.0\.42 插件版本/u)
  assert.match(withStatus, /0\.27\.0/u)
  assert.match(withStatus, /25/u)
  assert.match(withStatus, /账本行数/u)
  assert.doesNotMatch(withStatus, /当前仓库/u, '横幅不显示仓库路径')
  assert.ok(!withStatus.includes('D:/work/widgets'), '状态载荷里的仓库路径不渲染到界面')
  assert.match(withStatus, /更新于/u, '要标明数据新鲜度')
  assert.match(withStatus, /失败 1 次/u, 'KPI 要给出失败计数')
  assert.match(withStatus, /github_workflow/u, '最慢工具要点名')

  const withoutStatus = render(
    React.createElement(main.component, { pageTabs: main.config.inject().pageTabs, t: (key) => dict[key] }),
  ).join(' ')
  assert.doesNotMatch(withoutStatus, /当前状态/u, '没有数据时不显示空壳区块')
  assert.match(withoutStatus, /研发工作台/u)
})

test('数据流与容错：可见性感知轮询、错误翻译成原因与动作、单卡边界', () => {
  const source = readFileSync(join(here, '..', 'client-sources', 'hub-rd.js'), 'utf8')
  assert.match(source, /POLL_MS = 30000/u, '轮询间隔要写死成可审查的常量')
  assert.match(source, /document\.hidden/u, '页面隐藏时暂停刷新')
  assert.match(source, /visibilitychange/u, '回前台立即补一次')
  assert.match(source, /clearInterval/u, '卸载要清定时器')
  assert.match(source, /describeFeedError/u, '错误要翻译成可读原因')
  for (const key of ['errTrust', 'errService', 'errHttp', 'errNetwork'])
    assert.ok(source.includes(key), `缺少错误文案 ${key}`)
  assert.match(source, /state: previous\.updatedAt === null \? 'offline' : 'stale'/u, '失败后区分不可达与陈旧')
})

test('概览能力列表与侧栏一致：不再提记忆库，并标明 GitHub 交付与 MCP 配置由独立包提供', () => {
  const { dictionaries } = boot(fakePages)
  const dict = dictionaries.find((item) => item.namespace === 'rdHub').dicts
  const zhCaps = dict.zh.caps.join(' ')
  const enCaps = dict.en.caps.join(' ')

  assert.equal(zhCaps.includes('记忆库'), false, '长期记忆已下线')
  assert.equal(enCaps.includes('Memory|'), false, '长期记忆已下线')

  const githubCap = dict.zh.caps.find((item) => item.startsWith('GitHub 交付|'))
  assert.ok(githubCap !== undefined)
  assert.match(githubCap, /dsh-github-workflow/u, '说明独立插件提供工具')
  assert.match(dict.zh.ghTitle, /独立插件/u)
  assert.match(dict.en.ghTitle, /separate plugin/u)
  assert.equal(githubCap.includes('开关'), false, '流程已经固定，不能再写成开关')

  const context7Cap = dict.zh.caps.find((item) => item.startsWith('context7|'))
  assert.ok(context7Cap !== undefined)
  assert.match(context7Cap, /dsh-mcp-config/u, '说明 MCP 配置来自独立 bundle')
  const enContext7Cap = dict.en.caps.find((item) => item.startsWith('context7|'))
  assert.ok(enContext7Cap !== undefined)
  assert.match(enContext7Cap, /dsh-mcp-config/u, '英文侧同样说明 MCP 配置来源')

  const zhKeys = Object.keys(dict.zh).sort()
  assert.deepEqual(Object.keys(dict.en).sort(), zhKeys, '中英键集仍要一致')
})
