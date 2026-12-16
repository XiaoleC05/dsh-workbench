import assert from 'node:assert/strict'
import { test } from 'node:test'

import { apply, Config, inject, name } from '../index.js'
import { RESULT_ACTIONS, RESULT_FIELDS } from '../lib/result-schema.js'
import { WORKFLOW_PROMPT } from '../lib/workflow-prompt.js'

function fixture(injectImpl) {
  const sections = []
  const tools = []
  const injections = []
  const ctx = {
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
    tools: {
      register(tool) {
        tools.push(tool)
        return () => {}
      },
    },
    subprocess: {},
    workingDirectory: { get: () => undefined },
    inject(deps, callback) {
      injections.push({ deps, callback })
      return () => {}
    },
  }
  if (injectImpl === null) delete ctx.inject
  else if (typeof injectImpl === 'function') ctx.inject = injectImpl
  return { ctx, sections, tools, injections }
}

test('apply registers the fixed prompt section and the github_workflow tool', async () => {
  const { ctx, sections, tools, injections } = fixture()
  apply(ctx, {})
  assert.equal(name, 'github-workflow')
  assert.deepEqual(inject, ['tools', 'systemPrompt', 'subprocess', 'workingDirectory'])
  assert.equal(sections.length, 1)
  assert.equal(sections[0].name, 'github:issue-first-workflow')
  assert.equal(sections[0].order, 700)
  assert.equal(sections[0].interpolate, false)
  assert.equal(sections[0].text(), WORKFLOW_PROMPT)
  assert.equal(tools.length, 1)
  assert.equal(tools[0].name, 'github_workflow')
  assert.equal(tools[0].output.schema.additionalProperties, false)
  assert.deepEqual(Object.keys(tools[0].output.schema.properties), Object.keys(RESULT_FIELDS))
  assert.deepEqual(tools[0].output.schema.required, ['ok', 'action', 'message'])
  const actionParam = tools[0].parameters.properties.action
  assert.deepEqual(actionParam.enum, [...RESULT_ACTIONS])
  assert.equal(tools[0].parameters.properties.verify.type, 'boolean')
  for (const name of ['package_path', 'tag_prefix', 'target_commit']) {
    assert.equal(tools[0].parameters.properties[name].type, 'string', name)
  }
  for (const name of ['assets', 'member_packages']) {
    assert.equal(tools[0].parameters.properties[name].type, 'array', name)
    assert.equal(tools[0].parameters.properties[name].items.type, 'string', name)
  }
  assert.equal(RESULT_FIELDS.releaseDraft.type, 'boolean')
  assert.equal(RESULT_FIELDS.releaseCommit.type, 'string')
  assert.equal(RESULT_FIELDS.releaseAssets.type, 'array')
  assert.deepEqual(Object.keys(RESULT_FIELDS.releaseAssets.items.properties), ['name', 'size', 'digest'])
  assert.equal(injections.length, 1)
  assert.deepEqual(injections[0].deps, ['dshWorkbenchSummaries'])

  await assert.rejects(() => tools[0].execute({ action: 'not-an-action' }, {}), /must be one of/u)
})

test('legacy githubIssueFirstWorkflow field is accepted but never gates the tool', () => {
  assert.ok(Config.dict.githubIssueFirstWorkflow, 'legacy field remains in the Config schema')
  for (const value of [false, true]) {
    const { ctx, sections, tools } = fixture()
    apply(ctx, { githubIssueFirstWorkflow: value })
    assert.equal(sections.length, 1)
    assert.equal(tools.length, 1)
  }
})

test('optional workbench summary registers, reports and unregisters through ctx.inject', async () => {
  const { ctx, tools, injections } = fixture()
  apply(ctx, {})
  assert.equal(injections.length, 1)
  const providers = new Map()
  const scope = {
    dshWorkbenchSummaries: {
      register(id, read) {
        providers.set(id, read)
        return () => providers.delete(id)
      },
    },
  }
  const failed = await tools[0].execute({ action: 'precheck' }, {})
  assert.equal(failed.ok, false)
  assert.equal(failed.action, 'precheck')
  const cleanup = injections[0].callback(scope)
  assert.equal(typeof cleanup, 'function')
  assert.equal(providers.has('github-workflow'), true)
  const summary = providers.get('github-workflow')()
  assert.equal(summary.actions, RESULT_ACTIONS.length)
  assert.equal(typeof summary.headline, 'string')
  assert.equal(summary.lastAction, 'precheck')
  cleanup()
  assert.equal(providers.has('github-workflow'), false)
})

test('the plugin stays usable without Workbench or with a failing summary service', () => {
  const missing = fixture(null)
  assert.doesNotThrow(() => apply(missing.ctx, {}))
  assert.equal(missing.tools.length, 1)
  assert.equal(missing.sections.length, 1)

  const throwing = fixture(() => { throw new Error('summary service exploded') })
  assert.doesNotThrow(() => apply(throwing.ctx, {}))
  assert.equal(throwing.tools.length, 1)
  const { ctx, injections } = fixture()
  apply(ctx, {})
  assert.equal(injections[0].callback({}), undefined)
})
