/**
 * 共享上下文的校验：入口页要把仓库/版本组成 context 传给成员页面。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))

/** 最小 React 替身。 */
const React = {
  createElement: (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat(Infinity),
  }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useCallback: (fn) => fn,
  useEffect: () => {},
  useRef: (value) => ({ current: value }),
  Fragment: 'Fragment',
}

/** 摊平为文本。 */
function render(node) {
  if (node === null || node === undefined || node === false) return []
  if (typeof node === 'string' || typeof node === 'number') return [String(node)]
  if (Array.isArray(node)) return node.flatMap(render)
  if (typeof node.type === 'function')
    return render(node.type({ ...node.props, children: node.children }))
  return (node.children ?? []).flatMap(render)
}

test('入口页把 status 里的 root 与 version 组成 context 传给成员页面', () => {
  const hub = readFileSync(join(root, 'client-sources', 'hub-rd.js'), 'utf8')
  assert.match(hub, /const sharedContext =/u)
  assert.match(hub, /repo: typeof status\.root === 'string'/u, '仓库取自 status.root')
  assert.match(hub, /version: typeof status\.version === 'string'/u, '版本取自 status.version')
  assert.match(hub, /let pageProps = \{ context: sharedContext \}/u, 'pageProps 必须带上 context')
})
