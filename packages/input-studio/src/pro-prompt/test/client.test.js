import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AGENT_CONSTRAINTS as HOST_CONSTRAINTS } from '../lib/prompts.js';

// A minimal React stand-in: element objects plus a sequential hook runtime, so
// one render pass through the real components can be inspected without a DOM.
const hooks = { values: [], index: 0 };
const ReactStub = {
  Fragment: Symbol('Fragment'),
  createElement(type, props, ...children) {
    const merged = { ...(props || {}) };
    if (children.length === 1) merged.children = children[0];
    else if (children.length > 1) merged.children = children;
    return { type, props: merged, children };
  },
  useState(initial) {
    const slot = hooks.index;
    hooks.index += 1;
    if (!(slot in hooks.values)) hooks.values[slot] = typeof initial === 'function' ? initial() : initial;
    const setter = (next) => { hooks.values[slot] = typeof next === 'function' ? next(hooks.values[slot]) : next; };
    return [hooks.values[slot], setter];
  },
  useRef(initial) {
    const slot = hooks.index;
    hooks.index += 1;
    if (!(slot in hooks.values)) hooks.values[slot] = { current: initial };
    return hooks.values[slot];
  },
  useEffect() {},
  useCallback(callback) { return callback; },
  useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); },
};
const ReactDomStub = { createPortal() { return null; } };

function resetHooks() {
  hooks.values = [];
  hooks.index = 0;
}

function walk(node, visit) {
  if (node === null || node === undefined || node === false) return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (typeof node === 'string' || typeof node === 'number') {
    visit({ text: String(node) });
    return;
  }
  if (typeof node.type === 'function') {
    if (node.type === ReactStub.Fragment) {
      walk(node.children, visit);
      return;
    }
    visit(node);
    walk(node.type(node.props || {}), visit);
    return;
  }
  visit(node);
  walk(node.children, visit);
}

let captured = null;
globalThis.window = {
  __ModuleLoader__: { load(definition) { captured = definition; } },
  isSecureContext: true,
  localStorage: { removeItem() {} },
};
globalThis.document = {
  querySelector() { return null; },
  createElement() { return { dataset: {}, textContent: '' }; },
  head: { appendChild() {} },
};
await import('../client.js');

const plugin = captured.factory(function requireStub(name) {
  if (name === 'react') return ReactStub;
  if (name === 'react-dom') return ReactDomStub;
  throw new Error('unexpected module: ' + name);
});
const browser = plugin.__test;

function jsonResponse(data) {
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
}

function localStatus(patch = {}) {
  return {
    enabled: true, offlineRecognition: true, defaultMode: 'structure', defaultPersisted: true,
    language: 'zh', maxSeconds: 60, polish: 'auto', polishProvider: '宿主当前会话模型', asrProvider: 'local-sensevoice',
    asrModel: 'sensevoice-small-int8', asrReady: false, modelState: 'missing', quickPrompts: [],
    asr: { engine: 'sensevoice-local', provider: 'local', offlineRecognition: true, ready: false, state: 'missing', model: 'sensevoice-small-int8', modelLabel: 'SenseVoiceSmall int8', totalBytes: 241357257, files: [], download: null, error: '' },
    model: { available: true, provider: 'deepseek', model: 'deepseek-v4.1', source: 'session' },
    features: { voice: true, optimize: true, quickPrompts: true },
    ...patch,
  };
}

// Mirrors the Chat-owned TurnLocation data the turnTail slot receives.
function answerTurn(turn, options = {}) {
  const closing = options.closing === undefined
    ? {
        finalNode: { messageId: 'msg-' + turn, seq: 100 + turn },
        blocks: [{ kind: 'text', text: options.text === undefined ? '第 ' + turn + ' 轮原回答' : options.text }],
      }
    : options.closing;
  const data = options.data === undefined
    ? { get(key) { return key === 'turn-tail' ? { turn, seq: 100 + turn, closing } : undefined; } }
    : options.data;
  return { turn, status: options.status === undefined ? 'closed' : options.status, data };
}

const browserT = (key, params) => {
  let text = browser.STRINGS[key] || key;
  if (params !== null && typeof params === 'object') {
    text = text.replace(/\{(\w+)\}/g, (match, name) => Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
  }
  return text;
};

test('the browser half keeps the Chinese copy and the host constraint titles in sync', () => {
  assert.equal(captured.id, 'dsh-input-studio');
  assert.equal(browser.STRINGS.panelName, '输入增强');
  assert.deepEqual(browser.NAV_VIEWS, ['overview', 'optimize', 'quickPrompts']);
  assert.deepEqual(Object.keys(browser.FEATURE_KEYS), ['optimize', 'quickPrompts']);
  assert.match(browser.STRINGS.featureQuickPromptsDesc, /草稿/);
  assert.match(browser.STRINGS.featureQuickPromptsDesc, /发送/);
  assert.match(browser.STRINGS.featureQuickPromptsDesc, /每条已完成回答/);
  assert.match(browser.STRINGS.featureQuickPromptsDesc, /确认/);
  assert.match(browser.STRINGS.quickPromptsDesc, /每条已完成回答/);
  assert.match(browser.STRINGS.quickPromptsDesc, /只插入/);
  assert.match(browser.STRINGS.quickPromptsDesc, /确认/);
  assert.equal(browser.STRINGS.featureQuickPromptsDesc.includes('输入框为空时出现'), false, 'the switch description no longer hides draft insertion');
  assert.equal(browser.STRINGS.featureQuickPromptsDesc.includes('最新回答'), false, 'the switch description covers every completed answer');
  assert.match(browser.STRINGS.quickConfirmLabel, /引用第 \{turn\} 轮回答/);
  assert.equal(browser.STRINGS.quickConfirmSend, '引用并发送');
  assert.equal(browser.STRINGS.quickConfirmCancel, '取消');
  assert.equal(browser.STRINGS.panelTitle, '输入增强');
  assert.equal(browser.STRINGS.sectionVoice, '离线语音');
  assert.equal(browser.STRINGS.voicePrepare, '下载并校验模型');
  assert.equal('sectionKey' in browser.STRINGS, false);
  assert.equal('keySave' in browser.STRINGS, false);
  assert.match(browser.STRINGS.voicePrivacy, /不保存语音历史/);
  assert.equal(browser.VERSION, undefined, 'version is exposed through host status, not a provider key');
  assert.equal(browser.MODES[0].name, '结构优化');
  assert.equal(browser.MODES[1].name, '保真润色');
  assert.equal(browser.AGENT_CONSTRAINTS.length, 9);
  assert.deepEqual(
    browser.AGENT_CONSTRAINTS.map(function (item) { return item[0]; }),
    HOST_CONSTRAINTS.map(function (item) { return item.title; }),
    'client and host constraint titles must stay in sync',
  );
});

test('encodeWav emits a canonical 16 kHz mono PCM16 header', () => {
  const wav = browser.encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 16000);
  const view = new DataView(wav);
  assert.equal(wav.byteLength, 44 + 8);
  assert.equal(String.fromCharCode(...new Uint8Array(wav, 0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...new Uint8Array(wav, 8, 4)), 'WAVE');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 8);
});

