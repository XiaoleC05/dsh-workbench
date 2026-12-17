// Manifest, bundled display metadata and standalone-client guardrails.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function walk(directory, found = []) {
  for (const entry of readdirSync(directory)) {
    if (entry === 'node_modules') continue;
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) walk(full, found);
    else if (entry.endsWith('.js')) found.push(full);
  }
  return found;
}

test('package.json declares the bundle, exports, dependency pins and files whitelist', () => {
  assert.equal(pkg.name, 'dsh-input-studio');
  assert.equal(pkg.version, '0.2.1');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.main, './index.js');
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.exports['.'], './index.js');
  assert.equal(pkg.exports['./client'], './client.js');
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json');
  assert.equal(pkg.exports['./icon'], './icon.svg');
  for (const entry of ['./index.js', './client.js', 'cordis.patch.yml', 'src/*.js', 'src/pro-prompt/index.js', 'src/pro-prompt/lib/*.js', 'locale/*.json', 'docs', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(entry), 'files whitelist misses ' + entry);
  }
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.dsh.client.platform, 'web');
  assert.equal(pkg.dsh.client.immediately, true);
  for (const dep of ['@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-ui-sidebar', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-locale']) {
    assert.ok(pkg.dsh.client.inject.includes(dep), 'dsh.client.inject misses ' + dep);
  }
  assert.equal(pkg.dependencies['sherpa-onnx-node'], '1.13.8');
  assert.equal(pkg.dependencies['@deepseek-ai/schemastery'], '~3.19.0');
  assert.match(pkg.scripts.test, /src\/pro-prompt\/test\/\*\.test\.js/);
  assert.match(pkg.scripts.test, /test\/\*\.test\.js/);
  assert.equal(typeof pkg.scripts.check, 'string');
});

test('cordis.patch.yml inserts the input-studio row with proPrompt and features sections', () => {
  const text = readFileSync(join(root, 'cordis.patch.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(text, /- insert:/);
  assert.match(text, /- id: input-studio\b/);
  assert.match(text, /name: 'dsh-input-studio'/);
  assert.match(text, /proPrompt: \{\}/);
  assert.match(text, /features:\n\s+optimize: true\n\s+quickPrompts: true/);
  assert.equal(/^\s+voice:/m.test(text), false, 'the retired voice switch is not shipped in the patch sample');
  assert.equal(text.includes('assist-core'), false, 'the old fused loader row is not reused');
  assert.equal(/^\s+- id:/m.test(text.replace('- id: input-studio', '')), false, 'the patch inserts exactly one row');
});

test('locale metadata, detail document and icon are exported and valid', () => {
  const zh = JSON.parse(readFileSync(join(root, 'locale', 'zh.json'), 'utf8'));
  const en = JSON.parse(readFileSync(join(root, 'locale', 'en.json'), 'utf8'));
  assert.equal(zh.meta.title, '输入增强');
  assert.equal(en.meta.title, 'Input studio');
  for (const locale of [zh, en]) {
    assert.ok(locale.meta.description.length > 20);
    assert.equal(locale.meta.detail, 'docs/DETAIL.md');
  }
  const detailPath = join(root, 'docs', 'DETAIL.md');
  assert.equal(existsSync(detailPath), true);
  const detail = readFileSync(detailPath, 'utf8');
  assert.ok(detail.length > 500);
  for (const line of detail.split(/\r?\n/)) {
    if (/^#+\s/.test(line)) assert.match(line, /^#{1,2}\s/, 'detailed document headings stay at two levels: ' + line);
  }
  assert.ok(existsSync(join(root, 'README.md')));
  const icon = readFileSync(join(root, 'icon.svg'));
  assert.ok(icon.length > 100 && icon.length < 256 * 1024);
  const iconText = icon.toString('utf8');
  assert.match(iconText, /^<svg[^>]*viewBox="0 0 64 64"/);
  assert.match(iconText, /<\/svg>\s*$/);
});

test('client.js is the single dsh-input-studio module and no longer depends on the assistant hub', () => {
  const client = readFileSync(join(root, 'client.js'), 'utf8');
  assert.equal((client.match(/__ModuleLoader__\.load\(/g) || []).length, 1);
  assert.ok(client.includes('id: "dsh-input-studio"'));
  assert.ok(client.includes('__INPUT_STUDIO_FEATURES__'));
  assert.ok(client.includes('/input-studio/features'));
  assert.ok(client.includes('inputStudioNavigation'));
  assert.ok(client.includes('sidebar.panellist'));
  assert.ok(client.includes("const PANEL_ID = 'input-studio'"));
  assert.ok(client.includes('key: PANEL_ID'));
  assert.equal(client.includes('__ASSIST_SUITE_FEATURES__'), false);
  assert.equal(client.includes('/assist-suite/features'), false);
  assert.equal(client.includes('const pageSources = []'), false);
  assert.equal(client.includes('dsh-assist-suite'), false);
  assert.ok(client.includes('input-studio-quick-prompts'));
  assert.ok(client.includes('input-studio-actions'));
  assert.ok(client.includes('pp-quick-confirm-send'), 'the inline quick-prompt confirmation UI is in the bundle');
});

test('the host entry no longer imports the preserved voice modules', () => {
  const entry = readFileSync(join(root, 'src', 'pro-prompt', 'index.js'), 'utf8');
  const imports = entry.split(/\r?\n/).filter(line => /^import\s/.test(line)).join('\n');
  assert.equal(/LocalAsrClient|VoiceService|lib\/(?:local-asr|voice)/.test(imports), false, 'voice services are not imported or constructed by the host entry');
  const routes = readFileSync(join(root, 'src', 'pro-prompt', 'lib', 'routes.js'), 'utf8');
  for (const retired of ['/voice/process', '/voice-settings', '/local-asr/prepare']) {
    assert.equal(routes.includes(retired), false, retired + ' is not registered');
  }
  for (const kept of ['voice.js', 'local-asr.js', 'asr-worker.js']) {
    assert.ok(existsSync(join(root, 'src', 'pro-prompt', 'lib', kept)), kept + ' stays in the source tree for recovery');
  }
  assert.ok(routes.includes("name: 'status'") && routes.includes("name: 'optimize'") && routes.includes("name: 'default-mode'"));
  assert.equal(/context\.gate\('voice'\)/.test(routes), false);
  assert.equal(/asr|voice/.test(routes.slice(routes.indexOf('function buildStatus'), routes.indexOf('/** Methods one route answers'))), false, 'status carries no voice fields');
});

test('runtime sources only import files that exist inside this package', () => {
  const files = [join(root, 'index.js'), ...walk(join(root, 'src')).filter(file => !file.replaceAll('\\', '/').includes('/test/'))];
  const importPattern = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
  let checked = 0;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(importPattern)) {
      const specifier = match[1];
      assert.equal(specifier.includes('assist-suite'), false, relative(root, file) + ' imports the old bundle: ' + specifier);
      const target = new URL(specifier, 'file:///' + file.replaceAll('\\', '/')).pathname;
      assert.ok(existsSync(decodeURIComponent(target).replace(/^\//, '')), relative(root, file) + ' has a missing relative import: ' + specifier);
      checked += 1;
    }
  }
  assert.ok(checked >= 12, 'expected the runtime module graph to be checked, got ' + checked);
  const runtimeText = files.map(file => readFileSync(file, 'utf8')).join('\n');
  assert.equal(/dsh-assist-suite|@local\/assist/.test(runtimeText), false, 'no runtime reference to the old bundle');
  assert.ok(runtimeText.includes("'storages', 'assist-suite', 'local-asr', 'models'"), 'the legacy model cache path is preserved');
});
