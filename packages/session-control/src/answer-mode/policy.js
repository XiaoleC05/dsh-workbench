// Keep the read-only mode closed to tools added by future plugins.
export const MODES = Object.freeze([
  Object.freeze({ id: 'chat', label: '讨论', description: '只读：阅读、搜索与提问，不改文件、不执行命令。' }),
  Object.freeze({ id: 'agent', label: '执行', description: '保留智能体的全部工具。' }),
])

const MODE_ALIASES = Object.freeze({ chat: 'chat', plan: 'chat', debug: 'agent', agent: 'agent' })

/** Normalize the two public modes and the legacy four-mode aliases. */
export function normalizeMode(value) {
  return typeof value === 'string' && Object.hasOwn(MODE_ALIASES, value) ? MODE_ALIASES[value] : null
}

export function isMode(value) {
  return normalizeMode(value) !== null
}

export function isRestrictedMode(value) {
  return normalizeMode(value) === 'chat'
}

const READ_ARGUMENTS = new Map([
  ['read', new Set(['file_path', 'offset', 'limit'])],
  ['glob', new Set(['pattern', 'path'])],
  ['grep', new Set(['pattern', 'path', 'include'])],
  ['web_search', new Set(['queries'])],
  ['ask_user_question', new Set(['questions', 'timeout'])],
])

export function isReadOnlyTool(name) {
  return READ_ARGUMENTS.has(name)
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** A denial is returned before the host dispatches a tool, including nested calls. */
export function toolDenial(mode, exec) {
  const normalized = normalizeMode(mode)
  if (normalized === null) return '回答模式状态无效，禁止执行工具；请由用户重新选择回答模式。'
  if (normalized === 'agent') return undefined

  const denied = '讨论模式禁止该工具操作。只允许阅读与对话；需要操作文件时请由用户切换到执行。'
  const allowedKeys = READ_ARGUMENTS.get(exec?.name)
  if (allowedKeys === undefined || !isObject(exec?.arguments)) return denied
  if (Object.keys(exec.arguments).some(key => !allowedKeys.has(key))) return denied
  return undefined
}
