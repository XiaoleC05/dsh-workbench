// Browser quick prompts: formal-answer gating, quoting, draft protection and submit receipts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTooltip } from '../../../shared/ui/tooltip/tooltip.js'

const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (callback, delay, ...args) => realSetTimeout(callback, delay > 100 ? 0 : delay, ...args)

const hooks = { values: [], index: 0, queued: [] }
const ReactStub = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) }
    if (children.length === 1) merged.children = children[0]
    else if (children.length > 1) merged.children = children
    return { type, props: merged, children }
  },
  useState(initial) {
    const slot = hooks.index; hooks.index += 1
    if (!(slot in hooks.values)) hooks.values[slot] = typeof initial === 'function' ? initial() : initial
    const setter = next => { hooks.values[slot] = typeof next === 'function' ? next(hooks.values[slot]) : next }
    return [hooks.values[slot], setter]
  },
  useRef(initial) {
    const slot = hooks.index; hooks.index += 1
    if (!(slot in hooks.values)) hooks.values[slot] = { current: initial }
    return hooks.values[slot]
  },
  useEffect(fn, deps) {
    const slot = hooks.index; hooks.index += 1
    const prev = hooks.values[slot]
    const changed = prev === undefined || deps === undefined || !prev.deps || deps.length !== prev.deps.length || deps.some((value, index) => !Object.is(value, prev.deps[index]))
    if (changed) hooks.queued.push({ slot, fn, deps })
  },
  useCallback(callback) { return callback },
  useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  cloneElement(element, props) {
    return { type: element.type, props: { ...element.props, ...props }, children: element.children }
  },
}

function walk(node, visit) {
  if (node === null || node === undefined || node === false) return
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return }
  if (typeof node === 'string' || typeof node === 'number') { visit({ text: String(node) }); return }
  if (typeof node.type === 'function') {
    if (node.type === ReactStub.Fragment) { walk(node.children, visit); return }
    visit(node)
    walk(node.type(node.props || {}), visit)
    return
  }
  visit(node)
  walk(node.children, visit)
}

function resetHooks() { hooks.values = []; hooks.index = 0; hooks.queued = [] }

/** Render one element; run effects and re-render after their setState calls. */
function render(element) {
  let nodes = []
  let texts = []
  for (let loop = 0; loop < 12; loop += 1) {
    hooks.index = 0
    hooks.queued = []
    nodes = []
    texts = []
    walk(element, node => { nodes.push(node); if (node.text !== undefined) texts.push(node.text) })
    const queued = hooks.queued
    hooks.queued = []
    if (queued.length === 0) break
    for (const item of queued) {
      const previous = hooks.values[item.slot]
      if (previous !== undefined && typeof previous.cleanup === 'function') { try { previous.cleanup() } catch { /* ignore */ } }
      let cleanup = null
      try { cleanup = item.fn() } catch { cleanup = null }
      hooks.values[item.slot] = { deps: item.deps, cleanup: typeof cleanup === 'function' ? cleanup : null }
    }
  }
  return { nodes, texts }
}

let captured = null
globalThis.window = {
  __ModuleLoader__: { load(definition) { captured = definition } },
  isSecureContext: true,
  localStorage: { removeItem() {} },
  addEventListener() {},
  removeEventListener() {},
}
const documentListeners = new Map()
globalThis.document = {
  querySelector() { return null },
  createElement() { return { dataset: {}, textContent: '' } },
  head: { appendChild() {} },
  addEventListener(type, listener) { if (!documentListeners.has(type)) documentListeners.set(type, new Set()); documentListeners.get(type).add(listener) },
  removeEventListener(type, listener) { documentListeners.get(type)?.delete(listener) },
}
await import('../src/client/studio.js')
const plugin = captured.factory(name => {
  if (name === 'react') return ReactStub
  throw new Error('unexpected module: ' + name)
}, { tooltip: createTooltip(ReactStub) })
const browser = plugin.__test

const PROMPTS = [
  { label: '先说结论', text: '先给结论，再给理由。' },
  { label: '给个例子', text: '给一个具体例子，说明它怎么用。' },
]

function jsonResponse(data) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })
}

function browserT(key, params) {
  let text = browser.STRINGS[key] || key
  if (params !== null && typeof params === 'object') {
    text = text.replace(/\{(\w+)\}/g, (match, name) => Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match)
  }
  return text
}

