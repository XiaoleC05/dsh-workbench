import { safeGet } from './kit.js'

// Shared web helpers for this bundle's routes.
//
// The host applies the same trust decision to a plugin route as to its own
// `/api` routes, so every plugin route runs the connection fence first and
// answers with no-store JSON.

export const JSON_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
})

/**
 * Same trust decision the host applies to its own `/api` routes.
 *
 * Current hosts enforce each route's `auth` policy before dispatch and hand the
 * admitted Peer to the handler, so that Peer is the decision: consuming it is
 * what the host contract asks of network handlers. Re-running `connection.admit`
 * from a plugin scope cannot replace it there — the service proxy resolves
 * nested services against the caller's inject list and throws for a plugin
 * that does not inject them. The connection lookup below remains the fallback
 * for hosts that predate peer-passing dispatch.
 * @param {object} ctx
 * @param {object} [requestLike] - the incoming request, used by the fallback fence
 * @param {object} [peer] - the Peer WebServer admitted for this request, when passed
 * @returns {{status: number, code: string}|undefined} a rejection, or undefined when admitted
 */
export function guard(ctx, requestLike, peer) {
  if (peer !== null && typeof peer === 'object') {
    return peer.signal?.aborted ? { status: 401, code: 'unauthorized' } : undefined
  }
  const connection = safeGet(ctx, 'connection')
  const unavailable = { status: 503, code: 'guard-unavailable' }
  const request = requestLike ?? { headers: {} }
  try {
    let status
    if (typeof connection?.admit === 'function') {
      const admission = connection.admit(request)
      if (admission && typeof admission === 'object' && 'rejection' in admission) {
        status = admission.rejection
      } else if (admission?.peer && typeof admission.peer === 'object') {
        return admission.peer.signal?.aborted ? { status: 401, code: 'unauthorized' } : undefined
      } else return unavailable
    } else if (typeof connection?.requestRejection === 'function') {
      status = connection.requestRejection(request)
      if (status === undefined) return undefined
    } else return unavailable
    if (status === 401) return { status: 401, code: 'unauthorized' }
    if (status === 403) return { status: 403, code: 'forbidden' }
    return unavailable
  } catch {
    return unavailable
  }
}

export function sendJson(req, res, status, payload) {
  const text = JSON.stringify(payload)
  res.statusCode = status
  for (const [name, value] of Object.entries(JSON_HEADERS)) res.setHeader(name, value)
  if (req?.method !== 'HEAD') res.setHeader('content-length', String(Buffer.byteLength(text, 'utf8')))
  if (req?.method === 'HEAD') res.end()
  else res.end(text)
}

export function sendError(req, res, status, code, message) {
  sendJson(req, res, status, { ok: false, error: { code, message } })
}

/** Panel-facing message for a guard rejection; raw codes are for logs, not people. */
export function guardMessage(code) {
  if (code === 'unauthorized') return '登录状态已失效，请刷新页面后重试。'
  if (code === 'forbidden') return '请求来源未被宿主信任，已拒绝访问。'
  return '宿主鉴权服务暂不可用，请稍后重试。'
}

/** Read a bounded JSON body from a Node request stream. */
export async function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req !== null && typeof req === 'object' && req.body !== null && typeof req.body === 'object') return req.body
  const chunks = []
  let size = 0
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
