import test from 'node:test'
import assert from 'node:assert/strict'
import { createGitHubFetch, isGitHubAuthUrl, resolveGitHubToken } from '../lib/github-auth.js'

test('resolveGitHubToken prefers environment tokens and otherwise asks the gh CLI', async () => {
  const calls = []
  const run = async (command, args, options) => {
    calls.push({ command, args, options })
    return { stdout: '  cli-token\n', stderr: '' }
  }
  assert.equal(await resolveGitHubToken({ env: { GH_TOKEN: ' env-primary ', GITHUB_TOKEN: 'other' }, execFileImpl: run }), 'env-primary')
  assert.equal(calls.length, 0)
  assert.equal(await resolveGitHubToken({ env: { GITHUB_TOKEN: 'env-second' }, execFileImpl: run }), 'env-second')
  assert.equal(calls.length, 0)
  assert.equal(await resolveGitHubToken({ env: {}, execFileImpl: run }), 'cli-token')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].command, 'gh')
  assert.deepEqual(calls[0].args, ['auth', 'token', '--hostname', 'github.com'])
  assert.equal(calls[0].options.windowsHide, true)
  assert.equal(await resolveGitHubToken({ env: { GH_TOKEN: 'bad token' }, execFileImpl: run }), 'cli-token')
  assert.equal(calls.length, 2)
  assert.equal(await resolveGitHubToken({ env: {}, skipCli: true, execFileImpl: run }), null)
  assert.equal(await resolveGitHubToken({ env: {}, execFileImpl: async () => { throw new Error('ENOENT') } }), null)

  const tried = []
  const fallback = await resolveGitHubToken({
    env: {},
    execFileImpl: async command => {
      tried.push(command)
      if (command === 'gh') throw new Error('ENOENT')
      return { stdout: 'fallback-token\n' }
    },
    fallbackCommands: ['/known/gh'],
  })
  assert.equal(fallback, 'fallback-token')
  assert.deepEqual(tried, ['gh', '/known/gh'])
})

test('isGitHubAuthUrl accepts only HTTPS GitHub origins', () => {
  for (const url of [
    'https://api.github.com/repos/X/y/releases',
    'https://github.com/X/y/releases/download/v1/a.tgz',
    'https://objects.githubusercontent.com/abc',
    'https://release-assets.githubusercontent.com/abc',
    'https://api.github.com:443/repos/X/y',
    new URL('https://github.com/X/y'),
    { url: 'https://api.github.com/repos/X/y' },
  ]) assert.equal(isGitHubAuthUrl(url), true, String(url))
  for (const url of [
    'http://api.github.com/repos/X/y',
    'https://api.github.com.evil.test/releases',
    'https://evil.test/github.com',
    'https://api.github.com:8443/releases',
    'https://api.github.com@evil.test/releases',
    'not a url',
    null,
  ]) assert.equal(isGitHubAuthUrl(url), false, String(url))
})

test('createGitHubFetch attaches the token only to GitHub requests and preserves headers', async () => {
  const requests = []
  let tokenCalls = 0
  const wrapped = createGitHubFetch(async (url, init) => {
    requests.push({ url: String(url), init })
    return new Response('{}', { status: 200 })
  }, async () => { tokenCalls += 1; return 'fixture-token' })

  await wrapped('https://api.github.com/repos/X/y/releases?per_page=100&page=1', { headers: { accept: 'application/vnd.github+json', 'user-agent': 'dsh-workbench' } })
  await wrapped('https://github.com/X/y/releases/download/v1/a.tgz', { headers: { 'user-agent': 'dsh-workbench' }, redirect: 'follow' })
  await wrapped('https://example.test/a.tgz', { headers: { 'user-agent': 'dsh-workbench' } })
  await wrapped('http://api.github.com/repos/X/y')

  assert.equal(tokenCalls, 1, 'token is cached across calls')
  assert.equal(requests[0].init.headers.authorization, 'Bearer fixture-token')
  assert.equal(requests[0].init.headers.accept, 'application/vnd.github+json')
  assert.equal(requests[0].init.headers['user-agent'], 'dsh-workbench')
  assert.equal(requests[1].init.headers.authorization, 'Bearer fixture-token')
  assert.equal(requests[1].init.redirect, 'follow')
  assert.equal(requests[2].init.headers.authorization, undefined, 'third-party asset hosts never receive the token')
  assert.equal(requests[3].init.headers, undefined, 'insecure URLs never receive the token')
})

test('createGitHubFetch keeps caller authorization, falls back anonymously and refreshes on 401', async () => {
  const requests = []
  let tokenCalls = 0
  const wrapped = createGitHubFetch(async (url, init) => {
    const header = init?.headers?.authorization ?? init?.headers?.Authorization ?? null
    requests.push(header)
    return new Response('{}', { status: 200 })
  }, async () => { tokenCalls += 1; return 'fixture-token' })
  await wrapped('https://api.github.com/x', { headers: { Authorization: 'Bearer caller-token' } })
  assert.equal(requests[0], 'Bearer caller-token')
  assert.equal(tokenCalls, 0)

  let calls = 0
  const anonymous = createGitHubFetch(async (url, init) => {
    calls += 1
    return new Response('{}', { status: init?.headers?.authorization ? 200 : 404 })
  }, async () => { throw new Error('gh missing') })
  assert.equal((await anonymous('https://api.github.com/x')).status, 404)
  assert.equal(calls, 1)

  const tokens = ['stale', 'fresh']
  let refreshes = 0
  const refreshed = createGitHubFetch(async (url, init) => {
    const auth = init?.headers?.authorization
    if (auth === 'Bearer stale') return new Response('', { status: 401 })
    return new Response('ok', { status: 200 })
  }, async () => tokens[Math.min(refreshes++, tokens.length - 1)])
  assert.equal((await refreshed('https://api.github.com/private')).status, 200)
  assert.equal(refreshes, 2, '401 invalidates the cached token and retries once')
  await refreshed('https://api.github.com/private/next')
  assert.equal(refreshes, 2, 'fresh token stays cached')

  let retries = 0
  const stillRejected = createGitHubFetch(async () => { retries += 1; return new Response('', { status: 401 }) }, async () => 'same')
  assert.equal((await stillRejected('https://api.github.com/private')).status, 401)
  assert.equal(retries, 1, 'a token that does not change is not retried forever')
})
