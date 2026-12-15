import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Card, World, School } from './world'
import type { BellView, Moment, Spend } from './bell/model'
import { chime, type Cue } from './audio'
import { hues, thumbnail, artPath } from './ui'

type Root = RefObject<HTMLElement | null>
type Point = { x: number; y: number; w: number; h: number; el: HTMLElement }
type Layout = Map<string, Point>
type Pace = 'quick' | 'instant' | 'detailed'
type Wire = { d: string; color: string; type: string }
const mint = '#80ffda',
  amber = '#ffd585',
  flame = '#ff7853',
  ice = '#8cddff'
const color = (p: Point) => hues[p.el.dataset.school as School] ?? amber
function measure(root: HTMLElement) {
  const rect = root.getBoundingClientRect()
  const layout: Layout = new Map()
  for (const el of root.querySelectorAll<HTMLElement>('[data-piece]')) {
    const r = el.getBoundingClientRect()
    if (!r.width) continue
    const band = el.closest('.land-row,.bell-hand,.bell-field,.bell-stack')
    const clip = band?.getBoundingClientRect()
    const cx = r.x + r.width / 2,
      cy = r.y + r.height / 2
    if (clip && (cx < clip.left || cx > clip.right || cy < clip.top || cy > clip.bottom)) continue
    layout.set(el.dataset.piece!, { el, x: cx - rect.x, y: cy - rect.y, w: r.width, h: r.height })
  }
  return layout
}

