import { manaText } from './Mana'
import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, CircleOff, Crosshair, MoveUp } from 'lucide-react'
import { chime } from './audio'
import { Art } from './ui'
import { cardDrop, formationDrop } from './cardDrop'
import type { Card } from './world'

type Slot = {
  key: string
  card: Card
  blocked?: string
  targets: string[]
  hint?: string
  formation?: 'attack' | 'withdraw' | 'block'
}
type Hold = {
  id: number
  slot: Slot
  origin: HTMLElement
  startX: number
  startY: number
  lifted: boolean
  over?: HTMLElement
  result?: ReturnType<typeof cardDrop>
}
type Props = { version: string; disabled: boolean; play: (key: string, target?: string) => void }
export function useCardDrag({ version, disabled, play }: Props) {
  const root = useRef<HTMLElement | null>(null)
  const pending = useRef<Hold | null>(null)
  const suppress = useRef('')
  const ghost = useRef<HTMLDivElement>(null)
  const [lift, setLift] = useState<{ slot: Slot; result: ReturnType<typeof cardDrop> } | null>(null)
  const [notice, setNotice] = useState<{ key: string; reason: string } | null>(null)
  const position = useRef({ x: 0, y: 0 })
  function place() {
    const { x, y } = position.current
    const el = ghost.current
    if (!el) return
    const left = Math.min(innerWidth - 118, Math.max(118, x))
    const top = y < 185 ? y + 26 : y - 179
    el.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)'
  }
  useLayoutEffect(place, [lift])
  function clear() {
    const hold = pending.current
    if (!hold) return
    pending.current = null
    hold.over?.removeAttribute('data-drop-over')
    hold.origin.removeAttribute('data-lifted')
    const table = root.current
    table?.removeAttribute('data-card-dragging')
    table?.querySelectorAll('[data-drop-ready]').forEach((el) => el.removeAttribute('data-drop-ready'))
    if (hold.origin.hasPointerCapture(hold.id)) hold.origin.releasePointerCapture(hold.id)
    setLift(null)
  }
  useLayoutEffect(() => {
    function cancel() {
      const hold = pending.current
      if (hold) suppress.current = hold.slot.key
      clear()
    }
    function key(e: KeyboardEvent) {
      if (!pending.current || !['Escape', 'Enter', ' '].includes(e.key)) return
      e.stopPropagation()
      e.preventDefault()
      if (e.key === 'Escape') cancel()
    }
    setNotice(null)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      cancel()
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [version, disabled])
  useLayoutEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(null), 2600)
    return () => clearTimeout(t)
  }, [notice])
  function reject(key: string, reason: string) {
    chime('error')
    setNotice({ key, reason })
  }
  function hit(hold: Hold, e: PointerEvent) {
    const table = root.current!
    const { slot } = hold
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const inside = el && table.contains(el) ? el : null
    const target = inside?.closest<HTMLElement>('[data-drop-target]')
    const zone = inside?.closest<HTMLElement>('[data-drop-zone]')
    const result =
      slot.formation && !slot.blocked
        ? formationDrop(
            slot.formation,
            slot.targets,
            zone?.dataset.dropZone ?? target?.dataset.dropSeat,
            target?.dataset.dropTarget,
          )
        : cardDrop(slot.blocked, slot.targets, !!zone, target?.dataset.dropTarget)
    const over =
      (target && (slot.targets.length || (slot.formation && !zone)) ? target : zone) ?? undefined
    if (hold.over !== over) {
      hold.over?.removeAttribute('data-drop-over')
      hold.over = over
      over?.setAttribute('data-drop-over', result.state)
      if (result.state === 'play') chime('soft')
    }
    if (result.target && target?.dataset.dropName)
      result.message = 'Release on ' + target.dataset.dropName
    position.current = { x: e.clientX, y: e.clientY }
    place()
    if (hold.result?.message !== result.message) setLift({ slot, result })
    hold.result = result
    return result
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const hold = pending.current
    const table = root.current
    if (!hold || hold.id !== e.pointerId || !table) return
    if (!hold.lifted) {
      const dx = Math.abs(e.clientX - hold.startX),
        dy = Math.abs(e.clientY - hold.startY)
      const touch = e.pointerType === 'touch'
      if (Math.hypot(dx, dy) < (touch ? 10 : 6)) return
      suppress.current = hold.slot.key
      if (touch && dx > dy) return clear()
      hold.lifted = true
      hold.origin.setAttribute('data-lifted', '')
      const { targets, blocked } = hold.slot
      table.dataset.cardDragging = blocked
        ? 'blocked'
        : (hold.slot.formation ?? (targets.length ? 'aim' : 'free'))
      if (!blocked) {
        table.querySelectorAll<HTMLElement>('[data-drop-target]').forEach((el) => {
          if (targets.includes(el.dataset.dropTarget!)) el.setAttribute('data-drop-ready', '')
        })
        chime('hover')
      }
    }
    hit(hold, e)
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    const hold = pending.current
    if (!hold || hold.id !== e.pointerId) return
    if (!hold.lifted || disabled) return clear()
    const result = hit(hold, e)
    const { key } = hold.slot
    clear()
    if (result.state === 'blocked') reject(key, result.message)
    else if (result.state === 'play' || result.state === 'choose') play(key, result.target)
  }
  function cancelPointer(e: PointerEvent) {
    if (pending.current?.id === e.pointerId) clear()
  }
  function bind(slot: Slot) {
    return {
      'data-card-grip': '',
      'data-rejected': notice?.key === slot.key ? '' : undefined,
      draggable: false,
      onDragStart: (e: React.DragEvent) => e.preventDefault(),
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (disabled || e.button !== 0 || !e.isPrimary || pending.current) return
        suppress.current = ''
        setNotice(null)
        pending.current = {
          slot,
          origin: e.currentTarget,
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          lifted: false,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove: move,
      onPointerUp: release,
      onPointerCancel: cancelPointer,
      onLostPointerCapture: cancelPointer,
      onClickCapture: (e: MouseEvent) => {
        if (suppress.current === slot.key && e.detail !== 0) {
          e.preventDefault()
          e.stopPropagation()
          suppress.current = ''
        }
      },
    }
  }
  const state = lift?.result.state
  const Icon =
    state === 'blocked' ? CircleOff : state === 'play' ? Check : state === 'choose' ? Crosshair : MoveUp
  const layer =
    typeof document !== 'undefined' &&
    createPortal(
      <>
        {lift && (
          <div ref={ghost} className="duel-lift" data-state={state} aria-hidden="true">
            <div>
              <Art card={lift.slot.card} />
              <strong>{lift.slot.card.name}</strong>
            </div>
            <span>
              <Icon size={16} />
              {manaText((state === 'play' && !lift.slot.targets.length && lift.slot.hint) || lift.result.message)}
            </span>
          </div>
        )}
        <div role="status" className="duel-refusal">
          {notice && (
            <>
              <CircleOff size={19} />
              {manaText(notice.reason)}
            </>
          )}
        </div>
      </>,
      document.body,
    )
  return { root, bind, layer, reject, active: !!lift }
}
