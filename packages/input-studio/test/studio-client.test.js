// Main panel, sidebar presence, navigation service and feature switches of the input-studio client.
import assert from 'node:assert/strict';
import { test } from 'node:test';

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
    const setter = next => { hooks.values[slot] = typeof next === 'function' ? next(hooks.values[slot]) : next; };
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

function resetHooks() {
  hooks.values = [];
  hooks.index = 0;
}

function walk(node, visit) {
  if (node === null || node === undefined || node === false) return;
  if (Array.isArray(node)) { for (const child of node) walk(child, visit); return; }
  if (typeof node === 'string' || typeof node === 'number') { visit({ text: String(node) }); return; }
  if (typeof node.type === 'function') {
    if (node.type === ReactStub.Fragment) { walk(node.children, visit); return; }
    visit(node);
    walk(node.type(node.props || {}), visit);
    return;
  }
  visit(node);
  walk(node.children, visit);
}

let captured = null;
const windowListeners = new Map();
globalThis.window = {
  __ModuleLoader__: { load(definition) { captured = definition; } },
  isSecureContext: true,
  localStorage: { removeItem() {} },
  addEventListener(type, handler) {
    const list = windowListeners.get(type) || [];
    list.push(handler);
    windowListeners.set(type, list);
  },
  removeEventListener(type, handler) {
    const list = windowListeners.get(type) || [];
    windowListeners.set(type, list.filter(entry => entry !== handler));
  },
};
function emit(type) {
  for (const handler of [...(windowListeners.get(type) || [])]) handler({ type });
}
globalThis.document = {
  querySelector() { return null; },
  createElement() { return { dataset: {}, textContent: '' }; },
  head: { appendChild() {} },
};
function statusData() {
  return {
    enabled: true, offlineRecognition: true, defaultMode: 'structure', defaultPersisted: true,
    language: 'zh', maxSeconds: 60, polish: 'auto', offlineRecognition: true,
    asrReady: false, modelState: 'missing',
    quickPrompts: [{ label: '给个例子', text: '给一个具体例子，说明它怎么用。' }],
    asr: { engine: 'sensevoice-local', provider: 'local', offlineRecognition: true, ready: false, state: 'missing', model: 'sensevoice-small-int8', modelLabel: 'SenseVoiceSmall int8', totalBytes: 241357257, files: [], download: null, error: '' },
    model: { available: true, provider: 'deepseek', model: 'deepseek-v4.1', source: 'session' },
    features: { voice: true, optimize: true, quickPrompts: true },
  };
}
globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, data: statusData() }), { status: 200, headers: { 'content-type': 'application/json' } });
await import('../src/pro-prompt/client.js');

const plugin = captured.factory(function requireStub(name) {
  if (name === 'react') return ReactStub;
  throw new Error('unexpected module: ' + name);
});
const browser = plugin.__test;

function makeCtx() {
  const registrations = [];
  const removed = [];
  const provided = {};
  const selected = [];
  const ctx = {
    locale: { register() {}, bind() { return key => browser.STRINGS[key] || key; } },
    slots: {
      inject(key, callback) { return callback(); },
      register(definition, component) {
        registrations.push({ definition, component });
        return () => { removed.push(definition.id || definition.key); };
      },
    },
    effect(callback) { return callback(); },
    provide(name, value) { provided[name] = value; return () => {}; },
    get(name) { return name === 'layout' ? { selectPanel(id) { selected.push(id); } } : undefined; },
  };
  return { ctx, registrations, removed, provided, selected };
}

test('apply provides inputStudioNavigation that selects the main panel and switches its view', async () => {
  const h = makeCtx();
  await plugin.apply(h.ctx);
  const main = h.registrations.find(entry => entry.definition.name === 'main');
  assert.ok(main);
  assert.equal(main.definition.key, 'input-studio');
  assert.equal(main.component, browser.InputStudioPage);
  const injected = main.definition.inject();
  assert.equal(injected.studio !== null && typeof injected.studio === 'object', true);
  assert.equal(injected.nav.getSnapshot().view, 'overview');
  assert.equal(typeof injected.t, 'function');

  const navigation = h.provided.inputStudioNavigation;
  assert.equal(typeof navigation.open, 'function');
  assert.equal(navigation.panelId, 'input-studio');
  assert.deepEqual(navigation.views, ['overview', 'voice', 'optimize', 'quickPrompts']);
  assert.equal(navigation.open('quickPrompts'), 'quickPrompts');
  assert.equal(injected.nav.getSnapshot().view, 'quickPrompts');
  assert.deepEqual(h.selected, ['input-studio']);
  assert.equal(navigation.getView(), 'quickPrompts');
  assert.equal(navigation.open('bogus'), 'overview');
  assert.equal(injected.nav.getSnapshot().view, 'overview');
  assert.deepEqual(h.selected, ['input-studio', 'input-studio']);
});

