import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { WorkbenchManager, errorMessage } from './lib/manager.js'
import { createOverviewRegistry } from './lib/overview.js'

const API_BASE = '/dsh-workbench/api'
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

export const inject = ['pluginManager', 'webServer']

function safeGet(ctx, name) {
  try { return ctx?.get?.(name) ?? ctx?.[name] } catch { return undefined }
}

export function readRuntimeVersion(env = process.env, resourcesPath = process.resourcesPath) {
  const candidates = []
  if (typeof env?.DSH_INSTALL_DIR === 'string' && env.DSH_INSTALL_DIR !== '') candidates.push(join(env.DSH_INSTALL_DIR, 'package.json'))
  if (typeof resourcesPath === 'string' && resourcesPath !== '') {
    candidates.push(join(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
    candidates.push(join(resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-app-boot', 'package.json'))
    candidates.push(join(resourcesPath, 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  }
  for (const file of candidates) {
    try {
      const pkg = JSON.parse(readFileSync(file, 'utf8'))
      if (typeof pkg.version === 'string' && pkg.version.trim() !== '') return pkg.version
    } catch { /* try next candidate */ }
  }
  return null
}

function readOwnVersion() {
  try { return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version }
  catch { return '0.4.0-alpha.2' }
}

function guard(ctx, requestLike, peer) {
  if (peer !== null && typeof peer === 'object') return peer.signal?.aborted ? { status: 401, code: 'unauthorized' } : undefined
  const connection = safeGet(ctx, 'connection')
  const unavailable = { status: 503, code: 'guard-unavailable' }
  const request = requestLike ?? { headers: {} }
  try {
    let status
    if (typeof connection?.admit === 'function') {
      const admission = connection.admit(request)
      if (admission && typeof admission === 'object' && 'rejection' in admission) status = admission.rejection
      else if (admission?.peer && typeof admission.peer === 'object') return admission.peer.signal?.aborted ? { status: 401, code: 'unauthorized' } : undefined
      else return unavailable
    } else if (typeof connection?.requestRejection === 'function') {
      status = connection.requestRejection(request)
      if (status === undefined) return undefined
    } else return unavailable
    if (status === 401) return { status: 401, code: 'unauthorized' }
    if (status === 403) return { status: 403, code: 'forbidden' }
    return unavailable
  } catch { return unavailable }
}

function sendJson(req, res, status, payload) {
  const text = JSON.stringify(payload)
  res.statusCode = status
  for (const [name, value] of Object.entries(JSON_HEADERS)) res.setHeader(name, value)
  if (req?.method !== 'HEAD') res.setHeader('content-length', String(Buffer.byteLength(text, 'utf8')))
  if (req?.method === 'HEAD') res.end()
  else res.end(text)
}

function sendError(req, res, status, code, message) {
  sendJson(req, res, status, { ok: false, error: { code, message } })
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req?.body !== null && typeof req?.body === 'object') return req.body
  const chunks = []; let size = 0
  for await (const chunk of req ?? []) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    size += buffer.length
    if (size > maxBytes) throw new Error('body-too-large')
    chunks.push(buffer)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (text === '') return {}
  const parsed = JSON.parse(text)
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid-body')
  return parsed
}

export function apply(ctx, config = {}) {
  const summaries = createOverviewRegistry({ timeoutMs: 2500 })
  // 先提供服务，其他插件才能在自己的 apply 中可选注册摘要。
  try { ctx.provide?.('dshWorkbenchSummaries', summaries) } catch (error) {
    try { ctx.logger?.warn?.('dsh-workbench: summary service unavailable: ' + errorMessage(error)) } catch {}
  }
  const webServer = safeGet(ctx, 'webServer')
  const pluginManager = safeGet(ctx, 'pluginManager')
  if (!webServer || typeof webServer.register !== 'function' || !pluginManager) return
  const storageDir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'storages', 'dsh-workbench')
  const manager = new WorkbenchManager({
    pluginManager,
    repository: typeof config?.repository === 'string' && config.repository.trim() ? config.repository.trim() : undefined,
    storageDir,
    timeoutMs: Number.isFinite(config?.checkTimeoutMs) ? config.checkTimeoutMs : undefined,
    runtimeVersion: readRuntimeVersion(),
    workbenchVersion: readOwnVersion(),
  })

  const makeHandler = (methods, run) => async (req, res, peer) => {
    const rejection = guard(ctx, req, peer)
    if (rejection) {
      sendError(req, res, rejection.status, rejection.code, rejection.code === 'unauthorized' ? '登录状态已失效，请刷新页面后重试。' : '请求来源未被宿主信任，已拒绝访问。')
      return
    }
    const method = typeof req?.method === 'string' ? req.method.toUpperCase() : 'GET'
    const allowed = method === 'HEAD' ? 'GET' : method
    if (!methods.includes(allowed)) {
      res.statusCode = 405
      res.setHeader('allow', methods.join(', '))
      res.setHeader('cache-control', 'no-store')
      res.end()
      return
    }
    try {
      const result = await run(method === 'HEAD' ? 'GET' : method, req)
      sendJson(req, res, 200, { ok: true, data: result })
    } catch (error) {
      sendError(req, res, 500, 'WORKBENCH_OPERATION_FAILED', errorMessage(error))
    }
  }

  const registerRoute = (suffix, methods, run) => {
    const path = `${API_BASE}/${suffix}`
    const handler = makeHandler(methods, run)
    try {
      const register = () => webServer.register({ kind: 'exact', path, handler })
      const dispose = typeof ctx.effect === 'function' ? ctx.effect(register, `dsh-workbench:${suffix}`) : register()
      if (typeof dispose === 'function') return dispose
    } catch (error) {
      try { ctx.logger?.warn?.('dsh-workbench: route register failed: ' + errorMessage(error)) } catch {}
    }
    return () => {}
  }

  const disposers = []
  disposers.push(registerRoute('state', ['GET'], () => manager.getState()))
  disposers.push(registerRoute('overview', ['GET'], async () => {
    const state = await manager.getState()
    const installed = state.items.filter(item => item.installed).length
    const enabled = state.items.filter(item => item.installed && item.enabled).length
    const pendingUpdates = state.items.filter(item => item.needsUpdate).length
    const providers = await summaries.collect()
    return {
      generatedAt: new Date().toISOString(), runtimeVersion: state.runtimeVersion, workbenchVersion: state.workbenchVersion,
      summary: { total: state.items.length, installed, enabled, pendingUpdates },
      providers,
    }
  }))
  disposers.push(registerRoute('check', ['POST'], () => manager.check()))
  disposers.push(registerRoute('update', ['POST'], async (_method, req) => {
    let body
    try { body = await readJsonBody(req) } catch (error) { throw new Error(errorMessage(error) === 'body-too-large' ? '请求体过大' : '请求体必须是 JSON 对象') }
    if (body.all === true) return manager.updateAll()
    if (typeof body.id !== 'string' || !body.id.trim()) throw new Error('缺少插件 id')
    return manager.update(body.id.trim())
  }))
  disposers.push(registerRoute('install', ['POST'], async (_method, req) => {
    let body
    try { body = await readJsonBody(req) } catch (error) { throw new Error(errorMessage(error) === 'body-too-large' ? '请求体过大' : '请求体必须是 JSON 对象') }
    if (typeof body.id !== 'string' || !body.id.trim()) throw new Error('缺少插件 id')
    return manager.install(body.id.trim())
  }))
  disposers.push(registerRoute('import', ['POST'], async (_method, req) => {
    let body
    try { body = await readJsonBody(req) } catch (error) { throw new Error(errorMessage(error) === 'body-too-large' ? '请求体过大' : '请求体必须是 JSON 对象') }
    return manager.importPlugin(body)
  }))
  disposers.push(registerRoute('toggle', ['POST'], async (_method, req) => {
    let body
    try { body = await readJsonBody(req) } catch (error) { throw new Error(errorMessage(error) === 'body-too-large' ? '请求体过大' : '请求体必须是 JSON 对象') }
    if (typeof body.id !== 'string' || !body.id.trim()) throw new Error('缺少插件 id')
    if (typeof body.enabled !== 'boolean') throw new Error('enabled 必须是布尔值')
    return manager.toggle(body.id.trim(), body.enabled)
  }))

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => { for (const dispose of disposers) { try { dispose() } catch {} } }, 'dsh-workbench:routes')
  }
}