async function makeStudio(prompts = PROMPTS) {
  globalThis.fetch = async () => jsonResponse({ ok: true, data: { quickPrompts: prompts, version: '0.3.0' } })
  const studio = browser.createStudio()
  await studio.ensureLoaded()
  return studio
}

// Mirrors the Chat-owned TurnLocation data the turnTail slot receives.
function answerTurn(turn, options = {}) {
  const closing = options.closing === undefined
    ? { finalNode: { messageId: 'msg-' + turn, seq: 100 + turn }, blocks: [{ kind: 'text', text: options.text === undefined ? '第 ' + turn + ' 轮原回答' : options.text }] }
    : options.closing
  const data = options.data === undefined
    ? { get(key) { return key === 'turn-tail' ? { turn, seq: 100 + turn, closing } : undefined } }
    : options.data
  return { turn, status: options.status === undefined ? 'closed' : options.status, data }
}

function createInputHarness(initial = {}) {
  const input = {
    state: { draft: '', phase: 'plain', attachmentIds: [], draftRev: 1, ...initial },
    calls: [],
  }
  input.actions = {
    insertQuote(text, summary) {
      input.calls.push(['insertQuote', text, summary])
      if (input.state.phase !== 'plain') return false
      input.state = { ...input.state, draft: '> ' + text + '\n' + input.state.draft, draftRev: input.state.draftRev + 1 }
      return true
    },
    captureInsertion() {
      input.calls.push(['captureInsertion'])
      return { start: 0, end: 0, draftRev: input.state.draftRev }
    },
    insertText(text, span) {
      input.calls.push(['insertText', text, span.draftRev])
      if (input.state.phase !== 'plain' || span.draftRev !== input.state.draftRev) return false
      input.state = { ...input.state, draft: input.state.draft + text, draftRev: input.state.draftRev + 1 }
      return true
    },
    setDraft(text) {
      input.calls.push(['setDraft', text])
      input.state = { ...input.state, draft: text, draftRev: input.state.draftRev + 1 }
    },
    submit() {
      input.calls.push(['submit'])
      if (input.state.phase !== 'plain' || input.state.draft.trim() === '') return
      input.state = { ...input.state, phase: 'sending' }
    },
  }
  input.admit = () => { input.state = { ...input.state, phase: 'plain', draft: '', attachmentIds: [], draftRev: input.state.draftRev + 1 } }
  input.reject = () => { input.state = { ...input.state, phase: 'plain' } }
  return input
}

function quickElement(studio, input, options = {}) {
  return ReactStub.createElement(browser.QuickSuggestions, {
    studio,
    t: browserT,
    sessionId: 'sess-quick',
    inputActions: options.actions === undefined ? input.actions : options.actions,
    turn: options.turn === undefined ? answerTurn(2) : options.turn,
    useInput: selector => selector(options.input === undefined ? input.state : options.input),
  })
}

function labelsOf(nodes) {
  return nodes.filter(node => node.type === 'button' && node.props.className === 'pp-suggestion')
    .map(node => node.children.filter(child => child !== null && child !== undefined).join(''))
}
function buttonOf(nodes, className) {
  return nodes.find(node => node.type === 'button' && node.props.className === className)
}
function suggestionAnchor() {
  return {
    scrollWidth: 120, clientWidth: 120, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 100, right: 220, top: 700, bottom: 728, width: 120, height: 28 }),
  }
}
function keydownListeners() { return documentListeners.get('keydown')?.size ?? 0 }
function noticeText(nodes) {
  const toast = nodes.find(node => node.type === 'div' && typeof node.props.className === 'string' && node.props.className.includes('pp-toast'))
  if (toast === undefined) return ''
  return toast.children.filter(child => child !== null && child !== undefined).join('')
}

