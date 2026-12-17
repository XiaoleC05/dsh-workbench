/**
 * Shared Tooltip and placement for the self-developed DSH plugins.
 *
 * Local implementation modelled on the host primitive Tooltip (MIT, 0.3.0-rc.3):
 * fixed-position bubble, preferred side then opposite then perpendicular, 12px
 * viewport margin, hover/focus triggers and Escape dismissal. It imports no
 * host UI module and renders its bubble in place (no portal), so each plugin
 * bundle stays self-contained.
 */

export const TOOLTIP_CSS = `
.dsh-tooltip{display:inline-flex;align-items:safe center;gap:8px;position:fixed;z-index:1100;width:max-content;box-sizing:border-box;max-width:min(50vw, calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:3px 7px;border-radius:var(--dsw-radius-sm, 6px);background:var(--dsw-alias-tooltip-bg, #1f2328);color:var(--dsw-alias-tooltip-label, #ffffff);font-size:13px;line-height:20px;white-space:pre-line;overflow-wrap:break-word;pointer-events:none;animation:dsh-tooltip-in 150ms var(--ds-ease-in-out, ease);text-align:left}
.dsh-tooltip-label{min-width:0}
@keyframes dsh-tooltip-in{from{opacity:0}}
@media (prefers-reduced-motion: reduce){.dsh-tooltip{animation:none}}
`

/**
 * Place a bubble around an anchor rectangle without covering it when a side fits.
 * @param {{anchor: {left:number,right:number,top:number,bottom:number}, width:number, height:number, viewportWidth:number, viewportHeight:number, side:'right'|'left'|'top'|'bottom', align:'center'|'end', gap?:number}} input
 */
export function placeTooltip(input) {
  const { anchor, viewportWidth, viewportHeight, side, align } = input
  const gap = typeof input.gap === 'number' ? input.gap : 8
  const margin = 12
  const maxWidth = Math.max(0, viewportWidth - margin * 2)
  const maxHeight = Math.max(0, viewportHeight - margin * 2)
  const width = Math.min(Math.max(0, input.width), maxWidth)
  const height = Math.min(Math.max(0, input.height), maxHeight)
  const clampX = x => Math.max(margin, Math.min(x, viewportWidth - margin - width))
  const clampY = y => Math.max(margin, Math.min(y, viewportHeight - margin - height))
  const opposite = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }
  const horizontal = side === 'right' || side === 'left'
  const candidates = [side, opposite[side], ...(horizontal ? ['bottom', 'top'] : ['right', 'left'])]
  const positions = {
    right: { left: anchor.right + 10, top: clampY((anchor.top + anchor.bottom - height) / 2) },
    left: { left: anchor.left - 10 - width, top: clampY((anchor.top + anchor.bottom - height) / 2) },
    bottom: { left: clampX(align === 'end' ? anchor.right - width : (anchor.left + anchor.right - width) / 2), top: anchor.bottom + gap },
    top: { left: clampX(align === 'end' ? anchor.right - width : (anchor.left + anchor.right - width) / 2), top: anchor.top - gap - height },
  }
  for (const candidate of candidates) {
    const position = positions[candidate]
    if (position.left >= margin && position.top >= margin && position.left + width <= viewportWidth - margin && position.top + height <= viewportHeight - margin) {
      return { ...position, side: candidate, width, height, overflow: false }
    }
  }
  const fallback = positions[side]
  return { left: clampX(fallback.left), top: clampY(fallback.top), side, width, height, overflow: true }
}

