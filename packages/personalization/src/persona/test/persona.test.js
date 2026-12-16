import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'

import { DEFAULTS, resolveConfig, publicConfig } from '../lib/config.js'
import { JournalStore } from '../lib/store.js'
import { createRedactor } from '../lib/redact.js'
import { ProfileService } from '../lib/profile.js'
import { StyleService } from '../lib/style.js'
import { PersonaFacade } from '../lib/facade.js'
import * as persona from '../index.js'

const dirs = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function fixture(raw = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'assist-persona-'))
  dirs.push(dir)
  const { config } = resolveConfig({ ...raw, store: { ...(raw.store || {}), dir, watch: false, pollMs: 1000 } })
  const logger = { debug() {}, info() {}, warn() {}, error() {} }
  const store = new JournalStore({ config, logger })
  const redactor = createRedactor(config, { logger })
  const profile = new ProfileService({ store, config, redactor, logger })
  const style = new StyleService({ store, config, redactor, logger })
  const facade = new PersonaFacade({ store, profile, style, logger })
  return { dir, config, store, profile, style, facade }
}

test('persona config keeps only journal, profile, rule cards and redaction', () => {
  assert.deepEqual(Object.keys(DEFAULTS).sort(), ['enabled', 'privacy', 'profile', 'store', 'style'])
  const { config } = resolveConfig({
    bus: { enabled: true }, memory: { autoCapture: 'candidate' }, recall: { enabled: true },
    profile: { maxFacts: 12 }, style: { maxRules: 7 }, store: { maxOpenWorkspaces: 3 }, privacy: { redact: false },
  })
  assert.equal(config.profile.maxFacts, 12)
  assert.equal(config.style.maxRules, 7)
  assert.equal(config.store.maxOpenWorkspaces, 3)
  assert.equal(config.privacy.redact, false)
  assert.equal('bus' in config, false)
  assert.equal('memory' in config, false)
  assert.equal('recall' in config, false)
  assert.equal(JSON.stringify(publicConfig(config)).includes('candidate'), false)
})

test('profile facts persist, inject and can be forgotten', async () => {
  const ui = fixture()
  await ui.facade.writeProfile({ action: 'set', section: 'communication', key: 'answer.language', value: '中文', confidence: 0.9 })
  await ui.facade.writeProfile({ action: 'set', section: 'taste', key: 'output', value: '给可执行步骤' })
  const listed = await ui.facade.list()
  assert.equal(listed.stats.facts, 2)
  assert.equal(listed.facts.find(fact => fact.key === 'answer.language').value, '中文')
  const rendered = ui.facade.profileRender()
  assert.match(rendered, /^<persona-profile/u)
  assert.match(rendered, /answer\.language/)
  assert.match(rendered, /给可执行步骤/)
  assert.equal(rendered.includes('confluence-profile'), false)

  await ui.facade.writeProfile({ action: 'forget', section: 'taste', key: 'output' })
  assert.equal((await ui.facade.list()).stats.facts, 1)
  await ui.store.close()
})

test('rule cards support set, disable, enable, remove and batch deletion', async () => {
  const ui = fixture()
  await ui.facade.writeStyle({ action: 'set', channel: 'chat', area: 'tone', key: 'brief', title: '短句', rule: '一句话说完，再给证据', tags: ['tone'] })
  await ui.facade.writeStyle({ action: 'set', channel: 'engineering', area: 'comment', key: 'why', title: '注释写原因', rule: '注释只写为什么' })
  let listed = await ui.facade.list()
  assert.equal(listed.stats.styles, 2)
  assert.equal(listed.stats.activeStyles, 2)
  assert.match(ui.facade.styleRender(), /^<persona-style-cards/u)
  assert.match(ui.facade.styleRender(), /一句话说完/)

  await ui.facade.writeStyle({ action: 'disable', channel: 'chat', key: 'brief' })
  listed = await ui.facade.list()
  assert.equal(listed.styles.find(style => style.key === 'brief').enabled, false)
  assert.equal(ui.facade.styleRender().includes('一句话说完'), false)
  await ui.facade.writeStyle({ action: 'enable', channel: 'chat', key: 'brief' })
  assert.equal((await ui.facade.list()).styles.find(style => style.key === 'brief').enabled, true)

  const batch = await ui.facade.batchStyle('remove', [{ channel: 'chat', key: 'brief' }, { channel: 'engineering', key: 'why' }, { channel: 'chat', key: 'missing' }])
  assert.equal(batch.updated, 2)
  assert.equal(batch.failed, 1)
  assert.deepEqual((await ui.facade.list()).styles.map(style => style.enabled), [false, false])
  await ui.store.close()
})