test('formal answers require a closed turn with durable closing text; verdicts read the published composer state', () => {
  const answer = browser.formalAnswerOfTurn(answerTurn(3))
  assert.deepEqual(answer, { turn: 3, messageId: 'msg-3', seq: 103, text: '第 3 轮原回答' })
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { status: 'open' })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { closing: null })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { closing: { finalNode: { seq: 9 }, blocks: [{ kind: 'text', text: '中断 partial' }] } })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { text: '   ' })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { closing: { finalNode: { messageId: 'm', seq: 9 }, blocks: [{ kind: 'tool' }] } })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { data: null })), null)
  assert.equal(browser.formalAnswerOfTurn(answerTurn(3, { data: { get() { throw new Error('not ready') } } })), null)
  assert.equal(browser.assistantAnswerText([{ kind: 'text', text: '甲' }, { kind: 'tool' }, { kind: 'text', text: '乙' }]), '甲乙')
  assert.equal(browser.quickInputStatus({ draft: '', phase: 'plain', attachmentIds: [] }), 'pec')
  assert.equal(browser.quickInputStatus({ draft: 'x', phase: 'sending', attachmentIds: [] }), 'sdc')
  assert.equal(browser.quickInputStatus({ draft: 'x', phase: 'claimed', attachmentIds: ['a'] }), 'bda')
  assert.equal(browser.quickInputStatus({ draft: '', phase: 'plain', attachmentIds: ['a'] }), 'pea')
  assert.deepEqual(browser.decodeQuickInputStatus('pec'), { plain: true, sending: false, busy: false, empty: true, attachmentsEmpty: true, idle: true })
  assert.equal(browser.quickSubmitVerdict('sdc'), 'inflight')
  assert.equal(browser.quickSubmitVerdict('bdc'), 'inflight')
  assert.equal(browser.quickSubmitVerdict('pec'), 'accepted')
  assert.equal(browser.quickSubmitVerdict('pdc'), 'rejected')
  assert.equal(browser.quickSubmitVerdict('pea'), 'rejected')
  assert.equal(browser.quickSubmitVerdict('pda'), 'rejected')
})

test('the studio loads quick prompts, keeps the last list on failure and rejects invalid payloads', async () => {
  const calls = []
  let mode = 'load'
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options })
    if (mode === 'load') return jsonResponse({ ok: true, data: { quickPrompts: PROMPTS, version: '0.3.0' } })
    if (mode === 'fail') return new Response(JSON.stringify({ ok: false, error: { code: 'DOWN', message: '服务暂不可用' } }), { status: 503, headers: { 'content-type': 'application/json' } })
    if (mode === 'invalid') return jsonResponse({ ok: true, data: { quickPrompts: { label: 'x', text: 'y' } } })
    return jsonResponse({ ok: true, data: { quickPrompts: [], version: '0.3.0' } })
  }
  const studio = browser.createStudio()
  await studio.ensureLoaded()
  assert.equal(studio.getSnapshot().status, 'ready')
  assert.deepEqual(studio.getSnapshot().quickPrompts, PROMPTS)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/input-studio/quick-prompts')
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.equal(calls[0].options.cache, 'no-store')
  mode = 'fail'
  await studio.refresh()
  assert.equal(studio.getSnapshot().status, 'error')
  assert.equal(studio.getSnapshot().error, '服务暂不可用')
  assert.deepEqual(studio.getSnapshot().quickPrompts, PROMPTS, 'a failed refresh keeps the last valid list')
  mode = 'invalid'
  await studio.refresh()
  assert.equal(studio.getSnapshot().status, 'error')
  assert.deepEqual(studio.getSnapshot().quickPrompts, PROMPTS, 'a malformed payload does not replace the list')
  mode = 'empty'
  await studio.refresh()
  assert.equal(studio.getSnapshot().status, 'ready')
  assert.deepEqual(studio.getSnapshot().quickPrompts, [])
})