test('formatElapsed renders a compact timer', () => {
  assert.equal(browser.formatElapsed(0), '0:00');
  assert.equal(browser.formatElapsed(65_400), '1:05');
});

test('applyComposerText replaces, inserts at the cursor, and falls back to appending', () => {
  const replaced = [];
  assert.equal(browser.applyComposerText({ setDraft(value) { replaced.push(value); } }, 'old', 'new prompt', 'replace'), true);
  assert.deepEqual(replaced, ['new prompt']);

  const inserted = [];
  const cursorActions = {
    setDraft(value) { inserted.push(value); },
    captureInsertion() { return { start: 2, end: 2 }; },
    insertText(text, span) { inserted.push(text + '@' + span.start); return true; },
  };
  assert.equal(browser.applyComposerText(cursorActions, 'old', 'voice', 'insert'), true);
  assert.deepEqual(inserted, ['voice@2']);

  const appended = [];
  assert.equal(browser.applyComposerText({ setDraft(value) { appended.push(value); } }, 'old', 'voice', 'insert'), true);
  assert.deepEqual(appended, ['old\n\nvoice']);
  assert.equal(browser.applyComposerText(null, 'old', 'x', 'insert'), false);

  const busy = {
    setDraft() {},
    captureInsertion() { return { start: 0, end: 0 }; },
    insertText() { return false; },
  };
  assert.equal(browser.applyComposerText(busy, 'old', 'voice', 'insert'), false);
  assert.equal(browser.applyComposerText(busy, 'old', 'voice', 'replace'), true);
});

test('the studio loads local model status and saves voice settings, model preparation and default mode', async () => {
  const calls = [];
  let ready = false;
  globalThis.fetch = async (url, options) => {
    const path = String(url);
    calls.push({ path, options: options || {} });
    if (path.includes('/status')) {
      return jsonResponse({ ok: true, data: localStatus({ asrReady: ready, asr: { ...localStatus().asr, ready, state: ready ? 'ready' : 'missing' } }) });
    }
    if (path.endsWith('/local-asr/prepare') && options.method === 'POST') {
      ready = true;
      return jsonResponse({ ok: true, data: { ready: true, state: 'ready' } });
    }
    if (path.endsWith('/voice-settings') && options.method === 'POST') {
      const body = JSON.parse(options.body);
      return jsonResponse({ ok: true, data: { ...body, persisted: true } });
    }
    if (path.endsWith('/default-mode')) return jsonResponse({ ok: true, data: { mode: 'faithful', persisted: true } });
    return jsonResponse({ ok: false, error: { code: 'UNEXPECTED', message: 'unexpected ' + path } });
  };

  const studio = browser.createStudio();
  await studio.ensureLoaded();
  let state = studio.getSnapshot();
  assert.equal(state.status, 'ready');
  assert.equal(state.server.asrReady, false);
  assert.equal(state.server.asr.provider, 'local');
  assert.equal(state.server.offlineRecognition, true);
  assert.equal('key' in state, false);
  assert.equal('configured' in state.server, false);
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal('saveKey' in studio, false);
  assert.equal('clearKey' in studio, false);
  assert.equal('account' in studio, false);

  const settings = await studio.saveVoiceSettings({ maxSeconds: 30, language: 'ja', polish: false });
  assert.equal(settings.persisted, true);
  state = studio.getSnapshot();
  assert.equal(state.server.maxSeconds, 30);
  assert.equal(state.server.language, 'ja');
  assert.equal(state.server.polish, false);
  const posted = calls.find(call => call.path.endsWith('/voice-settings'));
  assert.deepEqual(JSON.parse(posted.options.body), { maxSeconds: 30, language: 'ja', polish: false });

  const prepared = await studio.prepareModel('s1');
  assert.equal(prepared.ready, true);
  state = studio.getSnapshot();
  assert.equal(state.preparing, false);
  assert.equal(state.server.asrReady, true);
  assert.equal(state.server.asr.state, 'ready');
  assert.ok(calls.some(call => call.path.endsWith('/local-asr/prepare') && call.options.method === 'POST'));

  const mode = await studio.setDefaultMode('faithful');
  assert.equal(mode.persisted, true);
  assert.equal(studio.getSnapshot().defaultMode, 'faithful');
});
test('apply registers the input-studio main panel, sidebar entry, right tab, composer controls and navigation service', async () => {
  globalThis.fetch = async () => jsonResponse({ ok: true, data: { configured: false, defaultMode: 'structure', key: keyView({}) } });
  const tabs = [];
  const registrations = [];
  const injections = [];
  const provided = {};
  const selected = [];
  const ctx = {
    locale: { register() {}, bind() { return function () { return undefined; }; } },
    slots: {
      inject(key, callback) { injections.push(key); return callback(); },
      register(definition, component) { registrations.push({ definition, component }); return function () {}; },
    },
    sidebarRightTabs: { register(definition) { tabs.push(definition); return function () {}; } },
    effect(callback) { return callback(); },
    provide(name, value) { provided[name] = value; return function () {}; },
    get(name) { return name === 'layout' ? { selectPanel(id) { selected.push(id); } } : undefined; },
  };
  await plugin.apply(ctx);
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout']);
  assert.equal(plugin.pages, undefined, 'the assistant hub pageSources bridge is gone');

  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].id, 'input-studio');
  assert.equal(tabs[0].kind, 'input-studio');
  assert.equal(tabs[0].title(), '增强');

  assert.deepEqual(injections, ['main', 'sidebar.panellist', 'sidebar.right.pane.tab', 'conversation.chat.turnTail', 'conversation.input.right']);
  assert.equal(registrations.length, 5);
  assert.equal(registrations[0].definition.name, 'main');
  assert.equal(registrations[0].definition.key, 'input-studio');
  assert.equal(registrations[0].component, browser.InputStudioPage);
  const injected = registrations[0].definition.inject();
  assert.equal(typeof injected.studio, 'object');
  assert.equal(injected.nav.getSnapshot().view, 'overview');
  assert.equal(typeof injected.t, 'function');
  assert.equal(registrations[1].definition.name, 'sidebar.panellist');
  assert.equal(registrations[1].definition.id, 'input-studio');
  assert.equal(registrations[1].definition.order, 24);
  assert.equal(registrations[1].definition.label(), '输入增强');
  assert.equal(registrations[1].component, browser.PanelIcon);
  assert.equal(registrations[2].definition.name, 'sidebar.right.pane.tab');
  assert.equal(registrations[2].definition.key, 'input-studio');
  assert.equal(registrations[3].definition.name, 'conversation.chat.turnTail');
  assert.equal(registrations[3].definition.id, 'input-studio-quick-prompts');
  assert.equal(registrations[3].definition.order, 30);
  assert.equal(registrations[3].component, browser.QuickSuggestions);
  assert.equal(registrations[4].definition.name, 'conversation.input.right');
  assert.equal(registrations[4].definition.id, 'input-studio-actions');
  assert.equal(registrations[4].definition.order, 30);
  assert.equal(registrations[4].component, browser.ComposerActions);
  assert.equal(registrations[4].definition.inject('a').sessionId, 'a');

  assert.equal(typeof provided.inputStudioNavigation.open, 'function');
  assert.deepEqual(provided.inputStudioNavigation.views, ['overview', 'optimize', 'quickPrompts']);
  provided.inputStudioNavigation.open('quickPrompts');
  assert.equal(provided.inputStudioNavigation.getView(), 'quickPrompts');
  assert.deepEqual(selected, ['input-studio']);
  provided.inputStudioNavigation.open('voice');
  assert.equal(provided.inputStudioNavigation.getView(), 'overview', 'the retired voice view falls back to overview');
  assert.deepEqual(selected, ['input-studio', 'input-studio']);
  provided.inputStudioNavigation.open('not-a-view');
  assert.equal(provided.inputStudioNavigation.getView(), 'overview');
});