// Keep links attached across horizontal scrolling, orientation changes and
// zoom. The curves stop at the edges so names, stats and targets stay clear.
export function Connections({
  root,
  d,
  paying,
  from,
  targets,
  top,
}: {
  root: Root
  d: BellView
  paying?: Spend
  from?: string
  targets: string[]
  top?: BellView['stack'][number]
}) {
  const [paths, set] = useState<Wire[]>([])
  useEffect(() => {
    const table = root.current!
    let frame = 0
    const draw = () => {
      frame = 0
      const wires: Wire[] = []
      if (
        !paying &&
        !targets.length &&
        !top?.targets.length &&
        !d.me.field.some((f) => f.blocks.length) &&
        !d.foe.field.some((f) => f.blocks.length)
      ) {
        set((old) => (old.length ? [] : old))
        return
      }
      const positions = measure(table)
      function link(a: string, b: string, type: string) {
        const u = positions.get(a),
          v = positions.get(b)
        if (!u || !v || a === b) return
        const side = Math.abs(u.y - v.y) < 42 || type === 'stack'
        const h = side ? Math.sign(v.x - u.x) : 0,
          k = side ? 0 : Math.sign(v.y - u.y)
        const x = u.x + u.w * h * 0.46,
          y = u.y + u.h * k * 0.46,
          tx = v.x - v.w * h * 0.47,
          ty = v.y - v.h * k * 0.47
        const mx = (x + tx) / 2,
          my = (y + ty) / 2
        const curve = side
          ? 'C' + mx + ' ' + y + ' ' + mx + ' ' + ty + ' ' + tx + ' ' + ty
          : 'C' + x + ' ' + my + ' ' + tx + ' ' + my + ' ' + tx + ' ' + ty
        wires.push({
          d: 'M' + x + ' ' + y + curve,
          type,
          color: type === 'block' ? ice : type === 'mana' ? color(u) : amber,
        })
      }
      for (const f of [...d.me.field, ...d.foe.field]) for (const id of f.blocks) link(f.id, id, 'block')
      if (top) for (const t of top.targets ?? []) link(top.id, t, 'stack')
      if (from) {
        if (paying?.hours)
          link(positions.has('hours-' + d.me.id) ? 'hours-' + d.me.id : 'bank-' + d.me.id, from, 'mana')
        for (const id of paying?.taps ?? []) link(id, from, 'mana')
        for (const t of targets) if (!paying?.taps.includes(t)) link(from, t, 'aim')
      }
      set(wires)
    }
    const refresh = () => {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    draw()
    const size = new ResizeObserver(refresh)
    size.observe(table)
    table.addEventListener('scroll', refresh, true)
    table.addEventListener('transitionend', refresh)
    return () => {
      size.disconnect()
      cancelAnimationFrame(frame)
      table.removeEventListener('scroll', refresh, true)
      table.removeEventListener('transitionend', refresh)
    }
  }, [root, d, from, targets, paying, top])
  return (
    <svg className="battle-links" aria-hidden="true">
      {paths.map(({ d, type, color }, i) => (
        <g key={i} className={'link-' + type} stroke={color}>
          <path d={d} stroke="#03121c" strokeOpacity={0.78} strokeWidth={6} />
          <path d={d} strokeWidth={type === 'block' ? 3 : 2} />
          <path d={d} stroke="white" strokeDasharray="3 15" strokeWidth={2} />
        </g>
      ))}
    </svg>
  )
}

const spacing: Record<Moment['kind'], number> = {
  draw: 96,
  turn: 164,
  enter: 245,
  cast: 445,
  ability: 355,
  trigger: 215,
  bank: 164,
  leave: 150,
  attack: 305,
  block: 265,
  hit: 175,
  guard: 145,
  heal: 130,
  boost: 135,
  cancel: 165,
}
const simultaneous = new Set(['hit', 'guard', 'heal', 'boost', 'leave', 'enter', 'draw'])
function timeline(events: Moment[], pace: Pace) {
  let at = 0,
    previous: Moment | undefined
  const beats = events.map((e) => {
    if (previous && !(previous.kind === e.kind && simultaneous.has(e.kind))) at += spacing[previous.kind]
    previous = e
    return { at, e }
  })
  const scale =
    pace === 'instant'
      ? 0
      : pace === 'quick'
        ? Math.min(1, 1440 / (at || 1))
        : Math.min(1.6, 2950 / (at || 1))
  return beats.map(({ at, e }) => ({ at: Math.round(at * scale), e }))
}

function play(
  root: HTMLElement,
  world: World,
  d: BellView,
  old: BellView,
  before: Layout,
  now: Layout,
  pace: Pace,
) {
  const events = (d.moments ?? []).filter((e) => e.seq > (old.moments?.at(-1)?.seq ?? 0))
  const plane = root.querySelector<HTMLElement>('.bell-motion')!
  const center = now.get('center') ?? now.get('hand')!
  const animations: Animation[] = [],
    nodes: HTMLElement[] = [],
    timers: number[] = []
  const cards = new Map([...world.cards, ...(world.extras ?? [])].map((c) => [c.bell, c]))
  const animated = pace !== 'instant' && !!plane.animate
  const speed = pace === 'detailed' ? 1.28 : 1
  const width = root.clientWidth
  const pan = (p: Point) => p.x / width - 0.5
  const point = (id: string) => now.get(id) ?? before.get(id) ?? center
  const seats = [d.me, d.foe]
  const sounds = new Map<Cue, number>()
  const later = (at: number, fn: () => void) => {
    if (!at) fn()
    else timers.push(window.setTimeout(fn, at))
  }
  const cue = (key: Cue, p: Point, at: number) => {
    if ((sounds.get(key) ?? -500) + 100 > at) return
    sounds.set(key, at)
    later(at, () => chime(key, pan(p)))
  }
  function effect(kind: string, p: Point, tint: string, text = '') {
    const el = document.createElement('span')
    el.className = 'motion-' + kind
    el.style.left = p.x + 'px'
    el.style.top = p.y + 'px'
    el.style.color = tint
    el.textContent = text
    plane.appendChild(el)
    nodes.push(el)
    return el
  }
  function animate(el: HTMLElement, frames: Keyframe[], at: number, duration: number, remove = true) {
    if (!animated || !el.isConnected) return
    const a = el.animate(frames, {
      delay: at,
      duration: duration * speed,
      fill: 'backwards',
      easing: 'cubic-bezier(.2,.6,.24,1)',
    })
    if (remove) a.onfinish = () => el.remove()
    animations.push(a)
  }
  function pulse(p: Point, tint: string, at: number, text = '') {
    if (!animated) return
    animate(
      effect('ring', p, tint),
      [
        { opacity: 0, transform: 'scale(.18)' },
        { opacity: 1, offset: 0.26 },
        { opacity: 0, transform: 'scale(1.4)' },
      ],
      at,
      490,
    )
    if (text)
      animate(
        effect('number', p, tint, text),
        [
          { opacity: 0, transform: 'translate(-50%,-25%) scale(.55)' },
          { opacity: 1, offset: 0.18, transform: 'translate(-50%,-65%) scale(1.1)' },
          { opacity: 1, offset: 0.68 },
          { opacity: 0, transform: 'translate(-50%,-146%)' },
        ],
        at,
        800,
      )
  }
  function trail(a: Point, b: Point, tint: string, at: number) {
    if (!animated) return
    const dx = b.x - a.x,
      dy = b.y - a.y
    const ray = effect('ray', a, tint)
    ray.style.width = Math.hypot(dx, dy) + 'px'
    ray.style.rotate = Math.atan2(dy, dx) + 'rad'
    animate(
      ray,
      [
        { opacity: 0, transform: 'scaleX(.03)' },
        { opacity: 1, offset: 0.48, transform: 'scaleX(1)' },
        { opacity: 0 },
      ],
      at,
      450,
    )
    for (let i = 0; i < 3; i++)
      animate(
        effect('spark', a, tint),
        [
          { opacity: 0, transform: 'scale(.3)' },
          { opacity: 1, offset: 0.2 },
          { offset: 0.8, opacity: 1 },
          {
            opacity: 0,
            transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (1.4 - i * 0.32) + ')',
          },
        ],
        at + i * 38,
        280,
      )
  }
  function move(c: Card, a: Point, b: Point, at: number, hold = false) {
    if (!animated) return
    const tile = effect('tile', a, hues[c.school])
    const picture = document.createElement('i')
    picture.style.backgroundImage = 'url("' + (c.sheet ? artPath(c) : thumbnail(c)) + '")'
    if (c.sheet) {
      picture.style.backgroundSize = '600% 400%'
      picture.style.backgroundPosition =
        (c.sheet.tile % 6) * 20 + '% ' + (Math.floor(c.sheet.tile / 6) * 100) / 3 + '%'
    }
    tile.appendChild(picture)
    tile.appendChild(document.createTextNode(c.name))
    const pos = 'translate(' + (b.x - a.x) + 'px,' + (b.y - a.y) + 'px)'
    animate(
      tile,
      [
        { opacity: 0, transform: 'rotate(-9deg) scale(.55)' },
        { opacity: 1, offset: 0.14 },
        { opacity: 1, transform: pos + ' scale(1)', offset: 0.56 },
        { opacity: 1, transform: pos, offset: 0.8 },
        { opacity: 0, transform: pos + ' scale(.65)' },
      ],
      at,
      hold ? 765 : 465,
    )
  }
  function jolt(p: Point, x: number, y: number, at: number) {
    if (!animated) return
    animate(
      p.el,
      [
        { translate: '0px 0px' },
        { translate: x + 'px ' + y + 'px', offset: 0.42 },
        { translate: '0px 0px' },
      ],
      at,
      310,
      false,
    )
  }
  const drawn = d.hand.filter((f) => !old.hand.some((o) => f.id === o.id))
  let last = 0
  const schedule = timeline(events, pace)
  const paid = new Map<string, number>()
  for (const { e, at } of schedule)
    if ('payment' in e) for (const id of e.payment?.taps ?? []) paid.set(id, at)
  // A whole opposing turn can arrive between two frames. Hold a paid land
  // sideways until the refresh beat even when both snapshots show it upright.
  if (animated)
    for (const side of seats) {
      const refresh = schedule.findLast(({ e }) => e.kind === 'turn' && e.seat === side.id)
      if (!refresh) continue
      for (const f of side.field) {
        if (f.tapped) continue
        const tile = now.get(f.id)?.el.querySelector<HTMLElement>('.terrain-art')
        const charge = paid.get(f.id)
        const wasSpent = (side === d.me ? old.me : old.foe).field.some((o) => o.id === f.id && o.tapped)
        if (!tile || (!wasSpent && charge === undefined)) continue
        const until = Math.max((charge ?? 0) + 320, refresh.at)
        const duration = until + 210
        const turn = { transform: 'rotate(90deg) scale(.82)', opacity: 0.4 }
        const ready = { transform: 'rotate(0deg) scale(1)', opacity: 1 }
        animate(
          tile,
          [
            { ...(wasSpent ? turn : ready), offset: 0 },
            { ...turn, offset: Math.min(until, (charge ?? -160) + 160) / duration },
            { ...turn, offset: until / duration },
            { ...ready, offset: 1 },
          ],
          0,
          duration / speed,
          false,
        )
        if (charge !== undefined) pulse(point(f.id), hues[f.card.school], until)
      }
    }
  const totals = new Map<string, number>()
  for (const { e, at } of schedule)
    if (e.kind === 'hit' || e.kind === 'heal' || e.kind === 'boost' || e.kind === 'guard') {
      const key = [e.kind, at, e.id].join('/')
      totals.set(key, (totals.get(key) ?? 0) + e.amount)
    }
  // Keep the illustration in play through the impact if it leaves in this update.
  if (animated)
    for (const { e, at } of schedule) {
      if (e.kind !== 'leave' || !at) continue
      const p = before.get(e.id)
      if (!p || !p.el.classList.contains('bell-unit')) continue
      const ghost = p.el.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-piece')
      ghost.removeAttribute('title')
      ghost.tabIndex = -1
      ghost.inert = true
      ghost.className = 'bell-unit echo-piece'
      Object.assign(ghost.style, {
        left: p.x + 'px',
        top: p.y + 'px',
        width: p.w + 'px',
        height: p.h + 'px',
      })
      plane.appendChild(ghost)
      nodes.push(ghost)
      animate(
        ghost,
        [{ opacity: 0.96 }, { opacity: 0.94, offset: at / (at + 190) }, { opacity: 0 }],
        0,
        (at + 190) / speed,
      )
    }
  for (const { e, at } of schedule) {
    last = at
    const local = 'seat' in e && e.seat === d.me.id
    const seat = 'seat' in e ? point(e.seat) : center
    const bank = 'seat' in e ? point('bank-' + e.seat) : center
    const hand = local ? point('hand') : 'seat' in e ? point('grip-' + e.seat) : seat
    switch (e.kind) {
      case 'turn':
        cue('turn', seat, at)
        pulse(seat, amber, at)
        for (const f of seats.find((s) => s.id === e.seat)!.field)
          if (!f.tapped && [...old.me.field, ...old.foe.field].some((u) => u.id === f.id && u.tapped))
            pulse(point(f.id), hues[f.card.school], at)
        break
      case 'draw': {
        const deck = point('deck-' + e.seat)
        const grip = point('grip-' + e.seat)
        cue('draw', deck, at)
        if (animated && !local) {
          const back = effect('back', deck, ice)
          animate(
            back,
            [
              { opacity: 0, transform: 'scale(.35) rotate(12deg)' },
              { opacity: 1, offset: 0.24 },
              { opacity: 1, transform: 'translate(-18px,29px) scale(1.1) rotate(-11deg)', offset: 0.55 },
              { opacity: 0, transform: 'translate(' + (grip.x - deck.x) + 'px,0px) scale(.35)' },
            ],
            at,
            580,
          )
        }
        break
      }
      case 'enter': {
        const c = cards.get(e.n)!
        const p = now.get(e.id) ?? (c.art === 23 ? bank : center)
        const isLand = c.art === 23
        cue(isLand ? 'land' : e.n === 126 ? 'hour' : 'pick', p, at)
        if (isLand)
          move(
            c,
            local ? (before.get(old.hand.find((f) => f.card.bell === e.n)?.id ?? '') ?? hand) : hand,
            p,
            at,
          )
        pulse(p, hues[c.school], at + (isLand ? 235 : 0), isLand ? '+1' : '')
        if (!isLand) jolt(p, 0, local ? -9 : 9, at)
        break
      }
      case 'cast':
      case 'trigger':
      case 'ability':
      case 'cancel': {
        const c = cards.get(e.n)!
        const prior = local && e.kind === 'cast' ? old.hand.find((f) => f.card.bell === e.n) : null
        const origin = prior ? (before.get(prior.id) ?? hand) : hand
        const stage = { ...center, x: center.x + (local ? -1 : 1) * Math.min(140, center.w * 0.2) }
        const paying = !!(e.payment && e.payment.taps.length + e.payment.hours)
        if (paying) {
          cue('surge', bank, at)
          const payment = e.payment!
          pulse(bank, amber, at)
          if (animated && e.balance) {
            const next = schedule.find(
              (b) =>
                b.at > at &&
                'seat' in b.e &&
                b.e.seat === e.seat &&
                (b.e.kind === 'turn' ||
                  b.e.kind === 'bank' ||
                  'payment' in b.e ||
                  (b.e.kind === 'enter' && cards.get(b.e.n)?.art === 23)),
            )
            const ms = next ? Math.max(320, next.at - at) : 730
            const balance = effect('balance', bank, amber, e.balance.ready + '/' + e.balance.total)
            balance.style.width = bank.w + 'px'
            animate(
              balance,
              [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.91 }, { opacity: 0 }],
              at,
              ms / speed,
            )
          }
          if (payment.hours) trail(before.get('hours-' + e.seat) ?? bank, stage, amber, at)
          for (const id of payment.taps) {
            const u = point(id)
            trail(u, stage, color(u), at)
            pulse(u, color(u), at)
          }
        }
        const fire = at + (paying ? 222 : 0)
        cue(e.kind === 'cancel' ? 'error' : e.kind === 'trigger' ? 'soft' : 'cast', stage, fire)
        if (e.kind !== 'trigger') move(c, origin, stage, at, true)
        else
          pulse(
            point(
              seats.find((s) => s.id === e.seat)?.field.find((f) => f.card.bell === e.n)?.id ?? e.seat,
            ),
            amber,
            at,
          )
        for (const t of e.targets) trail(stage, point(t), hues[c.school], fire)
        break
      }
      case 'bank':
        cue('hour', bank, at)
        pulse(bank, amber, at, '+' + e.amount)
        break
      case 'attack':
        cue('rush', center, at)
        for (const id of e.ids) {
          const p = point(id)
          const sign = Math.sign(center.y - p.y)
          jolt(p, 0, sign * 30, at)
          if (animated) {
            const charge = effect('charge', p, flame)
            charge.style.rotate = sign > 0 ? '180deg' : '0deg'
            animate(
              charge,
              [
                { opacity: 0, translate: '0 0' },
                { opacity: 1, offset: 0.25 },
                { opacity: 1, offset: 0.64 },
                { opacity: 0, translate: '0 ' + (center.y - p.y) + 'px' },
              ],
              at,
              465,
            )
          }
          trail(p, { ...p, y: center.y + sign * 17 }, flame, at)
        }
        break
      case 'block':
        cue('brace', center, at)
        for (const [x, y] of e.pairs) {
          trail(point(x), point(y), ice, at)
          pulse(point(x), ice, at)
        }
        break
      case 'guard':
      case 'hit':
      case 'heal':
      case 'boost': {
        const p = point(e.id),
          hurt = e.kind === 'hit',
          guard = e.kind === 'guard'
        const player = seats.some((b) => b.id === e.id)
        const tint = hurt ? flame : guard ? ice : mint
        const source = e.source && point(e.source)
        if (source) trail(source, p, tint, at)
        const contact = at + (source ? 135 : 0)
        cue(
          hurt ? (player ? 'hurt' : 'clash') : guard ? 'shield' : e.kind === 'boost' ? 'soft' : 'heal',
          p,
          contact,
        )
        const key = [e.kind, at, e.id].join('/')
        const total = totals.get(key)
        if (!total) break
        totals.delete(key)
        pulse(p, tint, contact, (hurt ? '−' : guard ? '◇' : '+') + total)
        if (hurt) jolt(p, player ? 9 : 5, 5, contact)
        break
      }
      case 'leave': {
        const c = cards.get(e.n)!,
          p = before.get(e.id) ?? center
        if (e.n === 126) {
          trail(p, bank, amber, at)
          cue('hour', bank, at)
          break
        }
        cue(e.how === 'return' ? 'draw' : 'fall', p, at)
        move(
          c,
          p,
          e.how === 'return' ? hand : point((e.how === 'exile' ? 'exile-' : 'grave-') + e.seat),
          at + 80,
        )
        break
      }
    }
  }
  if (d.phase === 'Opening' && drawn.length) cue('deal', point('hand'), 0)
  drawn.forEach((f, i) => {
    const p = now.get(f.id)
    if (p)
      animate(
        p.el,
        [
          { opacity: 0, translate: '40px 30px', rotate: '6deg' },
          { opacity: 1, translate: '0px 0px', rotate: '0deg' },
        ],
        i * 43,
        380,
        false,
      )
  })
  if (d.priority === d.me.id && old.priority !== d.priority && !d.winner)
    cue('soft', point('decision'), last + 75)
  if (d.winner) cue(d.winner === d.me.id ? 'win' : 'loss', center, last + 230)
  return {
    last,
    stop: () => {
      animations.forEach((a) => a.cancel())
      timers.forEach((t) => clearTimeout(t))
      nodes.forEach((n) => n.remove())
    },
  }
}

