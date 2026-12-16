export function createDetailComponents(React, MANIFEST, ASSET_IMAGES, formatDuration) {
  const h = React.createElement
  const ACTIONS = MANIFEST.actions
  const ANIMALS = MANIFEST.animals
  const FRAME_W = MANIFEST.frame.width
  const FRAME_H = MANIFEST.frame.height
  const img = path => ASSET_IMAGES[path] || ''
  const DC_TONE = {
    wait: 'var(--dsw-alias-state-warn-primary)',
    run: 'var(--dsw-alias-state-business-primary)',
    done: 'var(--dsw-alias-state-success-primary)',
    failed: 'var(--dsw-alias-state-error-primary)',
    idle: 'var(--dsw-alias-label-tertiary)',
  }
  let dcIdSeq = 0

  function restoreDetailFocus(trigger, fallback) {
    if (trigger?.isConnected && typeof trigger.focus === 'function') {
      trigger.focus()
      return
    }
    if (fallback?.isConnected && typeof fallback.focus === 'function') fallback.focus()
  }

  function statusOf(activity) {
    if (activity?.waiting) return { key: 'wait', tone: DC_TONE.wait }
    if (activity?.active) return { key: activity.action ?? 'think', tone: DC_TONE.run }
    switch (activity?.ended) {
      case 'done': return { key: 'endedDone', tone: DC_TONE.done }
      case 'failed': return { key: 'endedFailed', tone: DC_TONE.failed }
      case 'cancelled': return { key: 'endedCancelled', tone: DC_TONE.idle }
      case 'blocked': return { key: 'endedBlocked', tone: DC_TONE.wait }
      default: return { key: 'idle', tone: DC_TONE.idle }
    }
  }

  function agentName(agent, t) {
    if (typeof agent?.name === 'string' && agent.name !== '') return agent.name
    if (typeof agent?.label === 'string' && agent.label !== '') return agent.label
    if (agent?.depth === 0) return t('mainAgent')
    return typeof agent?.id === 'string' ? agent.id.slice(0, 8) : '?'
  }

  function useNow(enabled) {
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
      if (!enabled) return undefined
      let timer = null
      const start = () => {
        if (timer === null && document.visibilityState !== 'hidden') {
          timer = setInterval(() => setNow(Date.now()), 1000)
        }
      }
      const stop = () => {
        if (timer !== null) {
          clearInterval(timer)
          timer = null
        }
      }
      const onVis = () => {
        if (document.visibilityState === 'hidden') stop()
        else {
          setNow(Date.now())
          start()
        }
      }
      start()
      document.addEventListener('visibilitychange', onVis)
      return () => {
        stop()
        document.removeEventListener('visibilitychange', onVis)
      }
    }, [enabled])
    return now
  }

  function Portrait({ species, row }) {
    const sheet = ANIMALS?.[species] ? img(ANIMALS[species].sheet) : ''
    if (!sheet) return null
    const scale = 2
    return h('div', {
      'aria-hidden': 'true',
      style: {
        flex: 'none', width: FRAME_W * scale, height: FRAME_H * scale,
        backgroundImage: `url(${sheet})`,
        backgroundSize: `${6 * FRAME_W * scale}px ${9 * FRAME_H * scale}px`,
        backgroundPosition: `0 ${-row * FRAME_H * scale}px`,
        backgroundRepeat: 'no-repeat', imageRendering: 'pixelated', borderRadius: 6,
        backgroundColor: 'var(--dsw-alias-bg-layer-1)',
      },
    })
  }

  const dcButton = primary => ({
    font: 'inherit', fontSize: 12, padding: '4px 10px', minHeight: 44, borderRadius: 6, cursor: 'pointer',
    border: '1px solid var(--dsw-alias-border-l2)',
    background: primary ? 'var(--dsw-alias-button-primary-fill)' : 'transparent',
    color: primary ? 'var(--dsw-alias-label-primary-inverted)' : 'var(--dsw-alias-label-primary)',
  })

  function DetailCard(props) {
    const { agent, activity, seat, t, onClose, onGoto, todos, visible,
      returnFocusRef, fallbackFocusRef } = props
    const ref = React.useRef(null)
    const closeRef = React.useRef(onClose)
    closeRef.current = onClose
    const focusedAgentRef = React.useRef(null)
    const idRef = React.useRef(null)
    if (idRef.current === null) idRef.current = `wp-detail-${++dcIdSeq}`
    const titleId = idRef.current
    React.useEffect(() => {
      if (visible && focusedAgentRef.current !== agent?.id) {
        ref.current?.focus()
        focusedAgentRef.current = agent?.id
      }
    }, [agent?.id, visible])
    React.useEffect(() => {
      if (visible !== true || typeof document === 'undefined') return undefined
      const onDocumentKeyDown = event => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        event.preventDefault()
        closeRef.current?.()
      }
      document.addEventListener('keydown', onDocumentKeyDown)
      return () => document.removeEventListener('keydown', onDocumentKeyDown)
    }, [visible])
    React.useEffect(() => () => {
      restoreDetailFocus(returnFocusRef?.current, fallbackFocusRef?.current)
    }, [])

    const running = activity?.active === true
    const now = useNow(running && visible === true && Number.isFinite(activity?.since))
    const status = statusOf(activity)
    const name = agentName(agent, t)
    const actionRow = seat && typeof ACTIONS === 'object' && ACTIONS?.[running ? activity.action : 'think']
    const rows = [h('div', { key: 'status', style: { display: 'flex', alignItems: 'center', gap: 6 } },
      h('span', {
        'aria-hidden': 'true',
        style: { width: 8, height: 8, borderRadius: 4, background: status.tone, flex: 'none' },
      }),
      h('span', null, t(status.key)))]

    const durationRow = running && Number.isFinite(activity.since)
      ? h('div', { key: 'dur', 'aria-live': 'off' }, t('detailDuration', {
        duration: formatDuration(Math.max(0, now - activity.since)),
      })) : null
    if (running && todos && Number.isInteger(todos.done) && Number.isInteger(todos.total)) {
      rows.push(h('div', { key: 'todos' }, t('detailTodos', todos)))
    }
    if (running && activity.parallel > 1) {
      rows.push(h('div', { key: 'par' }, t('detailCalls', { count: activity.parallel })))
    }
    if (agent?.depth > 1) rows.push(h('div', { key: 'depth' }, t('detailDepth', { depth: agent.depth })))

    const onKeyDown = event => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      onClose()
    }

    return h('div', {
      ref, className: 'wp-detail-card', role: 'dialog', 'aria-modal': 'false',
      'aria-labelledby': titleId, tabIndex: -1, onKeyDown,
      style: {
        display: 'flex', flexDirection: 'column', gap: 8, padding: 10, marginTop: 8,
        borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)', fontSize: 12,
      },
    },
    h('div', { style: { display: 'flex', gap: 10, alignItems: 'center' } },
      seat ? h(Portrait, { species: seat.species, row: actionRow ? actionRow.row : 0 }) : null,
      h('div', { style: { minWidth: 0, flex: 1 } },
        h('div', {
          id: titleId,
          style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
        }, name),
        seat ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)' } }, t(`animal_${seat.species}`)) : null)),
    h('div', {
      'aria-live': 'polite',
      style: { display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--dsw-alias-label-secondary)' },
    }, rows),
    durationRow,
    h('div', { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
      agent?.depth > 0 && typeof onGoto === 'function'
        ? h('button', { type: 'button', onClick: onGoto, style: dcButton(true) }, t('gotoChild'))
        : null,
      h('button', { type: 'button', onClick: onClose, style: dcButton(false) }, t('detailClose'))))
  }

  function OverflowList(props) {
    const { items, t, onSelect } = props
    if (!Array.isArray(items) || items.length === 0) return null
    return h('section', {
      'aria-label': t('overflow', { count: items.length }),
      style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
    },
    h('div', { 'aria-hidden': 'true', style: { marginBottom: 4 } }, t('overflow', { count: items.length })),
    h('ul', { style: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
      items.map(item => {
        const status = statusOf(item.activity)
        return h('li', { key: item.id },
          h('button', {
            className: 'wp-overflow-button',
            type: 'button', onClick: event => onSelect(item.id, event.currentTarget),
            style: {
              display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left',
              font: 'inherit', padding: '3px 6px', minHeight: 44, borderRadius: 6, cursor: 'pointer',
              border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-primary)',
            },
          },
          h('span', {
            'aria-hidden': 'true',
            style: { width: 6, height: 6, borderRadius: 3, background: status.tone, flex: 'none' },
          }),
          h('span', {
            style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
          }, item.name),
          h('span', { style: { color: 'var(--dsw-alias-label-tertiary)' } }, t(status.key))))
      })))
  }

  return { statusOf, agentName, restoreDetailFocus, DetailCard, OverflowList }
}
