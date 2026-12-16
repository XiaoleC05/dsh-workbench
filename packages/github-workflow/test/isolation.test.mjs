import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const ALLOWED_EXTERNAL = new Set(['@deepseek-ai/dsh-tools', '@deepseek-ai/schemastery'])

function walk(directory) {
  const found = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    const full = path.join(directory, entry.name)
    if (statSync(full).isDirectory()) found.push(...walk(full))
    else if (entry.name.endsWith('.js')) found.push(full)
  }
  return found
}

const runtimeFiles = [path.join(root, 'index.js'), ...walk(path.join(root, 'lib'))]

function specifiers(source) {
  const values = []
  for (const match of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/gu)) values.push(match[1])
  return values
}

test('runtime files are self-contained: relative imports stay inside the package', () => {
  for (const file of runtimeFiles) {
    const source = readFileSync(file, 'utf8')
    assert.equal(source.includes('rd-suite'), false, `${path.relative(root, file)} still mentions rd-suite`)
    for (const spec of specifiers(source)) {
      if (spec.startsWith('node:')) {
        assert.ok(spec.length > 5)
        continue
      }
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(file), spec)
        assert.equal(existsSync(resolved), true, `${path.relative(root, file)} -> ${spec}`)
        assert.ok(
          resolved.startsWith(root + path.sep),
          `${path.relative(root, file)} must not import outside the package: ${spec}`,
        )
        continue
      }
      assert.ok(ALLOWED_EXTERNAL.has(spec), `unexpected dependency ${spec} in ${path.relative(root, file)}`)
    }
  }
})

test('the manifest has no dependency on dsh-rd-suite or a sibling package', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  const deps = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies })
  assert.equal(deps.some((name) => name.includes('rd-suite')), false)
  assert.equal(JSON.stringify(manifest).includes('rd-suite'), false)
  for (const dep of deps) assert.ok(ALLOWED_EXTERNAL.has(dep), dep)
})

test('the Host entry imports in a clean Node process from outside the repository', () => {
  const url = pathToFileURL(path.join(root, 'index.js')).href
  const output = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `const m = await import(${JSON.stringify(url)}); console.log(m.name)`],
    { cwd: tmpdir(), encoding: 'utf8' },
  )
  assert.equal(output.trim(), 'github-workflow')
})

test('the packaged runtime is covered by files[] and excludes tests', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  const files = manifest.files
  for (const file of runtimeFiles) {
    const relative = path.relative(root, file).split(path.sep).join('/')
    assert.ok(
      files.some((entry) => entry === relative || relative.startsWith(`${entry}/`)),
      `${relative} missing from files[]`,
    )
  }
  assert.equal(files.some((entry) => entry.startsWith('test')), false)
})
