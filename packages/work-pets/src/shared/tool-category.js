/**
 * 工具名 → 动作类别。纯函数，不碰 DOM 或宿主。
 *
 * 类别只代表画面动作，不暴露工具参数或路径。
 * 未知工具归 'work'，不影响占座判断。
 */

/** @enum {string} */
export const Category = {
  read: 'read',
  search: 'search',
  write: 'write',
  terminal: 'terminal',
  net: 'net',
  work: 'work',
}

// 读类
const READ = new Set([
  'read', 'read_image', 'read_file', 'read_text_file',
  'read_media_file', 'read_multiple_files', 'get_file_info',
  'get_file_contents', 'list_directory', 'list_directory_with_sizes',
  'directory_tree', 'list_allowed_directories',
  'get_architecture', 'get_code_snippet',
  'skill', 'list_subagent_models', 'present',
  'schedule_view', 'schedule_list',
  'timeline_read', 'timeline_pull',
  'list_agents', 'list_plugins', 'list_bundles',
  'job_list', 'job_output',
  'get_goal',
  'get_issue', 'get_pull_request', 'get_pull_request_files',
  'get_pull_request_reviews', 'get_pull_request_comments',
  'get_pull_request_status', 'list_issues', 'list_pull_requests',
  'list_commits',
])

// 搜索类
const SEARCH = new Set([
  'glob', 'grep', 'search_files', 'search_code',
  'search_issues', 'search_repositories', 'search_users',
  'search_graph', 'search_code_memory',
  'query_graph', 'trace_path',
  'index_status',
])

// 写类
const WRITE = new Set([
  'write', 'write_file', 'edit', 'edit_file', 'apply_patch',
  'notebook_edit', 'move_file', 'create_directory',
  'create_or_update_file', 'push_files',
  'create_issue', 'create_pull_request', 'create_branch',
  'create_repository', 'create_pull_request_review',
  'update_issue', 'update_pull_request_branch',
  'merge_pull_request', 'fork_repository',
  'add_issue_comment',
  'timeline_tasks', 'timeline_tree', 'timeline_reply',
  'team_task_create', 'team_task_update',
  'update_goal', 'create_goal',
  'schedule_create', 'schedule_edit',
  'plugin_manager', 'set_plugin', 'set_bundle',
  'manage_adr', 'index_repository', 'ingest_traces',
  'delete_project',
])

// 终端类
const TERMINAL = new Set([
  'bash', 'pwsh',
  'terminal_exec', 'terminal_run', 'terminal_run_background',
  'terminal_start', 'terminal_stop', 'terminal_write',
  'terminal_read', 'terminal_wait', 'terminal_list',
  'terminal_extra', 'terminal_job',
  'job_kill',
  'enter_worktree', 'exit_worktree',
  'subagent', 'subagent_fork', 'send_message', 'wait_agent',
  'review_agent',
])

// 联网类服务前缀
const NET_SERVERS = new Set(['github', 'context7', 'brave'])
// 联网类具体工具
const NET = new Set([
  'web_fetch', 'web_search',
  'query-docs', 'resolve-library-id',
  'list_mcp_resources', 'list_mcp_resource_templates',
  'read_mcp_resource',
  'plugin_market',
])

/**
 * 从工具全名中剥离 MCP 前缀，返回 { server, base }。
 * mcp__github__create_issue → { server: 'github', base: 'create_issue' }
 * read → { server: undefined, base: 'read' }
 */
export function parseMcpName(fullName) {
  if (!fullName.startsWith('mcp__')) return { server: undefined, base: fullName }
  const rest = fullName.slice(5)
  const sep = rest.indexOf('__')
  if (sep < 0) return { server: undefined, base: fullName }
  const server = rest.slice(0, sep)
  let base = rest.slice(sep + 2)
  // 嵌套：mcp__dsh__mcp__context7__query-docs
  while (base.startsWith('mcp__')) {
    const inner = base.slice(5)
    const innerSep = inner.indexOf('__')
    if (innerSep < 0) break
    base = inner.slice(innerSep + 2)
  }
  return { server, base }
}

/**
 * @param {string} fullName 工具全名（可能有 mcp__ 前缀）
 * @returns {string} Category 值
 */
export function classify(fullName) {
  const { server, base } = parseMcpName(fullName)
  // 整个 MCP 服务器是联网类
  if (server !== undefined && NET_SERVERS.has(server)) return Category.net
  if (NET.has(base)) return Category.net
  if (TERMINAL.has(base)) return Category.terminal
  if (WRITE.has(base)) return Category.write
  if (SEARCH.has(base)) return Category.search
  if (READ.has(base)) return Category.read
  return Category.work
}

/**
 * 并行调用时选主打类别：终端 > 写 > 搜索 > 读 > 联网 > 通用。
 * @param {Map<string, string>} openCalls callId → category
 * @returns {string|undefined} 主打类别，空 map 返回 undefined
 */
const PRIORITY = [
  Category.terminal, Category.write, Category.search,
  Category.read, Category.net, Category.work,
]

export function dominantCategory(openCalls) {
  if (openCalls.size === 0) return undefined
  for (const cat of PRIORITY) {
    for (const v of openCalls.values()) {
      if (v === cat) return cat
    }
  }
  return Category.work
}