test('the main panel overview renders only the two switches, mode and optimize cards', async () => {
  globalThis.fetch = async () => jsonResponse({
    ok: true,
    data: localStatus({
      asrReady: true, modelState: 'ready', polish: 'auto',
      asr: { ...localStatus().asr, ready: true, state: 'ready' },
      model: { available: true, provider: 'deepseek', model: 'deepseek-v4.1', source: 'session' },
      quickPrompts: [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }],
    }),
  });
  const studio = browser.createStudio();
  await studio.refresh();
  const nav = browser.createNavigationStore('overview');
  const t = browserT;
  const render = () => {
    resetHooks();
    const tree = ReactStub.createElement(browser.InputStudioPage, { studio, nav, t });
    const texts = [];
    const elements = [];
    walk(tree, node => { if (node.text !== undefined) texts.push(node.text); else elements.push(node); });
    return { texts, elements };
  };
  let view = render();
  const cardTitles = nodes => nodes
    .filter(node => node.type === 'h2' && node.props.className === 'pp-card-title')
    .map(node => node.children.join(''));
  assert.deepEqual(cardTitles(view.elements), ['功能开关', '优化模式', '提示词优化']);
  const tabs = view.elements.filter(node => node.type === 'button' && node.props.role === 'tab');
  assert.deepEqual(tabs.map(node => node.children.join('')), ['总览', '优化', '快捷提问']);
  const switches = view.elements.filter(node => node.type === 'button' && node.props.role === 'switch');
  assert.deepEqual(switches.map(node => node.props['aria-label']), ['提示词优化', '快捷提问']);
  assert.ok(view.texts.includes('deepseek/deepseek-v4.1'), 'the optimize card names the conversation model');
  assert.equal(view.texts.some(text => /语音|SenseVoice|麦克风/.test(text)), false, 'no voice entry is rendered in the panel');

  nav.open('voice');
  view = render();
  assert.deepEqual(cardTitles(view.elements), ['功能开关', '优化模式', '提示词优化'], 'the retired voice view falls back to overview');
  nav.open('optimize');
  view = render();
  assert.deepEqual(cardTitles(view.elements), ['优化模式', '提示词优化']);
  nav.open('quickPrompts');
  view = render();
  assert.deepEqual(cardTitles(view.elements), ['快捷提问']);
  assert.ok(view.texts.includes('给个例子'));
  assert.ok(view.texts.includes('给一个具体例子，说明它怎么用。'));
  nav.open('overview');
  view = render();
  assert.deepEqual(cardTitles(view.elements), ['功能开关', '优化模式', '提示词优化']);
  assert.equal(view.elements.some(node => node.type === 'input'), false, 'no credential input is rendered');
  assert.equal(view.texts.some(text => /SiliconFlow|密钥/.test(text)), false);
});

test('trimSilence drops dead air around a sentence and never cuts short speech', () => {
  const rate = 16000;
  const samples = new Float32Array(rate * 2);
  for (let index = rate * 0.6; index < rate * 1.4; index += 1) samples[index] = Math.sin(index / 10) * 0.5;
  const trimmed = browser.trimSilence(samples, rate);
  assert.ok(trimmed.trimmedMs >= 700 && trimmed.trimmedMs <= 1000, 'about one second of silence goes');
  assert.ok(trimmed.samples.length < samples.length);

  const short = new Float32Array(rate * 1.5);
  for (let index = rate * 0.6; index < rate * 0.85; index += 1) short[index] = Math.sin(index / 10) * 0.5;
  assert.equal(browser.trimSilence(short, rate).trimmedMs, 0, 'speech under 600 ms is left untouched');

  assert.equal(browser.trimSilence(new Float32Array(rate), rate).trimmedMs, 0, 'pure silence is returned as is');
});

test('the composer shows only optimize and hides it when its switch is off', () => {
  const studio = browser.createStudio();
  const labels = () => {
    resetHooks();
    const tree = ReactStub.createElement(browser.ComposerButton, {
      studio,
      t: browserT,
      useInput: selector => selector({ draft: '' }),
      inputActions: {},
      sessionId: 'sess-1',
    });
    const found = [];
    walk(tree, node => { if (node.type === 'button' && typeof node.props['aria-label'] === 'string') found.push(node.props['aria-label']); });
    return found;
  };
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__;
  try {
    delete globalThis.window.__INPUT_STUDIO_FEATURES__;
    const visible = labels();
    assert.ok(visible.some(label => label.startsWith('优化输入')), 'without the shared store the optimize control shows');
    assert.equal(visible.some(label => label.startsWith('语音输入') || label.includes('麦克风')), false, 'no voice control is rendered');
    assert.equal(visible.length, 1, 'optimize is the only composer control');
    globalThis.window.__INPUT_STUDIO_FEATURES__ = {
      getSnapshot: () => ({ features: [{ id: 'optimize', enabled: false }, { id: 'voice', enabled: true }], pending: {} }),
      subscribe: () => () => {},
      isEnabled: id => id !== 'optimize',
    };
    assert.deepEqual(labels(), [], 'the retired voice switch cannot bring a control back');
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__;
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous;
  }
});

