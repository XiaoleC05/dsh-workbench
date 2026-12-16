/**
 * Host half of the GitHub flow.
 *
 * Standalone Host plugin (`dsh-github-workflow`): this plugin always owns one
 * system-prompt section and one model-facing `github_workflow` tool. The tool
 * runs `git`/`gh` through the Host `subprocess` service and returns structured
 * failures with actionable guidance, so a missing or unauthenticated GitHub CLI
 * is reported instead of silently skipped.
 *
 * Actions map one to one onto the published flow: precheck, create_issue,
 * prepare_branch, open_pr, pr_status, merge_pr, close_issue, release.
 */

import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'

import { createRunner, describeError } from './lib/process.js'
import { RESULT_ACTIONS, RESULT_FIELDS } from './lib/result-schema.js'
import {
  closeIssue,
  createIssue,
  mergePr,
  openPr,
  prepareBranch,
  precheck,
  prStatus,
  release,
} from './lib/service.js'
import { WORKFLOW_PROMPT } from './lib/workflow-prompt.js'

/** Stable Cordis plugin name. */
export const name = 'github-workflow'

/** Services required by the workflow and its tool. */
export const inject = ['tools', 'systemPrompt', 'subprocess', 'workingDirectory']

/**
 * Settings surface. The GitHub flow itself is not optional. The legacy
 * `githubIssueFirstWorkflow` field stays accepted only so old profile patches
 * keep loading; it never gates the tool or the prompt section.
 */
export const Config = z.object({
  githubIssueFirstWorkflow: z.boolean().default(false).volatile(),
})

/** Prompt section name, unique across the profile. */
const WORKFLOW_SECTION = 'github:issue-first-workflow'

/**
 * Placement after the team policy and before the PTC-only section: the rules
 * are deployment policy, not tool documentation.
 */
const WORKFLOW_SECTION_ORDER = 700

/**
 * The effective session working directory for a tool call, when available.
 * @param {object} ctx - Host plugin context.
 * @param {object} exec - tool execution.
 * @returns {string | undefined} working directory.
 */
function sessionCwd(ctx, exec) {
  try {
    const session = exec?.agent?.session
    if (session !== undefined && session !== null) {
      const value = ctx.workingDirectory.get(session)
      if (typeof value === 'string' && value !== '') return value
    }
  } catch {
    // A tool call without a live agent/session falls back to the Host process directory.
  }
  return undefined
}

/**
 * Register the flow prompt section and the tool.
 * @param {object} ctx - Host plugin context.
 * @param {object} config - parsed plugin config.
 */