export function createTooltip(React) {
  const h = React.createElement
  const cloneElement = React.cloneElement
  const Fragment = React.Fragment

  function isClipped(anchor) {
    if (!anchor) return false
    if (anchor.scrollWidth > anchor.clientWidth) return true
    if (typeof anchor.querySelectorAll !== 'function') return false
    for (const el of anchor.querySelectorAll('*')) {
      if (el && el.scrollWidth > el.clientWidth) return true
    }
    return false
  }

  function Tooltip(props) {
    const { label, side = 'right', align = 'center', delayMs = 0, focusDelayMs = 0, gap = 8, disabled = false, onlyWhenClipped = false, maxWidth, children } = props
    const [visible, setVisible] = React.useState(false)
    const anchorRef = React.useRef(null)
    const bubbleRef = React.useRef(null)
    const triggers = React.useRef({ hover: false, focus: false })
    const timer = React.useRef(null)
    const pointerFocus = React.useRef(false)
    const pointerTimer = React.useRef(null)

    const cancel = () => {
      if (timer.current !== null) { clearTimeout(timer.current); timer.current = null }
    }
    const withdraw = () => {
      cancel()
      triggers.current.hover = false
      triggers.current.focus = false
      setVisible(false)
    }

    React.useEffect(() => {
      if (disabled) withdraw()
      return () => {
        cancel()
        if (pointerTimer.current !== null) { clearTimeout(pointerTimer.current); pointerTimer.current = null }
      }
    }, [disabled])

    React.useEffect(() => {
      if (!visible) return undefined
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return undefined
      const onKeyDown = event => {
        if (event && event.key === 'Escape') withdraw()
      }
      document.addEventListener('keydown', onKeyDown)
      return () => { if (typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKeyDown) }
    }, [visible])

    React.useEffect(() => {
      if (!visible) return undefined
      const bubble = bubbleRef.current
      const anchor = anchorRef.current
      if (!bubble || !anchor) return undefined
      const fit = () => {
        if (typeof anchor.getBoundingClientRect !== 'function' || typeof bubble.getBoundingClientRect !== 'function') return
        const rect = anchor.getBoundingClientRect()
        const measured = bubble.getBoundingClientRect()
        const width = measured && measured.width > 0 ? measured.width : (bubble.offsetWidth || 0)
        const height = measured && measured.height > 0 ? measured.height : (bubble.offsetHeight || 0)
        const viewportWidth = typeof window !== 'undefined' && typeof window.innerWidth === 'number' ? window.innerWidth : 0
        const viewportHeight = typeof window !== 'undefined' && typeof window.innerHeight === 'number' ? window.innerHeight : 0
        const placement = placeTooltip({ anchor: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, width, height, viewportWidth, viewportHeight, side, align, gap })
        if (bubble.style) {
          bubble.style.left = placement.left + 'px'
          bubble.style.top = placement.top + 'px'
          bubble.style.visibility = 'visible'
        }
        if (bubble.dataset) bubble.dataset.side = placement.side
        else if (typeof bubble.setAttribute === 'function') bubble.setAttribute('data-side', placement.side)
      }
      fit()
      let observer = null
      if (typeof ResizeObserver === 'function') {
        try { observer = new ResizeObserver(fit); observer.observe(bubble) } catch { observer = null }
      }
      const host = typeof window !== 'undefined' ? window : null
      if (host && typeof host.addEventListener === 'function') host.addEventListener('resize', fit)
      return () => {
        if (observer && typeof observer.disconnect === 'function') observer.disconnect()
        if (host && typeof host.removeEventListener === 'function') host.removeEventListener('resize', fit)
      }
    }, [visible, side, align, gap, maxWidth, label])

    const anchor = Array.isArray(children) ? children[0] : children
    if (!anchor || typeof anchor !== 'object') return anchor
    const anchorProps = anchor.props || {}

    const showNow = () => {
      if (disabled || typeof label !== 'string' || label === '') return
      const el = anchorRef.current
      if (!el) return
      if (onlyWhenClipped && !isClipped(el)) return
      setVisible(true)
    }
    const afterDelay = delay => {
      cancel()
      if (delay > 0) {
        timer.current = setTimeout(() => { timer.current = null; showNow() }, delay)
      } else {
        showNow()
      }
    }
    const chain = (name, run) => event => {
      const own = anchorProps[name]
      if (typeof own === 'function') own(event)
      run(event)
    }
    const mergedRef = el => {
      anchorRef.current = el
      const ref = anchorProps.ref
      if (typeof ref === 'function') ref(el)
      else if (ref && typeof ref === 'object') ref.current = el
    }
    const propsForAnchor = {
      ref: mergedRef,
      onPointerEnter: chain('onPointerEnter', event => {
        if (event && event.pointerType === 'touch') return
        if (event && event.pointerType === 'mouse' && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(any-hover: hover)').matches) return
        triggers.current.hover = true
        afterDelay(delayMs)
      }),
      onPointerLeave: chain('onPointerLeave', () => {
        triggers.current.hover = false
        cancel()
        if (!triggers.current.focus) setVisible(false)
      }),
      onPointerDown: chain('onPointerDown', event => {
        pointerFocus.current = true
        if (pointerTimer.current !== null) clearTimeout(pointerTimer.current)
        pointerTimer.current = setTimeout(() => { pointerFocus.current = false; pointerTimer.current = null }, 0)
        if (event && event.pointerType === 'touch') withdraw()
      }),
      onClick: chain('onClick', () => {
        triggers.current.focus = false
        cancel()
        setVisible(false)
      }),
      onFocus: chain('onFocus', () => {
        if (pointerFocus.current) return
        triggers.current.focus = true
        afterDelay(focusDelayMs)
      }),
      onBlur: chain('onBlur', () => {
        triggers.current.focus = false
        cancel()
        if (!triggers.current.hover) setVisible(false)
      }),
    }
    const bubble = visible && typeof label === 'string' && label !== ''
      ? h('span', {
          ref: bubbleRef,
          role: 'tooltip',
          className: 'dsh-tooltip',
          'data-side': side,
          style: { left: 0, top: 0, visibility: 'hidden', ...(maxWidth === undefined ? {} : { maxWidth: 'min(' + maxWidth + 'px, calc(100vw - 24px))' }) },
        }, h('span', { className: 'dsh-tooltip-label' }, label))
      : null
    return h(Fragment, null, cloneElement(anchor, propsForAnchor), bubble)
  }

  return { Tooltip, CSS: TOOLTIP_CSS, placeTooltip }
}
