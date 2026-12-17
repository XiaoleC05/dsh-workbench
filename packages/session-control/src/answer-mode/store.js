import { createHash, randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import { join } from 'node:path'
import { normalizeMode } from './policy.js'
import { resolveDshHome } from '../kit.js'

export function defaultModeDirectory(env = process.env) {
  return join(resolveDshHome(env), 'storages', 'assist-suite', 'answer-modes')
}

export class ModeStateError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/** Small synchronous commits keep policy and durable selection on the same boundary. */
export function createModeStore(directory = defaultModeDirectory(), io = fs) {
  const pathFor = (sessionId) => join(directory, createHash('sha256').update(sessionId).digest('hex') + '.json')

  function read(sessionId) {
    try {
      const path = pathFor(sessionId)
      if (io.statSync(path).size > 2048) throw new Error('oversized state')
      const value = JSON.parse(io.readFileSync(path, 'utf8'))
      const mode = normalizeMode(value?.mode)
      if (value?.version !== 1 || value.sessionId !== sessionId || mode === null) throw new Error('invalid state')
      return mode
    } catch (error) {
      if (error.code === 'ENOENT') return null
      throw new ModeStateError('MODE_STATE_UNAVAILABLE', '无法读取回答模式。为避免丢失只读限制，工具调用已暂停。')
    }
  }

  function write(sessionId, mode) {
    const normalized = normalizeMode(mode)
    if (normalized === null) throw new ModeStateError('INVALID_MODE', '无效的回答模式。')
    let temporary
    try {
      io.mkdirSync(directory, { recursive: true })
      temporary = join(directory, '.' + randomUUID() + '.tmp')
      io.writeFileSync(temporary, JSON.stringify({ version: 1, sessionId, mode: normalized }), { encoding: 'utf8', flag: 'wx', mode: 0o600 })
      io.renameSync(temporary, pathFor(sessionId))
    } catch {
      throw new ModeStateError('MODE_SAVE_FAILED', '回答模式保存失败，请重试。')
    } finally {
      if (temporary) {
        try { io.unlinkSync(temporary) } catch { /* Rename already consumed the temporary file. */ }
      }
    }
  }

  return { read, write }
}
