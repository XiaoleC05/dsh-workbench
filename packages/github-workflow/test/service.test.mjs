import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'

import { CommandAbortedError, CommandUnavailableError } from '../lib/process.js'
import { RESULT_FIELDS } from '../lib/result-schema.js'
import {
  closeIssue,
  createIssue,
  mergePr,
  openPr,
  prepareBranch,
  precheck,
  prStatus,
  release,
} from '../lib/service.js'

const GITHUB_REMOTE = [
  'origin\thttps://github.com/acme/widgets.git (fetch)',
  'origin\thttps://github.com/acme/widgets.git (push)',
].join('\n')
const UPSTREAM_REMOTE = [
  'origin\thttps://gitlab.com/acme/widgets.git (fetch)',
  'origin\thttps://gitlab.com/acme/widgets.git (push)',
  'upstream\thttps://github.com/acme/widgets.git (fetch)',
  'upstream\thttps://github.com/acme/widgets.git (push)',
].join('\n')

let workspace
let targetFile

before(() => {
  workspace = mkdtempSync(path.join(tmpdir(), 'ghw-service-'))
  mkdirSync(path.join(workspace, 'src'))
  targetFile = path.join(workspace, 'src', 'login.js')
  writeFileSync(targetFile, 'export {};\n')
})

after(() => {
  rmSync(workspace, { recursive: true, force: true })
})

function ok(stdout = '') {
  return { exitCode: 0, signal: null, stdout, stderr: '', truncated: false }
}

function failed(stderr, exitCode = 1) {
  return { exitCode, signal: null, stdout: '', stderr, truncated: false }
}

function readyPrView(overrides = {}) {
  return {
    number: 43,
    url: 'https://github.com/acme/widgets/pull/43',
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    reviewDecision: 'APPROVED',
    statusCheckRollup: [{ name: 'ci/test', conclusion: 'SUCCESS' }],
    baseRefName: 'main',
    headRefName: 'fix/9-toolbar-overflow',
    ...overrides,
  }
}

/**
 * A fake command runner that dispatches by argv instead of call order.
 * @param {Record<string, Function>} overrides - per-command handlers.
 */