test('quick prompt helpers quote the answer, insert the prompt and submit only through sendQuickPrompt', async () => {
  const answer = { turn: 3, messageId: 'msg-3', seq: 103, text: '第一行回答\n第二行回答' };
  const t = browserT;
  const calls = [];
  const actions = {
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { start: 12, end: 12, draftRev: 7 }; },
    insertText(text, span) { calls.push(['insertText', text, span.start]); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  assert.equal(browser.insertQuickPrompt(actions, answer, ' 给个例子 ', t), 'inserted');
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText']);
  assert.equal(calls[0][1], '第一行回答\n第二行回答');
  assert.equal(calls[0][2].label, '原回答');
  assert.equal(calls[0][2].title, '第 3 轮回答');
  assert.equal(calls[0][2].detail, 'msg-3');
  assert.match(calls[0][2].body, /第一行回答/);
  assert.equal(calls[2][1], '给个例子');
  assert.equal(calls[2][2], 12);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.some(call => call[0] === 'submit'), false, 'insertQuickPrompt never submits');

  calls.length = 0;
  assert.equal(browser.sendQuickPrompt(actions, answer, '给个例子', t), 'sent');
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'], 'submit waits for the write');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText', 'submit'], 'sendQuickPrompt submits once');
  assert.equal(calls.some(call => call[0] === 'setDraft'), false, 'the empty-draft path writes through the editor, not setDraft');

  const quoteFailCalls = [];
  const quoteFail = {
    insertQuote() { return false; }, captureInsertion() { quoteFailCalls.push('captureInsertion'); return {}; },
    insertText() { quoteFailCalls.push('insertText'); return true; }, setDraft() { quoteFailCalls.push('setDraft'); }, submit() { quoteFailCalls.push('submit'); },
  };
  assert.equal(browser.insertQuickPrompt(quoteFail, answer, '给个例子', t), 'quote-failed');
  assert.deepEqual(quoteFailCalls, [], 'a failed quote writes nothing');
  assert.equal(browser.sendQuickPrompt(quoteFail, answer, '给个例子', t), 'quote-failed');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(quoteFailCalls, [], 'a failed quote never submits or clears the draft');

  const textFailCalls = [];
  const textFail = {
    insertQuote() { textFailCalls.push('insertQuote'); return true; }, captureInsertion() { return { draftRev: 1 }; },
    insertText() { textFailCalls.push('insertText'); return false; }, setDraft(value) { textFailCalls.push('setDraft:' + value); }, submit() { textFailCalls.push('submit'); },
  };
  assert.equal(browser.insertQuickPrompt(textFail, answer, '给个例子', t), 'text-failed');
  assert.equal(browser.sendQuickPrompt(textFail, answer, '给个例子', t), 'failed');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(textFailCalls, ['insertQuote', 'insertText', 'insertQuote', 'insertText', 'setDraft:'], 'a failed prompt insert rolls the empty baseline back and never submits');

  assert.equal(browser.sendQuickPrompt(actions, answer, '   ', t), 'failed');
  assert.equal(browser.sendQuickPrompt(null, answer, '给个例子', t), 'failed');
  assert.equal(browser.STRINGS.quickSuggestions, '快捷追问');

  const longCalls = [];
  const longAnswer = { turn: 4, messageId: 'msg-4', seq: 104, text: '长'.repeat(2100) };
  browser.insertQuickPrompt({ insertQuote(text) { longCalls.push(text); return true; }, captureInsertion() { return { draftRev: 1 }; }, insertText() { return true; } }, longAnswer, '继续', t);
  assert.equal(longCalls[0].length, 2001, 'long answers are capped before quoting');
  assert.equal(longCalls[0].endsWith('…'), true);
});

test('every completed formal answer keeps its own chips, not just the latest turn', async () => {
  const prompts = [
    { label: '给个例子', text: '给一个具体例子，说明它怎么用。' },
    { label: '拷问我', text: '用 grill-me 拷问这个方案。' },
  ];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: prompts }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-quick');
  const t = browserT;
  const actions = { setDraft() {}, submit() {} };
  const render = (options = {}) => {
    resetHooks();
    const input = { draft: '', phase: 'plain', attachmentIds: [], ...(options.input || {}) };
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio,
      t,
      sessionId: 'sess-quick',
      inputActions: actions,
      turn: options.turn === undefined ? answerTurn(2) : options.turn,
      useInput: selector => selector(input),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes;
  };
  const labels = nodes => nodes
    .filter(node => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.includes('pp-suggestion'))
    .map(node => node.children.filter(child => child !== null && child !== undefined).join(''));
  const group = nodes => nodes.find(node => node.type === 'div' && node.props.className === 'pp-suggestions');
  const previous = globalThis.window.__INPUT_STUDIO_FEATURES__;
  try {
    delete globalThis.window.__INPUT_STUDIO_FEATURES__;
    assert.deepEqual(labels(render()), ['给个例子', '拷问我']);
    assert.deepEqual(labels(render({ turn: answerTurn(1) })), ['给个例子', '拷问我'], 'an older completed answer keeps its chips');
    const older = group(render({ turn: answerTurn(1) }));
    assert.equal(older.props['data-answer-turn'], '1');
    assert.equal(older.props['data-answer-message-id'], 'msg-1');
    assert.equal(labels(render({ turn: answerTurn(2, { status: 'open' }) })).length, 0, 'an open turn has no formal answer yet');
    assert.equal(labels(render({ turn: answerTurn(2, { closing: null }) })).length, 0, 'a turn without a closing answer has no chips');
    assert.equal(labels(render({ turn: answerTurn(2, { closing: { finalNode: { seq: 9 }, blocks: [{ kind: 'text', text: '中断 partial' }] } }) })).length, 0, 'an interruption fallback without a durable messageId is not a formal answer');
    assert.equal(labels(render({ turn: answerTurn(2, { text: '   ' }) })).length, 0, 'whitespace-only answer text has no chips');
    assert.equal(labels(render({ turn: answerTurn(2, { closing: { finalNode: { messageId: 'm-tool', seq: 9 }, blocks: [{ kind: 'tool' }] } }) })).length, 0, 'non-text assistant blocks are not a formal answer');
    assert.equal(labels(render({ turn: answerTurn(2, { data: null }) })).length, 0, 'a turn without turn-tail data has no chips');
    assert.equal(labels(render({ turn: answerTurn(2, { data: { get() { throw new Error('not ready'); } } }) })).length, 0, 'a failing data reader hides chips instead of throwing');
    assert.deepEqual(labels(render({ input: { draft: '继续写' } })), ['给个例子', '拷问我'], 'an ordinary draft keeps suggestions');
    assert.deepEqual(labels(render({ input: { draft: '继续写', draftRev: 9, occurrences: [] } })), ['给个例子', '拷问我'], 'editor updates keep suggestions');
    assert.deepEqual(labels(render({ input: { attachmentIds: ['a1'] } })), ['给个例子', '拷问我'], 'attachments keep suggestions');
    assert.deepEqual(labels(render({ input: { draft: '继续写', phase: 'claimed' } })), ['给个例子', '拷问我'], 'a claimed input keeps suggestions');
    assert.deepEqual(labels(render({ input: { draft: '继续写', phase: 'submitting' } })), ['给个例子', '拷问我'], 'submitting keeps suggestions');
    assert.deepEqual(labels(render({ input: { draft: '继续写', phase: 'sending' } })), ['给个例子', '拷问我'], 'sending keeps suggestions');

    globalThis.window.__INPUT_STUDIO_FEATURES__ = {
      getSnapshot: () => ({ features: [{ id: 'quickPrompts', enabled: false }], pending: {} }),
      subscribe: () => () => {},
      isEnabled: id => id !== 'quickPrompts',
    };
    assert.equal(labels(render()).length, 0, 'the quickPrompts switch hides the chips');
  } finally {
    if (previous === undefined) delete globalThis.window.__INPUT_STUDIO_FEATURES__;
    else globalThis.window.__INPUT_STUDIO_FEATURES__ = previous;
  }
});