function saved() {
  try {
    const p = localStorage.getItem('wild-replay')
    if (p === 'detailed' || p === 'instant') return p
  } catch {}
  return 'quick'
}
export function useTableMotion(root: Root, d: BellView, world: World, onSettled: () => void) {
  const [pace, setPace] = useState<Pace>(saved)
  const [media] = useState(() => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'))
  const [reduced, setReduced] = useState(!!media?.matches)
  const effective = reduced ? 'instant' : pace
  const last = useRef<{ d: BellView; layout: Layout } | undefined>(undefined)
  const current = useRef<ReturnType<typeof play> | undefined>(undefined)
  const settle = useRef(onSettled)
  useEffect(() => {
    settle.current = onSettled
  }, [onSettled])
  useEffect(() => {
    const change = () => setReduced(!!media?.matches)
    media?.addEventListener('change', change)
    return () => {
      media?.removeEventListener('change', change)
      current.current?.stop()
    }
  }, [media])
  useLayoutEffect(() => {
    const table = root.current!
    const layout = measure(table)
    const previous = last.current
    last.current = { d, layout }
    if (!previous) {
      if (d.phase === 'Opening') chime('deal')
      return
    }
    if (previous.d === d && effective === 'instant') current.current?.stop()
    if (previous.d !== d) {
      const moved = d.moments?.at(-1)?.seq !== previous.d.moments?.at(-1)?.seq
      if (
        moved ||
        d.winner !== previous.d.winner ||
        d.priority !== previous.d.priority ||
        d.phase === 'Opening'
      ) {
        current.current?.stop()
        current.current = play(table, world, d, previous.d, previous.layout, layout, effective)
      } else if (d.phase === 'Blockers' || d.phase === 'Attackers') {
        const changed = d.me.field.some((f) => {
          const old = previous.d.me.field.find((o) => o.id === f.id)
          return old && (old.attack !== f.attack || old.blocks.join() !== f.blocks.join())
        })
        if (changed) chime(d.phase === 'Attackers' ? 'rush' : 'brace')
      }
    }
  }, [d, world, effective, root])
  useEffect(() => {
    if (!d.winner) return
    const timer = window.setTimeout(
      () => settle.current(),
      effective === 'instant' ? 340 : 1050 + (current.current?.last ?? 0),
    )
    return () => clearTimeout(timer)
  }, [d.winner, effective])
  function changePace() {
    const next = pace === 'quick' ? 'instant' : pace === 'instant' ? 'detailed' : 'quick'
    try {
      localStorage.setItem('wild-replay', next)
    } catch {}
    setPace(next)
  }
  return { pace: effective, changePace, reduced }
}