test('rule cards persist normalized Unicode tags and reject malformed or excess labels', async () => {
  const ui = fixture()
  await ui.facade.writeStyle({
    action: 'set', channel: 'chat', area: 'tone', key: 'unicode-tags', title: '中文标签', rule: '先结论后解释。',
    tags: ['语气', '结构', ' Custom_Tag ', 'custom_tag', '方式-2', 'e\u0301', '汉'.repeat(32)],
  })
  let listed = await ui.facade.list()
  assert.deepEqual(listed.styles[0].tags, ['语气', '结构', 'custom_tag', '方式-2', 'e\u0301', '汉'.repeat(32)])
  assert.match(ui.facade.styleRender(), /先结论后解释/)

  for (const invalid of [['含 空格'], ['-开头'], ['emoji😀'], ['v1.0'], ['汉'.repeat(33)], [''], [42], '语气', Array.from({ length: 9 }, (_, index) => `标签${index}`)]) {
    await assert.rejects(
      () => ui.facade.writeStyle({ action: 'set', channel: 'chat', area: 'tone', key: 'unicode-tags', title: '中文标签', rule: '先结论后解释。', tags: invalid }),
      error => error.code === 'BAD_ARGUMENT',
      `invalid tags must fail: ${JSON.stringify(invalid)}`,
    )
  }
  listed = await ui.facade.list()
  assert.equal(listed.styles[0].title, '中文标签', 'rejected writes leave the existing card intact')
  assert.deepEqual(listed.styles[0].tags, ['语气', '结构', 'custom_tag', '方式-2', 'e\u0301', '汉'.repeat(32)])

  await ui.facade.writeStyle({
    action: 'set', channel: 'chat', area: 'tone', key: 'boundary-tags', title: '边界', rule: '保留边界值。',
    tags: [...Array.from({ length: 8 }, (_, index) => `标签${index}`), '标签0'],
  })
  assert.equal((await ui.facade.list()).styles.find(style => style.key === 'boundary-tags').tags.length, 8)
  await ui.store.close()
})

test('the route serves panel data and writes through POST only', async () => {
  const home = mkdtempSync(join(tmpdir(), 'assist-persona-route-'))
  dirs.push(home)
  const routes = new Map()
  const ctx = {
    get(name) {
      if (name === 'webServer') return { register(route) { routes.set(route.path, route.handler); return () => {} } }
      return undefined
    },
    effect: fn => fn(),
    logger: { info() {}, warn() {}, error() {} },
  }
  const service = persona.apply(ctx, { store: { dir: home, watch: false, pollMs: 1000 } })
  assert.ok(routes.has('/assist-suite/persona'))
  const call = async (method, body) => {
    const response = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v }, end(t) { if (typeof t === 'string') this.body += t } }
    await routes.get('/assist-suite/persona')({
      method, url: '/assist-suite/persona', headers: {},
      async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) },
    }, response, { signal: new AbortController().signal })
    return response
  }
  const empty = await call('GET')
  assert.equal(empty.statusCode, 200)
  assert.equal(JSON.parse(empty.body).data.stats.facts, 0)
  const written = await call('POST', { action: 'set', section: 'communication', key: 'style', value: '结论先行' })
  assert.equal(written.statusCode, 200)
  const payload = JSON.parse(written.body)
  assert.equal(payload.ok, true)
  assert.equal(payload.data.stats.facts, 1)
  assert.equal(payload.data.result.action, 'set')
  const card = await call('POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'cn', title: '直接', rule: '先说结论。', tags: ['语气', '结构'] })
  assert.equal(card.statusCode, 200)
  assert.deepEqual(JSON.parse(card.body).data.styles.find(style => style.key === 'cn').tags, ['语气', '结构'])
  const rejectedCard = await call('POST', { action: 'set', target: 'style', channel: 'chat', area: 'tone', key: 'cn', title: '直接', rule: '先说结论。', tags: ['语气', '含 空格'] })
  assert.equal(rejectedCard.statusCode, 400)
  assert.equal(JSON.parse(rejectedCard.body).error.code, 'BAD_ARGUMENT')
  const afterRejected = JSON.parse((await call('GET')).body).data.styles.find(style => style.key === 'cn')
  assert.deepEqual(afterRejected.tags, ['语气', '结构'])
  const bad = await call('POST', { action: 'promote', target: 'style' })
  assert.equal(bad.statusCode, 400)
  const aborted = await call('GET')
  assert.equal(aborted.statusCode, 200)
  service.dispose()
})
