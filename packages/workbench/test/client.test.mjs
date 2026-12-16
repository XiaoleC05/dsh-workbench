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
