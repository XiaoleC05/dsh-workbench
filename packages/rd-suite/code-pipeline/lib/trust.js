export const REJECTION_HEADERS = Object.freeze({
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
})

/**
 * @param {() => unknown} getConnection Read at request time: HMR may replace the service.
 * @returns {(request: { headers?: unknown }, peer?: object) => ({ status: 401|403|503, code: string } | undefined)}
 */
export function createRequestGuard(getConnection) {
  return function guard(request, peer) {
    // 新版宿主传入已鉴权的 Peer。
    if (peer) return undefined
    try {
      const connection = getConnection()
      if (typeof connection?.requestRejection === 'function') {
        const status = connection.requestRejection({ headers: request?.headers ?? {} })
        if (status === undefined) return undefined
        if (status === 401) return { status, code: 'unauthorized' }
        if (status === 403) return { status, code: 'forbidden' }
      }
    } catch {
      return { status: 503, code: 'guard-unavailable' }
    }
    return { status: 503, code: 'guard-unavailable' }
  }
}
