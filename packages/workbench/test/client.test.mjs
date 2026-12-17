import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the pixel office entry opens the dedicated rightbar tab', () => {
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(catalog, /"rightbarTabKind": "work-pets-office"/)
  assert.match(client, /sidebarRight\.openTab\(item\.rightbarTabKind\)/)
  assert.doesNotMatch(client, /layout\.openRightbar\(/)
})

test('rightbar returns record origin and use only the public sidebarRight state', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /const origin = view;\s+rememberScroll\(\);\s+layout\.selectPanel\(null\);\s+sidebarRight\.openTab\(item\.rightbarTabKind\);/)
  assert.match(client, /returnStore\.armRightbar\(item\.rightbarTabKind, current\.tabId, current\.sessionId, origin, workbenchMemory\.scrollTop\)/)
  assert.match(client, /sidebarRight\.isExpanded\(\)/)
  assert.match(client, /sidebarRight\.active\(\)/)
  assert.match(client, /service\?\.mounted, service\?\.openTabs/)
  assert.match(client, /setInterval\(check, 200\)/)
  assert.equal(client.includes('data-sidebar-right'), false, 'rightbar return must not depend on private host DOM markers')
  assert.equal(client.includes("from '@deepseek-ai/dsh-client-ui-sidebar-right"), false, 'rightbar return must not import private host UI')
})

test('workbench separates home, runtime overview, plugin management, app and diagnostics views', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  for (const view of ['homeView', 'overviewView', 'pluginsView', 'appView', 'diagnosticsView']) {
    assert.equal(client.includes('function ' + view + '('), true)
  }
  assert.match(client, /groupCommon: '常用功能'/)
  assert.match(client, /groupMore: '更多功能'/)
  assert.match(client, /dshDesktop/)
  assert.match(client, /openFeature/)
  assert.equal(client.includes("t('back')"), false, 'the dead back-to-chat button is gone')
  assert.equal(client.includes("t('availableTag')"), false, 'ready cards no longer repeat an Open arrow')
  assert.match(client, /name: 'shell\.overlay', id: 'dsh-workbench\.return'/)
  assert.match(client, /backToWorkbench/)
})
test('client-side summary providers are exposed to plugins and merged into the overview', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /const clientSummaryRegistry = \{/)
  assert.match(client, /ctx\.provide\('dshWorkbenchSummaries', clientSummaryRegistry\)/)
  assert.match(client, /const next = await mergeOverview\(await call\('\/overview'\)\)/)
})

test('workbench subscribes to official plugin changes and presents partial or restart-pending activation', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.match(client, /inject: \['slots', 'layout', 'locale', 'remote'\]/)
  assert.equal(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-api-remotes'), true)
  assert.match(client, /ctx\.remote\.\$on\('plugin-manager\/changed'/)
  assert.match(client, /ctx\.on\('connection\/reset'/)
  assert.match(client, /partialEnabled: '部分启用'/)
  assert.match(client, /restartPending: '待重启生效'/)
  assert.match(client, /activation: '启用状态'/)
  assert.match(client, /void Promise\.all\(\[refreshState\(\)\.catch\(\(\) => \{\}\), loadOverview\(\)\]\)/)
})

test('the input-studio entry is presented as quick prompts only', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  assert.match(client, /fInput: '快捷提问', fInputD: '[^']*每条已完成的正式回答[^']*快捷提问/)
  assert.match(client, /fInput: 'Quick prompts', fInputD: '[^']*completed formal answer/)
  assert.match(catalog, /"title": "快捷提问"/)
  assert.match(catalog, /"description": "每条已完成的正式回答下方的快捷提问/)
  assert.doesNotMatch(catalog, /输入增强|提示词优化|离线语音/)
  assert.equal(client.includes("fInput: '输入增强'"), false)
  assert.equal(client.includes("fInput: 'Input studio'"), false)
})

test('answer mode copy names the current discuss/execute modes', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /fAnswer: '回答模式', fAnswerD: '讨论（只读）与执行（全工具）。'/)
  assert.match(client, /fAnswer: 'Answer mode', fAnswerD: 'Discuss \(read-only\) and Execute \(all tools\)\.'/)
  assert.equal(client.includes('Chat、Plan、Debug、Agent'), false, '旧模式列表不应留在中文文案')
  assert.equal(client.includes('Chat, Plan, Debug, Agent'), false, '旧模式列表不应留在英文文案')
})

test('plugin management opens conversation-only plugins with the shared action', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  assert.match(catalog, /"action": "conversation"/)
  assert.match(client, /const canOpen = canOpenItem\(item\)/)
  assert.match(client, /if \(item\.action === 'conversation'\)/)
  assert.match(client, /if \(feature\.action === 'conversation' \|\| item\.action === 'conversation'\)/)
})

