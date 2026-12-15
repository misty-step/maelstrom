import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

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
export function previewPosition(r: Bounds, width: number, height: number) {
  const w = Math.min(304, width - 24)
  const h = Math.min(344, height - 24)
  const right = r.right + 12,
    left = r.left - 12 - w
  const adjacent = right + w <= width - 12 ? right : left >= 12 ? left : null
  const x = adjacent ?? Math.max(12, Math.min(width - w - 12, r.left))
  const y =
    adjacent !== null
      ? (r.top + r.bottom - 208) / 2
      : r.top > height - r.bottom
        ? r.top - h - 10
        : r.bottom + 10
  return { left: Math.round(x), top: Math.round(Math.max(12, Math.min(height - h - 12, y))) }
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
  position: ReturnType<typeof previewPosition>
  content: Content
  hint?: string
}

export function CardPreview() {
  const [peek, show] = useState<Preview | null>(null)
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
      release()
      if (!slot) return show(null)
      frame = requestAnimationFrame(() => {
        const content = slots.get(slot)
        if (!content || !slot.isConnected || slot.disabled) return intent.dismiss()
        const dialog = slot.closest('dialog')
        if (dialog ? !dialog.open : document.querySelector('dialog[open]')) return intent.dismiss()
        const position = previewPosition(
          slot.getBoundingClientRect(),
          window.innerWidth,
          window.innerHeight,
        )
        active = slot
        if (!slot.hasAttribute('aria-describedby')) slot.setAttribute('aria-describedby', tooltipId)
        show({ position, host: dialog ?? document.body, content, hint: slot.dataset.hint })
      })
    })
    forget = intent.remove
    function move(e: PointerEvent | FocusEvent) {
      if ('pointerType' in e && (e.pointerType !== 'mouse' || e.buttons)) return
      const slot = e.target instanceof Element && e.target.closest('button')
      if (
        !slot ||
        !slots.has(slot) ||
        (e.relatedTarget instanceof Node && slot.contains(e.relatedTarget))
      )
        return
      if (e.type === 'pointerout' || e.type === 'focusout') return intent.leave(slot)
      if (e.type === 'focusin' && !slot.matches(':focus-visible')) return
      if (!slot.disabled) intent.enter(slot, e.type === 'focusin')
    }
    const scope = new AbortController()
    const options = { capture: true, passive: true, signal: scope.signal }
    document.addEventListener('pointerover', move, options)
    document.addEventListener('pointerout', move, options)
    document.addEventListener('focusin', move, options)
    document.addEventListener('focusout', move, options)
    for (const name of ['pointerdown', 'pointercancel', 'keydown', 'scroll', 'resize'])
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
  return (
    peek &&
    createPortal(
      <div id={tooltipId} role="tooltip" className="card-peek" style={peek.position}>
        {peek.hint && <span className="preview-hint">{peek.hint}</span>}
        {peek.content()}
      </div>,
      peek.host,
    )
  )
}
