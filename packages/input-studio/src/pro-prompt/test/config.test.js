import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEFAULTS, VOICE_LANGUAGES, resolveConfig, resolveVoiceSettings } from '../lib/config.js';

test('defaults use local offline recognition and no upstream provider fields', () => {
  const { config, warnings } = resolveConfig({});
  assert.deepEqual(warnings, []);
  assert.equal(config.enabled, true);
  for (const key of ['apiKey', 'apiBase', 'apiKeyEnvFile', 'apiKeyEnvName', 'asrProvider', 'asrApiBase', 'asrModel', 'polishModel', 'review']) {
    assert.equal(key in config, false, key + ' is retired');
  }
  assert.equal('polishModel' in config, false, 'the optimizer has no model of its own');
  assert.match(config.capabilityCatalog, /dsh-doc/);
  for (const retired of ['dsh-confluence', 'dsh-code-pipeline', 'github-issue-first-workflow', 'pro-prompt']) {
    assert.equal(config.capabilityCatalog.includes(retired), false, retired + ' is not a current capability');
  }
  assert.equal(config.language, 'zh');
  assert.equal(config.defaultMode, 'structure');
  assert.equal(config.maxSeconds, 60);
  assert.equal(config.polish, 'auto');
  assert.equal(config.optimizeMaxTokens, 1536);
  assert.equal(config.polishTimeoutMs, 90000);
  assert.deepEqual({ ...config.localAsr }, { dataDir: '', modelDirectory: '', threads: 2, idleTimeoutMs: 300000, inferenceTimeoutMs: 120000 });
  assert.equal(Object.isFrozen(config), true);
  assert.equal(Object.isFrozen(config.localAsr), true);
  assert.equal(DEFAULTS.language, 'zh');
});

test('retired online fields, including a pasted key, are ignored without being echoed', () => {
  const { config, warnings } = resolveConfig({ apiKey: 'sk-secret-value-123456', apiBase: 'http://example.com/v1', asrModel: 'FunAudioLLM/SenseVoiceSmall', polishModel: 'deepseek-ai/DeepSeek-V4.1-Flash', review: 'always' });
  assert.equal('apiKey' in config, false);
  assert.equal('asrModel' in config, false);
  assert.equal('polishModel' in config, false);
  assert.equal(JSON.stringify(config).includes('sk-secret'), false);
  assert.equal(JSON.stringify(warnings).includes('sk-secret'), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /本地模型/);
});

test('local recognition options are bounded and accept a custom read-only directory', () => {
  const { config } = resolveConfig({ localAsr: { dataDir: '  D:/models  ', modelDirectory: 'D:/sensevoice', threads: 99, idleTimeoutMs: 1, inferenceTimeoutMs: 9999999 } });
  assert.equal(config.localAsr.dataDir, 'D:/models');
  assert.equal(config.localAsr.modelDirectory, 'D:/sensevoice');
  assert.equal(config.localAsr.threads, 8);
  assert.equal(config.localAsr.idleTimeoutMs, 10000);
  assert.equal(config.localAsr.inferenceTimeoutMs, 300000);
});

test('voice settings accept local options and reject unknown values', () => {
  const current = { maxSeconds: 60, language: 'zh', polish: 'auto' };
  const ok = resolveVoiceSettings({ maxSeconds: 30, language: 'ja', polish: true }, current);
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(ok.settings, { maxSeconds: 30, language: 'ja', polish: true });
  assert.deepEqual(VOICE_LANGUAGES, ['auto', 'zh', 'en', 'yue', 'ja', 'ko']);

  const clamped = resolveVoiceSettings({ maxSeconds: 900 }, current);
  assert.equal(clamped.settings.maxSeconds, 120);
  assert.deepEqual(clamped.warnings, []);

  const bad = resolveVoiceSettings({ maxSeconds: 'abc', language: 'fr', polish: 'maybe', asrModel: 'x' }, current);
  assert.deepEqual(bad.settings, current);
  assert.equal(bad.warnings.length, 3);

  const nothing = resolveVoiceSettings({ other: 1 }, current);
  assert.deepEqual(nothing.settings, current);
  assert.deepEqual(nothing.warnings, []);
});

test('mode aliases are accepted without a warning', () => {
  const { config, warnings } = resolveConfig({ defaultMode: '结构优化' });
  assert.equal(config.defaultMode, 'structure');
  assert.deepEqual(warnings, []);
});

test('an unknown mode falls back to structure and warns', () => {
  const { config, warnings } = resolveConfig({ defaultMode: 'creative' });
  assert.equal(config.defaultMode, 'structure');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /defaultMode/);
});

test('numeric bounds are clamped and booleans accept YAML strings', () => {
  const { config } = resolveConfig({ enabled: 'false', maxSeconds: 1, speechTimeoutMs: 1, optimizeTimeoutMs: 999999, maxPromptChars: 10, maxOutputTokens: 99999, polish: 'off' });
  assert.equal(config.enabled, false);
  assert.equal(config.maxSeconds, 5);
  assert.equal(config.polishTimeoutMs, 15000);
  assert.equal(config.optimizeTimeoutMs, 180000);
  assert.equal(config.maxPromptChars, 200);
  assert.equal(config.maxOutputTokens, 8192);
  assert.equal(config.polish, false);
});

test('a custom capability catalog is kept', () => {
  const { config } = resolveConfig({ capabilityCatalog: '- Skill custom-skill：测试' });
  assert.equal(config.capabilityCatalog, '- Skill custom-skill：测试');
});

test('quick prompts normalize strings, objects, and a bad list', () => {
  const clean = resolveConfig({});
  assert.equal(clean.config.quickPrompts.length, 5, 'four utilities plus the grill prompt');
  assert.equal(clean.config.quickPrompts[0].label, '没看懂，重讲');
  assert.match(clean.config.quickPrompts[0].text, /大白话/);
  const grilling = clean.config.quickPrompts.at(-1);
  assert.equal(grilling.label, '拷问我');
  assert.match(grilling.text, /分轮推进/);
  assert.match(grilling.text, /每轮.*一次问完/);
  assert.equal(grilling.text.includes('一次只问一个问题'), false);

  const custom = resolveConfig({ quickPrompts: ['直接给结论', { label: '太长标签超过十二个字', text: '  给例子  ' }, { label: '', text: '' }, 42] });
  assert.deepEqual(custom.config.quickPrompts, [
    { label: '直接给结论', text: '直接给结论' },
    { label: '太长标签超过十二个字'.slice(0, 12), text: '给例子' },
  ]);

  const many = resolveConfig({ quickPrompts: Array.from({ length: 9 }, (_, index) => '提示 ' + index) });
  assert.equal(many.config.quickPrompts.length, 6, 'list is capped');

  const empty = resolveConfig({ quickPrompts: [] });
  assert.equal(empty.config.quickPrompts.length, 5, 'empty list falls back to the defaults');
  assert.ok(empty.warnings.some(warning => warning.includes('quickPrompts')));
});
