import { manaText } from './Mana'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { installFoilTilt } from './foil'

// A short gap between two cards should not close the preview, and crossing a
// whole row should not paint a succession of cards the player didn't stop on.
export function previewIntent<T>(display: (slot: T | null) => void) {
  let shown: T | null = null
  let pending: T | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  function commit(next: T | null) {
    clearTimeout(timer)
    pending = null
    if (next === shown) return
    shown = next
    display(next)
  }
  function dismiss() {
    commit(null)
  }
  return {
    enter(slot: T, keyboard = false) {
      clearTimeout(timer)
      pending = null
      if (slot === shown) return
      if (keyboard) return commit(slot)
      pending = slot
      timer = setTimeout(() => commit(slot), shown ? 44 : 155)
    },
    leave(slot: T) {
      if (pending !== slot && shown !== slot) return
      clearTimeout(timer)
      pending = null
      if (shown) timer = setTimeout(dismiss, 85)
    },
    remove(slot: T) {
      if (shown === slot || pending === slot) dismiss()
    },
    dismiss,
  }
}

type Bounds = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>
// Fit the print and its marginal notes into the larger free side. On
// compact displays stack them; measure after the actual words have wrapped.
export function readingWidth(r: Bounds, width: number) {
  if (width <= 460) return width - 24
  const room = Math.max(r.left, width - r.right) - 26
  return Math.floor(
    Math.min(width - 24, room >= 475 ? Math.min(room, 680) : Math.min(360, Math.max(302, room))),
  )
}
export function previewPosition(
  r: Bounds,
  width: number,
  height: number,
  w = Math.min(304, width - 24),
  h = Math.min(344, height - 24),
) {
  const right = width - r.right >= r.left
  const adjacent = Math.max(r.left, width - r.right) >= w + 24
  const x = right ? r.right + 13 : r.left - w - 13
  const y = adjacent
    ? (r.top + r.bottom - h) / 2
    : r.top > height - r.bottom
      ? r.top - h - 10
      : r.bottom + 10
  const clamp = (n: number, max: number) => Math.max(12, Math.min(max - 12, Math.round(n)))
  return { left: clamp(x, width - w), top: clamp(y, height - h) }
}

type Content = () => ReactNode
const slots = new WeakMap<HTMLButtonElement, Content>()
const tooltipId = 'wild-card-preview'
let forget: ((slot: HTMLButtonElement) => void) | undefined

// A ref only registers a content factory. Moving the mouse never updates the
// card's React state, creates per-card timers or re-renders its illustration.
export function previewFor(content: Content) {
  return (face: HTMLSpanElement | null) => {
    const slot = face?.closest('button')
    if (!slot) return
    slots.set(slot, content)
    return () => {
      slots.delete(slot)
      forget?.(slot)
    }
  }
}
type Preview = {
  host: HTMLElement
  anchor: Bounds
  content: Content
  hint?: string
}

function FloatingCard({ peek }: { peek: Preview }) {
  const ref = useRef<HTMLDivElement>(null)
  const width = readingWidth(peek.anchor, document.documentElement.clientWidth)
  useLayoutEffect(() => {
    const el = ref.current!
    function layout() {
      const vw = document.documentElement.clientWidth,
        vh = window.innerHeight
      const scale = Math.min(1, (vh - 25) / el.offsetHeight)
      const { left, top } = previewPosition(
        peek.anchor,
        vw,
        vh,
        Math.ceil(width * scale),
        Math.ceil(el.offsetHeight * scale),
      )
      el.style.left = left + 'px'
      el.style.top = top + 'px'
      el.style.transform = 'scale(' + scale + ')'
    }
    layout()
    const resize = new ResizeObserver(layout)
    resize.observe(el)
    return () => resize.disconnect()
  }, [peek, width])
  return (
    <div ref={ref} id={tooltipId} role="tooltip" className="card-peek" style={{ width }}>
      {peek.hint && <span className="preview-hint">{manaText(peek.hint)}</span>}
      {peek.content()}
    </div>
  )
}

export function CardPreview() {
  const [peek, show] = useState<Preview | null>(null)
  useEffect(installFoilTilt, [])
  useEffect(() => {
    let frame = 0
    let active: HTMLButtonElement | null = null
    function release() {
      if (active?.getAttribute('aria-describedby') === tooltipId)
        active.removeAttribute('aria-describedby')
      active = null
    }
    const intent = previewIntent<HTMLButtonElement>((slot) => {
      cancelAnimationFrame(frame)
      frame = 0
      release()
      if (!slot) return show(null)
      frame = requestAnimationFrame(() => {
        frame = 0
        const content = slots.get(slot)
        if (!content || !slot.isConnected || slot.disabled) return intent.dismiss()
        const dialog = slot.closest('dialog')
        if (dialog ? !dialog.open : document.querySelector('dialog[open]')) return intent.dismiss()
        const anchor = slot.getBoundingClientRect()
        active = slot
        if (!slot.hasAttribute('aria-describedby')) slot.setAttribute('aria-describedby', tooltipId)
        show({ anchor, host: dialog ?? document.body, content, hint: slot.dataset.hint })
      })
    })
    forget = intent.remove
    const needsMotion = '[data-pace], .sealed-spread'
    function move(e: PointerEvent | FocusEvent) {
      if ('pointerType' in e && (e.pointerType !== 'mouse' || e.buttons)) return
      const slot = e.target instanceof Element && e.target.closest('button')
      if (
        !slot ||
        !slots.has(slot) ||
        (e.relatedTarget instanceof Node && slot.contains(e.relatedTarget))
      )
        return
      // Pointer capture ends over the drop destination. A stationary
      // pointer can also acquire a new card during combat or when a pack
      // opens. Wait for movement before obscuring the new cards.
      if (e.type === 'pointerover' && slot.closest(needsMotion)) return
      if (e.type === 'pointerout' || e.type === 'focusout') return intent.leave(slot)
      if (e.type === 'focusin' && !slot.matches(':focus-visible')) return
      if (!slot.disabled) intent.enter(slot, e.type === 'focusin')
    }
    const scope = new AbortController()
    const options = { capture: true, passive: true, signal: scope.signal }
    document.addEventListener('pointerover', move, options)
    document.addEventListener('pointerout', move, options)
    document.addEventListener(
      'pointermove',
      (e) => {
        if (
          !e.buttons &&
          e.pointerType === 'mouse' &&
          e.target instanceof Element &&
          e.target.closest(needsMotion)
        )
          move(e)
      },
      options,
    )
    document.addEventListener('focusin', move, options)
    document.addEventListener('focusout', move, options)
    // Tabbing to an offscreen card scrolls it into view before the next
    // paint. Let that pending frame measure the new position. Later user
    // scrolls must still close the fixed overlay.
    window.addEventListener('scroll', () => {
      if (!frame) intent.dismiss()
    }, options)
    for (const name of ['pointerdown', 'pointercancel', 'keydown', 'resize'])
      window.addEventListener(name, intent.dismiss, options)
    window.addEventListener('blur', intent.dismiss, { signal: scope.signal })
    return () => {
      scope.abort()
      cancelAnimationFrame(frame)
      forget = undefined
      release()
      intent.dismiss()
    }
  }, [])
  return peek && createPortal(<FloatingCard peek={peek} />, peek.host)
}
