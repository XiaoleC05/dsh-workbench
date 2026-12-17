import { departure, entrancePlan, nextTransition, spriteAction } from './motion.js'
import { currentWorkspace, recentWorkspaceSessions } from './session-panel.js'
import { childAddress } from './agent-tree.js'
import { mergeCompletionNotices, pruneCompletionNotices, shouldOfferSessionJump, shouldShowCompletionNotice } from './office-store.js'
import { createTooltip } from '../../../../shared/ui/tooltip/tooltip.js'

export function createOfficeClient(React, MANIFEST, ASSET_IMAGES, zh, en) {
  const h = React.createElement
  const officeTooltip = createTooltip(React)
  const OfficeTooltip = officeTooltip.Tooltip
  const NS = 'workPets'
  const PLUGIN_ID = 'dsh-work-pets'
  const TAB_KIND = 'work-pets-office'
  const SCENE_W = MANIFEST.scene.width
  const SCENE_H = MANIFEST.scene.height
  const SEATS = MANIFEST.scene.seats
  const ACTIONS = MANIFEST.actions
  const ANIMALS = MANIFEST.animals
  const FRAME_W = MANIFEST.frame.width
  const FRAME_H = MANIFEST.frame.height
  const TRANSITION_FALLBACK_MS = 2600
  const REDUCED_TRANSITION_MS = 850
  const { agentName, DetailCard, OverflowList } = createDetailComponents(
    React, MANIFEST, ASSET_IMAGES, formatDuration,
  )
  const srOnly = {
    position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
    overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
  }
  let officeController

  function img(path) { return ASSET_IMAGES[path] || '' }

  function useSnapshot(store) {
    const subscribe = React.useCallback(listener => store.subscribe(listener), [store])
    const getSnapshot = React.useCallback(() => store.getSnapshot(), [store])
    return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  }

  function OfficeStyles() {
    const keyframes = [1, 2, 3].map(scale => Object.values(ACTIONS).map(info => {
      const frame = framePlan(info, FRAME_W, scale)
      return `@keyframes ${frame.name}{to{background-position-x:${frame.offset}px}}`
    }).join('')).join('')
    return h('style', null, keyframes +
      '@keyframes wp-enter{from{opacity:0;transform:translate(var(--wp-enter-x),var(--wp-enter-y))}to{opacity:1;transform:translate(0,0)}}' +
      '@keyframes wp-leave{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(var(--wp-leave-x),var(--wp-leave-y))}}' +
      '@keyframes wp-cheer{40%{transform:translateY(-5px)}70%{transform:translateY(1px)}to{transform:translateY(0)}}' +
      '@keyframes wp-fail{40%{transform:translateY(2px) rotate(2deg)}to{transform:translateY(0)}}' +
       '.wp-seat-button{border-radius:6px}' +
       '.wp-seat-button:focus-visible,.wp-door:focus-visible,.wp-overflow-button:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}' +
       '.wp-seat-button:hover,.wp-seat-button[data-selected=true]{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px;background:var(--dsw-alias-bg-hover)!important}' +
       '.wp-detail-card:focus,.wp-office-scene:focus{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}' +
       '.wp-door:hover,.wp-overflow-button:hover{background:var(--dsw-alias-bg-hover)!important}' +
       '.wp-session-button:hover,.wp-session-button:focus-visible{background:var(--dsw-alias-bg-hover)!important}' +
       '.wp-door[aria-pressed=true]{background:var(--dsw-alias-bg-hover)!important;color:var(--dsw-alias-state-business-primary)!important}' +
       '@media(pointer:coarse){.wp-door{min-width:44px!important;min-height:44px!important}}' +
      '@media(prefers-reduced-motion:reduce){.wp-frame{animation:none!important}.wp-door{transition:none!important}}' +
      officeTooltip.CSS)
  }

  function useMotion() {
    const [reduced, setReduced] = React.useState(() =>
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false)
    const [pageVisible, setPageVisible] = React.useState(() =>
      typeof document === 'undefined' || document.visibilityState !== 'hidden')
    React.useEffect(() => {
      const query = typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
      const onMotion = event => setReduced(event.matches)
      const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden')
      query?.addEventListener('change', onMotion)
      document.addEventListener('visibilitychange', onVisibility)
      return () => {
        query?.removeEventListener('change', onMotion)
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }, [])
    return { reduced, pageVisible }
  }

  function DoorButton(props) {
    const { sessionId, t } = props
    const controller = officeController
    const subscribe = React.useCallback(listener => controller.subscribe(listener), [controller])
    const getSnapshot = React.useCallback(() => controller.shown(sessionId), [controller, sessionId])
    const isVisible = React.useSyncExternalStore(subscribe, getSnapshot, () => false)

    React.useEffect(() => {
      if (!window.matchMedia) {
        controller.autoOpen(sessionId, window.innerWidth >= 768)
        return undefined
      }
      const width = window.matchMedia('(min-width: 768px)')
      const attempt = () => controller.autoOpen(sessionId, width.matches)
      attempt()
      width.addEventListener('change', attempt)
      return () => width.removeEventListener('change', attempt)
    }, [controller, sessionId])

    const label = isVisible ? t('doorClose') : t('doorOpen')
    const panel = isVisible ? 'M5 3 11 4v9l-6 1z' : 'M5 3h6v10H5z'
    return h(React.Fragment, null,
      h(OfficeStyles),
      h(OfficeTooltip, { label, side: 'bottom', align: 'center', delayMs: 250, maxWidth: 220 },
        h('button', {
          className: 'wp-door', type: 'button',
          onClick: () => controller.toggle(sessionId),
          'aria-label': t('tabTitle'), 'aria-pressed': isVisible,
          style: {
            background: 'transparent', border: 0, cursor: 'pointer', width: 32, height: 32,
            borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--dsw-alias-label-primary)',
          },
        }, h('svg', {
          viewBox: '0 0 16 16', width: 16, height: 16, fill: 'none', 'aria-hidden': 'true',
        }, h('path', {
          d: 'M4 14V2h8v12M2 14h12', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }), h('path', {
          d: panel, fill: isVisible ? 'var(--dsw-alias-state-business-primary)' : 'none',
          stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }), h('circle', {
          cx: isVisible ? 9 : 10, cy: 8, r: 0.5, fill: 'currentColor',
        })))))
  }

  function SpriteAnimation(props) {
    const { action, species, spriteX, spriteY, scale, motion, transition, transitionDelay,
      onTransitionEnd, visible } = props
    const sheet = ANIMALS[species] ? img(ANIMALS[species].sheet) : ''
    const info = ACTIONS[action]
    if (!sheet || !info) return null
    const animation = []
    const travel = transition === 'enter' || transition === 'leave'
      ? entrancePlan(spriteX, spriteY, scale, FRAME_W, FRAME_H) : null
    if (!motion.reduced) {
      const frame = framePlan(info, FRAME_W, scale)
      animation.push(frame.animation)
      if (transition === 'enter' || transition === 'leave') {
        animation.push('wp-' + transition + ' ' + travel.duration + 'ms steps(' +
          travel.steps + ',end) ' + transitionDelay + 'ms both')
      } else if (transition) {
        animation.push('wp-' + transition + ' ' + (frame.duration * 1000) + 'ms ease-out both')
      }
    }
    const style = {
      position: 'absolute', left: spriteX * scale, top: spriteY * scale,
      width: FRAME_W * scale, height: FRAME_H * scale,
      backgroundImage: 'url(' + sheet + ')',
      backgroundSize: (6 * FRAME_W * scale) + 'px ' + (9 * FRAME_H * scale) + 'px',
      backgroundPosition: '0 ' + (-info.row * FRAME_H * scale) + 'px',
      backgroundRepeat: 'no-repeat', imageRendering: 'pixelated',
      pointerEvents: 'none', animation: animation.join(', ') || 'none',
      animationPlayState: motion.pageVisible && visible ? 'running' : 'paused',
      '--wp-enter-x': (travel?.offsetX ?? 0) + 'px',
      '--wp-enter-y': (travel?.offsetY ?? 0) + 'px',
      '--wp-leave-x': (travel?.offsetX ?? 0) + 'px',
      '--wp-leave-y': (travel?.offsetY ?? 0) + 'px',
      willChange: transition ? 'transform, opacity' : undefined,
    }
    return h('div', {
      className: 'wp-frame', style, 'aria-hidden': 'true',
      onAnimationEnd: transition ? event => {
        if (event.animationName === 'wp-' + transition) onTransitionEnd()
      } : undefined,
    })
  }

  function Seat(props) {
    const { seat, item, scale, t, select, selected, onTransitionEnd, visible, motion, arrivalDelay } = props
    const children = [h('img', {
      key: 'desk', src: img(item ? seat.desk.on : seat.desk.off), alt: '',
      style: {
        position: 'absolute', left: seat.desk.x * scale, top: seat.desk.y * scale,
        width: seat.desk.width * scale, height: seat.desk.height * scale,
        imageRendering: 'pixelated', pointerEvents: 'none',
      },
    })]
    if (item) {
      const transition = item.transition
      const action = spriteAction(item.activity.action, transition)
      const actionKey = item.activity.action === 'leave' ? 'leaving' : item.activity.action
      children.push(h(SpriteAnimation, {
        key: 'sprite', action, species: seat.species, spriteX: seat.sprite.x,
        spriteY: seat.sprite.y, scale, motion, visible, transition,
        transitionDelay: transition === 'enter' ? arrivalDelay : 0,
        onTransitionEnd: () => onTransitionEnd(item.agent.id, transition),
      }))
      const label = agentName(item.agent, t) + ' — ' + t(actionKey)
      children.push(h(OfficeTooltip, {
        key: 'button', label, side: 'top', align: 'center', delayMs: 250, maxWidth: 260,
      }, h('button', {
        className: 'wp-seat-button', type: 'button',
        onClick: event => select(item.agent.id, event.currentTarget),
        'aria-label': label, 'data-selected': selected ? 'true' : undefined,
        style: {
          position: 'absolute', left: seat.x * scale, top: seat.y * scale,
          width: seat.width * scale, height: seat.height * scale,
          background: 'transparent', border: 0, cursor: 'pointer', padding: 0,
        },
      }, h('span', { style: srOnly }, label),
      item.activity.waiting ? h('span', {
        'aria-hidden': 'true',
        style: {
          position: 'absolute', right: 4 * scale, top: 2 * scale, fontWeight: 700,
          fontSize: 14 * scale, lineHeight: 1, color: 'var(--dsw-alias-state-warn-primary)',
        },
      }, '!') : null)))
    }
    return h(React.Fragment, null, children)
  }

  function OfficeSessionControls(props) {
    const { currentSessionId, sessions, sessionStatus, workspaces, uiWorkspace, t } = props
    const workspaceSnapshot = useSnapshot(workspaces.list)
    const sessionSnapshot = useSnapshot(sessions.list)
    const statusSnapshot = useSnapshot(sessionStatus)
    const [workspaceChoice, setWorkspaceChoice] = React.useState(null)
    const [starting, setStarting] = React.useState(false)
    const [error, setError] = React.useState(false)
    const workspacesList = workspaceSnapshot.items
    const currentProject = currentWorkspace(workspaceSnapshot, currentSessionId)
    const defaultProject = currentProject ?? (workspacesList.length === 1 ? workspacesList[0] : null)
    const selectedProject = workspacesList.find(item => item.workspaceId === workspaceChoice)
      ?? defaultProject
    const recent = selectedProject
      ? recentWorkspaceSessions(
        selectedProject, sessionSnapshot, statusSnapshot, workspaceSnapshot.archivedSessionIds,
      )
      : []
    const buttonStyle = {
      display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
      font: 'inherit', fontSize: 12, padding: '7px 9px', minHeight: 44, borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
    }
    const openWorkspace = () => {
      if (!selectedProject || starting) return
      setError(false)
      setStarting(true)
      Promise.resolve()
        .then(() => uiWorkspace.openWorkspace(selectedProject.workspaceId))
        .catch(() => setError(true))
        .finally(() => setStarting(false))
    }
    const projectControl = workspacesList.length
      ? h('label', {
        style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 12 },
      },
      h('span', null, t('projectLabel')),
      workspacesList.length > 1
        ? h('select', {
          value: selectedProject?.workspaceId ?? '',
          onChange: event => {
            setWorkspaceChoice(event.currentTarget.value)
            setError(false)
          },
          'aria-label': t('projectLabel'),
          style: {
            flex: 1, minWidth: 0, minHeight: 40, padding: '6px 8px', borderRadius: 6,
            border: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
            font: 'inherit',
          },
        },
        h('option', { value: '', disabled: true }, t('chooseProject')),
        ...workspacesList.map(workspace => h('option', {
          key: workspace.workspaceId, value: workspace.workspaceId,
        }, workspace.title)))
        : h('span', {
          style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
        }, selectedProject?.title ?? ''))
      : h('div', {
        role: 'status', style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      }, workspaceSnapshot.phase === 'ready' ? t('noWorkspaces') : t('loadingWorkspaces'))
    const recentRows = recent.map(item => h('li', { key: item.id },
      h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => uiWorkspace.openSession(item.id),
        'aria-label': t('resumeSession', { name: item.displayTitle, status: t(item.statusKey) }),
        'aria-current': item.id === currentSessionId ? 'page' : undefined,
        style: buttonStyle,
      },
      h('span', {
        'aria-hidden': 'true',
        style: {
          width: 8, height: 8, borderRadius: 4, flex: 'none',
          background: item.statusKey === 'sessionWaiting'
            ? 'var(--dsw-alias-state-warn-primary)'
            : item.statusKey === 'sessionFailed'
              ? 'var(--dsw-alias-state-error-primary)'
              : item.statusKey === 'sessionRunning'
                ? 'var(--dsw-alias-state-business-primary)'
                : 'var(--dsw-alias-label-tertiary)',
        },
      }),
      h('span', {
        style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      }, item.displayTitle),
      h('span', {
        style: { color: 'var(--dsw-alias-label-secondary)', flex: 'none' },
      }, t(item.statusKey)))))

    return h('section', {
      'aria-label': t('officeSessions'),
      style: {
        display: 'flex', flexDirection: 'column', gap: 8, margin: '12px auto 0',
        maxWidth: 620, padding: 12, borderRadius: 8,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
      },
    },
    h('div', { style: { fontWeight: 600 } }, t('projectSessions')),
    projectControl,
    h('button', {
      type: 'button', className: 'wp-start-button', onClick: openWorkspace,
      disabled: !selectedProject || starting,
      style: {
        ...buttonStyle, justifyContent: 'center',
        background: 'var(--dsw-alias-button-primary-fill)',
        color: 'var(--dsw-alias-label-primary-inverted)',
        opacity: !selectedProject || starting ? 0.6 : 1,
      },
    }, starting ? t('openingSession') : t('newSession')),
    h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } },
      t('newSessionHint')),
    error ? h('div', {
      role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12 },
    }, t('sessionStartFailed')) : null,
    h('div', { style: { marginTop: 4, fontWeight: 600, fontSize: 12 } }, t('recentSessions')),
    recentRows.length
      ? h('ul', {
        style: { display: 'flex', flexDirection: 'column', gap: 4, listStyle: 'none', margin: 0, padding: 0 },
      }, ...recentRows)
      : h('div', {
        style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      }, selectedProject ? t('noProjectSessions') : workspacesList.length ? t('chooseProject') : ''))
  }

  function OfficeScene(props) {
    const { sessionId, sessions, sessionStatus, workspaces, uiWorkspace, t, tab } = props
    const [scale, setScale] = React.useState(1)
    const [selectedId, setSelectedId] = React.useState(null)
    const [transitions, setTransitions] = React.useState(() => new Map())
    const [completionNotices, setCompletionNotices] = React.useState([])
    const returnFocusRef = React.useRef(null)
    const departed = React.useRef(new Map())
    const noticeSequence = React.useRef(0)
    const motion = useMotion()
    const officeStore = React.useMemo(
      () => createOfficeStore(sessionId, sessions, sessionStatus), [sessionId, sessions, sessionStatus])
    const office = React.useSyncExternalStore(officeStore.subscribe, officeStore.getSnapshot, officeStore.getSnapshot)
    const rootId = office.rootId
    const seatRef = React.useRef({ rootId: null, seats: {} })
    const agentIds = Array.from(office.busy.keys()).filter(id => id !== rootId)
    const planned = planSeats(seatRef.current.rootId === rootId ? seatRef.current.seats : {}, agentIds)
    const seatMap = { main: office.busy.has(rootId) ? rootId : null, ...planned.seats }
    seatRef.current = { rootId, seats: planned.seats }
    const previous = React.useRef(null)
    const selectAgent = React.useCallback((id, trigger) => {
      returnFocusRef.current = trigger
      setSelectedId(id)
    }, [])

    React.useEffect(() => {
      officeController.report(sessionId, tab.id, tab.visible)
      return () => officeController.report(sessionId, tab.id, false)
    }, [sessionId, tab.id, tab.visible])

    const sceneRef = React.useRef(null)
    React.useLayoutEffect(() => {
      const element = sceneRef.current
      if (!element) return undefined
      const measure = width => {
        setScale(Math.min(3, Math.max(1, Math.floor(width / SCENE_W))))
      }
      measure(element.getBoundingClientRect().width || SCENE_W)
      if (typeof ResizeObserver === 'undefined') return undefined
      const observer = new ResizeObserver(entries => {
        const width = entries[0]?.contentRect.width ?? SCENE_W
        measure(width)
      })
      observer.observe(element)
      return () => observer.disconnect()
    }, [])

    React.useEffect(() => {
      const before = previous.current
      previous.current = office
      if (!before) return
      if (before.rootId !== office.rootId) {
        departed.current.clear()
        setTransitions(new Map())
        setCompletionNotices([])
        setSelectedId(null)
        return
      }
      for (const [id] of office.busy) {
        if (!before.busy.has(id)) departed.current.delete(id)
      }
      for (const [id, item] of before.busy) {
        if (!office.busy.has(id)) departed.current.set(id, item.agent)
      }
      setTransitions(current => {
        const next = new Map(current)
        for (const [id, item] of office.busy) {
          if (!before.busy.has(id)) next.set(id, {
            agent: item.agent, activity: item.activity, action: 'enter',
            seat: Object.keys(seatMap).find(seat => seatMap[seat] === id),
            startedAt: Date.now(),
          })
        }
        for (const [id, item] of before.busy) {
          if (office.busy.has(id)) continue
          const outcome = office.outcomes.get(id)
          const action = departure(item, outcome)
          if (action) next.set(id, {
            agent: item.agent,
            activity: { ...item.activity, active: false, action, ended: outcome?.ended },
            action,
            seat: Object.keys(before.seats).find(seat => before.seats[seat] === id),
            startedAt: Date.now(),
          })
        }
        for (const [id] of office.busy) {
          if (next.get(id)?.action !== 'enter') next.delete(id)
        }
        return next
      })

      const newNotices = []
      for (const [id, outcome] of office.outcomes) {
        const previousOutcome = before.outcomes.get(id)
        if (previousOutcome
          && previousOutcome.ended === outcome.ended
          && previousOutcome.since === outcome.since) continue
        const agent = departed.current.get(id)
        if (!agent) continue
        if (!shouldShowCompletionNotice(agent, outcome.ended)) {
          departed.current.delete(id)
          continue
        }
        newNotices.push({
          key: id + '/' + (++noticeSequence.current),
          rootId: office.rootId,
          agent,
          ended: outcome.ended,
          since: outcome.since,
        })
        departed.current.delete(id)
      }
      setCompletionNotices(current => {
        const pruned = pruneCompletionNotices(current, office)
        const next = newNotices.length ? mergeCompletionNotices(pruned, newNotices) : pruned
        return next === current ? current : next
      })
    }, [office])

    const finish = React.useCallback((id, action) => {
      const followup = nextTransition(action)
      if (followup) {
        setTransitions(current => {
          const transition = current.get(id)
          if (!transition || transition.action !== action) return current
          const next = new Map(current)
          next.set(id, { ...transition, action: followup, startedAt: Date.now() })
          return next
        })
        return
      }
      setTransitions(current => {
        if (!current.has(id)) return current
        const next = new Map(current)
        next.delete(id)
        return next
      })
      if (action === 'leave') {
        setSelectedId(current => current === id ? null : current)
      }
    }, [])

    React.useEffect(() => {
      if (!motion.pageVisible || !tab.visible || transitions.size === 0) return undefined
      const delay = motion.reduced ? REDUCED_TRANSITION_MS : TRANSITION_FALLBACK_MS
      const timer = setTimeout(() => {
        setTransitions(current => {
          if (motion.reduced) return new Map()
          const next = new Map()
          for (const [id, transition] of current) {
            const followup = nextTransition(transition.action)
            if (followup) next.set(id, { ...transition, action: followup, startedAt: Date.now() })
          }
          return next
        })
      }, delay)
      return () => clearTimeout(timer)
    }, [motion.reduced, motion.pageVisible, tab.visible, transitions])

    const items = new Map(Array.from(office.busy, ([id, item]) => [
      id, { ...item, transition: transitions.get(id)?.action === 'enter' ? 'enter' : undefined },
    ]))
    for (const [id, transition] of transitions) {
      if (!items.has(id)) items.set(id, {
        agent: transition.agent, activity: transition.activity,
        transition: transition.action, todos: null,
      })
    }
    const occupied = new Map(Object.entries(seatMap).filter(([, id]) => id).map(([seat, id]) => [id, seat]))
    for (const [id, transition] of transitions) {
      if (items.has(id) && !occupied.has(id) && transition.seat && !seatMap[transition.seat]) {
        seatMap[transition.seat] = id
        occupied.set(id, transition.seat)
      }
    }
    React.useEffect(() => {
      if (selectedId !== null && !office.busy.has(selectedId) && !transitions.has(selectedId)) {
        setSelectedId(null)
      }
    }, [selectedId, office.busy, transitions])

    const seatElements = SEATS.map((seat, seatIndex) => {
      const id = seatMap[seat.id]
      const item = id ? items.get(id) : null
      return h(Seat, {
        key: seat.id, seat, item, scale, t,
        select: selectAgent, selected: selectedId === item?.agent.id, onTransitionEnd: finish,
        visible: tab.visible, motion, arrivalDelay: seatIndex * 60,
      })
    })
    const overflow = planned.overflow.map(id => {
      const item = office.busy.get(id)
      return item ? { id, name: agentName(item.agent, t), activity: item.activity } : null
    }).filter(Boolean)
    const waiting = Array.from(office.busy.values()).filter(item => item.activity.waiting)
    const visibleWaiting = waiting.slice(0, 3)
    const visibleCompletionNotices = completionNotices.filter(notice => notice.rootId === rootId)
    const notificationButtonStyle = {
      font: 'inherit', fontSize: 12, padding: '5px 8px', minHeight: 36, borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l2)',
      background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
    }
    const openAgentSession = agent => {
      uiWorkspace.openSession(childAddress(agent) ?? agent.id)
    }
    const waitingNotice = waiting.length
      ? h('section', {
        key: 'waiting', 'aria-label': t('waitingAgents'),
        style: {
          display: 'flex', flexDirection: 'column', gap: 6, margin: '0 auto 8px',
          maxWidth: 620, padding: 10, borderRadius: 8,
          border: '1px solid var(--dsw-alias-state-warn-primary)',
          background: 'var(--dsw-alias-bg-layer-2)',
        },
      },
      h('div', { style: { fontWeight: 600, color: 'var(--dsw-alias-state-warn-primary)' } },
        t('waitingAgents')),
      ...visibleWaiting.map(item => h('div', {
        key: item.agent.id, style: { display: 'flex', alignItems: 'center', gap: 8 },
      },
      h('span', {
        style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
      }, t('attentionAgent', { name: agentName(item.agent, t) })),
      shouldOfferSessionJump(item.agent) ? h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => openAgentSession(item.agent), style: notificationButtonStyle,
      }, t('openSession')) : null)),
      waiting.length > visibleWaiting.length
        ? h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } },
          t('moreWaiting', { count: waiting.length - visibleWaiting.length }))
        : null)
      : null
    const completionNoticeElements = visibleCompletionNotices.map(notice => {
      const statusKey = notice.ended === 'done' ? 'endedDone'
        : notice.ended === 'failed' ? 'endedFailed'
          : notice.ended === 'blocked' ? 'endedBlocked' : 'endedCancelled'
      return h('div', {
        key: notice.key, role: 'status', 'aria-live': 'polite',
        style: {
          display: 'flex', alignItems: 'center', gap: 8, margin: '0 auto 6px',
          maxWidth: 620, padding: '8px 10px', borderRadius: 8,
          border: '1px solid var(--dsw-alias-border-l2)',
          background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-primary)',
        },
      },
      h('span', { style: { flex: 1, minWidth: 0 } },
        t('completionNotice', {
          name: agentName(notice.agent, t), status: t(statusKey),
        })),
      shouldOfferSessionJump(notice.agent) ? h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => openAgentSession(notice.agent), style: notificationButtonStyle,
      }, t('openSession')) : null,
      h('button', {
        type: 'button', className: 'wp-session-button',
        onClick: () => setCompletionNotices(current =>
          current.filter(item => item.key !== notice.key)),
        style: notificationButtonStyle,
      }, t('dismiss')))
    })
    const detailItem = selectedId === null ? null : items.get(selectedId) || office.busy.get(selectedId)
    const detailSeat = detailItem && occupied.has(selectedId)
      ? SEATS.find(seat => seat.id === occupied.get(selectedId)) : null
    const gotoAddress = detailItem ? childAddress(detailItem.agent) : undefined
    const detail = detailItem ? h(DetailCard, {
      key: detailItem.agent.id,
      agent: detailItem.agent, activity: detailItem.activity, seat: detailSeat, t,
      todos: detailItem.todos, visible: tab.visible,
      returnFocusRef, fallbackFocusRef: sceneRef,
      onClose: () => setSelectedId(null),
      onGoto: gotoAddress ? () => uiWorkspace.openSession(gotoAddress) : undefined,
    }) : null
    const statusText = office.error ? t('projectionError') : office.loading ? t('preparing') :
      office.busy.size === 0 && transitions.size === 0 ? t('empty') : null
    const back = img(MANIFEST.scene.back)

    return h('div', {
      ref: sceneRef, className: 'wp-office-scene', role: 'group', 'aria-label': t('tabTitle'), tabIndex: -1,
      style: { width: '100%', height: '100%', overflow: 'auto', padding: '8px 12px', boxSizing: 'border-box' },
    },
    h(OfficeStyles),
    waitingNotice,
    ...completionNoticeElements,
    statusText ? h('div', {
      role: office.error ? 'alert' : 'status', 'aria-live': 'polite',
      style: { margin: '0 auto 8px', maxWidth: 620, color: 'var(--dsw-alias-label-secondary)', fontSize: 13 },
    }, statusText) : null,
    h('div', {
      style: {
        position: 'relative', width: SCENE_W * scale, height: SCENE_H * scale,
        imageRendering: 'pixelated', overflow: 'hidden', margin: '0 auto',
      },
    },
    back ? h('img', {
      src: back, alt: '', 'aria-hidden': 'true',
      style: { width: SCENE_W * scale, height: SCENE_H * scale, imageRendering: 'pixelated', display: 'block' },
    }) : null,
    seatElements),
    h(OverflowList, { items: overflow, t, onSelect: selectAgent }),
    detail,
    h(OfficeSessionControls, {
      currentSessionId: rootId, sessions, sessionStatus, workspaces, uiWorkspace, t,
    }))
  }

  function OfficeTab(props) {
    const { tab } = props.useTabInfo()
    return h(OfficeScene, { ...props, tab })
  }

  function DoorButtonSlot(props) {
    return h(DoorButton, props)
  }

  return {
    inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs',
      'sessions', 'workspaces', 'uiSession', 'uiSession.sessionStatus', 'uiWorkspace'],
    apply(ctx) {
      officeController = createController(ctx.sidebarRight)
      ctx.effect(() => officeController.install(), 'work-pets:sidebar')
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'work-pets:locale')
      const t = ctx.locale.bind(NS)
      const tabs = ctx.sidebarRightTabs
      ctx.effect(() => tabs.register({
        id: PLUGIN_ID, kind: TAB_KIND, priority: 'extension',
        multiple: false, keepMounted: true,
        title: () => t('tabTitle'),
        guide: [{
          id: 'work-pets', order: 50,
          title: () => t('tabGuideTitle'),
          description: () => t('tabGuideDesc'),
        }],
      }), 'work-pets:tab-type')
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab', key: PLUGIN_ID, locale: NS,
        inject: sessionId => ({
          sessionId: String(sessionId), sessions: ctx.sessions, workspaces: ctx.workspaces,
          sessionStatus: ctx.uiSession.sessionStatus, uiWorkspace: ctx.uiWorkspace,
        }),
      }, OfficeTab)), 'work-pets:tab-body')
      ctx.effect(() => ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
        name: 'conversation.session.header.utilities', id: PLUGIN_ID,
        order: 90, locale: NS,
        inject: sessionId => ({ sessionId: String(sessionId) }),
      }, DoorButtonSlot)), 'work-pets:door')
    },
  }
}
