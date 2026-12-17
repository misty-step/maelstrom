import type { BellView, Moment } from './bell/model'
import type { World } from './world'

export type Pace = 'normal' | 'quick' | 'instant' | 'detailed'
export const speed = { normal: 1, quick: 0.52, instant: 0, detailed: 1.5 }
export const lastMoment = (d: BellView) => d.moments?.at(-1)?.seq ?? 0
export type Scene = { board: BellView; events: Moment[]; duration: number }
const impact = new Set(['hit', 'guard', 'heal', 'boost'])
const together = new Set(['enter', 'leave', 'draw'])
function simultaneous(a: Moment, b: Moment) {
  return (a.kind === b.kind && together.has(b.kind)) || (impact.has(a.kind) && impact.has(b.kind))
}
// Give the player time to read the *decision*, independent of how many
// particles, recipients or simultaneous casualties it produces.
const hold: Record<Moment['kind'], number> = {
  turn: 740,
  draw: 450,
  bank: 550,
  cast: 1000,
  resolve: 440,
  enter: 680,
  ability: 780,
  trigger: 680,
  cancel: 740,
  attack: 1060,
  block: 1000,
  hit: 890,
  guard: 820,
  heal: 730,
  boost: 730,
  leave: 680,
}
// A draw belongs to the turn opening. A permanent arriving is the
// resolution of its spell, not a second decision. Keep targeted launches
// separate so their path is visible before anything takes damage.
function linked(a: Moment, b: Moment) {
  return (
    (a.kind === 'turn' && b.kind === 'draw' && a.seat === b.seat) ||
    (a.kind === 'resolve' &&
      !a.targets.length &&
      ['enter', 'draw', 'bank', 'boost', 'heal'].includes(b.kind))
  )
}
export function timeline(events: Moment[], pace: Pace) {
  let at = 0
  return events.map((e, i) => {
    if (i && !simultaneous(events[i - 1], e))
      at += linked(events[i - 1], e) ? 120 : hold[events[i - 1].kind]
    return { at: Math.round(at * speed[pace]), e }
  })
}

// Only committed public moments travel between seats. The responding seat
// also has exact, private board cuts during a bot run. On a poll keep the
// last known layout until impact, without inferring draws or secret choices.
export function scenes(old: BellView, live: BellView): Scene[] {
  const since = lastMoment(old)
  const events = (live.moments ?? []).filter((e) => e.seq > since)
  if (old.me.id !== live.me.id || old.foe.id !== live.foe.id || events[0]?.seq !== since + 1) return []
  if (events.length === 1 && !live.winner) {
    const e = events[0]
    if (
      'seat' in e &&
      e.seat === live.me.id &&
      ['turn', 'draw', 'enter', 'cast', 'ability'].includes(e.kind)
    )
      return []
  }
  const cuts = new Map(live.frames?.map((f) => [lastMoment(f), f]))
  const result: Scene[] = []
  let prior = old
  let start = 0
  for (const [i, e] of events.entries()) {
    const next = events[i + 1]
    const cut = cuts.get(e.seq)
    if (next && ((!cut && simultaneous(e, next)) || linked(e, next))) continue
    const group = events.slice(start, i + 1)
    start = i + 1
    // A spell's launch and effect may share a resolver boundary. Leave it
    // on the stack while the aim line travels to the original recipients.
    let state = cut ?? (next ? prior : live)
    if (!cut && next && (e.kind === 'attack' || e.kind === 'block')) {
      const update = (p: BellView['me']) => ({
        ...p,
        field: p.field.map((f) => {
          if (e.kind === 'attack') return { ...f, attack: e.ids.includes(f.id) }
          return {
            ...f,
            blocked: e.pairs.some(([, a]) => a === f.id),
            blocks: e.pairs.filter(([b]) => b === f.id).map(([, a]) => a),
          }
        }),
      })
      state = {
        ...state,
        phase: e.kind === 'attack' ? 'After attacks' : 'After blocks',
        me: update(prior.me),
        foe: update(prior.foe),
      }
    }
    if (!cut && next && group.some((m) => m.kind === 'hit' || m.kind === 'heal' || m.kind === 'leave')) {
      // A polling opponent gets the committed amounts but no private
      // frames. Advance wounds and life before removing the casualties.
      const update = (p: BellView['me']) => {
        let life = p.life
        let field = p.field
        for (const m of group) {
          if (m.kind === 'leave') field = field.filter((f) => f.id !== m.id)
          if (m.kind === 'heal' && m.id === p.id) life += m.amount
          if (m.kind === 'hit') {
            if (m.id === p.id) life -= m.amount
            else field = field.map((f) => (f.id === m.id ? { ...f, damage: f.damage + m.amount } : f))
          }
        }
        return { ...p, life, field }
      }
      state = { ...state, me: update(state.me), foe: update(state.foe) }
    }
    const board: BellView = {
      ...state,
      log: cut
        ? [...prior.log, ...cut.log.filter((line) => line !== prior.log.at(-1))].slice(-28)
        : state.log,
      frames: undefined,
      canPassQuiet: undefined,
      legal: [],
      winner: null,
      projection: [],
      incoming: {},
      prompt: '',
      moments: live.moments.filter((m) => m.seq <= e.seq),
    }
    const duration =
      Math.max(...group.map((m) => hold[m.kind])) *
      (group[0].kind === 'cast' && group[0].seat === live.me.id ? 0.72 : 1)
    result.push({ board, events: group, duration })
    prior = board
  }
  return result
}

