/**
 * vendored 卡片模块的槽位契约：宿主自己也注册 agent-presets（priority 0），
 * 我们必须以不同优先级 shadow，否则槽位系统抛错、整个客户端模块同步失败。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const cards = readFileSync(join(root, 'client-sources', 'cards.js'), 'utf8')
const client = readFileSync(join(root, 'client.js'), 'utf8')

test('settings.section 注册带 priority:-1，shadow 宿主的 priority 0', () => {
  const at = cards.indexOf('id:`agent-presets`')
  assert.ok(at > 0, '缺少 agent-presets 注册')
  const region = cards.slice(at - 120, at + 160)
  assert.match(region, /priority:-1/u, '同优先级注册会被槽位系统拒绝')
})

test('不重复注册宿主仍提供的表面', () => {
  for (const surface of ['conversation.hero.agentPreset', 'conversation.session.header.actions', 'plugins.add.actions', 'conversation.input.left']) {
    assert.equal(cards.includes(surface), false, `重复表面注册：${surface}`)
  }
})

test('模块 id 与 locale 命名空间自有，不冒用宿主', () => {
  assert.ok(cards.includes('load({id:`@local/dsh-rd-mode-cards`'))
  assert.equal(cards.includes('settings.agentPreset'), false)
  assert.ok(cards.includes('settings.rdPreset'))
})

test('rd 指南与放宽的 trust 门都在', () => {
  assert.ok(cards.includes('[`rd`,{name:'))
  assert.match(cards, /trust===`system`\|\|id===`rd`/u)
})

test('合并产物 client.js 带上同样的 priority shadow', () => {
  assert.match(client, /priority:-1/u)
})
