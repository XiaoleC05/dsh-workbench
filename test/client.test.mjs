import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('the animal office entry opens the dedicated rightbar tab', () => {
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

test('workbench copy separates missing and disabled plugins and drops repeated stats and dead keys', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /enabledCount \+ '\/' \+ items\.length/, 'the home enabled ratio uses all managed plugins as denominator')
  assert.match(client, /function unavailableKey\(item\) \{\s+return item !== null && item !== undefined && item\.installed === true \? 'openDisabled' : 'openMissing';/)
  assert.equal(client.includes("t('openUnavailable')"), false)
  assert.match(client, /openMissing: '插件尚未安装，请到插件管理安装。'/)
  assert.match(client, /openDisabled: '插件已停用，请到插件管理启用。'/)
  assert.match(client, /openMissing: 'This plugin is not installed\. Install it in plugin management first\.'/)
  assert.match(client, /openDisabled: 'This plugin is disabled\. Enable it in plugin management first\.'/)
  assert.match(client, /t\(item\?\.installed \? 'disabled' : 'notInstalled'\)/)
  for (const key of ['homeHint', 'fDiagnostics', 'fDiagnosticsD', 'availableTag', 'unavailableTag', 'providerMissing', 'detailsLabel', 'openUnavailable']) {
    assert.equal(client.includes(key + ':'), false, 'dead locale key remains: ' + key)
  }
  assert.equal(client.includes("'DSH ' + data.runtimeVersion"), false, 'runtime version is no longer duplicated outside app management')
  assert.equal(client.includes("'Workbench ' + (data?.workbenchVersion"), false, 'workbench version is no longer duplicated outside app management')
  assert.equal((client.match(/data\?\.runtimeVersion \|\| '—'/g) || []).length, 1)
  assert.equal((client.match(/data\?\.workbenchVersion \? 'v'/g) || []).length, 1)
  assert.equal((client.match(/t\('diagnosticsHint'\)/g) || []).length, 1, 'diagnostics hint renders once')
  assert.equal((client.match(/t\('noPluginErrors'\)/g) || []).length, 1, 'the plugin-error note is not reused for providers')
  assert.equal(client.includes('providerErrors'), false)
  assert.equal(client.includes("h('span', { style: S.badge(provider.ok ? 'info' : 'error') }"), false, 'healthy provider cards carry no badge')
  assert.match(client, /!provider\.ok \? h\('span', \{ style: S\.badge\('error'\) \}, t\('healthError'\)\) : null/)
  assert.match(client, /restartMissing: '当前桌面版本未提供重启入口，可从托盘菜单选择“重启应用与 Host”，或退出后重新打开。'/)
  assert.match(client, /restartMissing: 'This desktop version has no restart entry\. Choose “Restart App and Host” from the tray menu, or quit and reopen the app\.'/)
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
  assert.equal(manifest.version, '0.4.0-alpha.2')
  assert.equal(manifest.engines.dsh, '^0.4.0-alpha.2')
  assert.match(client, /inject: \['slots', 'layout', 'locale', 'remote'\]/)
  assert.equal(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-api-remotes'), true)
  assert.match(client, /ctx\.remote\.\$on\('plugin-manager\/changed'/)
  assert.match(client, /ctx\.on\('connection\/reset'/)
  assert.match(client, /partialEnabled: '部分启用'/)
  assert.match(client, /restartPending: '待重启生效'/)
  assert.match(client, /activation: '启用状态'/)
  assert.match(client, /void Promise\.all\(\[refreshState\(\)\.catch\(\(\) => \{\}\), loadOverview\(\)\]\)/)
})

test('workbench distinguishes activation phases, read-only reasons and optional plugin manager navigation', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /activationUnknown: '状态未知', activationPending: '待生效', activationStarting: '生效中', activationFailed: '启动失败'/)
  assert.match(client, /activationUnknown: 'Status unknown', activationPending: 'Pending activation', activationStarting: 'Activation in progress', activationFailed: 'Activation failed'/)
  assert.match(client, /toggleOverridden: '切换被 profile 中的更高层设置覆盖，未生效。', toggleCancelled: '切换已取消，未生效。'/)
  assert.match(client, /toggleOverridden: 'The switch is overridden by a higher-priority profile setting and did not take effect\.'/)
  assert.match(client, /if \(application === 'overridden'\) setNotice\(t\('toggleOverridden'\)\)/)
  assert.match(client, /else if \(application === 'cancelled'\) setNotice\(t\('toggleCancelled'\)\)/)
  assert.match(client, /if \(item\.stateUnknown\) return \{ tone: 'muted', label: t\('activationUnknown'\) \}/)
  assert.match(client, /if \(item\.activationPhase === 'starting'\) return \{ tone: 'info', label: t\('activationStarting'\) \}/)
  assert.match(client, /if \(item\.activationPhase === 'pending'\) return \{ tone: 'info', label: t\('activationPending'\) \}/)
  assert.match(client, /if \(item\.activationPhase === 'failed'\) return \{ tone: 'error', label: t\('activationFailed'\) \}/)
  assert.match(client, /disabled: Boolean\(busy\) \|\| itemBusy \|\| readOnly/)
  assert.match(client, /title: readOnlyText \|\| \(item\.enabled \? t\('disabled'\) : t\('enabled'\)\)/)
  assert.match(client, /readOnly \? h\('p', \{ style: S\.rowDesc \}, readOnlyText\) : null/)
  assert.match(client, /readOnlyReasonText\(item\.readOnlyReason, t\)/)
  assert.match(client, /ctx\.get\('pluginNavigation'\)/)
  assert.equal(client.includes("inject: ['pluginNavigation']"), false)
  assert.match(client, /typeof service\.openBundle === 'function'/)
  assert.match(client, /pluginNavigation\.openBundle\(item\.bundleName\)/)
  assert.match(client, /const showManagerLink = pluginNavigation !== null && needsPluginManager\(item\)/)
  assert.match(client, /t\('viewInPluginManager'\)/)
  assert.match(client, /item\.stateUnknown \? \{ tone: 'muted', key: 'activationUnknown' \}/)
  assert.match(client, /item\.activationPhase === 'pending' \? \{ tone: 'info', key: 'activationPending' \}/)
  assert.match(client, /item\.activationPhase === 'starting' \? \{ tone: 'info', key: 'activationStarting' \}/)
  assert.match(client, /item\.activationPhase === 'failed' \? \{ tone: 'error', key: 'activationFailed' \}/)
})

test('the retired quick-prompt plugin is gone from the catalog and home', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  assert.equal(catalog.includes('"id": "input-studio"'), false)
  assert.equal(catalog.includes('"repository": "XiaoleC05/dsh-input-studio"'), false)
  assert.equal(catalog.includes('"title": "快捷提问"'), false)
  for (const text of ['input-studio', 'fInput', 'inputStudioNavigation', '快捷提问', 'Quick prompts']) {
    assert.equal(client.includes(text), false, text + ' should be removed')
  }
})

test('the retired personalization plugin is gone from the catalog and home', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  assert.equal(catalog.includes('"id": "personalization"'), false)
  assert.equal(catalog.includes('"bundleName": "dsh-personalization"'), false)
  assert.equal(catalog.includes('"repository": "XiaoleC05/dsh-personalization"'), false)
  assert.equal(catalog.includes('"title": "个性化"'), false)
  for (const text of ['personalization', 'fPersonal', 'personalizationNavigation', '个性化', 'Personalization', '画像、规则卡', 'Profile, rule cards']) {
    assert.equal(client.includes(text), false, text + ' should be removed')
  }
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
    const { returnStore, activationInfo, healthLabel, readOnlyReasonText, needsPluginManager, pluginNavigationOf, canOpenItem, unavailableKey, summaryRows, rightbarTargetActive, STRINGS } = plugin.__test
    const t = key => key
    assert.equal(activationInfo({ installed: true, enabled: true, pendingRestart: false, partial: false }, t).label, 'enabled')
    assert.equal(activationInfo({ installed: true, enabled: true, partial: true, enabledRowCount: 2, rowCount: 5 }, t).label, 'partialEnabled (2/5)')
    assert.equal(activationInfo({ installed: true, enabled: true, partial: true, enabledRowCount: 2, activeRowCount: 0, rowCount: 2 }, t).label, 'partialEnabled (0/2)')
    assert.equal(activationInfo({ installed: true, enabled: true, pendingRestart: true, partial: false }, t).label, 'restartPending')
    assert.equal(activationInfo({ installed: true, enabled: false, pendingRestart: false, partial: false }, t).label, 'disabled')
    assert.equal(activationInfo({ installed: true, enabled: true, error: 'boom', pendingRestart: false, partial: false }, t).label, 'healthError')
    assert.equal(activationInfo({ installed: true, enabled: true, stateUnknown: true, pendingRestart: false, partial: false }, t).label, 'activationUnknown')
    assert.equal(activationInfo({ installed: true, enabled: true, activationPhase: 'pending', pendingRestart: false, partial: false }, t).label, 'activationPending')
    assert.equal(activationInfo({ installed: true, enabled: true, activationPhase: 'starting', pendingRestart: false, partial: false }, t).label, 'activationStarting')
    assert.equal(activationInfo({ installed: true, enabled: true, activationPhase: 'failed', pendingRestart: false, partial: false }, t).label, 'activationFailed')
    assert.equal(activationInfo({ installed: true, enabled: true, activationPhase: 'starting', pendingRestart: true, partial: false }, t).label, 'restartPending')
    assert.equal(healthLabel({ health: 'unknown' }, t), 'activationUnknown')
    assert.equal(healthLabel({ health: 'pending' }, t), 'activationPending')
    assert.equal(healthLabel({ health: 'starting' }, t), 'activationStarting')
    assert.equal(healthLabel({ health: 'failed' }, t), 'activationFailed')
    assert.equal(healthLabel({ health: 'error' }, t), 'healthError')
    assert.equal(readOnlyReasonText('management-required', t), 'readOnlyManagementRequired')
    assert.equal(readOnlyReasonText('unaddressable', t), 'readOnlyUnaddressable')
    assert.equal(readOnlyReasonText('something-else', t), 'readOnlyUnknown')
    assert.equal(needsPluginManager({ partial: true }), true)
    assert.equal(needsPluginManager({ stateUnknown: true }), true)
    assert.equal(needsPluginManager({ activationPhase: 'pending' }), true)
    assert.equal(needsPluginManager({ activationPhase: 'starting' }), true)
    assert.equal(needsPluginManager({ activationPhase: 'failed' }), true)
    assert.equal(needsPluginManager({ readOnlyReason: 'management-required' }), true)
    assert.equal(needsPluginManager({ installed: true, enabled: true, partial: false, activationPhase: 'active' }), false)
    assert.equal(pluginNavigationOf(undefined), null)
    assert.equal(pluginNavigationOf({ get: () => null }), null)
    assert.equal(pluginNavigationOf({ get: () => ({}) }), null)
    const opened = []
    const navigationService = { openBundle(name) { opened.push(name); return true } }
    const navigationContext = { get: name => name === 'pluginNavigation' ? navigationService : null }
    assert.equal(pluginNavigationOf(navigationContext), navigationService)
    pluginNavigationOf(navigationContext).openBundle('dsh-workbench')
    assert.deepEqual(opened, ['dsh-workbench'])
    assert.equal(pluginNavigationOf({ pluginNavigation: navigationService }), navigationService)
    assert.equal(pluginNavigationOf({ get() { throw new Error('not injected') } }), null)
    assert.equal(canOpenItem({ installed: true, enabled: true, panelId: null, rightbar: false, action: 'conversation' }), true)
    assert.equal(canOpenItem({ installed: true, enabled: false, panelId: null, rightbar: false, action: 'conversation' }), false)
    assert.equal(canOpenItem({ installed: true, enabled: true, panelId: null, rightbar: false, action: null }), false)
    assert.equal(unavailableKey({ installed: false, enabled: false }), 'openMissing')
    assert.equal(unavailableKey({ installed: true, enabled: false }), 'openDisabled')
    assert.equal(unavailableKey(null), 'openMissing')
    for (const locale of ['zh', 'en']) {
      assert.equal(typeof STRINGS[locale].openMissing, 'string')
      assert.equal(typeof STRINGS[locale].openDisabled, 'string')
      for (const key of ['activationUnknown', 'activationPending', 'activationStarting', 'activationFailed', 'toggleOverridden', 'toggleCancelled', 'readOnlyManagementRequired', 'readOnlyUnaddressable', 'readOnlyUnknown', 'viewInPluginManager']) {
        assert.equal(typeof STRINGS[locale][key], 'string')
      }
      for (const key of ['homeHint', 'fDiagnostics', 'fDiagnosticsD', 'availableTag', 'unavailableTag', 'providerMissing', 'detailsLabel', 'openUnavailable']) {
        assert.equal(key in STRINGS[locale], false, 'dead locale key remains: ' + locale + '.' + key)
      }
    }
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

test('the catalog includes the skills console and uses the updated animal office name', () => {
  const catalog = readFileSync(new URL('../lib/catalog.js', import.meta.url), 'utf8')
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(catalog, /"id": "skills"/)
  assert.match(catalog, /"bundleName": "@local\/dsh-skills-console"/)
  assert.match(catalog, /"panelId": "skills-console"/)
  assert.match(catalog, /"tagPrefix": "skills-v"/)
  assert.match(catalog, /"assetPrefix": "local-dsh-skills-console-"/)
  assert.match(catalog, /"title": "动物办公室"/)
  assert.equal(catalog.includes('"title": "像素办公室"'), false)
  assert.match(client, /fSkills: '技能库', fSkillsD: '本地技能的新建、编辑、导入、导出与多来源管理。'/)
  assert.match(client, /fPets: '动物办公室', fPetsD: '右栏 2\.5D 动物办公室、值班台与会话导航。'/)
  assert.match(client, /\{ key: 'fSkills', desc: 'fSkillsD', pluginId: 'skills', panelId: 'skills-console' \}/)
  assert.match(client, /fSkills: \['/)
  assert.match(client, /'skills': 'fSkills'/)
  assert.equal(client.includes("fPets: '像素办公室'"), false)
})

test('plugin management offers manual import backed by the owner-guarded API', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const host = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.match(host, /registerRoute\('import', \['POST'\]/)
  assert.match(host, /return manager\.importPlugin\(body\)/)
  assert.match(client, /function importPanel\(\) \{/)
  assert.match(client, /importPanel\(\),/)
  assert.match(client, /await call\('\/import', \{ method: 'POST', body: fields \}\)/)
  assert.match(client, /wb\.importPlugin\(\{/)
  assert.match(client, /importTitle: '导入插件'/)
  assert.match(client, /importTitle: 'Import plugin'/)
  assert.match(client, /importCandidate: '已安装但未纳管'/)
  assert.match(client, /candidate\.suggestedId/)
  assert.match(client, /candidate\.suggestedAssetPrefix/)
  assert.match(client, /disabled: Boolean\(busy\)/, 'candidate fill buttons honor the shared busy state')
})