export function headline(scene: Scene) {
  return scene.events[0].kind === 'resolve' && scene.events.length > 1 ? scene.events[1] : scene.events[0]
}
export function caption(scene: Scene, world: World) {
  const { board: d } = scene
  const events = scene.events.filter((m) => m.kind !== 'resolve')
  const e = headline(scene)
  const who = (id: string) => (id === d.me.id ? 'You' : d.foe.name)
  const unit = (id: string) => [...d.me.field, ...d.foe.field].find((f) => f.id === id)?.card.name
  const name =
    'n' in e ? [...world.cards, ...(world.extras ?? [])].find((c) => c.bell === e.n)?.name : undefined
  const side = 'seat' in e ? who(e.seat) : ''
  const action = (verb: string) => side + ' ' + verb + ('seat' in e && e.seat !== d.me.id ? 's' : '')
  switch (e.kind) {
    case 'turn':
      return (e.seat === d.me.id ? 'Your turn' : side + '’s turn') + (events.length > 1 ? ' · Draw' : '')
    case 'draw':
      return action('draw') + (events.length > 1 ? ' ' + events.length + ' cards' : ' a card')
    case 'enter':
      return events.length > 1 ? events.length + ' cards enter play' : name + ' enters play'
    case 'leave':
      return events.length > 1
        ? events.length + ' leave play'
        : name +
            {
              return: ' returns to hand',
              sacrifice: ' is sacrificed',
              die: ' falls',
              exile: ' goes to the void',
            }[e.how]
    case 'cast':
      return action('cast') + ' ' + name
    case 'ability':
      return action('activate') + ' ' + name
    case 'trigger':
      return name + ' triggers'
    case 'resolve':
      return (
        name +
        (d.moments.some((m) => (m.kind === 'trigger' || m.kind === 'ability') && m.stackId === e.stackId)
          ? ' · Ability resolves'
          : ' resolves')
      )
    case 'cancel':
      return name + ' is canceled'
    case 'bank':
      return action('gain') + ' ' + e.amount + ' mana'
    case 'attack':
      return e.ids.length === 1
        ? (unit(e.ids[0]) ?? 'One creature') + ' attacks'
        : e.ids.length + ' creatures attack'
    case 'block':
      return e.pairs.length === 1
        ? (unit(e.pairs[0][0]) ?? 'One creature') + ' blocks'
        : e.pairs.length + ' blocks'
    default: {
      const hits = events.filter((m) => m.kind === 'hit')
      if (hits.length > 1) return d.phase === 'First strike' ? 'First strike damage' : 'Damage dealt'
      const event = hits[0] ?? e
      if ('id' in event && 'amount' in event) {
        const target =
          unit(event.id) ?? (event.id === d.me.id ? 'Your life' : event.id === d.foe.id ? d.foe.name : '')
        return (
          (target ? target + ' · ' : '') +
          event.amount +
          {
            hit: ' damage',
            heal: ' life restored',
            boost: event.amount === 1 ? ' counter' : ' counters',
            guard: ' prevented',
          }[event.kind]
        )
      }
      return 'Damage dealt'
    }
  }
}
