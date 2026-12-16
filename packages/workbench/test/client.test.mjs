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
  assert.match(client, /groupChat: '对话与偏好'/)
  assert.match(client, /dshDesktop/)
  assert.match(client, /openFeature/)
})
test('client-side summary providers are exposed to plugins and merged into the overview', () => {
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.match(client, /const clientSummaryRegistry = \{/)
  assert.match(client, /ctx\.provide\('dshWorkbenchSummaries', clientSummaryRegistry\)/)
  assert.match(client, /const next = await mergeOverview\(await call\('\/overview'\)\)/)
})