test('every completed formal answer renders its own chips; open, partial or feature-off answers do not', async () => {
  const studio = await makeStudio()
  const input = createInputHarness()
  const renderTurn = (turn, extra = {}) => { resetHooks(); return render(quickElement(studio, input, { turn, ...extra })) }
  const older = renderTurn(answerTurn(1))
  assert.deepEqual(labelsOf(older.nodes), ['先说结论', '给个例子'], 'an older completed answer keeps its chips')
  const group = older.nodes.find(node => node.type === 'div' && node.props.className === 'pp-suggestions')
  assert.equal(group.props['data-answer-turn'], '1')
  assert.equal(group.props['data-answer-message-id'], 'msg-1')
  assert.deepEqual(labelsOf(renderTurn(answerTurn(2)).nodes), ['先说结论', '给个例子'], 'a newer completed answer has its own chips')
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { status: 'open' })).nodes), [])
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { closing: null })).nodes), [])
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { closing: { finalNode: { seq: 9 }, blocks: [{ kind: 'text', text: 'partial' }] } })).nodes), [])
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { text: '  ' })).nodes), [])
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { closing: { finalNode: { messageId: 'm', seq: 9 }, blocks: [{ kind: 'tool' }] } })).nodes), [])
  assert.deepEqual(labelsOf(renderTurn(answerTurn(3, { data: { get() { throw new Error('no data') } } })).nodes), [])
  for (const inputState of [
    { draft: '继续写', phase: 'plain', attachmentIds: [] },
    { draft: '', phase: 'plain', attachmentIds: ['a1'] },
    { draft: '继续写', phase: 'claimed', attachmentIds: [] },
    { draft: '继续写', phase: 'sending', attachmentIds: [] },
  ]) {
    assert.deepEqual(labelsOf(renderTurn(answerTurn(1), { input: inputState }).nodes), ['先说结论', '给个例子'], 'chips stay visible while the composer changes')
  }
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    globalThis.window.__INPUT_STUDIO_FEATURES__ = {
      getSnapshot: () => ({ features: [{ id: 'quickPrompts', enabled: false }], pending: {} }),
      subscribe: () => () => {},
      isEnabled: id => id !== 'quickPrompts',
    }
    assert.deepEqual(labelsOf(renderTurn(answerTurn(1)).nodes), [], 'the quickPrompts switch hides the chips')
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
  const emptyStudio = await makeStudio([])
  resetHooks()
  assert.deepEqual(labelsOf(render(quickElement(emptyStudio, input, { turn: answerTurn(1) })).nodes), [])
})

