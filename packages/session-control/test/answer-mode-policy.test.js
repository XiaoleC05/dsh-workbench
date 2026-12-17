import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as policy from '../src/answer-mode/policy.js'
const { MODES, normalizeMode, isMode, isRestrictedMode, isReadOnlyTool, toolDenial } = policy

const call = (name, args = {}) => ({ name, arguments: args })

test('answer modes expose two canonical ids and normalize legacy aliases', () => {
  assert.deepEqual(MODES.map(mode => [mode.id, mode.label]), [
    ['chat', '讨论'], ['agent', '执行'],
  ])
  assert.equal(Object.isFrozen(MODES), true)
  for (const mode of MODES) {
    assert.equal(Object.isFrozen(mode), true)
    assert.equal(isMode(mode.id), true)
    assert.ok(mode.description.length > 0)
  }
  assert.equal('modePrompt' in policy, false)
  assert.deepEqual(
    Object.fromEntries(['chat', 'plan', 'debug', 'agent'].map(value => [value, normalizeMode(value)])),
    { chat: 'chat', plan: 'chat', debug: 'agent', agent: 'agent' },
  )
  for (const value of [undefined, null, {}, 'CHAT', 'conversation', 'agent ', '__proto__', 'constructor', '']) {
    assert.equal(normalizeMode(value), null)
    assert.equal(isMode(value), false)
    assert.equal(isRestrictedMode(value), false)
    assert.match(toolDenial(value, call('read', { file_path: 'a.txt' })), /状态无效/)
  }
  assert.equal(isRestrictedMode('chat'), true)
  assert.equal(isRestrictedMode('plan'), true)
  assert.equal(isRestrictedMode('debug'), false)
  assert.equal(isRestrictedMode('agent'), false)
})

test('discussion and legacy plan admit the verified read-only native tools', () => {
  const reads = [
    call('read', { file_path: 'src/index.js', offset: 1, limit: 50 }),
    call('glob', { pattern: '**/*.js', path: 'src' }),
    call('grep', { pattern: 'TODO', path: 'src', include: '*.js' }),
    call('web_search', { queries: ['API documentation'] }),
    call('ask_user_question', { questions: [{ id: 'q1', header: '范围', question: '选哪个？', options: [{ label: 'A' }, { label: 'B' }] }] }),
  ]
  for (const mode of ['chat', 'plan']) {
    for (const exec of reads) assert.equal(toolDenial(mode, exec), undefined, mode + ': ' + exec.name)
  }
})

test('read-only modes disable arbitrary URL fetching including DNS aliases for local endpoints', () => {
  assert.equal(isReadOnlyTool('read'), true)
  assert.equal(isReadOnlyTool('run_code'), false)
  for (const mode of ['chat', 'plan']) {
    for (const url of [
      'http://example.com', 'https://localhost/', 'https://localhost./',
      'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/',
      'https://10.0.0.1/', 'https://api.local/', 'https://api.internal/',
      'https://app.localhost/', 'https://user:pass@example.com/', 'https://example.com:8443/',
    ]) assert.equal(typeof toolDenial(mode, call('web_fetch', { url })), 'string', url)
    for (const url of ['https://example.com/docs', 'https://127.0.0.1.nip.io/', 'https://localtest.me/']) {
      assert.equal(typeof toolDenial(mode, call('web_fetch', { url })), 'string')
    }
    assert.equal(isReadOnlyTool('web_fetch'), false)
  }
})

test('read-only modes deny mutation, code execution, automation, delegation and unknown tools', () => {
  const forbidden = [
    'write', 'edit', 'delete', 'remove', 'apply_patch', 'move', 'copy', 'download',
    'bash', 'pwsh', 'shell', 'exec_command', 'python', 'run_code', 'cua_run_code',
    'browser', 'computer', 'spawn_agent', 'subagent', 'agent_team', 'plugin_manager',
    'MCP_read', 'mcp__filesystem__read', 'functions.read', 'tool_read', 'exit_plan_mode',
    'read_image', 'ls', 'list_directory', 'new_plugin_read', '',
  ]
  for (const mode of ['chat', 'plan']) {
    for (const name of forbidden) {
      const denied = toolDenial(mode, call(name, { command: 'echo harmless', file_path: 'a.txt' }))
      assert.equal(typeof denied, 'string', mode + ': ' + name)
      assert.match(denied, /讨论模式/)
      assert.match(denied, /切换到执行/)
    }
    for (const exec of [undefined, {}, { name: 'read' }, call('read', null), call('read', []), call('read', '{}')]) {
      assert.equal(typeof toolDenial(mode, exec), 'string')
    }
  }
})

