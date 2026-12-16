import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { toolCategory, leadingCategory, CATEGORY_PRIORITY } from '../src/host/tool-category.js'
import {
  classify, parseMcpName, dominantCategory, Category,
} from '../src/shared/tool-category.js'

// ---- host/tool-category.js ----

describe('toolCategory (host)', () => {
  it('terminal tools', () => {
    assert.equal(toolCategory('bash'), 'terminal')
    assert.equal(toolCategory('pwsh'), 'terminal')
  })
  it('read tools', () => {
    assert.equal(toolCategory('read'), 'read')
    assert.equal(toolCategory('glob'), 'read')
    assert.equal(toolCategory('grep'), 'read')
  })
  it('write tools', () => {
    assert.equal(toolCategory('write'), 'write')
    assert.equal(toolCategory('edit'), 'write')
  })
  it('net tools', () => {
    assert.equal(toolCategory('web_fetch'), 'net')
    assert.equal(toolCategory('web_search'), 'net')
  })
  it('MCP prefix stripped', () => {
    assert.equal(toolCategory('mcp__dsh__bash'), 'terminal')
    assert.equal(toolCategory('mcp__dsh__read'), 'read')
  })
  it('unknown → work', () => {
    assert.equal(toolCategory('some_custom_tool'), 'work')
  })
})

describe('leadingCategory', () => {
  it('empty → null', () => {
    assert.equal(leadingCategory([]), null)
  })
  it('terminal wins over read', () => {
    assert.equal(leadingCategory(['read', 'terminal']), 'terminal')
  })
  it('write over read', () => {
    assert.equal(leadingCategory(['read', 'write']), 'write')
  })
})

// ---- shared/tool-category.js (original) ----

describe('parseMcpName', () => {
  it('bare name', () => {
    assert.deepEqual(parseMcpName('read'), { server: undefined, base: 'read' })
  })
  it('single prefix', () => {
    assert.deepEqual(parseMcpName('mcp__github__create_issue'), { server: 'github', base: 'create_issue' })
  })
  it('nested prefix', () => {
    assert.deepEqual(parseMcpName('mcp__dsh__mcp__context7__query-docs'), { server: 'dsh', base: 'query-docs' })
  })
})

describe('classify (shared)', () => {
  it('read tools', () => {
    assert.equal(classify('read'), 'read')
    assert.equal(classify('mcp__dsh__read'), 'read')
  })
  it('search tools', () => {
    assert.equal(classify('glob'), 'search')
    assert.equal(classify('grep'), 'search')
  })
  it('write tools', () => {
    assert.equal(classify('write'), 'write')
    assert.equal(classify('edit'), 'write')
  })
  it('terminal tools', () => {
    assert.equal(classify('bash'), 'terminal')
    assert.equal(classify('pwsh'), 'terminal')
  })
  it('net tools', () => {
    assert.equal(classify('web_fetch'), 'net')
    assert.equal(classify('mcp__github__create_issue'), 'net')
  })
  it('unknown → work', () => {
    assert.equal(classify('some_custom_tool'), 'work')
  })
})

describe('dominantCategory (shared)', () => {
  it('empty → undefined', () => {
    assert.equal(dominantCategory(new Map()), undefined)
  })
  it('terminal wins', () => {
    assert.equal(dominantCategory(new Map([['a', 'read'], ['b', 'terminal']])), 'terminal')
  })
})
