import { cardType } from './edition'
import type { Event, Side, Unit } from './bell/model'
import type { Game } from './bell/runtime'

/** Only vocabulary keys cross the authoring boundary. Each row supplies both
 * the reminder players see and its predicate on the actual game state. */
export type Family = { name: string; when: string; condition: string; story: string }
type Test = (g: Game, p: Side, u: Unit, event: Event) => boolean
type Term = { text: string; matches: Test; creature?: boolean }
const self = (u: Unit, e: Event) => e.units.some((v) => v.id === u.id)
const moments: Record<string, Term> = {
  solo: {
    text: 'you attack with exactly one creature',
    matches: (_, __, u, e) => e.kind === 'attack' && e.units.length === 1,
  },
  raid: {
    text: 'you attack with two or more creatures',
    matches: (_, __, u, e) => e.kind === 'attack' && e.units.length >= 2,
  },
  guard: {
    text: 'one or more of your creatures block',
    matches: (_, __, u, e) => e.kind === 'block' && !!e.units.length,
  },
  breach: {
    text: 'your creatures deal combat damage to a player',
    matches: (_, __, u, e) => e.kind === 'damage' && !!e.units.length,
  },
  homecoming: {
    text: 'a nontoken creature you control returns to hand',
    matches: (_, __, u, e) => e.kind === 'return' && e.units.some((v) => v.n < 126),
  },
  response: {
    text: 'you cast a spell on your opponent’s turn',
    matches: (g, p, u, e) => e.kind === 'cast' && g.d.active !== p.id,
  },
  pair: {
    text: 'you cast your second spell of the turn',
    matches: (_, p, u, e) => e.kind === 'cast' && p.spells === 2,
  },
  craft: {
    text: 'you cast a noncreature spell',
    matches: (g, p, u, e) => e.kind === 'cast' && !!e.spell && g.card(e.spell.source).kind === 'spell',
  },
  cheap: {
    text: 'you cast a spell costing 2 or less',
    matches: (g, p, u, e) => e.kind === 'cast' && !!e.spell && g.card(e.spell.source).cost <= 2,
  },
  inherit: {
    text: 'a creature you control gets one or more +1/+1 counters',
    matches: (_, p, u, e) => e.kind === 'counter',
  },
  muster: {
    text: 'a creature token enters under your control',
    matches: (_, p, u, e) => e.kind === 'enter' && e.units.some((v) => v.n === 127 || v.n === 128),
  },
  titan: {
    text: 'a creature with power 4 or more enters under your control',
    matches: (g, p, u, e) =>
      e.kind === 'enter' && e.units.some((v) => g.card(v).kind === 'creature' && g.power(v) >= 4),
  },
  ally: {
    text: 'another creature enters under your control',
    matches: (g, p, u, e) =>
      e.kind === 'enter' && e.units.some((v) => v.id !== u.id && g.card(v).kind === 'creature'),
  },
  loss: {
    text: 'another creature you control dies',
    matches: (_, p, u, e) => e.kind === 'die' && e.units.some((v) => v.id !== u.id),
  },
  attack: {
    text: 'this attacks',
    creature: true,
    matches: (_, p, u, e) => e.kind === 'attack' && self(u, e),
  },
  block: {
    text: 'this blocks',
    creature: true,
    matches: (_, p, u, e) => e.kind === 'block' && self(u, e),
  },
  hit: {
    text: 'this deals combat damage to a player',
    creature: true,
    matches: (_, p, u, e) => e.kind === 'damage' && self(u, e),
  },
  die: { text: 'this dies', creature: true, matches: (_, p, u, e) => e.kind === 'die' && self(u, e) },
  enter: { text: 'this enters', matches: (_, p, u, e) => e.kind === 'enter' && self(u, e) },
  upkeep: { text: 'your upkeep begins', matches: (_, p, u, e) => e.kind === 'upkeep' },
  end: { text: 'your end step begins', matches: (_, p, u, e) => e.kind === 'end' },
}
const conditions: Record<string, Term> = {
  always: { text: '', matches: () => true },
  behind: { text: 'you have less life than your opponent', matches: (g, p) => p.life < g.foe(p).life },
  empty: { text: 'you have two or fewer cards in hand', matches: (_, p) => p.hand.length <= 2 },
  crowd: {
    text: 'you control at least three creatures',
    matches: (g, p) => p.field.filter((v) => g.card(v).kind === 'creature').length >= 3,
  },
  outnumbered: {
    text: 'your opponent controls more creatures than you',
    matches: (g, p) =>
      g.foe(p).field.filter((v) => g.card(v).kind === 'creature').length >
      p.field.filter((v) => g.card(v).kind === 'creature').length,
  },
  relic: {
    text: 'you control an artifact',
    matches: (g, p) => p.field.some((v) => v.n === 126 || cardType(g.card(v)) === 'Artifact'),
  },
  veteran: {
    text: 'you control a creature with a +1/+1 counter',
    matches: (_, p) => p.field.some((v) => v.counters > 0),
  },
  deep: {
    text: 'you have at least four cards in your discard pile',
    matches: (_, p) => p.grave.length >= 4,
  },
  renewed: { text: 'you gained life this turn', matches: (_, p) => p.gained },
  echo: { text: 'a creature you controlled died this turn', matches: (_, p) => p.died },
  token: {
    text: 'you control a creature token',
    matches: (_, p) => p.field.some((v) => v.n === 127 || v.n === 128),
  },
  ready: {
    text: 'you control an unexhausted creature',
    matches: (g, p) => p.field.some((v) => !v.tapped && g.card(v).kind === 'creature'),
  },
}
const terms = (table: Record<string, Term>) =>
  Object.fromEntries(
    Object.entries(table).map(([k, v]) => [
      k,
      (v.text || 'no condition') + (v.creature ? ' (creature only)' : ''),
    ]),
  )
export const vocabulary = { when: terms(moments), condition: terms(conditions) }
export const validFamily = (f: Family) =>
  Object.hasOwn(moments, f.when) && Object.hasOwn(conditions, f.condition)
export const familyKey = (f: Family) => f.when + '.' + f.condition
export const creatureOnly = (f: Family) => !!moments[f.when].creature
export function familyText(f: Family) {
  const condition = conditions[f.condition].text
  return 'Once per turn, when ' + moments[f.when].text + (condition ? ', if ' + condition : '')
}
export function familyTriggers(f: Family, g: Game, p: Side, u: Unit, e: Event) {
  return moments[f.when].matches(g, p, u, e) && conditions[f.condition].matches(g, p, u, e)
}