export function apply(ctx, config) {
  const run = createRunner(ctx)
  const summaryState = {
    lastAction: null,
    lastSlug: null,
    lastIssue: null,
    lastPr: null,
  }

  const remember = (args, result) => {
    if (typeof args?.action === 'string') summaryState.lastAction = args.action
    if (typeof result?.slug === 'string') summaryState.lastSlug = result.slug
    if (Number.isInteger(result?.issueNumber)) summaryState.lastIssue = result.issueNumber
    if (Number.isInteger(result?.prNumber)) summaryState.lastPr = result.prNumber
    return result
  }

  ctx.systemPrompt.section({
    name: WORKFLOW_SECTION,
    order: WORKFLOW_SECTION_ORDER,
    interpolate: false,
    text: () => WORKFLOW_PROMPT,
  })

  ctx.tools.register(
    defineTool({
      name: 'github_workflow',
      description:
        'Run the mandatory GitHub flow for this mode: precheck the Git/GitHub state, file one issue per module, ' +
        'branch, open a pull request, read its checks, squash-merge it, close the issue, and publish releases, all through the authenticated gh CLI. ' +
        'A precheck that reports ok:false is a blocker: stop, report its message and guidance, and never route around it.',
      parameters: {
        action: {
          type: 'string',
          required: true,
          enum: RESULT_ACTIONS,
          description:
            'Flow step: `precheck` before editing, `create_issue` per module, `prepare_branch`, `open_pr`, `pr_status`, `merge_pr`, `close_issue`, `release`.',
        },
        path: {
          type: 'string',
          description:
            'Absolute or session-relative file, or its project directory. Defaults to the session working directory.',
        },
        module: {
          type: 'string',
          description: 'Short module or problem-domain name; it also names the commit scope.',
        },
        title: {
          type: 'string',
          description:
            'Issue title for create_issue, or the Conventional Commit subject used as the pull request title for open_pr.',
        },
        symptom: {
          type: 'string',
          description: 'What is wrong and how it shows: the observed problem, not the planned fix.',
        },
        files: {
          type: 'array',
          items: { type: 'string' },
          description: 'Affected file paths recorded in the issue body.',
        },
        fix_plan: {
          type: 'string',
          description: 'Expected fix approach for this module.',
        },
        labels: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional GitHub labels that already exist in the repository.',
        },
        branch: {
          type: 'string',
          description: 'Module branch, as `<type>/<issue>-<slug>`; passed to prepare_branch.',
        },
        base: {
          type: 'string',
          description:
            'Branch to start from or merge into. Defaults to the repository default branch.',
        },
        head: {
          type: 'string',
          description: 'Pull request head branch. Defaults to the current branch.',
        },
        body: {
          type: 'string',
          description:
            'Pull request body: what changed, verification evidence, and the closing keyword.',
        },
        draft: {
          type: 'boolean',
          description:
            'Open the pull request as a draft. Defaults to true; pass false only when it is ready for review now.',
        },
        issue: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description:
            'Issue number or URL: the linked issue for open_pr, or the issue to close for close_issue.',
        },
        pr: {
          oneOf: [{ type: 'integer' }, { type: 'string' }],
          description:
            'Pull request number, URL, or head branch for pr_status and merge_pr. Defaults to the current branch.',
        },
        method: {
          type: 'string',
          enum: ['squash', 'merge', 'rebase'],
          description:
            'Merge method for merge_pr. Defaults to squash, which keeps the default branch at one commit per pull request.',
        },
        delete_branch: {
          type: 'boolean',
          description: 'Delete the head branch after merging. Defaults to true.',
        },
        auto: {
          type: 'boolean',
          description:
            'Queue the merge instead of merging now; use it while required checks are still running.',
        },
        verify: {
          type: 'boolean',
          description:
            'Verify package.json version and CHANGELOG against the tag before releasing. Module releases also require the strict package version (including prerelease) and CHANGELOG heading. Defaults to true; pass false only when the user explicitly asks to skip the consistency check.',
        },
        package_path: {
          type: 'string',
          description:
            'Repository-relative module package directory for a prefixed module release, for example packages/github-workflow. Defaults to the repository root for legacy vX.Y.Z releases.',
        },
        tag_prefix: {
          type: 'string',
          description:
            'Module tag prefix from the Workbench catalog, for example github-workflow-v. Required for module releases; tag must equal tag_prefix + the package.json version.',
        },
        assets: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Local release asset files (.tgz) for a module release. Module releases require the exact npm-pack asset name and every member_packages asset, all with the same version.',
        },
        member_packages: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Extra package names whose <name>-<version>.tgz assets must be uploaded with a module release (used by the engines bundle).',
        },
        target_commit: {
          type: 'string',
          description:
            'Commit SHA the release tag must target. Defaults to the current clean default-branch HEAD; it must match the remote default branch and is passed to gh release create --target.',
        },
        tag: {
          type: 'string',
          description:
            'Release tag: a plain SemVer tag such as `v1.4.0` in legacy single-package mode, or `tag_prefix` + full SemVer such as `github-workflow-v0.1.1` in module mode.',
        },
        notes: {
          type: 'string',
          description: 'Release notes. Omit to let GitHub generate them from merged pull requests.',
        },
        comment: {
          type: 'string',
          description:
            'Closure comment naming the commit, pull request, verification performed, and result.',
        },
        reason: {
          type: 'string',
          enum: ['completed', 'not_planned'],
          description: 'GitHub close reason. Defaults to completed.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: RESULT_FIELDS,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
      },
      presentCall: (args) => ({
        card: 'generic',
        title: `github_workflow: ${args.action}`,
        kind: 'other',
        rawInput: args,
      }),
      async execute(args, exec) {
        const options = {
          path: args.path,
          sessionCwd: sessionCwd(ctx, exec),
          signal: exec.signal,
        }
        try {
          let result
          switch (args.action) {
            case 'precheck':
              result = await precheck(run, options)
              break
            case 'create_issue':
              result = await createIssue(run, {
                ...options,
                module: args.module,
                title: args.title,
                symptom: args.symptom,
                files: args.files,
                fixPlan: args.fix_plan,
                labels: args.labels,
              })
              break
            case 'prepare_branch':
              result = await prepareBranch(run, {
                ...options,
                branch: args.branch,
                base: args.base,
              })
              break
            case 'open_pr':
              result = await openPr(run, {
                ...options,
                title: args.title,
                body: args.body,
                base: args.base,
                head: args.head,
                draft: args.draft,
                issue: args.issue,
              })
              break
            case 'pr_status':
              result = await prStatus(run, { ...options, pr: args.pr })
              break
            case 'merge_pr':
              result = await mergePr(run, {
                ...options,
                pr: args.pr,
                method: args.method,
                deleteBranch: args.delete_branch,
                auto: args.auto,
              })
              break
            case 'close_issue':
              result = await closeIssue(run, {
                ...options,
                issue: args.issue,
                comment: args.comment,
                reason: args.reason,
              })
              break
            case 'release':
              result = await release(run, {
                ...options,
                tag: args.tag,
                title: args.title,
                notes: args.notes,
                draft: args.draft,
                verify: args.verify,
                packagePath: args.package_path,
                tagPrefix: args.tag_prefix,
                assets: args.assets,
                memberPackages: args.member_packages,
                targetCommit: args.target_commit,
              })
              break
            default:
              result = {
                ok: false,
                action: 'precheck',
                code: 'INVALID_ARGUMENTS',
                message: `Unknown github_workflow action: ${String(args.action)}`,
                guidance: `Use one of: ${RESULT_ACTIONS.join(', ')}.`,
              }
          }
          return remember(args, result)
        } catch (error) {
          return remember(args, {
            ok: false,
            action: args.action,
            code: 'INTERNAL_ERROR',
            message: `github_workflow failed: ${describeError(error)}`,
            guidance:
              'Report this failure to the user; do not start editing files until the workflow is available.',
          })
        }
      },
    }),
  )

  // Workbench is optional: register a runtime summary only when its service
  // is present, and never make the core tool depend on it.
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['dshWorkbenchSummaries'], (scope) => {
        const service =
          scope?.dshWorkbenchSummaries ??
          (typeof scope?.get === 'function' ? scope.get('dshWorkbenchSummaries') : undefined)
        if (service === null || typeof service !== 'object' || typeof service.register !== 'function')
          return
        const off = service.register('github-workflow', () => ({
          headline: 'GitHub delivery workflow for the current Host process',
          actions: RESULT_ACTIONS.length,
          lastAction: summaryState.lastAction ?? 'none',
          lastRepository: summaryState.lastSlug ?? 'none',
          lastIssue: summaryState.lastIssue ?? 0,
          lastPr: summaryState.lastPr ?? 0,
        }))
        return () => {
          if (typeof off === 'function') off()
        }
      })
    } catch {
      // Summary registration is best effort; the tool stays usable without Workbench.
    }
  }
}