test('clicking a chip with a draft or attachments quotes the answer and inserts without sending', async () => {
  const prompts = [{ label: '先说结论', text: '先给结论，再给理由，控制在五行以内。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: prompts }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-draft');
  const t = browserT;
  const calls = [];
  const actions = {
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { start: 3, end: 3, draftRev: 4 }; },
    insertText(text, span) { calls.push(['insertText', text, span.start]); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  const render = (input, turn = answerTurn(1)) => {
    resetHooks();
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio, t, sessionId: 'sess-draft', inputActions: actions, turn,
      useInput: selector => selector(input),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes;
  };
  const chipOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-suggestion');
  const hasConfirm = nodes => nodes.some(node => node.type === 'button' && String(node.props.className).includes('pp-quick-confirm-send'));
  const draftNodes = render({ draft: '我的草稿', phase: 'plain', attachmentIds: [], draftRev: 4 });
  chipOf(draftNodes).props.onClick();
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'], 'a draft path quotes and inserts at the captured cursor');
  assert.equal(calls[0][1], '第 1 轮原回答');
  assert.equal(calls[0][2].title, '第 1 轮回答');
  assert.deepEqual(calls[2], ['insertText', prompts[0].text, 3]);
  assert.equal(hasConfirm(draftNodes), false, 'a draft path never arms a send');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.some(call => call[0] === 'submit'), false, 'a live draft is never submitted');
  assert.equal(calls.some(call => call[0] === 'setDraft'), false, 'the whole draft is not replaced');

  calls.length = 0;
  const attachmentNodes = render({ draft: '', phase: 'plain', attachmentIds: ['a1'] });
  chipOf(attachmentNodes).props.onClick();
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'], 'attachments take the insert-only path too');
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.some(call => call[0] === 'submit'), false);
  assert.equal(hasConfirm(attachmentNodes), false);

  calls.length = 0;
  const busyNodes = render({ draft: '', phase: 'sending', attachmentIds: [] });
  chipOf(busyNodes).props.onClick();
  assert.deepEqual(calls, [], 'a non-plain composer refuses the click before editing');
  assert.equal(hasConfirm(busyNodes), false);
});

