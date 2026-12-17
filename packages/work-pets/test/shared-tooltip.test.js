import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const built = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

test('the work-pets bundle carries the shared Tooltip source and CSS', () => {
  assert.ok(built.includes('function createTooltip(React)'))
  assert.ok(built.includes('function placeTooltip(input)'))
  assert.ok(built.includes('.dsh-tooltip{'))
  assert.ok(built.includes('const OfficeTooltip = officeTooltip.Tooltip'))
})

test('the door and seat controls use OfficeTooltip while keeping their aria-label', () => {
  assert.ok(built.includes("h(OfficeTooltip, { label, side: 'bottom', align: 'center', delayMs: 250, maxWidth: 220 },"))
  assert.ok(built.includes("children.push(h(OfficeTooltip, {"))
  assert.ok(built.includes("key: 'button', label, side: 'top', align: 'center', delayMs: 250, maxWidth: 260,"))
  assert.ok(built.includes("'aria-label': t('tabTitle'), 'aria-pressed': isVisible,"))
  assert.ok(built.includes("'aria-label': label, 'data-selected': selected ? 'true' : undefined,"))
  assert.equal(/\btitle:\s*label\b/.test(built), false, 'migrated seat and door controls no longer set a native title')
})

test('the shared tooltip is local: no host UI import or body portal is added', () => {
  assert.equal(built.includes('createPortal'), false)
  assert.equal(built.includes('document.body'), false)
  assert.equal(built.includes('@deepseek-ai/dsh-client-ui-primitives'), false, 'work-pets does not load host UI components')
})
