import { PREF_KEY, TAB_KIND } from './constants.js'

export function createController(sidebar, storage = () => window.localStorage) {
  const listeners = new Set()
  const visible = new Map()
  let preference
  try {
    preference = storage().getItem(PREF_KEY)
  } catch {
    preference = null
  }

  function save(value) {
    preference = value
    try {
      storage().setItem(PREF_KEY, value)
    } catch {
      // 禁用存储时保留本窗口偏好
    }
  }
  function tabs() {
    return sidebar.openTabs.getSnapshot().filter(tab => tab.kind === TAB_KIND)
  }
  function find(id) {
    return tabs().find(tab => tab.sessionId === id)
  }
  function notify() {
    for (const listener of listeners) listener()
  }

  function install() {
    const off = sidebar.openTabs.subscribe(notify)
    const offClose = sidebar.registerCloseHandler(TAB_KIND, () => {
      save('closed')
      notify()
    })
    return () => { off(); offClose() }
  }

  function report(id, tabId, shown) {
    if (shown) visible.set(id, tabId)
    else if (visible.get(id) === tabId) visible.delete(id)
    notify()
  }

  function autoOpen(id, wide) {
    if (!wide || !id || sidebar.mounted.getSnapshot() !== id || preference === 'closed') return
    const existing = find(id)
    if (existing) {
      sidebar.focus(existing.tabId)
      if (!sidebar.isExpanded()) sidebar.toggleExpanded()
    } else {
      sidebar.openTab(TAB_KIND)
    }
    save('open')
    notify()
  }

  function toggle(id) {
    if (!id || sidebar.mounted.getSnapshot() !== id) return
    const existing = find(id)
    if (existing && visible.has(id)) {
      sidebar.close(visible.get(id))
      save('closed')
      return
    }
    if (existing) {
      sidebar.focus(existing.tabId)
      if (!sidebar.isExpanded()) sidebar.toggleExpanded()
    } else {
      sidebar.openTab(TAB_KIND)
    }
    save('open')
    notify()
  }

  return {
    install, autoOpen, toggle, report,
    shown: id => visible.has(id),
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
