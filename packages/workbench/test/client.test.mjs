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
    const { returnStore } = plugin.__test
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
