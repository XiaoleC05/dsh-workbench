/**
 * 工作台页签构成：代码修正与记忆库已整体下线，界面删干净后模块只做占位，
 * 能力说明也不得再宣传这些不存在的功能。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const codePipeline = readFileSync(join(root, 'client-sources', 'code-pipeline.js'), 'utf8')
const hub = readFileSync(join(root, 'client-sources', 'hub-rd.js'), 'utf8')

test('客户端模块不再注册页签，也不再有界面代码', () => {
  assert.doesNotMatch(codePipeline, /pages\.push/u, '不该再往页签列表里塞东西')
  for (const symbol of ['PipelinePage', 'FileRow', 'DirRow', 'ResultView', 'FileTable', 'Legend']) {
    assert.equal(codePipeline.includes(symbol), false, `死代码没清干净：${symbol}`)
  }
  assert.ok(codePipeline.length < 2000, `客户端模块应当只剩占位，实际 ${codePipeline.length} 字符`)
})


test('能力说明不再宣传已下线的功能', () => {
  for (const line of ['代码修正|', '记忆库|', 'Code fixes|', 'Memory|']) {
    assert.equal(hub.includes(line), false, `能力列表还在宣传已下线功能：${line}`)
  }
})

test('概览里不再出现指向已删面板的提示', () => {
  assert.doesNotMatch(hub, /代码修正面板不可用/u)
})
