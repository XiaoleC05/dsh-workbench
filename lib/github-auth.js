import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Hosts that receive the local GitHub token; never any other origin. */
export const GITHUB_AUTH_HOSTS = Object.freeze(new Set([
  'api.github.com',
  'github.com',
  'uploads.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]))

function cleanToken(value) {
  if (typeof value !== 'string') return null
  const token = value.trim()
  if (token === '' || token.length > 4096 || /[\s\u0000-\u001f\u007f]/u.test(token)) return null
  return token
}

function requestUrl(input) {
  try {
    if (typeof input === 'string') return new URL(input)
    if (input instanceof URL) return new URL(input.href)
    if (input && typeof input.url === 'string') return new URL(input.url)
  } catch { /* malformed URL: never send credentials */ }
  return null
}

/** True only for HTTPS GitHub origins that may receive the token. */
export function isGitHubAuthUrl(input) {
  const url = requestUrl(input)
  if (!url || url.protocol !== 'https:' || (url.port !== '' && url.port !== '443')) return false
  return GITHUB_AUTH_HOSTS.has(url.hostname.toLowerCase())
}

/**
 * Resolve a GitHub token on the Host. Explicit environment tokens win; otherwise
 * the already signed-in `gh` CLI provides one. The token stays in process memory.
 * @returns the token, or null when neither source is available.
 */
export async function resolveGitHubToken(options = {}) {
  const env = options.env ?? process.env
  for (const key of ['GH_TOKEN', 'GITHUB_TOKEN']) {
    const token = cleanToken(env?.[key])
    if (token) return token
  }
  if (options.skipCli === true) return null
  const run = options.execFileImpl ?? execFileAsync
  const commands = [options.ghCommand ?? 'gh']
  if (Array.isArray(options.fallbackCommands)) commands.push(...options.fallbackCommands)
  else if (!options.execFileImpl) commands.push(...defaultGhCommands())
  for (const command of [...new Set(commands.filter(command => typeof command === 'string' && command !== ''))]) {
    try {
      const result = await run(command, ['auth', 'token', '--hostname', 'github.com'], {
        encoding: 'utf8',
        timeout: Number.isFinite(options.timeoutMs) ? options.timeoutMs : 5000,
        windowsHide: true,
        maxBuffer: 64 * 1024,
      })
      const token = cleanToken(result?.stdout)
      if (token) return token
    } catch { /* try the next known gh location */ }
  }
  return null
}

/** Known gh locations for a GUI-launched Host whose PATH may omit package-manager bins. */
function defaultGhCommands(env = process.env, platform = process.platform) {
  if (platform === 'win32') {
    return [env.ProgramFiles && join(env.ProgramFiles, 'GitHub CLI', 'gh.exe'), env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'GitHub CLI', 'gh.exe')]
      .filter(path => typeof path === 'string' && path !== '' && existsSync(path))
  }
  return ['/opt/homebrew/bin/gh', '/usr/local/bin/gh', '/usr/bin/gh'].filter(path => existsSync(path))
}

function hasAuthorization(headers) {
  if (!headers) return false
  if (typeof headers.has === 'function') return headers.has('authorization')
  const entries = Array.isArray(headers) ? headers : Object.entries(headers)
  return entries.some(([key]) => String(key).toLowerCase() === 'authorization')
}

function withAuthorization(headers, token) {
  const next = {}
  if (headers) {
    if (typeof headers.forEach === 'function') headers.forEach((value, key) => { next[key] = value })
    else if (Array.isArray(headers)) for (const [key, value] of headers) next[key] = value
    else Object.assign(next, headers)
  }
  next.authorization = `Bearer ${token}`
  return next
}

/**
 * Wrap fetch so GitHub API calls and release downloads use the Host's local GitHub
 * login. Non-GitHub and insecure URLs are forwarded untouched. A 401 invalidates
 * the cached token and retries once with a fresh one; failures fall back to
 * anonymous requests so public repositories keep working without `gh`.
 */
export function createGitHubFetch(fetchImpl = globalThis.fetch, tokenProvider) {
  if (typeof fetchImpl !== 'function') throw new TypeError('createGitHubFetch requires fetch')
  if (typeof tokenProvider !== 'function') throw new TypeError('createGitHubFetch requires a token provider')
  let cachedToken
  let pending
  const token = async () => {
    if (cachedToken !== undefined) return cachedToken
    if (pending === undefined) {
      pending = Promise.resolve()
        .then(() => tokenProvider())
        .then(value => cleanToken(value))
        .catch(() => null)
        .then(value => { cachedToken = value; return value })
        .finally(() => { pending = undefined })
    }
    return pending
  }
  return async (input, init = {}) => {
    if (!isGitHubAuthUrl(input) || hasAuthorization(init.headers)) return fetchImpl(input, init)
    const first = await token()
    if (first === null) return fetchImpl(input, init)
    let response = await fetchImpl(input, { ...init, headers: withAuthorization(init.headers, first) })
    if (response?.status === 401) {
      cachedToken = undefined
      const refreshed = await token()
      if (refreshed !== null && refreshed !== first) {
        response = await fetchImpl(input, { ...init, headers: withAuthorization(init.headers, refreshed) })
      }
    }
    return response
  }
}