test('an empty idle draft arms inline confirmation, then quotes, inserts and submits once', async () => {
  const prompts = [{ label: '先说结论', text: '先给结论，再给理由，控制在五行以内。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: prompts }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-send');
  const t = browserT;
  const calls = [];
  const actions = {
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { start: 0, end: 0, draftRev: 1 }; },
    insertText(text, span) { calls.push(['insertText', text, span.start]); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  const idle = { draft: '', phase: 'plain', attachmentIds: [] };
  const turn = answerTurn(1);
  resetHooks();
  const mount = (input = idle, answer = turn) => {
    hooks.index = 0;
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio, t, sessionId: 'sess-send', inputActions: actions, turn: answer,
      useInput: selector => selector(input),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes;
  };
  const chipOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-suggestion');
  const sendOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-quick-confirm-send');
  const first = mount();
  assert.ok(chipOf(first));
  chipOf(first).props.onClick();
  assert.deepEqual(calls, [], 'the first click on an empty draft only arms a confirmation');
  const armed = mount();
  assert.ok(sendOf(armed), 'the inline confirmation row renders');
  assert.ok(armed.some(node => node.type === 'span' && node.props.className === 'pp-quick-confirm-text' && node.children.join('') === '引用第 1 轮回答并发送「先说结论」？'));
  const send = sendOf(armed);
  send.props.onClick();
  send.props.onClick();
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText'], 'confirm quotes and inserts before the submit tick');
  assert.equal(calls[0][1], '第 1 轮原回答');
  assert.equal(calls[2][1], prompts[0].text);
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText', 'submit'], 'a duplicated confirm event still submits exactly once');
  assert.equal(calls.some(call => call[0] === 'setDraft'), false);
  const after = mount();
  assert.equal(sendOf(after), undefined, 'the confirmation closes after sending');
  assert.ok(chipOf(after), 'the completed answer keeps its chips after sending');
  assert.ok(chipOf(mount(idle, answerTurn(2))), 'another completed answer renders its own chips');
});

test('confirmation rechecks draft, phase and draftRev; cancel and failed writes never submit', async () => {
  const prompts = [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: prompts }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-race');
  const t = browserT;
  const idle = { draft: '', phase: 'plain', attachmentIds: [] };
  const turn = answerTurn(1);
  const makeMount = actions => {
    const mount = (input = idle) => {
      hooks.index = 0;
      const tree = ReactStub.createElement(browser.QuickSuggestions, {
        studio, t, sessionId: 'sess-race', inputActions: actions, turn,
        useInput: selector => selector(input),
      });
      const nodes = [];
      walk(tree, node => nodes.push(node));
      return nodes;
    };
    return mount;
  };
  const chipOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-suggestion');
  const sendOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-quick-confirm-send');
  const cancelOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-quick-confirm-cancel');

  const calls = [];
  const actions = {
    insertQuote(text) { calls.push(['insertQuote', text]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { draftRev: 2 }; },
    insertText(text, span) { calls.push(['insertText', text, span.draftRev]); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  resetHooks();
  let mount = makeMount(actions);
  mount();
  chipOf(mount()).props.onClick();
  const staleSend = sendOf(mount());
  assert.ok(staleSend);
  mount({ draft: '刚输入的字', phase: 'plain', attachmentIds: [] });
  assert.equal(sendOf(mount({ draft: '刚输入的字', phase: 'plain', attachmentIds: [] })), undefined, 'a changed draft hides the confirmation');
  staleSend.props.onClick();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(calls.some(call => call[0] === 'submit'), false, 'a stale confirm must never send after the user typed');
  assert.equal(calls[0][0], 'insertQuote');
  assert.equal(calls.some(call => call[0] === 'setDraft'), false);

  calls.length = 0;
  resetHooks();
  mount = makeMount(actions);
  mount();
  chipOf(mount()).props.onClick();
  const cancel = cancelOf(mount());
  assert.ok(cancel);
  cancel.props.onClick();
  assert.deepEqual(calls, [], 'cancel writes nothing');
  assert.equal(sendOf(mount()), undefined, 'cancel clears the armed confirmation');

  calls.length = 0;
  resetHooks();
  const failing = {
    insertQuote(text) { calls.push(['insertQuote', text]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { draftRev: 3 }; },
    insertText() { calls.push(['insertText']); return false; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  mount = makeMount(failing);
  mount();
  chipOf(mount()).props.onClick();
  sendOf(mount()).props.onClick();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote', 'captureInsertion', 'insertText', 'setDraft'], 'a failed prompt insert restores the empty baseline');
  assert.deepEqual(calls[3], ['setDraft', '']);
  assert.equal(calls.some(call => call[0] === 'submit'), false);
  assert.ok(mount().some(node => node.type === 'div' && node.props.className.includes('pp-toast') && node.children.join('') === t('quickFailed')));

  calls.length = 0;
  resetHooks();
  const noQuote = {
    insertQuote(text) { calls.push(['insertQuote', text]); return false; },
    captureInsertion() { calls.push(['captureInsertion']); return { draftRev: 1 }; },
    insertText() { calls.push(['insertText']); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  mount = makeMount(noQuote);
  mount();
  chipOf(mount()).props.onClick();
  sendOf(mount()).props.onClick();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(calls.map(call => call[0]), ['insertQuote'], 'a failed quote writes nothing else');
  assert.equal(calls.some(call => call[0] === 'submit'), false);
  assert.ok(mount().some(node => node.type === 'div' && node.props.className.includes('pp-toast') && node.children.join('') === t('quickQuoteFailed')));
});

test('a status refresh keeps the last valid quick prompts except for valid arrays, which replace or clear them', async () => {
  const first = [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }];
  const next = [{ label: '先说结论', text: '先给结论，再给理由。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: first }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, first);
  const labels = () => {
    resetHooks();
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio,
      t: browserT,
      sessionId: 'sess-refresh',
      inputActions: { setDraft() {}, submit() {} },
      turn: answerTurn(1),
      useInput: selector => selector({ draft: '', phase: 'plain', attachmentIds: [] }),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes
      .filter(node => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.includes('pp-suggestion'))
      .map(node => node.children.filter(child => child !== null && child !== undefined).join(''));
  };
  assert.deepEqual(labels(), ['给个例子']);

  let hold = null;
  globalThis.fetch = () => new Promise(resolve => { hold = resolve; });
  const pending = studio.refresh('sess-refresh');
  assert.equal(studio.getSnapshot().status, 'loading');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, first, 'loading keeps the last valid list');
  assert.deepEqual(labels(), ['给个例子'], 'chips stay rendered while the refresh is in flight');
  hold(jsonResponse({ ok: true, data: localStatus({ quickPrompts: next }) }));
  await pending;
  assert.equal(studio.getSnapshot().status, 'ready');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, next);
  assert.deepEqual(labels(), ['先说结论']);

  const withoutPrompts = localStatus();
  delete withoutPrompts.quickPrompts;
  globalThis.fetch = async () => jsonResponse({ ok: true, data: withoutPrompts });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, next, 'a payload without prompts keeps the last valid list');
  assert.deepEqual(labels(), ['先说结论']);

  globalThis.fetch = async () => jsonResponse({ ok: true, data: { ...localStatus(), quickPrompts: { label: '非数组', text: '不是列表' } } });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, next, 'a non-array payload keeps the last valid list');
  assert.deepEqual(labels(), ['先说结论']);

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: { code: 'DOWN', message: '服务暂不可用' } }), { status: 503, headers: { 'content-type': 'application/json' } });
  await studio.refresh('sess-refresh');
  assert.equal(studio.getSnapshot().status, 'error');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, next, 'a failed refresh keeps the last valid list');
  assert.deepEqual(labels(), ['先说结论'], 'chips stay visible after a failed refresh');

  globalThis.fetch = async () => jsonResponse({ ok: true, data: { ...localStatus(), quickPrompts: [null, { label: '保留这条', text: '只看有效条目。' }, { label: '空白', text: '   ' }] } });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, [{ label: '保留这条', text: '只看有效条目。' }], 'valid entries replace the previous list and invalid ones are dropped');
  assert.deepEqual(labels(), ['保留这条']);

  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: [] }) });
  await studio.refresh('sess-refresh');
  assert.equal(studio.getSnapshot().status, 'ready');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, [], 'an explicit empty array clears the list');
  assert.deepEqual(labels(), [], 'cleared prompts hide the chips');

  globalThis.fetch = async () => jsonResponse({ ok: true, data: withoutPrompts });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, [], 'a missing field after a clear keeps the cleared list');
  assert.deepEqual(labels(), []);

  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: first }) });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, first, 'a later valid array repopulates the list');
  assert.deepEqual(labels(), ['给个例子']);

  globalThis.fetch = async () => jsonResponse({ ok: true, data: { ...localStatus(), quickPrompts: [{ label: '空的', text: '   ' }, 42, null] } });
  await studio.refresh('sess-refresh');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, [], 'an array without valid entries clears the list');
  assert.deepEqual(labels(), [], 'an array without valid entries hides the chips');
});

