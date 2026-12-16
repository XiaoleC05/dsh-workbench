/** Map a tool name to a coarse, non-sensitive action category. */

/** Display priority, highest first. */
export const CATEGORY_PRIORITY = ['terminal', 'write', 'read', 'net', 'work']

const RULES = [
  ['terminal', /^(pwsh|powershell|bash|sh|shell|cmd|exec|execute_(bash|command|shell)|run_command|terminal(_.*)?|job(_.*)?|run(_.*)?|test(_.*)?|cua_run_code|npm|node|python)$/],
  ['write', /^(write|edit|multi_?edit|apply_?patch|notebook_?edit|create_?file|create_?directory|move_?file|delete(_.*)?|str_replace|fs_write|edit_file|write_file)$/],
  ['read', /^(read(_.*)?|glob|grep|search(_.*)?|find(_.*)?|list(_.*)?|ls|cat|file_search|grep_search|get_(file|code)_.*|directory_tree|view)$/],
  ['net', /^(web_?fetch|web_?search|fetch|http(_.*)?|curl|browse(r)?(_.*)?|navigate|url_.*)$/],
]

/**
 * Classify a tool name; MCP names like `mcp__srv__tool` use their last segment.
 * @param {unknown} name - tool name from `tool/call`.
 * @returns {'terminal'|'write'|'read'|'net'|'work'} category.
 */
export function toolCategory(name) {
  if (typeof name !== 'string' || name === '') return 'work'
  const base = name.split('__').pop().toLowerCase()
  for (const [category, pattern] of RULES) if (pattern.test(base)) return category
  return 'work'
}

/**
 * Pick the highest-priority category among running calls.
 * @param {Iterable<string>} categories - categories of open calls.
 * @returns {string|null} leading category, or null when none.
 */
export function leadingCategory(categories) {
  let best = -1
  for (const category of categories) {
    const rank = CATEGORY_PRIORITY.indexOf(category)
    const score = rank < 0 ? CATEGORY_PRIORITY.length - 1 : rank
    if (best < 0 || score < best) best = score
  }
  return best < 0 ? null : CATEGORY_PRIORITY[best]
}
