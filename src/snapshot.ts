import type { BattleView, View } from './engine'
import type { BellView } from './bell/model'
import { landCard } from './edition'
import { SCHOOLS, type Card, type World } from './world'

export type Game = {
  studio?: boolean
  creditReleased?: boolean
  failure?: string
  making?: import('./procession').Making
  online?: string[]
  version: number
  code: string
  view: View
  sourceTitle?: string
  redraft?: boolean
}

// Scoped to a single, already authorized view. Headers never select the room,
// player or world. A reconnect or old client always receives a full snapshot.
export const cursorHeader = 'X-WM-Cursor'
export function cursor({ view: v }: Game) {
  return [
    v.code,
    v.world?.id,
    v.me,
    v.battle?.foe.id ?? v.bell?.foe.id,
    v.battle?.events.at(-1)?.seq || v.bell?.moments?.at(-1)?.seq || 0,
    v.previousBattle?.foe.id ?? v.previousBell?.foe.id,
  ].join(',')
}

const catalogs = new WeakMap<World, Map<string, Card>>()
function catalog(world: World) {
  let cards = catalogs.get(world)
  if (!cards) {
    cards = new Map([...world.cards, ...(world.extras ?? [])].map((c) => [c.id, c]))
    for (const s of SCHOOLS) {
      const land = landCard(s, world.seed)
      cards.set(land.id, land)
    }
    catalogs.set(world, cards)
  }
  return cards
}

function changes(b: BattleView, foe: string, seq: number) {
  if (b.foe.id !== foe || !seq || seq > (b.events.at(-1)?.seq ?? 0)) return b
  return { ...b, after: seq, events: b.events.filter((e) => e.seq > seq) }
}

// Use a tagged card reference. Player-supplied strings cannot alias one.
function cardRef(_key: string, value: unknown) {
  const card = value as Partial<Card> | null
  return typeof card?.art === 'number' && card.school && card.kind ? { $card: card.id } : value
}

// A knockout may already have started the next pairing. Attach only to the
// committed duel, and never replay a rematch or a truncated event range.
export function withBellFrames(view: View, frames?: BellView[], small = false): View {
  if (!frames?.length) return view
  const key = view.bell?.foe.id === frames[0].foe.id ? 'bell' : 'previousBell'
  const duel = view[key]
  if (!duel || !duel.moments.length) return view
  const first = duel.moments[0].seq
  const last = duel.moments.at(-1)!.seq
  const kept: BellView[] = []
  const encoder = new TextEncoder()
  let left = 128 * 1024 - 2
  for (const frame of frames) {
    const seq = frame.moments.at(-1)?.seq
    if (frame.me.id !== view.me || frame.foe.id !== duel.foe.id || !seq || seq < first || seq > last)
      return view
    left -= encoder.encode(JSON.stringify(frame, small ? cardRef : undefined)).length + 1
    if (left < 0) break
    kept.push(frame)
  }
  return kept.length ? { ...view, [key]: { ...duel, frames: kept } } : view
}

export function compact(game: Game, header: string | null, frames?: BellView[]) {
  if (!header || !game.view.world) return
  const [code, worldId, me, foe, count, previous] = header.split(',')
  if (code !== game.code || worldId !== game.view.world.id || me !== game.view.me) return
  const seq = Number(count)
  if (!Number.isSafeInteger(seq) || seq < 0) return
  const v = withBellFrames(game.view, frames, true)
  function bellDelta(d: NonNullable<View['bell']>) {
    if (d.foe.id !== foe || !seq || seq > (d.moments.at(-1)?.seq ?? 0)) return d
    return { ...d, since: seq, moments: d.moments.filter((m) => m.seq > seq) }
  }
  const view = {
    ...v,
    world: undefined,
    bell: v.bell && bellDelta(v.bell),
    previousBell:
      v.previousBell && (v.previousBell.foe.id === previous ? true : bellDelta(v.previousBell)),
    battle: v.battle && changes(v.battle, foe, seq),
    previousBattle:
      v.previousBattle &&
      (v.previousBattle.foe.id === previous ? true : changes(v.previousBattle, foe, seq)),
  }
  return JSON.stringify({ ...game, view }, cardRef)
}

export function expand(text: string, base: Game): Game {
  const world = base.view.world!
  const cards = catalog(world)
  const next: Game = JSON.parse(text, (_key, value) => {
    if (_key === 'previousBell' && value === true) {
      if (!base.view.previousBell) throw Error('Missing previous duel')
      if (!base.view.previousBell.frames) return base.view.previousBell
      const { frames, ...prior } = base.view.previousBell
      return prior
    }
    if (_key === 'previousBattle' && value === true) {
      if (!base.view.previousBattle) throw Error('Missing previous duel')
      return base.view.previousBattle
    }
    if (!value || typeof value !== 'object') return value
    if (value.$card) {
      const card = cards.get(value.$card)
      if (!card) throw Error('Unknown card reference')
      return card
    }
    if (typeof value.since === 'number' && Array.isArray(value.moments)) {
      const prior = base.view.bell
      if (!prior || value.foe.id !== prior.foe.id || prior.moments.at(-1)?.seq !== value.since)
        throw Error('Missing duel history')
      value.moments = [...prior.moments, ...value.moments].slice(-48)
      delete value.since
    }
    if (typeof value.after === 'number' && Array.isArray(value.events)) {
      const prior = base.view.battle
      if (value.foe.id !== prior?.foe.id || prior?.events.at(-1)?.seq !== value.after)
        throw Error('Missing duel history')
      value.events = [...prior!.events, ...value.events].slice(-64)
      delete value.after
    }
    return value
  })
  if (next.code !== base.code || next.view.me !== base.view.me) throw Error('Wrong table')
  next.view.world = world
  return next
}