test('quick prompts are scoped to the loaded session and never reuse another session list', async () => {
  const promptsA = [{ label: '会话 A', text: '只属于会话 A。' }];
  const promptsB = [{ label: '会话 B', text: '只属于会话 B。' }];
  const calls = [];
  let releaseB = null;
  globalThis.fetch = async url => {
    const path = String(url);
    calls.push(path);
    if (path.includes('sessionId=sess-b') && releaseB === null) {
      return await new Promise(resolve => { releaseB = resolve; });
    }
    if (path.includes('sessionId=sess-a')) return jsonResponse({ ok: true, data: localStatus({ quickPrompts: promptsA }) });
    return jsonResponse({ ok: true, data: localStatus({ quickPrompts: promptsB }) });
  };
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-a');
  const render = sessionId => {
    resetHooks();
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio,
      t: browserT,
      sessionId,
      inputActions: { setDraft() {}, submit() {} },
      turn: answerTurn(1),
      useInput: selector => selector({ draft: '', phase: 'plain', attachmentIds: [] }),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes
      .filter(node => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.includes('pp-suggestion'))
      .map(node => node.children.filter(child => child !== null && child !== undefined).join(''));
  };
  assert.deepEqual(render('sess-a'), ['会话 A']);
  assert.deepEqual(render('sess-b'), [], 'another session never reuses session A prompts before it loads');

  const loadingB = studio.ensureLoaded('sess-b');
  assert.equal(studio.getSnapshot().status, 'loading');
  assert.deepEqual(studio.getSnapshot().server.quickPrompts, [], 'switching sessions drops the previous session list while B loads');
  assert.deepEqual(render('sess-b'), [], 'session B stays empty while its first load is in flight');
  assert.deepEqual(render('sess-a'), [], 'session A does not render while the active load belongs to B');
  releaseB(jsonResponse({ ok: true, data: localStatus({ quickPrompts: promptsB }) }));
  await loadingB;
  assert.ok(calls.some(url => url.includes('/status?sessionId=sess-a')));
  assert.ok(calls.some(url => url.includes('/status?sessionId=sess-b')));
  assert.deepEqual(render('sess-b'), ['会话 B']);
  assert.deepEqual(render('sess-a'), [], 'session A does not reuse session B prompts');

  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: { code: 'DOWN', message: '服务暂不可用' } }), { status: 503, headers: { 'content-type': 'application/json' } });
  await studio.refresh('sess-b');
  assert.equal(studio.getSnapshot().status, 'error');
  assert.deepEqual(render('sess-b'), ['会话 B'], 'B keeps its own last valid list after a failed refresh');
  assert.deepEqual(render('sess-a'), [], 'A still does not borrow B prompts');

  let releaseA = null;
  globalThis.fetch = async () => new Promise(resolve => { releaseA = resolve; });
  const loadingA = studio.ensureLoaded('sess-a');
  assert.equal(studio.getSnapshot().status, 'loading');
  assert.deepEqual(render('sess-a'), ['会话 A'], 'A shows its own cached list while reloading');
  assert.deepEqual(render('sess-b'), [], 'B does not show while A is loading');
  releaseA(jsonResponse({ ok: true, data: localStatus({ quickPrompts: promptsA }) }));
  await loadingA;
  assert.deepEqual(render('sess-a'), ['会话 A']);
});

test('quick prompts survive an unrelated background status load and later replace cleanly', async () => {
  const first = [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }];
  const next = [{ label: '先说结论', text: '先给结论，再给理由。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: first }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-keep');
  const labels = () => {
    hooks.index = 0;
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio,
      t: browserT,
      sessionId: 'sess-keep',
      inputActions: { setDraft() {}, submit() {} },
      turn: answerTurn(1),
      useInput: selector => selector({ draft: '正在输入', phase: 'plain', attachmentIds: [] }),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes
      .filter(node => node.type === 'button' && typeof node.props.className === 'string' && node.props.className.includes('pp-suggestion'))
      .map(node => node.children.filter(child => child !== null && child !== undefined).join(''));
  };
  resetHooks();
  assert.deepEqual(labels(), ['给个例子']);
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: [] }) });
  await studio.refresh();
  assert.equal(studio.getSnapshot().quickPromptsFor, '', 'the background refresh belongs to no session');
  assert.deepEqual(labels(), ['给个例子'], 'the mounted session keeps its cached prompts while typing');
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: next }) });
  await studio.refresh('sess-keep');
  assert.deepEqual(labels(), ['先说结论'], 'a session refresh still replaces the list');
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: [] }) });
  await studio.refresh('sess-keep');
  assert.deepEqual(labels(), [], 'a valid empty list still clears the chips');
});

test('composer actions render only optimize on the right, and keep disabled controls readable', async () => {
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus() });
  const studio = browser.createStudio();
  await studio.ensureLoaded();
  resetHooks();
  const tree = ReactStub.createElement(browser.ComposerActions, {
    studio,
    t: browserT,
    useInput: selector => selector({ draft: '' }),
    inputActions: {},
    sessionId: 'sess-actions',
  });
  const nodes = [];
  walk(tree, node => nodes.push(node));
  const actions = nodes.find(node => node.type === 'span' && node.props.className === 'pp-composer-actions');
  assert.ok(actions);
  const buttons = nodes.filter(node => node.type === 'button');
  assert.equal(buttons.length, 1, 'voice and its recording controls are no longer rendered');
  assert.ok(buttons.some(node => String(node.props['aria-label']).startsWith('优化输入')));
  assert.equal(buttons.some(node => String(node.props['aria-label']).startsWith('语音输入')), false);
  assert.equal(nodes.some(node => node.props.role === 'menu' || node.props['aria-haspopup'] === 'menu'), false, 'no quick prompt dropdown remains in the toolbar');
  assert.ok(browser.CSS.includes('.pp-composer-actions'));
  assert.ok(browser.CSS.includes('.pp-suggestion'));
  assert.equal(browser.CSS.includes('.pp-quick-menu'), false);
  const disabledRule = browser.CSS.match(/\.pp-composer-btn:disabled\s*\{[^}]*\}/);
  assert.ok(disabledRule);
  assert.equal(disabledRule[0].includes('opacity'), false, 'disabled buttons keep full text/icon contrast');
});

test('panelT falls back to STRINGS for empty, raw-key and throwing host translators while keeping interpolation', () => {
  const expected = '引用第 2 轮回答并发送「给个例子」？';
  for (const host of [key => key, () => undefined, () => '', () => { throw new Error('missing'); }]) {
    const t = browser.panelT({ t: host });
    assert.equal(t('quickConfirmLabel', { turn: 2, label: '给个例子' }), expected);
    assert.equal(t('quickConfirmSend'), '引用并发送');
    assert.equal(t('quickConfirmCancel'), '取消');
    assert.equal(t('missingKey'), 'missingKey', 'truly unknown keys still degrade to the key');
  }
  assert.equal(browser.panelT({})('quickConfirmSend'), '引用并发送');
  const custom = browser.panelT({ t: key => key === 'quickConfirmLabel' ? '确认第 {turn} 轮：{label}' : key });
  assert.equal(custom('quickConfirmLabel', { turn: 2, label: '示例' }), '确认第 2 轮：示例', 'host translations win and keep interpolation');
});