test('the standalone sidebar entry hides while Workbench is active and returns on the presence event', async () => {
  window.__DSH_WORKBENCH_ACTIVE__ = true;
  try {
    const h = makeCtx();
    await plugin.apply(h.ctx);
    assert.equal(h.registrations.some(entry => entry.definition.name === 'sidebar.panellist'), false, 'no standalone sidebar entry while Workbench is active');
    assert.equal(h.registrations.some(entry => entry.definition.name === 'main'), true, 'the main panel still registers');

    window.__DSH_WORKBENCH_ACTIVE__ = false;
    emit('dsh-workbench:presence');
    const entries = h.registrations.filter(entry => entry.definition.name === 'sidebar.panellist');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].definition.id, 'input-studio');
    assert.equal(entries[0].definition.order, 24);
    assert.equal(entries[0].definition.label(), '输入增强');
    assert.equal(entries[0].component, browser.PanelIcon);

    window.__DSH_WORKBENCH_ACTIVE__ = true;
    emit('dsh-workbench:presence');
    assert.deepEqual(h.removed, ['input-studio'], 'the sidebar entry is disposed when Workbench takes over again');
  } finally {
    delete window.__DSH_WORKBENCH_ACTIVE__;
    windowListeners.clear();
  }
});

test('the overview feature switches cover voice, optimize and quickPrompts and show locked entries', async () => {
  const toggles = [];
  const snapshot = {
    features: [
      { id: 'voice', enabled: true, locked: false },
      { id: 'optimize', enabled: false, locked: true },
      { id: 'quickPrompts', enabled: true, locked: false },
    ],
    pending: {},
  };
  window.__INPUT_STUDIO_FEATURES__ = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    isEnabled: id => { const entry = snapshot.features.find(item => item.id === id); return entry === undefined ? true : entry.enabled !== false; },
    isLocked: id => { const entry = snapshot.features.find(item => item.id === id); return entry !== undefined && entry.locked === true; },
    ensureLoaded() {},
    toggle: async (id, enabled) => { toggles.push([id, enabled]); return { ok: true }; },
  };
  try {
    resetHooks();
    const t = key => browser.STRINGS[key] || key;
    const tree = ReactStub.createElement(browser.FeatureSwitches, { t });
    const nodes = [];
    const texts = [];
    walk(tree, node => { nodes.push(node); if (node.text !== undefined) texts.push(node.text); });
    const switches = nodes.filter(node => node.type === 'button' && node.props.role === 'switch');
    assert.deepEqual(switches.map(node => node.props['aria-label']), ['语音输入', '快捷提问'], 'optimize is locked so it has no switch button');
    assert.equal(switches[0].props['aria-checked'], true);
    assert.equal(switches[1].props['aria-checked'], true);
    assert.ok(texts.includes('已在配置中关闭'));
    switches[0].props.onClick();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(toggles, [['voice', false]]);
    switches[1].props.onClick();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(toggles[1], ['quickPrompts', false]);
  } finally {
    delete window.__INPUT_STUDIO_FEATURES__;
  }
});

test('the main panel tabs switch views and the quickPrompts view lists the configured prompts', async () => {
  const studio = browser.createStudio();
  await studio.ensureLoaded();
  const nav = browser.createNavigationStore('overview');
  const t = key => browser.STRINGS[key] || key;
  const render = () => {
    resetHooks();
    const tree = ReactStub.createElement(browser.InputStudioPage, { studio, nav, t });
    const nodes = [];
    const texts = [];
    walk(tree, node => { nodes.push(node); if (node.text !== undefined) texts.push(node.text); });
    return { nodes, texts };
  };
  let view = render();
  const tabs = view.nodes.filter(node => node.type === 'button' && node.props.role === 'tab');
  assert.deepEqual(tabs.map(node => node.children.join('')), ['总览', '语音', '优化', '快捷提问']);
  const quickTab = tabs[3];
  quickTab.props.onClick();
  assert.equal(nav.getSnapshot().view, 'quickPrompts');
  view = render();
  const cardTitles = view.nodes.filter(node => node.type === 'h2' && node.props.className === 'pp-card-title').map(node => node.children.join(''));
  assert.deepEqual(cardTitles, ['快捷提问']);
  assert.ok(view.texts.includes('给个例子'));
  assert.ok(view.texts.includes('给一个具体例子，说明它怎么用。'));
  assert.ok(view.texts.some(text => text.includes('proPrompt.quickPrompts')));
});