function makeRun(overrides = {}) {
  const calls = []
  const handlers = {
    revParse: () => ok('/work/widgets\n'),
    remoteList: () => ok(GITHUB_REMOTE),
    branch: () => ok('fix/login-retry\n'),
    status: () => ok(''),
    log: () => ok('a1b2c3d fix(toolbar): 修复窄屏溢出 (#12)\n9f8e7d6 feat(memory): 记忆骨架 (#17)\n'),
    revList: () => ok('0\t0\n'),
    authStatus: () => ok('Logged in to github.com account octocat (keyring)\n'),
    ghVersion: () => ok('gh version 2.106.0 (2026-11-25)\n'),
    repoView: () =>
      ok(
        JSON.stringify({
          nameWithOwner: 'acme/widgets',
          url: 'https://github.com/acme/widgets',
          hasIssuesEnabled: true,
          isArchived: false,
          viewerPermission: 'WRITE',
          defaultBranchRef: { name: 'main' },
        }),
      ),
    rulesets: () => ok('[]\n'),
    branchProtection: () => failed('gh: Branch not protected (HTTP 404)'),
    verifyRef: () => failed(''),
    verifyRemoteRef: () => ok('0123456789abcdef\n'),
    fetch: () => ok(''),
    switchBranch: () => ok(''),
    pushBranch: () => ok(''),
    prList: () => ok('[]\n'),
    prCreate: () => ok('https://github.com/acme/widgets/pull/43\n'),
    prView: () => ok(JSON.stringify(readyPrView())),
    prMerge: () => ok(''),
    releaseCreate: () => ok('https://github.com/acme/widgets/releases/tag/v1.4.0\n'),
    labelCreate: () => ok(''),
    issueCreate: () => ok('https://github.com/acme/widgets/issues/42\n'),
    issueComment: () => ok(''),
    issueClose: () => ok(''),
    issueView: () =>
      ok(
        JSON.stringify({
          number: 42,
          state: 'OPEN',
          url: 'https://github.com/acme/widgets/issues/42',
        }),
      ),
    ...overrides,
  }
  const run = async (argv, options) => {
    const command = argv.join(' ')
    calls.push({ command, argv: [...argv], options })
    if (/rev-parse --show-toplevel/.test(command)) return handlers.revParse(argv, options)
    if (/rev-parse --verify --quiet refs\/remotes\//.test(command))
      return handlers.verifyRemoteRef(argv, options)
    if (/rev-parse --verify --quiet refs\/heads\//.test(command))
      return handlers.verifyRef(argv, options)
    if (/git -C [^ ]+ fetch /.test(command)) return handlers.fetch(argv, options)
    if (/ remote -v/.test(command)) return handlers.remoteList(argv, options)
    if (/branch --show-current/.test(command)) return handlers.branch(argv, options)
    if (/status --porcelain/.test(command)) return handlers.status(argv, options)
    if (/ log -5 --pretty=/.test(command)) return handlers.log(argv, options)
    if (/rev-list --left-right --count/.test(command)) return handlers.revList(argv, options)
    if (/^gh --version/.test(command)) return handlers.ghVersion(argv, options)
    if (/gh auth status/.test(command)) return handlers.authStatus(argv, options)
    if (/gh repo view/.test(command)) return handlers.repoView(argv, options)
    if (/gh api repos\/[^ ]+\/rulesets/.test(command)) return handlers.rulesets(argv, options)
    if (/gh api repos\/[^ ]+\/branches\/.+\/protection/.test(command))
      return handlers.branchProtection(argv, options)
    if (/git -C [^ ]+ switch/.test(command)) return handlers.switchBranch(argv, options)
    if (/git -C [^ ]+ push/.test(command)) return handlers.pushBranch(argv, options)
    if (/gh pr list/.test(command)) return handlers.prList(argv, options)
    if (/gh pr create/.test(command)) return handlers.prCreate(argv, options)
    if (/gh pr view/.test(command)) return handlers.prView(argv, options)
    if (/gh pr merge/.test(command)) return handlers.prMerge(argv, options)
    if (/gh release create/.test(command)) return handlers.releaseCreate(argv, options)
    if (/gh label create/.test(command)) return handlers.labelCreate(argv, options)
    if (/gh issue create/.test(command)) return handlers.issueCreate(argv, options)
    if (/gh issue comment/.test(command)) return handlers.issueComment(argv, options)
    if (/gh issue close/.test(command)) return handlers.issueClose(argv, options)
    if (/gh issue view/.test(command)) return handlers.issueView(argv, options)
    throw new Error(`unexpected command: ${command}`)
  }
  return { run, calls, handlers }
}

const CREATE_INPUT = {
  path: targetFile,
  module: 'auth',
  title: 'Login retries forever',
  symptom: 'The login retry loop never stops after a network failure.',
  files: ['src/login.js'],
  fixPlan: 'Cap retries at three attempts and surface the last failure.',
  labels: ['bug'],
}

test('precheck reports a ready GitHub repository', async () => {
  const { run, calls } = makeRun()
  const result = await precheck(run, { path: targetFile })

  assert.equal(result.ok, true)
  assert.equal(result.action, 'precheck')
  assert.equal(result.workflowRequired, true)
  assert.equal(result.isGitRepository, true)
  assert.equal(result.github, true)
  assert.equal(result.repositoryRoot, '/work/widgets')
  assert.equal(result.slug, 'github.com/acme/widgets')
  assert.equal(result.remoteName, 'origin')
  assert.equal(result.host, 'github.com')
  assert.equal(result.branch, 'fix/login-retry')
  assert.equal(result.workingTreeClean, true)
  assert.equal(result.changedFileCount, 0)
  assert.equal(result.ghAuthenticated, true)
  assert.equal(result.ghAccount, 'octocat')
  assert.equal(result.hasIssuesEnabled, true)
  assert.equal(result.viewerPermission, 'WRITE')
  assert.equal(result.warnings, undefined)

  const auth = calls.find((call) => call.command.startsWith('gh auth status'))
  assert.equal(auth.command, 'gh auth status --hostname github.com')
  assert.equal(auth.options.env.GH_PROMPT_DISABLED, '1')
  assert.equal(auth.options.cwd, '/work/widgets')
})

test('precheck warns about an already dirty working tree', async () => {
  const { run } = makeRun({ status: () => ok(' M src/login.js\n?? notes.txt\n') })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, true)
  assert.equal(result.workingTreeClean, false)
  assert.equal(result.changedFileCount, 2)
  assert.equal(result.warnings.length, 1)
  assert.match(result.warnings[0], /2 uncommitted change/)
})

test('precheck falls back outside a Git repository', async () => {
  const { run } = makeRun({
    revParse: () =>
      failed('fatal: not a git repository (or any of the parent directories): .git', 128),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, true)
  assert.equal(result.workflowRequired, false)
  assert.equal(result.isGitRepository, false)
  assert.equal(result.github, false)
  assert.match(result.message, /Not a Git repository/)
})

test('precheck falls back when the remote is not GitHub', async () => {
  const { run } = makeRun({
    remoteList: () => ok('origin\thttps://gitlab.com/acme/widgets.git (fetch)\n'),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, true)
  assert.equal(result.workflowRequired, false)
  assert.equal(result.github, false)
  assert.equal(result.isGitRepository, true)
  assert.deepEqual(result.remoteUrls, ['https://gitlab.com/acme/widgets.git'])
  assert.match(result.message, /No Git remote points to GitHub/)
})

test('precheck falls back when the repository has no remote', async () => {
  const { run } = makeRun({ remoteList: () => ok('') })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, true)
  assert.equal(result.workflowRequired, false)
  assert.equal(result.github, false)
  assert.deepEqual(result.remoteUrls, [])
  assert.match(result.message, /no Git remote/)
})

test('precheck blocks with install guidance when gh is unavailable', async () => {
  const { run } = makeRun({
    authStatus: () => {
      throw new CommandUnavailableError('gh', new Error('spawn gh ENOENT'))
    },
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'GH_NOT_INSTALLED')
  assert.equal(result.workflowRequired, true)
  assert.equal(result.github, true)
  assert.match(result.guidance, /winget install/)
  assert.match(result.guidance, /gh auth login/)
  assert.match(result.guidance, /do not modify files/i)
})

test('precheck blocks with login guidance when gh is unauthenticated', async () => {
  const { run } = makeRun({
    authStatus: () =>
      failed('You are not logged into any GitHub hosts. Run gh auth login to authenticate.', 1),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'GH_UNAUTHENTICATED')
  assert.equal(result.ghInstalled, true)
  assert.equal(result.ghAuthenticated, false)
  assert.match(result.guidance, /gh auth login --hostname github\.com/)
})

test('precheck blocks on missing repository permission', async () => {
  const { run } = makeRun({
    repoView: () =>
      failed('HTTP 403: Resource not accessible by integration (https://api.github.com)', 1),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'REPO_ACCESS_DENIED')
  assert.equal(result.workflowRequired, true)
  assert.match(result.guidance, /grant/i)
})

test('precheck blocks when issues are disabled', async () => {
  const { run } = makeRun({
    repoView: () =>
      ok(
        JSON.stringify({
          nameWithOwner: 'acme/widgets',
          url: 'https://github.com/acme/widgets',
          hasIssuesEnabled: false,
          isArchived: false,
          viewerPermission: 'WRITE',
        }),
      ),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'ISSUES_DISABLED')
  assert.match(result.guidance, /enable Issues/i)
})

test('precheck blocks on a missing path without running commands', async () => {
  let called = false
  const run = async () => {
    called = true
    throw new Error('must not run')
  }
  const result = await precheck(run, { path: path.join(workspace, 'missing.js') })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'PATH_NOT_FOUND')
  assert.equal(called, false)
})

test('precheck reports a cancelled command', async () => {
  const run = async () => {
    throw new CommandAbortedError('git')
  }
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'CANCELLED')
})

test('create_issue files one structured issue for the module', async () => {
  const { run, calls } = makeRun()
  const result = await createIssue(run, CREATE_INPUT)

  assert.equal(result.ok, true)
  assert.equal(result.action, 'create_issue')
  assert.equal(result.issueNumber, 42)
  assert.equal(result.issueUrl, 'https://github.com/acme/widgets/issues/42')
  assert.equal(result.slug, 'github.com/acme/widgets')

  const create = calls.find((call) => call.command.startsWith('gh issue create'))
  assert.ok(create, 'gh issue create was called')
  assert.equal(create.argv[0], 'gh')
  assert.equal(create.argv[1], 'issue')
  assert.equal(create.argv[2], 'create')
  assert.ok(create.argv.includes('--repo'))
  assert.ok(create.argv.includes('github.com/acme/widgets'))
  assert.ok(create.argv.includes('--title'))
  assert.ok(create.argv.includes('Login retries forever'))
  assert.ok(create.argv.includes('--label'))
  const body = create.argv[create.argv.indexOf('--body') + 1]
  assert.match(body, /## 现象/)
  assert.match(body, /## 影响\n\n模块 auth/u)
  assert.match(body, /## 受影响文件\n\n- `src\/login\.js`/u)
  assert.match(body, /## 计划/u)
})

test('create_issue validates module fields before touching Git or gh', async () => {
  let called = false
  const run = async () => {
    called = true
    return ok('')
  }
  const result = await createIssue(run, { path: targetFile, title: 'Only a title' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_ARGUMENTS')
  assert.match(result.message, /symptom/)
  assert.equal(called, false)
})

test('create_issue refuses without a GitHub project', async () => {
  const { run } = makeRun({
    remoteList: () => ok('origin\thttps://gitlab.com/acme/widgets.git (fetch)\n'),
  })
  const result = await createIssue(run, CREATE_INPUT)
  assert.equal(result.ok, false)
  assert.equal(result.action, 'create_issue')
  assert.equal(result.code, 'NOT_A_GITHUB_PROJECT')
  assert.match(result.guidance, /normal fix flow/)
})

test('create_issue reports a GitHub refusal without claiming creation', async () => {
  const { run } = makeRun({
    issueCreate: () =>
      failed('HTTP 403: Resource not accessible by integration (https://api.github.com)', 1),
  })
  const result = await createIssue(run, CREATE_INPUT)
  assert.equal(result.ok, false)
  assert.equal(result.action, 'create_issue')
  assert.equal(result.code, 'REPO_ACCESS_DENIED')
  assert.match(result.guidance, /No issue was created/)
})

test('create_issue reports an unconfirmed creation when no URL is printed', async () => {
  const { run } = makeRun({ issueCreate: () => ok('something unexpected\n') })
  const result = await createIssue(run, CREATE_INPUT)
  assert.equal(result.ok, false)
  assert.equal(result.code, 'ISSUE_CREATE_UNCONFIRMED')
  assert.match(result.guidance, /do not assume the issue was created/i)
})

test('close_issue comments, closes, and verifies the closed state', async () => {
  let views = 0
  const { run, calls } = makeRun({
    issueView: () => {
      views += 1
      return ok(
        JSON.stringify({
          number: 42,
          state: views === 1 ? 'OPEN' : 'CLOSED',
          url: 'https://github.com/acme/widgets/issues/42',
        }),
      )
    },
  })
  const result = await closeIssue(run, {
    path: targetFile,
    issue: 42,
    comment: 'Fixed with commit abc1234. `npm test` passes.',
  })

  assert.equal(result.ok, true)
  assert.equal(result.action, 'close_issue')
  assert.equal(result.issueNumber, 42)
  assert.equal(result.issueUrl, 'https://github.com/acme/widgets/issues/42')
  assert.equal(result.closed, true)
  assert.equal(result.alreadyClosed, false)
  assert.equal(result.commented, true)

  const comment = calls.find((call) => call.command.startsWith('gh issue comment'))
  assert.ok(comment)
  assert.ok(comment.argv.includes('42'))
  assert.ok(comment.argv.includes('Fixed with commit abc1234. `npm test` passes.'))

  const close = calls.find((call) => call.command.startsWith('gh issue close'))
  assert.ok(close)
  assert.deepEqual(close.argv.slice(-4), [
    '--repo',
    'github.com/acme/widgets',
    '--reason',
    'completed',
  ])
})

test('close_issue treats an already closed issue as done', async () => {
  const { run, calls } = makeRun({
    issueView: () =>
      ok(
        JSON.stringify({
          number: 42,
          state: 'CLOSED',
          url: 'https://github.com/acme/widgets/issues/42',
        }),
      ),
  })
  const result = await closeIssue(run, {
    path: targetFile,
    issue: 'https://github.com/acme/widgets/issues/42',
  })
  assert.equal(result.ok, true)
  assert.equal(result.closed, true)
  assert.equal(result.alreadyClosed, true)
  assert.equal(
    calls.some((call) => call.command.startsWith('gh issue close')),
    false,
  )
  assert.equal(
    calls.some((call) => call.command.startsWith('gh issue comment')),
    false,
  )
})

test('close_issue validates the issue reference before running commands', async () => {
  let called = false
  const run = async () => {
    called = true
    return ok('')
  }
  const result = await closeIssue(run, { path: targetFile, issue: 'not-a-number' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_ARGUMENTS')
  assert.equal(called, false)
})

test('close_issue reports an unconfirmed closure', async () => {
  const { run } = makeRun({
    issueView: () =>
      ok(
        JSON.stringify({
          number: 42,
          state: 'OPEN',
          url: 'https://github.com/acme/widgets/issues/42',
        }),
      ),
  })
  const result = await closeIssue(run, { path: targetFile, issue: 42 })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'ISSUE_CLOSE_UNCONFIRMED')
  assert.match(result.guidance, /do not claim closure/i)
})

test('every workflow result field is declared in the shared output schema', async () => {
  let views = 0
  const closedRun = makeRun({
    issueView: () => {
      views += 1
      return ok(
        JSON.stringify({
          number: 42,
          state: views === 1 ? 'OPEN' : 'CLOSED',
          url: 'https://github.com/acme/widgets/issues/42',
        }),
      )
    },
  }).run
  const ghMissingRun = makeRun({
    authStatus: () => {
      throw new CommandUnavailableError('gh', new Error('spawn gh ENOENT'))
    },
  }).run

  const results = [
    await precheck(makeRun().run, { path: targetFile }),
    await precheck(makeRun({ remoteList: () => ok('') }).run, { path: targetFile }),
    await precheck(ghMissingRun, { path: targetFile }),
    await createIssue(makeRun().run, CREATE_INPUT),
    await createIssue(ghMissingRun, CREATE_INPUT),
    await closeIssue(closedRun, { path: targetFile, issue: 42, comment: 'Verified.' }),
    await closeIssue(ghMissingRun, { path: targetFile, issue: 42 }),
  ]
  for (const result of results) {
    for (const key of Object.keys(result)) {
      assert.ok(Object.hasOwn(RESULT_FIELDS, key), `undeclared result field "${key}"`)
    }
  }
})

test('precheck requires pull requests when the default branch is protected', async () => {
  const { run } = makeRun({
    rulesets: () =>
      ok(
        JSON.stringify([
          {
            name: 'main-protection',
            target: 'branch',
            enforcement: 'active',
            conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
          },
        ]),
      ),
  })
  const result = await precheck(run, { path: targetFile })
  assert.equal(result.strategy, 'pr')
  assert.equal(result.protection, 'required')
  assert.equal(result.defaultBranch, 'main')
  assert.deepEqual(result.rulesets, ['main-protection'])
  assert.match(result.guidance, /pull request/)
})

test('prepare_branch creates the module branch from the default branch', async () => {
  const { run, calls } = makeRun()
  const result = await prepareBranch(run, { path: targetFile, branch: 'fix/9-toolbar-overflow' })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.ok(result.branchCreated, JSON.stringify(result))
  assert.equal(result.baseBranch, 'main')
  const created = calls.find((call) => / switch -c fix\/9-toolbar-overflow/.test(call.command))
  assert.ok(created, 'expected git switch -c')
  assert.match(created.command, /origin\/main/)
})

test('prepare_branch rejects an invalid branch name without touching Git', async () => {
  const { run, calls } = makeRun()
  const result = await prepareBranch(run, { path: targetFile, branch: '../evil' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_ARGUMENTS')
  assert.equal(calls.length, 0)
})

test('open_pr pushes the branch and opens a draft with the closing keyword', async () => {
  const { run, calls } = makeRun({ branch: () => ok('fix/9-toolbar-overflow\n') })
  const result = await openPr(run, {
    path: targetFile,
    title: 'fix(toolbar): 修复窄屏溢出 (#9)',
    body: '把网格改成 minmax(min(300px,100%),1fr)。',
    issue: 42,
  })
  assert.equal(result.ok, true)
  assert.equal(result.prCreated, true)
  assert.equal(result.prNumber, 43)
  assert.equal(result.pushed, true)
  const push = calls.find((call) =>
    /push --set-upstream origin fix\/9-toolbar-overflow/.test(call.command),
  )
  assert.ok(push, 'expected git push with upstream')
  const create = calls.find((call) => /gh pr create/.test(call.command))
  assert.ok(create.argv.includes('--draft'))
  assert.ok(create.argv.some((argument) => argument.includes('Closes #42')))
})

test('open_pr refuses to open a pull request from the default branch', async () => {
  const { run } = makeRun({ branch: () => ok('main\n') })
  const result = await openPr(run, { path: targetFile, title: 'x', body: '' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'DEFAULT_BRANCH_HEAD')
})

test('pr_status counts checks and blocks the merge path while a check fails', async () => {
  const { run } = makeRun({
    prView: () =>
      ok(
        JSON.stringify({
          number: 43,
          url: 'https://github.com/acme/widgets/pull/43',
          state: 'OPEN',
          isDraft: true,
          mergeable: 'MERGEABLE',
          reviewDecision: 'REVIEW_REQUIRED',
          statusCheckRollup: [
            { conclusion: 'SUCCESS' },
            { state: 'FAILURE' },
            { state: 'PENDING' },
          ],
          baseRefName: 'main',
          headRefName: 'fix/9-toolbar-overflow',
        }),
      ),
  })
  const result = await prStatus(run, { path: targetFile, pr: '43' })
  assert.equal(result.ok, true)
  assert.equal(result.checksPassed, 1)
  assert.equal(result.checksFailed, 1)
  assert.equal(result.checksPending, 1)
  assert.match(result.guidance, /failing checks/)
})

test('merge_pr squash-merges, deletes the branch, and reports the merged state', async () => {
  let merged = false
  const { run, calls } = makeRun({
    prView: () =>
      ok(
        JSON.stringify(
          merged ? { number: 43, url: 'https://github.com/acme/widgets/pull/43', state: 'MERGED' } : readyPrView(),
        ),
      ),
    prMerge: () => {
      merged = true
      return ok('')
    },
  })
  const result = await mergePr(run, { path: targetFile, pr: '43' })
  assert.equal(result.ok, true)
  assert.equal(result.merged, true)
  assert.equal(result.mergeMethod, 'squash')
  assert.equal(result.branchDeleted, true)
  const merge = calls.find((call) => /gh pr merge/.test(call.command))
  assert.ok(merge.argv.includes('--squash'))
  assert.ok(merge.argv.includes('--delete-branch'))
})

test('release publishes a semantic version tag with generated notes', async () => {
  const { run, calls } = makeRun()
  const result = await release(run, { path: targetFile, tag: 'v1.4.0' })
  assert.equal(result.ok, true)
  assert.equal(result.tag, 'v1.4.0')
  assert.match(String(result.releaseUrl), /releases\/tag\/v1\.4\.0/)
  const created = calls.find((call) => /gh release create/.test(call.command))
  assert.ok(created.argv.includes('--generate-notes'))
})

test('release rejects a tag that is not semantic versioning', async () => {
  const { run, calls } = makeRun()
  const result = await release(run, { path: targetFile, tag: 'latest' })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'INVALID_ARGUMENTS')
  assert.equal(calls.length, 0)
})

test('pr_status 点名失败的检查项，全部通过时不给名单', async () => {
  const failing = makeRun({
    prView: () => ok(JSON.stringify({
      number: 43,
      url: 'https://github.com/acme/widgets/pull/43',
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      reviewDecision: 'APPROVED',
      statusCheckRollup: [
        { name: 'unit', conclusion: 'SUCCESS' },
        { name: 'lint', conclusion: 'FAILURE' },
        { name: 'e2e', status: 'IN_PROGRESS' },
      ],
      baseRefName: 'main',
      headRefName: 'fix/9-toolbar-overflow',
    })),
  })
  const withFailures = await prStatus(failing.run, { path: targetFile, pr: '43' })
  assert.deepEqual(withFailures.failingChecks, ['lint'])
  assert.deepEqual(withFailures.pendingChecks, ['e2e'])
  assert.equal(withFailures.checksFailed, 1)
  assert.match(withFailures.guidance, /Failing: lint/u)

  const green = makeRun({
    prView: () => ok(JSON.stringify({
      number: 43,
      url: 'https://github.com/acme/widgets/pull/43',
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      reviewDecision: 'APPROVED',
      statusCheckRollup: [
        { name: 'unit', conclusion: 'SUCCESS' },
        { name: 'lint', conclusion: 'SUCCESS' },
      ],
      baseRefName: 'main',
      headRefName: 'fix/9-toolbar-overflow',
    })),
  })
  const clean = await prStatus(green.run, { path: targetFile, pr: '43' })
  assert.equal(clean.failingChecks, undefined)
  assert.equal(clean.pendingChecks, undefined)
  assert.match(clean.guidance, /Ready to merge/u)
})

test('precheck 带上最近提交与保护细节', async () => {
  const plain = makeRun()
  const checked = await precheck(plain.run, { path: targetFile })
  assert.deepEqual(checked.recentCommits, [
    'a1b2c3d fix(toolbar): 修复窄屏溢出 (#12)',
    '9f8e7d6 feat(memory): 记忆骨架 (#17)',
  ])
  assert.equal(checked.requiredReviews, undefined, '未保护时不给审批数')

  const guardedRun = makeRun({
    branchProtection: () => ok(JSON.stringify({
      required_pull_request_reviews: { required_approving_review_count: 2 },
      required_status_checks: { contexts: ['ci/test', 'ci/lint'] },
    })),
  })
  const guarded = await precheck(guardedRun.run, { path: targetFile })
  assert.equal(guarded.protection, 'required')
  assert.equal(guarded.requiredReviews, 2)
  assert.deepEqual(guarded.requiredChecks, ['ci/test', 'ci/lint'])
  assert.equal(guarded.strategy, 'pr')
})

test('open_pr 一次关联多个 Issue：逐个补关闭关键词且不重复', async () => {
  const { run, calls } = makeRun({ branch: () => ok('fix/9-toolbar-overflow\n') })
  const result = await openPr(run, {
    path: targetFile,
    title: 'fix(toolbar): 收口两个模块 (#9, #10)',
    body: '顺带把 #10 的表格也修了。',
    issues: [9, 10, 'https://github.com/acme/widgets/issues/11'],
  })
  assert.equal(result.ok, true)
  const create = calls.find((call) => /gh pr create/.test(call.command))
  const body = create.argv[create.argv.indexOf('--body') + 1]
  for (const number of [9, 10, 11]) assert.ok(body.includes(`Closes #${number}`), `缺少 Closes #${number}`)
  assert.equal((body.match(/Closes #9/gu) ?? []).length, 1, '编号不能重复')

  const partial = makeRun({ branch: () => ok('fix/9-toolbar-overflow\n') })
  const second = await openPr(partial.run, {
    path: targetFile,
    title: 'fix(toolbar): 已含一个关闭关键词 (#9)',
    body: '正文已经写了 Closes #9。',
    issues: [9, 12],
  })
  assert.equal(second.ok, true)
  const createSecond = partial.calls.find((call) => /gh pr create/.test(call.command))
  const secondBody = createSecond.argv[createSecond.argv.indexOf('--body') + 1]
  assert.equal((secondBody.match(/Closes #9/gu) ?? []).length, 1, '已有的不重复补')
  assert.ok(secondBody.includes('Closes #12'))
})

test('merge_pr：瞬时失败重试一次，永久失败不重试', async () => {
  let attempts = 0
  const flaky = makeRun({
    prMerge: () => {
      attempts += 1
      return attempts === 1 ? failed('gh: connection reset by peer') : ok('')
    },
    prView: () =>
      ok(
        JSON.stringify(
          attempts >= 2
            ? { number: 43, url: 'https://github.com/acme/widgets/pull/43', state: 'MERGED' }
            : readyPrView(),
        ),
      ),
  })
  const recovered = await mergePr(flaky.run, { path: targetFile, pr: '43' })
  assert.equal(recovered.ok, true)
  assert.equal(recovered.merged, true)
  assert.equal(attempts, 2, '瞬时失败应当重试一次')

  let hard = 0
  const blocked = makeRun({
    prMerge: () => {
      hard += 1
      return failed('gh: Pull request is not mergeable: the merge commit cannot be cleanly created')
    },
  })
  const refused = await mergePr(blocked.run, { path: targetFile, pr: '43' })
  assert.equal(refused.ok, false)
  assert.equal(hard, 1, '永久失败不应重试')
})

test('merge_pr：auto 模式确认排队状态', async () => {
  let mergeCalled = false
  const queued = makeRun({
    prMerge: () => {
      mergeCalled = true
      return ok('')
    },
    prView: (argv) => {
      if (argv.includes('autoMergeRequest'))
        return ok(JSON.stringify({ autoMergeRequest: { enabledBy: { login: 'octocat' } } }))
      if (!mergeCalled) return ok(JSON.stringify(readyPrView()))
      return ok(JSON.stringify({ number: 43, url: 'https://github.com/acme/widgets/pull/43', state: 'OPEN' }))
    },
  })
  const result = await mergePr(queued.run, { path: targetFile, pr: '43', auto: true })
  assert.equal(result.ok, true)
  assert.equal(result.autoQueued, true)
  assert.match(result.guidance, /Auto-merge is queued/u)
})

test('create_issue 为缺失标签兜底创建，失败只记 warning', async () => {
  const created = makeRun()
  const first = await createIssue(created.run, { ...CREATE_INPUT, labels: ['bug', 'auth'] })
  assert.equal(first.ok, true)
  const labelCalls = created.calls.filter((call) => /^gh label create/.test(call.command))
  assert.equal(labelCalls.length, 2, '两个标签各建一次')
  assert.deepEqual(first.labelsEnsured, ['bug', 'auth'])
  assert.equal(first.warnings, undefined)

  const partial = makeRun({ labelCreate: (argv) => (argv.includes('auth') ? failed('gh: HTTP 403') : ok('')) })
  const warned = await createIssue(partial.run, { ...CREATE_INPUT, labels: ['bug', 'auth'] })
  assert.equal(warned.ok, true, '标签建不出来也要建单')
  assert.deepEqual(warned.labelsEnsured, ['bug'])
  assert.match(String(warned.warnings?.[0]), /auth/u)
  const issueArgs = partial.calls.find((call) => /^gh issue create/.test(call.command)).argv
  assert.ok(issueArgs.includes('bug'))
  assert.equal(issueArgs.includes('auth'), false, '建失败的标签不要传给 issue create')
})

test('release：版本号或 CHANGELOG 对不上时拒绝发版', async () => {
  const { mkdtempSync, writeFileSync: writeFixture, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const repo = mkdtempSync(join(tmpdir(), 'ghw-release-'))
  writeFixture(join(repo, 'package.json'), JSON.stringify({ name: 'x', version: '0.18.0' }), 'utf8')
  const { mkdirSync } = await import('node:fs')
  mkdirSync(join(repo, 'docs'), { recursive: true })
  writeFixture(join(repo, 'docs', 'CHANGELOG.md'), '# 变更日志\n\n## 0.18.0 — 2026-11-27\n', 'utf8')

  const good = makeRun({ revParse: () => ok(repo + '\n') })
  const published = await release(good.run, { path: targetFile, tag: 'v0.18.0' })
  assert.equal(published.ok, true)
  assert.ok(good.calls.some((call) => /gh release create/.test(call.command)))

  const mismatch = makeRun({ revParse: () => ok(repo + '\n') })
  const refused = await release(mismatch.run, { path: targetFile, tag: 'v9.9.9' })
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'RELEASE_INCONSISTENT')
  assert.match(String(refused.message), /9\.9\.9/u)
  assert.equal(mismatch.calls.some((call) => /gh release create/.test(call.command)), false, '不一致时不得调用发布')

  const bypass = makeRun({ revParse: () => ok(repo + '\n') })
  const forced = await release(bypass.run, { path: targetFile, tag: 'v9.9.9', verify: false })
  assert.equal(forced.ok, true, 'verify: false 时跳过校验')

  rmSync(repo, { recursive: true, force: true })
})

test('precheck 给出与远端的领先/落后/分叉', async () => {
  const aheadRun = makeRun({ revList: () => ok('3\t0\n') })
  const ahead = await precheck(aheadRun.run, { path: targetFile })
  assert.equal(ahead.ahead, 3)
  assert.equal(ahead.behind, 0)
  assert.equal(ahead.diverged, false)

  const behindRun = makeRun({ revList: () => ok('0\t2\n') })
  const behind = await precheck(behindRun.run, { path: targetFile })
  assert.equal(behind.behind, 2)
  assert.match(behind.guidance, /behind origin\/fix\/login-retry/u)

  const divergedRun = makeRun({ revList: () => ok('2\t1\n') })
  const diverged = await precheck(divergedRun.run, { path: targetFile })
  assert.equal(diverged.diverged, true)
  assert.match(diverged.guidance, /rebase origin\/fix\/login-retry/u)
  assert.match(diverged.guidance, /git rebase --continue/u)

  const brokenRun = makeRun({ revList: () => failed('origin/fix/login-retry not found') })
  const unknown = await precheck(brokenRun.run, { path: targetFile })
  assert.equal(unknown.ahead, undefined, '读不到远端分支时不给数字')
  assert.equal(unknown.diverged, undefined)
  assert.equal(unknown.ok, true, '读不到远端分支不影响预检通过')
})

test('open_pr 在关联 Issue 上回链 PR，可关闭', async () => {
  const { run, calls } = makeRun({ branch: () => ok('fix/9-toolbar-overflow\n') })
  const linked = await openPr(run, {
    path: targetFile,
    title: 'fix(toolbar): 收口 (#9)',
    body: '说明。',
    issues: [9, 10],
  })
  assert.equal(linked.ok, true)
  const comments = calls.filter((call) => /gh issue comment/.test(call.command))
  assert.equal(comments.length, 2, '两个 Issue 各回链一条')
  assert.equal(linked.commentsPosted, 2)
  const body = comments[0].argv[comments[0].argv.indexOf('--body') + 1]
  assert.match(body, /pull\/\d+/u, '评论里要带 PR 链接')

  const quiet = makeRun({ branch: () => ok('fix/9-toolbar-overflow\n') })
  const silent = await openPr(quiet.run, {
    path: targetFile,
    title: 'fix(toolbar): 安静开启 (#9)',
    body: '说明。',
    issues: [9],
    linkIssues: false,
  })
  assert.equal(silent.ok, true)
  assert.equal(quiet.calls.filter((call) => /gh issue comment/.test(call.command)).length, 0)
  assert.equal(silent.commentsPosted, undefined)
})

test('回链失败不影响 PR 已创建的事实', async () => {
  const { run } = makeRun({
    branch: () => ok('fix/9-toolbar-overflow\n'),
    issueComment: () => failed('gh: HTTP 403'),
  })
  const result = await openPr(run, { path: targetFile, title: 'fix(toolbar): x (#9)', body: '说明。', issues: [9] })
  assert.equal(result.ok, true)
  assert.equal(result.prCreated, true)
  assert.equal(result.commentsPosted, undefined)
  assert.match(String(result.warnings?.[0]), /回链 #9 失败/u)
})

test('precheck 在 gh 版本过低时只给提示，不阻断', async () => {
  const low = makeRun({ ghVersion: () => ok('gh version 2.20.0 (2023-01-01)\n') })
  const result = await precheck(low.run, { path: targetFile })
  assert.equal(result.ok, true, '版本低不阻断主流程')
  assert.ok(
    (result.warnings ?? []).some((warning) => /低于建议的 2\.30\.0/u.test(warning)),
    '要说明缺哪些字段',
  )

  const missing = makeRun({ ghVersion: () => failed('gh: unknown flag') })
  const unknown = await precheck(missing.run, { path: targetFile })
  assert.equal(unknown.ok, true)
  assert.ok((unknown.warnings ?? []).some((warning) => /读不到 gh 版本/u.test(warning)))
})

test('非 origin 的 GitHub remote：precheck、prepare_branch 与 open_pr 都使用 remoteName', async () => {
  const checked = makeRun({ remoteList: () => ok(UPSTREAM_REMOTE + '\n') })
  const check = await precheck(checked.run, { path: targetFile })
  assert.equal(check.remoteName, 'upstream')
  const revList = checked.calls.find((call) => /rev-list --left-right --count/.test(call.command))
  assert.match(revList.command, /HEAD\.\.\.upstream\/fix\/login-retry/u)

  const behindRun = makeRun({
    remoteList: () => ok(UPSTREAM_REMOTE + '\n'),
    revList: () => ok('0\t2\n'),
  })
  const behind = await precheck(behindRun.run, { path: targetFile })
  assert.match(behind.guidance, /behind upstream\/fix\/login-retry/u)

  const prepared = makeRun({ remoteList: () => ok(UPSTREAM_REMOTE + '\n') })
  const branch = await prepareBranch(prepared.run, { path: targetFile, branch: 'fix/9-upstream' })
  assert.equal(branch.ok, true, JSON.stringify(branch))
  assert.ok(prepared.calls.some((call) => /fetch upstream main/.test(call.command)))
  assert.ok(
    prepared.calls.some((call) =>
      / switch -c fix\/9-upstream upstream\/main/.test(call.command),
    ),
    '应从 upstream/main 建分支',
  )

  const opened = makeRun({
    remoteList: () => ok(UPSTREAM_REMOTE + '\n'),
    branch: () => ok('fix/9-upstream\n'),
  })
  const pr = await openPr(opened.run, {
    path: targetFile,
    title: 'fix: upstream (#9)',
    body: 'x',
    issue: 9,
  })
  assert.equal(pr.ok, true)
  assert.ok(
    opened.calls.some((call) =>
      /push --set-upstream upstream fix\/9-upstream/.test(call.command),
    ),
    '应把分支推送到 upstream',
  )
})

test('pr_status / merge_pr 的数字、字符串与 URL 目标统一解析', async () => {
  const url = 'https://github.com/acme/widgets/pull/43'
  const numeric = makeRun({ prView: () => ok(JSON.stringify(readyPrView())) })
  const statusNumber = await prStatus(numeric.run, { path: targetFile, pr: 43 })
  assert.equal(statusNumber.ok, true)
  assert.ok(numeric.calls.some((call) => /gh pr view 43 --repo/.test(call.command)))

  const urlRun = makeRun({ prView: () => ok(JSON.stringify(readyPrView())) })
  const statusUrl = await prStatus(urlRun.run, { path: targetFile, pr: url })
  assert.equal(statusUrl.ok, true)
  assert.ok(urlRun.calls.some((call) => call.argv.includes(url)))

  const textRun = makeRun({ prView: () => ok(JSON.stringify(readyPrView())) })
  const statusText = await prStatus(textRun.run, { path: targetFile, pr: ' 43 ' })
  assert.equal(statusText.ok, true)
  assert.ok(textRun.calls.some((call) => /gh pr view 43 --repo/.test(call.command)))

  let merged = false
  const merge = makeRun({
    prView: () => ok(JSON.stringify(merged ? readyPrView({ state: 'MERGED' }) : readyPrView())),
    prMerge: () => {
      merged = true
      return ok('')
    },
  })
  const mergedByNumber = await mergePr(merge.run, { path: targetFile, pr: 43 })
  assert.equal(mergedByNumber.ok, true)
  assert.ok(merge.calls.some((call) => /gh pr merge 43 --repo/.test(call.command)))
})

test('pr_status 指引与 merge_pr 保护共用 readiness 矩阵', async () => {
  const cases = [
    ['MERGED', { state: 'MERGED' }, /merged/iu],
    ['CLOSED', { state: 'CLOSED' }, /closed/iu],
    ['draft', { isDraft: true }, /draft/iu],
    ['CONFLICTING', { mergeable: 'CONFLICTING' }, /conflict/iu],
    ['UNKNOWN', { mergeable: 'UNKNOWN' }, /mergeable=/iu],
    ['BLOCKED', { mergeable: 'BLOCKED' }, /mergeable=/iu],
    ['missing mergeability', { mergeable: undefined }, /mergeab/iu],
    ['CHANGES_REQUESTED', { reviewDecision: 'CHANGES_REQUESTED' }, /change/iu],
    ['REVIEW_REQUIRED', { reviewDecision: 'REVIEW_REQUIRED' }, /review/iu],
    ['failed check', { statusCheckRollup: [{ name: 'ci', conclusion: 'FAILURE' }] }, /fail/iu],
    ['pending check', { statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS' }] }, /pending|running/iu],
  ]
  for (const [label, overrides, pattern] of cases) {
    const statusRun = makeRun({ prView: () => ok(JSON.stringify(readyPrView(overrides))) })
    const status = await prStatus(statusRun.run, { path: targetFile, pr: 43 })
    assert.equal(status.ok, true, label)
    assert.doesNotMatch(String(status.guidance), /Ready to merge/u, label)
    assert.match(String(status.guidance), pattern, label)

    const { run, calls } = makeRun({ prView: () => ok(JSON.stringify(readyPrView(overrides))) })
    const result = await mergePr(run, { path: targetFile, pr: 43 })
    assert.equal(result.ok, false, label)
    assert.equal(result.code, 'PR_NOT_READY', label)
    assert.equal(calls.some((call) => /gh pr merge/.test(call.command)), false, label)
    assert.doesNotMatch(String(result.guidance), /Ready to merge/u, label)
    assert.match(String(result.guidance), pattern, label)
  }
})

test('merge_pr auto 模式允许待定检查排队，直接合并仍拒绝', async () => {
  const pending = readyPrView({ statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS' }] })
  const directRun = makeRun({ prView: () => ok(JSON.stringify(pending)) })
  const direct = await mergePr(directRun.run, { path: targetFile, pr: 43 })
  assert.equal(direct.ok, false)
  assert.equal(direct.code, 'PR_NOT_READY')
  assert.equal(directRun.calls.some((call) => /gh pr merge/.test(call.command)), false)

  let mergeCalled = false
  const autoRun = makeRun({
    prView: (argv) => {
      if (argv.includes('autoMergeRequest'))
        return ok(JSON.stringify({ autoMergeRequest: { enabledBy: { login: 'octocat' } } }))
      if (!mergeCalled) return ok(JSON.stringify(pending))
      return ok(JSON.stringify({ number: 43, url: 'https://github.com/acme/widgets/pull/43', state: 'OPEN' }))
    },
    prMerge: () => {
      mergeCalled = true
      return ok('')
    },
  })
  const auto = await mergePr(autoRun.run, { path: targetFile, pr: 43, auto: true })
  assert.equal(auto.ok, true)
  assert.equal(auto.autoQueued, true)
  assert.ok(autoRun.calls.some((call) => /gh pr merge 43 .*--auto/.test(call.command)))
})