test('read-only tools cannot receive save, download, execution or namespace override arguments', () => {
  for (const mode of ['chat', 'plan']) {
    for (const key of ['save', 'download', 'output', 'output_path', 'command', 'code', 'host', 'action']) {
      for (const exec of [
        call('read', { file_path: 'a.txt', [key]: 'out.txt' }),
        call('glob', { pattern: '*', [key]: 'out.txt' }),
        call('grep', { pattern: 'x', [key]: 'out.txt' }),
        call('web_search', { queries: ['docs'], [key]: 'out.txt' }),
        call('web_fetch', { url: 'https://example.com', [key]: 'out.txt' }),
      ]) assert.equal(typeof toolDenial(mode, exec), 'string', mode + ': ' + exec.name + '.' + key)
    }
    for (const url of ['file:///C:/test.txt', 'javascript:alert(1)', 'data:text/plain,test', 'not-a-url', undefined]) {
      assert.equal(typeof toolDenial(mode, call('web_fetch', { url })), 'string')
    }
  }
})

test('retired confluence tools and recall stay denied in read-only modes', () => {
  for (const mode of ['chat', 'plan']) {
    for (const name of ['confluence_board', 'confluence_context', 'confluence_profile', 'confluence_memory', 'confluence_style', 'confluence_inbox', 'confluence_send', 'confluence_recall', 'persona_profile']) {
      for (const action of ['get', 'list', 'read', 'set', 'delete', 'export', 'import', 'send', 'promote']) {
        assert.equal(typeof toolDenial(mode, call(name, { action })), 'string', mode + ': ' + name + '.' + action)
      }
    }
    assert.equal(typeof toolDenial(mode, call('confluence_recall', { query: 'decision', outDir: 'backup' })), 'string')
    assert.equal(isReadOnlyTool('confluence_recall'), false)
  }
})

test('a read-only request remains denied when nested inside a PTC program', () => {
  const nestedWrite = {
    ...call('write', { file_path: 'a.txt', content: 'change' }),
    parent: { token: 'program-token' }, rootCallId: 'run-code-call',
  }
  for (const mode of ['chat', 'plan']) {
    assert.equal(typeof toolDenial(mode, nestedWrite), 'string')
    assert.equal(typeof toolDenial(mode, call('run_code', { code: "await tools.read({file_path:'a.txt'})" })), 'string')
  }
})

test('discussion allows free-form questions and questionnaires without the removed plan-only rule', () => {
  const questionnaire = call('ask_user_question', {
    questions: [{
      id: 'scope', header: '范围', question: '本次覆盖哪些页面？',
      options: [{ label: '当前页面（推荐）', description: '先验证主要流程。' }, { label: '全部页面', description: '一次统一。' }],
      multi_select: false,
    }],
    timeout: -1,
  })
  const freeform = call('ask_user_question', { questions: [{ id: 'detail', question: '补充要求？' }] })
  assert.equal(toolDenial('chat', questionnaire), undefined)
  assert.equal(toolDenial('plan', questionnaire), undefined)
  assert.equal(toolDenial('chat', freeform), undefined)
  assert.equal(toolDenial('plan', freeform), undefined)
})

test('execution and legacy debug preserve all existing tool capabilities', () => {
  for (const mode of ['agent', 'debug']) {
    for (const exec of [call('write', { file_path: 'a.txt' }), call('run_code'), call('spawn_agent'), call('new_plugin_tool'), call('exit_plan_mode'), undefined]) {
      assert.equal(toolDenial(mode, exec), undefined)
    }
  }
})
