// Execute the generated client.js the way the host module loader does.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('the built module exposes one quick-prompts client that registers only the remaining surfaces', async () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  let captured = null
  const fakeWindow = {
    __ModuleLoader__: { load(definition) { captured = definition } },
    localStorage: { removeItem() {} },
  }
  new Function('window', source)(fakeWindow)
  assert.ok(captured)
  assert.equal(captured.id, 'dsh-input-studio')
  assert.equal(typeof captured.factory, 'function')
  assert.equal(source.includes('function createTooltip(React)'), true, 'the shared Tooltip source is inlined')
  assert.equal(source.includes('function placeTooltip(input)'), true)
  assert.equal(source.includes('.dsh-tooltip{'), true, 'the shared Tooltip CSS travels with the bundle')
  assert.equal(source.includes('shared.tooltip = createTooltip(require("react"))'), true)
  assert.ok(source.includes("'aria-label': entry.label"))
  assert.equal(/\btitle:\s*entry\.text\b/.test(source), false, 'the migrated chip no longer uses a native title')

  const ReactStub = { Fragment: Symbol('Fragment'), createElement() { return null } }
  const plugin = captured.factory(function requireStub(name) {
    if (name === 'react') return ReactStub
    throw new Error('unexpected module: ' + name)
  })
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout'])
  assert.equal(typeof plugin.apply, 'function')

  const registrations = []
  const provided = {}
  const selected = []
  const fetched = []
  const ctx = {
    locale: { register() {}, bind() { return key => key } },
    slots: {
      inject(key, callback) { return callback() },
      register(definition, component) { registrations.push({ definition, component }); return () => {} },
    },
    effect(callback) { return callback() },
    provide(name, value) { provided[name] = value; return () => {} },
    get(name) { return name === 'layout' ? { selectPanel(id) { selected.push(id) } } : undefined },
  }
  const originalFetch = globalThis.fetch
  globalThis.fetch = async url => {
    fetched.push(String(url))
    if (String(url).endsWith('/input-studio/quick-prompts')) {
      return new Response(JSON.stringify({ ok: true, data: { quickPrompts: [{ label: '给个例子', text: '给一个具体例子。' }], version: '0.3.0' } }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: true, data: { features: [{ id: 'quickPrompts', enabled: true, locked: false }], catalog: [], persisted: true } }), { status: 200 })
  }
  try {
    assert.doesNotThrow(() => plugin.apply(ctx))
    await new Promise(resolve => setTimeout(resolve, 15))
  } finally {
    globalThis.fetch = originalFetch
  }
  const names = registrations.map(entry => entry.definition.name)
  assert.ok(names.includes('main'))
  assert.ok(names.includes('sidebar.panellist'))
  assert.ok(names.includes('conversation.chat.turnTail'))
  assert.equal(names.includes('conversation.input.right'), false, 'the optimize composer slot is no longer registered')
  assert.equal(registrations.length, 3)
  const main = registrations.find(entry => entry.definition.name === 'main')
  assert.equal(main.definition.key, 'input-studio')
  const turnTail = registrations.find(entry => entry.definition.name === 'conversation.chat.turnTail')
  assert.equal(turnTail.definition.id, 'input-studio-quick-prompts')
  assert.equal(turnTail.definition.order, 30)
  assert.equal(typeof provided.inputStudioNavigation.open, 'function')
  assert.deepEqual(provided.inputStudioNavigation.views, ['overview'])
  assert.equal(provided.inputStudioNavigation.panelId, 'input-studio')
  assert.equal(provided.inputStudioNavigation.open('overview'), 'overview')
  assert.equal(provided.inputStudioNavigation.open('optimize'), 'overview', 'legacy view ids fall back to overview')
  assert.equal(provided.inputStudioNavigation.open('voice'), 'overview')
  assert.equal(provided.inputStudioNavigation.getView(), 'overview')
  assert.deepEqual(selected, ['input-studio', 'input-studio', 'input-studio'])
  assert.equal(fakeWindow.__INPUT_STUDIO_FEATURES__ !== undefined, true, 'the feature store is created under its own window key')
  assert.equal(fakeWindow.__ASSIST_SUITE_FEATURES__, undefined)
  assert.ok(fetched.some(url => url.endsWith('/input-studio/quick-prompts')), 'the quick prompt catalog is fetched')
  assert.ok(fetched.some(url => url.endsWith('/input-studio/features')), 'the feature switch is fetched')
  assert.equal(fetched.some(url => url.includes('/pro-prompt')), false)
  assert.equal(fetched.some(url => url.includes('/voice') || url.includes('/optimize')), false)
  assert.equal(fakeWindow.__INPUT_STUDIO_FEATURES__.getSnapshot().status, 'ready')
})