test('a draft or attachments click only quotes and inserts at the cursor; busy phases refuse edits', async () => {
  const studio = await makeStudio()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    const draftInput = createInputHarness({ draft: '我的草稿', draftRev: 4 })
    resetHooks()
    let view = render(quickElement(studio, draftInput, { turn: answerTurn(1) }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    assert.deepEqual(draftInput.calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'])
    assert.equal(draftInput.calls[0][1], '第 1 轮原回答')
    assert.equal(draftInput.calls[0][2].title, '第 1 轮回答')
    assert.equal(draftInput.calls[2][1], PROMPTS[0].text)
    assert.equal(draftInput.state.draft.includes('我的草稿'), true, 'the existing draft survives')
    assert.equal(draftInput.state.draft.includes('> 第 1 轮原回答'), true, 'the answer is quoted')
    assert.equal(draftInput.calls.some(call => call[0] === 'submit'), false)
    assert.equal(draftInput.calls.some(call => call[0] === 'setDraft'), false)
    view = render(quickElement(studio, draftInput, { turn: answerTurn(1) }))
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-send'), undefined, 'a draft never arms a send')
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickQuotedInserted)

    const attached = createInputHarness({ draft: '', phase: 'plain', attachmentIds: ['a1'] })
    resetHooks()
    view = render(quickElement(studio, attached, { turn: answerTurn(1) }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    assert.deepEqual(attached.calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'])
    assert.equal(attached.calls.some(call => call[0] === 'submit'), false)
    assert.deepEqual(attached.state.attachmentIds, ['a1'], 'attachments stay attached')
    assert.equal(attached.calls.some(call => call[0] === 'setDraft'), false)

    const busy = createInputHarness({ draft: '', phase: 'sending' })
    resetHooks()
    view = render(quickElement(studio, busy, { turn: answerTurn(1) }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    assert.deepEqual(busy.calls, [], 'a non-plain phase refuses the click before editing')
    view = render(quickElement(studio, busy, { turn: answerTurn(1) }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickBusy)
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})

test('an empty draft asks for confirmation, submits once and reports acceptance from the cleared composer', async () => {
  const studio = await makeStudio()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    const input = createInputHarness()
    const turn = answerTurn(1)
    resetHooks()
    let view = render(quickElement(studio, input, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    assert.deepEqual(input.calls, [], 'the first click only arms confirmation')
    view = render(quickElement(studio, input, { turn }))
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-send') !== undefined, true)
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-cancel') !== undefined, true)
    assert.ok(view.texts.includes('引用第 1 轮回答并发送「先说结论」？'))
    const send = buttonOf(view.nodes, 'pp-quick-confirm-send')
    send.props.onClick()
    send.props.onClick()
    assert.deepEqual(input.calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText', 'submit'], 'submit is called synchronously once after the insert')
    assert.equal(input.state.phase, 'sending')
    assert.equal(input.state.draft.includes('> 第 1 轮原回答'), true)
    assert.equal(input.state.draft.includes(PROMPTS[0].text), true)
    assert.equal(noticeText(view.nodes).includes('已提交'), false, 'before the host settles, no sent/success message is shown')
    view = render(quickElement(studio, input, { turn }))
    assert.ok(view.texts.includes('正在提交…'), 'in-flight state is visible')
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-send'), undefined, 'the confirmation row closes once pending')
    assert.equal(buttonOf(view.nodes, 'pp-suggestion') !== undefined, true, 'chips stay visible while submitting')
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    assert.equal(input.calls.filter(call => call[0] === 'submit').length, 1, 'clicks during pending never re-submit')
    input.admit()
    view = render(quickElement(studio, input, { turn }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickSubmitAccepted)
    assert.ok(view.texts.includes('正在提交…') === false, 'the in-flight row disappears after acceptance')
    assert.equal(input.calls.filter(call => call[0] === 'submit').length, 1, 'acceptance never submits again')
    assert.equal(labelsOf(view.nodes).length, 2, 'the completed answer keeps its chips after sending')
    const other = render(quickElement(studio, input, { turn: answerTurn(2) }))
    assert.deepEqual(labelsOf(other.nodes), ['先说结论', '给个例子'], 'another completed answer has its own chips')
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})

test('a refused submission keeps the quoted draft for retry and never claims it was sent', async () => {
  const studio = await makeStudio()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    const input = createInputHarness()
    const turn = answerTurn(1)
    resetHooks()
    let view = render(quickElement(studio, input, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, input, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-send').props.onClick()
    view = render(quickElement(studio, input, { turn }))
    assert.ok(view.texts.includes('正在提交…'))
    const keptDraft = input.state.draft
    input.reject()
    view = render(quickElement(studio, input, { turn }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickSubmitRejected)
    assert.equal(input.state.phase, 'plain')
    assert.equal(input.state.draft, keptDraft, 'the quoted draft and prompt survive a refusal')
    assert.equal(input.calls.filter(call => call[0] === 'submit').length, 1)
    assert.equal(view.texts.includes('正在提交…'), false, 'pending is cleared after the rejection')
    input.actions.submit()
    assert.equal(input.state.phase, 'sending', 'the retained draft can be submitted again from the composer')
    assert.equal(input.calls.filter(call => call[0] === 'submit').length, 2)
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})

test('a submit that never leaves plain is reported as rejected; a throwing submit keeps the content', async () => {
  const studio = await makeStudio()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    const noop = createInputHarness()
    noop.actions.submit = function () { noop.calls.push(['submit']) }
    const turn = answerTurn(1)
    resetHooks()
    let view = render(quickElement(studio, noop, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, noop, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-send').props.onClick()
    view = render(quickElement(studio, noop, { turn }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickSubmitRejected, 'a void submit that did not start is not success')
    assert.equal(noop.state.phase, 'plain')
    assert.equal(noop.state.draft.includes(PROMPTS[0].text), true, 'content stays for retry')
    assert.equal(noop.calls.filter(call => call[0] === 'submit').length, 1)

    const throwing = createInputHarness()
    throwing.actions.submit = function () { throwing.calls.push(['submit']); throw new Error('refused') }
    resetHooks()
    view = render(quickElement(studio, throwing, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, throwing, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-send').props.onClick()
    view = render(quickElement(studio, throwing, { turn }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickSubmitRejected)
    assert.equal(throwing.state.draft.includes('> 第 1 轮原回答'), true, 'inserted content is kept when submit throws')
    assert.equal(throwing.state.draft.includes(PROMPTS[0].text), true)
    assert.equal(throwing.calls.filter(call => call[0] === 'submit').length, 1)
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})

test('stale confirm and cancel never submit; quote and write failures do not submit', async () => {
  const studio = await makeStudio()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    const input = createInputHarness()
    const turn = answerTurn(1)
    resetHooks()
    let view = render(quickElement(studio, input, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, input, { turn }))
    const staleSend = buttonOf(view.nodes, 'pp-quick-confirm-send')
    input.state = { ...input.state, draft: '刚输入的字', draftRev: input.state.draftRev + 1 }
    view = render(quickElement(studio, input, { turn }))
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-send'), undefined, 'typing hides the armed confirmation')
    staleSend.props.onClick()
    assert.equal(input.calls.some(call => call[0] === 'submit'), false, 'a stale confirm never sends after the draft changed')
    assert.equal(input.calls[0][0], 'insertQuote')
    assert.equal(input.calls.some(call => call[0] === 'setDraft'), false)
    view = render(quickElement(studio, input, { turn }))
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickQuotedInserted)

    const cancelInput = createInputHarness()
    resetHooks()
    view = render(quickElement(studio, cancelInput, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, cancelInput, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-cancel').props.onClick()
    assert.deepEqual(cancelInput.calls, [], 'cancel writes nothing')
    view = render(quickElement(studio, cancelInput, { turn }))
    assert.equal(buttonOf(view.nodes, 'pp-quick-confirm-send'), undefined)

    const quoteFail = createInputHarness()
    quoteFail.actions.insertQuote = function (text) { quoteFail.calls.push(['insertQuote', text]); return false }
    resetHooks()
    view = render(quickElement(studio, quoteFail, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, quoteFail, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-send').props.onClick()
    view = render(quickElement(studio, quoteFail, { turn }))
    assert.deepEqual(quoteFail.calls.map(call => call[0]), ['insertQuote'], 'a failed quote writes nothing else')
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickQuoteFailed)
    assert.equal(quoteFail.state.draft, '')

    const writeFail = createInputHarness()
    writeFail.actions.insertText = function () { writeFail.calls.push(['insertText']); return false }
    resetHooks()
    view = render(quickElement(studio, writeFail, { turn }))
    buttonOf(view.nodes, 'pp-suggestion').props.onClick()
    view = render(quickElement(studio, writeFail, { turn }))
    buttonOf(view.nodes, 'pp-quick-confirm-send').props.onClick()
    view = render(quickElement(studio, writeFail, { turn }))
    assert.equal(writeFail.calls.filter(call => call[0] === 'setDraft').length, 1)
    assert.deepEqual(writeFail.calls.find(call => call[0] === 'setDraft'), ['setDraft', ''], 'the empty baseline is rolled back')
    assert.equal(writeFail.calls.some(call => call[0] === 'submit'), false)
    assert.equal(writeFail.state.draft, '')
    assert.equal(noticeText(view.nodes), browser.STRINGS.quickWriteFailed)
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})

test('quick prompt helpers expose honest submit results and quote the original answer', async () => {
  const answer = { turn: 3, messageId: 'msg-3', seq: 103, text: '第一行回答\n第二行回答' }
  const calls = []
  const actions = {
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); return true },
    captureInsertion() { calls.push(['captureInsertion']); return { start: 12, end: 12, draftRev: 7 } },
    insertText(text, span) { calls.push(['insertText', text, span.start]); return true },
    setDraft(value) { calls.push(['setDraft', value]) },
    submit() { calls.push(['submit']) },
  }
  assert.equal(browser.insertQuickPrompt(actions, answer, ' 给个例子 ', browserT), 'inserted')
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'])
  assert.equal(calls[0][1], '第一行回答\n第二行回答')
  assert.deepEqual(calls[0][2], { label: '原回答', title: '第 3 轮回答', detail: 'msg-3', body: '第一行回答 第二行回答' })
  assert.equal(calls[2][1], '给个例子')
  assert.equal(calls[2][2], 12)

  calls.length = 0
  assert.equal(browser.sendQuickPrompt(actions, answer, '给个例子', browserT), 'requested', 'the void submit call is reported as requested, never as sent')
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText', 'submit'], 'submit is called synchronously, not deferred')
  assert.equal(calls.some(call => call[0] === 'setDraft'), false)

  const quoteFail = { insertQuote() { return false }, captureInsertion() { throw new Error('must not run') }, insertText() { throw new Error('must not run') }, submit() { throw new Error('must not run') } }
  assert.equal(browser.sendQuickPrompt(quoteFail, answer, '给个例子', browserT), 'quote-failed')
  const writeFailCalls = []
  const writeFail = { insertQuote() { return true }, captureInsertion() { return { draftRev: 1 } }, insertText() { return false }, setDraft(value) { writeFailCalls.push(value) }, submit() { writeFailCalls.push('submit') } }
  assert.equal(browser.sendQuickPrompt(writeFail, answer, '给个例子', browserT), 'write-failed')
  assert.deepEqual(writeFailCalls, [''])
  const submitFail = { insertQuote() { return true }, captureInsertion() { return { draftRev: 1 } }, insertText() { return true }, setDraft() {}, submit() { throw new Error('refused') } }
  assert.equal(browser.sendQuickPrompt(submitFail, answer, '给个例子', browserT), 'submit-failed')
  assert.equal(browser.sendQuickPrompt(null, answer, '给个例子', browserT), 'failed')
  assert.equal(browser.sendQuickPrompt(actions, answer, '   ', browserT), 'failed')
  assert.equal(browser.STRINGS.quickConfirmSend, '引用并发送')
  const longCalls = []
  const longAnswer = { turn: 4, messageId: 'msg-4', seq: 104, text: '长'.repeat(2100) }
  browser.insertQuickPrompt({ insertQuote(text) { longCalls.push(text); return true }, captureInsertion() { return { draftRev: 1 } }, insertText() { return true } }, longAnswer, '继续', browserT)
  assert.equal(longCalls[0].length, 2001)
  assert.equal(longCalls[0].endsWith('…'), true)
})

test('the single-view panel renders the quick-prompts switch and card without retired entries', async () => {
  const studio = await makeStudio()
  const toggles = []
  const store = {
    getSnapshot: () => ({ features: [{ id: 'quickPrompts', enabled: true, locked: false }], pending: {} }),
    subscribe: () => () => {},
    ensureLoaded() {},
    toggle: async (id, enabled) => { toggles.push([id, enabled]); return { ok: true } },
  }
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  globalThis.window.__INPUT_STUDIO_FEATURES__ = store
  try {
    resetHooks()
    let view = render(ReactStub.createElement(browser.InputStudioPage, { studio, t: browserT }))
    const titles = view.nodes.filter(node => node.type === 'h2' && node.props.className === 'pp-card-title').map(node => node.children.join(''))
    assert.deepEqual(titles, ['功能开关', '快捷提问'])
    assert.ok(view.texts.includes('先说结论'))
    assert.ok(view.texts.includes('先给结论，再给理由。'))
    assert.equal(view.texts.some(text => /语音|输入增强|提示词优化|优化模式/.test(text)), false)
    const switches = view.nodes.filter(node => node.type === 'button' && node.props.role === 'switch')
    assert.deepEqual(switches.map(node => node.props['aria-label']), ['快捷提问'])
    assert.equal(switches[0].props['aria-checked'], true)
    switches[0].props.onClick()
    await new Promise(resolve => realSetTimeout(resolve, 0))
    assert.deepEqual(toggles, [['quickPrompts', false]])
    assert.equal(view.nodes.some(node => node.type === 'button' && node.props.role === 'tab'), false, 'no multi-view tabs remain')

    store.getSnapshot = () => ({ features: [{ id: 'quickPrompts', enabled: false, locked: true }], pending: {} })
    resetHooks()
    view = render(ReactStub.createElement(browser.SidebarPanel, { studio, t: browserT }))
    assert.ok(view.texts.includes('已在配置中关闭'))
    assert.equal(view.nodes.some(node => node.type === 'button' && node.props.role === 'switch'), false)
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
  assert.deepEqual(browser.NAV_VIEWS, ['overview'])
  assert.deepEqual(Object.keys(browser.FEATURE_KEYS), ['quickPrompts'])
  assert.equal(browser.normalizeView('optimize'), 'overview')
  assert.equal(browser.normalizeView('voice'), 'overview')
  assert.equal(browser.normalizeView('quickPrompts'), 'overview')
  const nav = browser.createNavigationStore('optimize')
  assert.equal(nav.getSnapshot().view, 'overview')
  assert.equal(nav.open('voice'), 'overview')
})

test('apply provides the navigation service and registers only the quick-prompts surfaces', async () => {
  const registrations = []
  const provided = {}
  const tabs = []
  const selected = []
  const injected = []
  globalThis.fetch = async url => {
    if (String(url).endsWith('/input-studio/quick-prompts')) return jsonResponse({ ok: true, data: { quickPrompts: PROMPTS, version: '0.3.0' } })
    return jsonResponse({ ok: true, data: { features: [{ id: 'quickPrompts', enabled: true, locked: false }], catalog: [], persisted: true } })
  }
  const ctx = {
    locale: { register() {}, bind() { return key => key } },
    slots: {
      inject(key, callback) { injected.push(key); return callback() },
      register(definition, component) { registrations.push({ definition, component }); return () => {} },
    },
    sidebarRightTabs: { register(definition) { tabs.push(definition); return () => {} } },
    effect(callback) { return callback() },
    provide(name, value) { provided[name] = value; return () => {} },
    get(name) { return name === 'layout' ? { selectPanel(id) { selected.push(id) } } : undefined },
  }
  await plugin.apply(ctx)
  assert.deepEqual(injected, ['main', 'sidebar.panellist', 'sidebar.right.pane.tab', 'conversation.chat.turnTail'])
  assert.equal(registrations.length, 4)
  assert.equal(registrations.some(entry => entry.definition.name === 'conversation.input.right'), false)
  assert.equal(registrations[3].definition.name, 'conversation.chat.turnTail')
  assert.equal(registrations[3].definition.id, 'input-studio-quick-prompts')
  assert.equal(registrations[3].component, browser.QuickSuggestions)
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].title(), '快捷提问')
  assert.deepEqual(provided.inputStudioNavigation.views, ['overview'])
  assert.equal(provided.inputStudioNavigation.open('quickPrompts'), 'overview')
  assert.deepEqual(selected, ['input-studio'])
  assert.equal(registrations[1].definition.label(), '快捷提问')
  assert.equal(registrations[0].definition.inject().studio !== undefined, true)
  assert.equal(registrations[0].definition.inject().t('panelTitle'), '快捷提问')
})

test('quick prompt chips show the full prompt through the shared tooltip without a native title', async () => {
  const studio = await makeStudio()
  const input = createInputHarness()
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__
  delete globalThis.window.__INPUT_STUDIO_FEATURES__
  try {
    resetHooks()
    let view = render(quickElement(studio, input, { turn: answerTurn(2) }))
    let chip = buttonOf(view.nodes, 'pp-suggestion')
    assert.equal(chip.props.title, undefined, 'the migrated chip has no native title')
    assert.equal(chip.props['aria-label'], PROMPTS[0].label, 'the accessible label stays on the visible chip text')
    assert.ok(view.nodes.some(node => node.type === browser.Tooltip && node.props.label === PROMPTS[0].text), 'the chip is wrapped by the shared Tooltip with the full text')
    const anchor = suggestionAnchor()
    chip.props.ref(anchor)
    chip.props.onPointerEnter({ pointerType: 'mouse' })
    await new Promise(resolve => setTimeout(resolve, 1))
    view = render(quickElement(studio, input, { turn: answerTurn(2) }))
    let bubble = view.nodes.find(node => node.props?.role === 'tooltip' && node.props.className === 'dsh-tooltip')
    assert.ok(bubble, 'hover shows the shared tooltip')
    assert.equal(view.nodes.find(node => node.props?.className === 'dsh-tooltip-label').children[0], PROMPTS[0].text)
    assert.equal(keydownListeners(), 1, 'an open tooltip owns its Escape listener')
    chip = buttonOf(view.nodes, 'pp-suggestion')
    chip.props.ref(anchor)
    chip.props.onPointerLeave({ pointerType: 'mouse' })
    view = render(quickElement(studio, input, { turn: answerTurn(2) }))
    assert.equal(view.nodes.some(node => node.props?.role === 'tooltip'), false, 'pointer leave hides the tooltip')
    assert.equal(keydownListeners(), 0, 'hiding the tooltip cleans up its listener')
    chip = buttonOf(view.nodes, 'pp-suggestion')
    chip.props.ref(anchor)
    chip.props.onFocus({})
    view = render(quickElement(studio, input, { turn: answerTurn(2) }))
    assert.ok(view.nodes.some(node => node.props?.role === 'tooltip'), 'keyboard focus shows the shared tooltip')
    for (const listener of [...(documentListeners.get('keydown') ?? [])]) listener({ key: 'Escape' })
    view = render(quickElement(studio, input, { turn: answerTurn(2) }))
    assert.equal(view.nodes.some(node => node.props?.role === 'tooltip'), false, 'Escape dismisses the tooltip')
    assert.equal(keydownListeners(), 0, 'Escape cleanup removes the listener')
    assert.deepEqual(labelsOf(view.nodes), ['先说结论', '给个例子'], 'both chips and their visible labels remain')
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous
  }
})