test('QuickSuggestions renders localized confirmation and feedback when the host translator returns raw keys', async () => {
  const prompts = [{ label: '先说结论', text: '先给结论，再给理由，控制在五行以内。' }];
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ quickPrompts: prompts }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-raw-key');
  const calls = [];
  const actions = {
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); return true; },
    captureInsertion() { calls.push(['captureInsertion']); return { start: 0, end: 0, draftRev: 1 }; },
    insertText(text, span) { calls.push(['insertText', text, span.start]); return true; },
    setDraft(value) { calls.push(['setDraft', value]); },
    submit() { calls.push(['submit']); },
  };
  const turn = answerTurn(1);
  const idle = { draft: '', phase: 'plain', attachmentIds: [] };
  const mount = (input = idle) => {
    hooks.index = 0;
    const tree = ReactStub.createElement(browser.QuickSuggestions, {
      studio, t: key => key, sessionId: 'sess-raw-key', inputActions: actions, turn,
      useInput: selector => selector(input),
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes;
  };
  const chipOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-suggestion');
  const sendOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-quick-confirm-send');
  const cancelOf = nodes => nodes.find(node => node.type === 'button' && node.props.className === 'pp-quick-confirm-cancel');
  resetHooks();
  const first = mount();
  chipOf(first).props.onClick();
  const armed = mount();
  assert.equal(sendOf(armed).children.join(''), '引用并发送');
  assert.equal(cancelOf(armed).children.join(''), '取消');
  const confirmText = armed.find(node => node.type === 'span' && node.props.className === 'pp-quick-confirm-text');
  assert.equal(confirmText.children.join(''), '引用第 1 轮回答并发送「先说结论」？');
  const confirmRow = armed.find(node => node.type === 'div' && node.props.className === 'pp-quick-confirm');
  assert.equal(confirmRow.props['aria-label'], '引用第 1 轮回答并发送「先说结论」？');
  const suggestions = armed.find(node => node.type === 'div' && node.props.className === 'pp-suggestions');
  assert.equal(suggestions.props['aria-label'], '快捷追问');
  const visibleText = [];
  for (const node of armed) {
    if (node.text !== undefined) visibleText.push(node.text);
    if (node.props && typeof node.props['aria-label'] === 'string') visibleText.push(node.props['aria-label']);
    if (Array.isArray(node.children) && node.children.every(child => typeof child === 'string')) visibleText.push(node.children.join(''));
  }
  assert.equal(visibleText.some(value => /^quick(Confirm|Suggestions|Quote)/.test(value)), false, 'no raw confirmation or suggestion key is rendered');

  const draftNodes = mount({ draft: '我的草稿', phase: 'plain', attachmentIds: [], draftRev: 2 });
  chipOf(draftNodes).props.onClick();
  assert.equal(calls[0][0], 'insertQuote');
  assert.equal(calls[0][2].label, '原回答');
  assert.equal(calls[0][2].title, '第 1 轮回答');
  const afterInsert = mount({ draft: '我的草稿', phase: 'plain', attachmentIds: [], draftRev: 2 });
  const toast = afterInsert.find(node => node.type === 'div' && String(node.props.className).includes('pp-toast'));
  assert.ok(toast);
  assert.equal(toast.children.join(''), browser.STRINGS.quickQuotedInserted);
});

test('ComposerActions falls back to STRINGS when the host translator returns raw keys or nothing', async () => {
  const emptyModel = { available: true, provider: '', model: '', source: 'unknown' };
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus({ model: emptyModel }) });
  const studio = browser.createStudio();
  await studio.ensureLoaded('sess-raw-composer');
  const render = translator => {
    resetHooks();
    const tree = ReactStub.createElement(browser.ComposerActions, {
      studio, t: translator, useInput: selector => selector({ draft: '' }), inputActions: {}, sessionId: 'sess-raw-composer',
    });
    const nodes = [];
    walk(tree, node => nodes.push(node));
    return nodes;
  };
  const expected = '优化输入（结构优化）';
  for (const translator of [key => key, () => undefined, () => '', () => { throw new Error('missing'); }]) {
    const button = render(translator).find(node => node.type === 'button');
    assert.ok(button);
    assert.equal(button.props['aria-label'], expected);
    assert.equal(button.props.title, expected);
  }
  const customButton = render(key => key === 'composerOptimizeTitle' ? '自定义优化（{mode}）' : key).find(node => node.type === 'button');
  assert.equal(customButton.props['aria-label'], '自定义优化（结构优化）', 'host translations win and keep interpolation');
});

test('the main panel keeps its new copy localized when the host translator returns raw keys', async () => {
  globalThis.fetch = async () => jsonResponse({
    ok: true,
    data: localStatus({ quickPrompts: [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }] }),
  });
  const studio = browser.createStudio();
  await studio.refresh('sess-raw-panel');
  const nav = browser.createNavigationStore('overview');
  const render = () => {
    resetHooks();
    const tree = ReactStub.createElement(browser.InputStudioPage, { studio, nav, t: key => key });
    const texts = [];
    const elements = [];
    walk(tree, node => { if (node.text !== undefined) texts.push(node.text); else elements.push(node); });
    return { texts, elements };
  };
  const cardTitles = nodes => nodes
    .filter(node => node.type === 'h2' && node.props.className === 'pp-card-title')
    .map(node => node.children.join(''));
  let view = render();
  assert.deepEqual(cardTitles(view.elements), ['功能开关', '优化模式', '提示词优化']);
  assert.deepEqual(view.elements.filter(node => node.type === 'button' && node.props.role === 'tab').map(node => node.children.join('')), ['总览', '优化', '快捷提问']);
  assert.deepEqual(view.elements.filter(node => node.type === 'button' && node.props.role === 'switch').map(node => node.props['aria-label']), ['提示词优化', '快捷提问']);
  assert.ok(view.texts.includes(browser.STRINGS.featureQuickPromptsDesc));
  assert.equal(view.texts.some(text => /^feature|^view|^sectionMode|^tabsLabel|^panelTitle/.test(text)), false, 'no raw panel key is rendered');
  nav.open('quickPrompts');
  view = render();
  assert.deepEqual(cardTitles(view.elements), ['快捷提问']);
  assert.ok(view.texts.includes(browser.STRINGS.quickPromptsDesc));
  assert.ok(view.texts.includes('共 1 条'), 'placeholder parameters keep working through the fallback');
  assert.equal(view.texts.includes('quickPromptsDesc'), false);
});

test('apply makeT falls back to STRINGS when the locale binding returns raw keys', async () => {
  globalThis.fetch = async () => jsonResponse({ ok: true, data: localStatus() });
  const tabs = [];
  const registrations = [];
  const ctx = {
    locale: { register() {}, bind() { return key => key; } },
    slots: {
      inject(key, callback) { return callback(); },
      register(definition, component) { registrations.push({ definition, component }); return () => {}; },
    },
    sidebarRightTabs: { register(definition) { tabs.push(definition); return () => {}; } },
    effect(callback) { return callback(); },
    provide() { return () => {}; },
    get() { return undefined; },
  };
  await plugin.apply(ctx);
  assert.equal(tabs.length, 1);
  assert.equal(tabs[0].title(), browser.STRINGS.tabTitle);
  assert.equal(tabs[0].guide[0].title(), browser.STRINGS.tabGuideTitle);
  const sidebar = registrations.find(entry => entry.definition.name === 'sidebar.panellist');
  assert.equal(sidebar.definition.label(), '输入增强');
  const injected = registrations.find(entry => entry.definition.name === 'main').definition.inject();
  assert.equal(injected.t('quickConfirmLabel', { turn: 3, label: '给个例子' }), '引用第 3 轮回答并发送「给个例子」？');
  assert.equal(injected.t('quickConfirmSend'), '引用并发送');
  await new Promise(resolve => setTimeout(resolve, 0));
});
