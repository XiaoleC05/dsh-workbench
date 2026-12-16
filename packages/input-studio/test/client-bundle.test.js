// Execute the generated client.js the way the host module loader does.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('the built module exposes one dsh-input-studio client and both surfaces apply cleanly', async () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  let captured = null;
  const fakeWindow = {
    __ModuleLoader__: { load(definition) { captured = definition; } },
    localStorage: { removeItem() {} },
  };
  new Function('window', source)(fakeWindow);
  assert.ok(captured);
  assert.equal(captured.id, 'dsh-input-studio');
  assert.equal(typeof captured.factory, 'function');

  const ReactStub = { Fragment: Symbol('Fragment'), createElement() { return null; } };
  const plugin = captured.factory(function requireStub(name) {
    if (name === 'react') return ReactStub;
    throw new Error('unexpected module: ' + name);
  });
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'layout']);
  assert.equal(typeof plugin.apply, 'function');

  const registrations = [];
  const provided = {};
  const selected = [];
  const ctx = {
    locale: { register() {}, bind() { return key => key; } },
    slots: {
      inject(key, callback) { return callback(); },
      register(definition, component) { registrations.push({ definition, component }); return () => {}; },
    },
    effect(callback) { return callback(); },
    provide(name, value) { provided[name] = value; return () => {}; },
    get(name) { return name === 'layout' ? { selectPanel(id) { selected.push(id); } } : undefined; },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, data: { features: [], catalog: [], quickPrompts: [], defaultMode: 'structure' } }), { status: 200 });
  try {
    assert.doesNotThrow(() => plugin.apply(ctx));
    await new Promise(resolve => setTimeout(resolve, 10));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const names = registrations.map(entry => entry.definition.name);
  assert.ok(names.includes('main'));
  assert.ok(names.includes('sidebar.panellist'));
  assert.ok(names.includes('conversation.input.right'));
  assert.ok(names.includes('conversation.chat.turnTail'));
  assert.equal(registrations.find(entry => entry.definition.name === 'main').definition.key, 'input-studio');
  assert.equal(typeof provided.inputStudioNavigation.open, 'function');
  assert.deepEqual(provided.inputStudioNavigation.views, ['overview', 'optimize', 'quickPrompts']);
  provided.inputStudioNavigation.open('voice');
  assert.deepEqual(selected, ['input-studio']);
  assert.equal(provided.inputStudioNavigation.getView(), 'overview', 'the retired voice view lands on overview');
  assert.equal(fakeWindow.__INPUT_STUDIO_FEATURES__ !== undefined, true, 'the feature store is created under its own window key');
  assert.equal(fakeWindow.__ASSIST_SUITE_FEATURES__, undefined);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(fakeWindow.__INPUT_STUDIO_FEATURES__.getSnapshot().status, 'ready');
});
