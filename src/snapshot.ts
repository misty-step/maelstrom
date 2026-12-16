import type { BattleView, View } from './engine'
import { landCard } from './edition'
import { SCHOOLS, type Card, type World } from './world'

export type Game = {
  studio?: boolean
  creditReleased?: boolean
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

export function compact(game: Game, header: string | null) {
  const v = game.view
  if (!header || !v.world) return
  const [code, worldId, me, foe, count, previous] = header.split(',')
  if (code !== game.code || worldId !== v.world.id || me !== v.me) return
  const seq = Number(count)
  if (!Number.isSafeInteger(seq) || seq < 0) return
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
  // Use a tagged card reference. Player-supplied strings cannot alias one.
  return JSON.stringify({ ...game, view }, (_key, value) =>
    value && typeof value === 'object' && typeof value.art === 'number' && value.school && value.kind
      ? { $card: value.id }
      : value,
  )
}

export function expand(text: string, base: Game): Game {
  const world = base.view.world!
  const cards = catalog(world)
  const next: Game = JSON.parse(text, (_key, value) => {
    if (_key === 'previousBell' && value === true) {
      if (!base.view.previousBell) throw Error('Missing previous duel')
      return base.view.previousBell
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