test('the workbench return state only follows an opened feature panel and clears on manual navigation', async () => {
  const savedWindow = globalThis.window
  const registrations = []
  let registration
  globalThis.window = {
    __ModuleLoader__: { load(value) { registration = value } },
    dispatchEvent() { return true },
  }
  try {
    await import('../client.js?return-store-test')
    const React = {
      createElement() { return {} },
      useState(value) { return [typeof value === 'function' ? value() : value, () => {}] },
      useEffect() {},
      useCallback: fn => fn,
      useRef(value) { return { current: value } },
      useSyncExternalStore(_subscribe, snapshot) { return snapshot() },
    }
    const plugin = registration.factory(name => { assert.equal(name, 'react'); return React })
    const { returnStore, activationInfo, canOpenItem, summaryRows, rightbarTargetActive } = plugin.__test
    const t = key => key
    assert.equal(activationInfo({ installed: true, enabled: true, pendingRestart: false, partial: false }, t).label, 'enabled')
    assert.equal(activationInfo({ installed: true, enabled: true, partial: true, enabledRowCount: 2, rowCount: 5 }, t).label, 'partialEnabled (2/5)')
    assert.equal(activationInfo({ installed: true, enabled: true, partial: true, enabledRowCount: 2, activeRowCount: 0, rowCount: 2 }, t).label, 'partialEnabled (0/2)')
    assert.equal(activationInfo({ installed: true, enabled: true, pendingRestart: true, partial: false }, t).label, 'restartPending')
    assert.equal(activationInfo({ installed: true, enabled: false, pendingRestart: false, partial: false }, t).label, 'disabled')
    assert.equal(activationInfo({ installed: true, enabled: true, error: 'boom', pendingRestart: false, partial: false }, t).label, 'healthError')
    assert.equal(canOpenItem({ installed: true, enabled: true, panelId: null, rightbar: false, action: 'conversation' }), true)
    assert.equal(canOpenItem({ installed: true, enabled: false, panelId: null, rightbar: false, action: 'conversation' }), false)
    assert.equal(canOpenItem({ installed: true, enabled: true, panelId: null, rightbar: false, action: null }), false)
    const summary = summaryRows({ id: 'input-studio', title: '输入增强', version: '0.1.0', headline: '语音已就绪', voiceReady: true, optimize: true, quickPrompts: true, voice: false, defaultMode: 'structure', optimizeCalls: 3, voiceCalls: 1, extra: 'dropped' }, t)
    assert.equal(summary[0][1], '语音已就绪')
    assert.equal(summary.some(row => ['id', 'title', 'version'].includes(row[0])), false)
    assert.equal(summary.length, 8)
    assert.equal(summary.some(row => row[0] === 'extra'), false)
    returnStore.clear()
    let changes = 0
    const off = returnStore.subscribe(() => { changes += 1 })
    returnStore.arm('harness-engines', 'plugins', 240)
    assert.deepEqual(returnStore.getSnapshot(), { target: 'harness-engines', view: 'plugins', scrollTop: 240 })
    returnStore.sync('harness-engines')
    assert.equal(returnStore.getSnapshot().target, 'harness-engines', 'the opened panel keeps its return action')
    returnStore.sync('rd-hub')
    assert.equal(returnStore.getSnapshot().target, null, 'manual navigation dismisses the return action')
    returnStore.arm('workbench', 'home', 0)
    assert.equal(returnStore.getSnapshot().target, null, 'workbench never points back to itself')
    returnStore.armRightbar('work-pets-office', 'tab-1', 'session-1', 'plugins', 321)
    assert.deepEqual(returnStore.getSnapshot(), {
      target: 'work-pets-office', kind: 'rightbar', tabId: 'tab-1', sessionId: 'session-1', view: 'plugins', scrollTop: 321,
    })
    const rightbar = {
      active: () => ({ kind: 'work-pets-office', id: 'tab-1' }),
      isExpanded: () => true,
      mounted: { getSnapshot: () => 'session-1' },
    }
    assert.equal(rightbarTargetActive(rightbar, returnStore.getSnapshot()), true)
    returnStore.sync(null, true)
    assert.equal(returnStore.getSnapshot().target, 'work-pets-office', 'rightbar target stays while the opened tab remains active')
    assert.equal(rightbarTargetActive({ ...rightbar, active: () => ({ kind: 'files', id: 'tab-2' }) }, returnStore.getSnapshot()), false, 'manual tab switch ends the target')
    assert.equal(rightbarTargetActive({ ...rightbar, active: () => ({ kind: 'work-pets-office', id: 'tab-2' }) }, returnStore.getSnapshot()), false, 'a different occurrence of the kind ends the target')
    assert.equal(rightbarTargetActive({ ...rightbar, isExpanded: () => false }, returnStore.getSnapshot()), false, 'collapsing the rightbar ends the target')
    assert.equal(rightbarTargetActive({ ...rightbar, mounted: { getSnapshot: () => 'session-2' } }, returnStore.getSnapshot()), false, 'a session change ends the target')
    assert.equal(rightbarTargetActive(null, returnStore.getSnapshot()), false, 'missing host state ends the target')
    assert.equal(rightbarTargetActive(rightbar, { target: 'harness-engines', view: 'plugins', scrollTop: 0 }), false, 'panel targets do not claim a rightbar')
    returnStore.sync(null, false)
    assert.equal(returnStore.getSnapshot().target, null, 'inactive rightbar clears the return action')
    returnStore.armRightbar('work-pets-office', 'tab-1', 'session-1', 'home', 0)
    returnStore.sync('rd-hub', true)
    assert.equal(returnStore.getSnapshot().target, null, 'manual main-panel navigation clears a rightbar return')
    returnStore.armRightbar('work-pets-office', 'tab-1', 'session-1', 'home', 0)
    returnStore.sync('workbench', true)
    assert.equal(returnStore.getSnapshot().target, null, 'returning to the workbench clears a rightbar return')
    off()
    assert.equal(changes >= 2, true)

    plugin.apply({
      effect(fn) { fn() },
      provide() {},
      locale: { register() {}, bind: () => key => key },
      slots: {
        inject(name, callback) { assert.ok(typeof name === 'string'); return callback() },
        register(definition) { registrations.push(definition); return () => {} },
      },
    })
    assert.equal(registrations.some(entry => entry.name === 'shell.overlay' && entry.id === 'dsh-workbench.return'), true)
  } finally {
    globalThis.window = savedWindow
  }
})
