import type { Card, Rule, School } from './world'
import { parseMechanic, readyFor, type Mechanic, type Timing } from './mechanic'
import { cardType, pips, legendary, hasUndertow } from './edition'

export type CombatAction =
  | { type: 'cast'; index: number; target?: string; lands?: number[] }
  | { type: 'pass' }
  | { type: 'attack'; attackers: string[] }
  | { type: 'block'; blocks: Record<string, string> }
  | { type: 'concede' }

export interface Unit {
  id: string
  card: Card
  attack: number
  health: number
  maxHealth: number
  tapped: boolean
  sick: boolean
  frozen: number
  ward: boolean
}

export interface SideView {
  id: string
  name: string
  life: number
  mana: number
  maxMana: number
  lands: Card[]
  spent: number[]
  landPlayed: boolean
  creatureCast?: boolean
  mechanicUsed?: boolean
  nonlandCasts?: number
  permanents: Card[]
  handSize: number
  deckSize: number
  units: Unit[]
  grave: Card[]
  fatigue: number
}

// A public timeline. Draws include a count only. All card references here must
// already be face up, including a unit which disappears before the next poll.
export interface BattleEvent {
  seq: number
  type:
    | 'queue'
    | 'pass'
    | 'fizzle'
    | 'clash'
    | 'cast'
    | 'land'
    | 'draw'
    | 'mana'
    | 'attack'
    | 'postcombat'
    | 'block'
    | 'damage'
    | 'heal'
    | 'shield'
    | 'death'
    | 'freeze'
    | 'grow'
    | 'turn'
    | 'win'
    | 'trigger'
  side: string
  source?: string
  target?: string
  card?: Card
  unit?: Unit
  amount?: number
  before?: number
  after?: number
  indices?: number[]
  first?: boolean
  schoolCount?: number
  text?: string
}
// A casting record is public. Lock its target and place in this turn's
// casting order before either player can respond.
export interface PendingSpell {
  card: Card
  side: string
  target?: string
  first: boolean
  schoolCount: number
}
export interface BattleView {
  mechanic?: Mechanic
  edition?: number
  events: BattleEvent[]
  you: SideView
  foe: SideView
  hand: Card[]
  phase: 'main' | 'block' | 'clash' | 'finished'
  // Older tables have no stack. The last spell resolves first.
  stack?: PendingSpell[]
  passes?: number
  blocks?: Record<string, string>
  // Rule availability belongs to the table. Only the second main has afterCombat.
  postcombat?: boolean
  afterCombat?: boolean
  turn: number
  active: string
  priority: string
  attackers: string[]
  log: string[]
  winner: string | null
}

export const UNIT_LIMIT = 6
// No other move removes a pending spell from the middle of the stack.
// The slot immediately underneath Undertow is its locked target.
export const UNDERTOW = 'undertow'

export function canAttack(unit: Unit) {
  return !unit.sick && !unit.tapped && !unit.frozen && unit.attack > 0
}

export function canBlock(blocker: Unit, attacker: Unit) {
  return (
    !blocker.tapped &&
    !blocker.frozen &&
    (attacker.card.keyword !== 'Flying' ||
      blocker.card.keyword === 'Flying' ||
      blocker.card.keyword === 'Guard')
  )
}

export function worldDamage({ mechanic: m, you }: BattleView) {
  return (
    (m?.reward === 'spark' ? 2 : m?.reward === 'drain' ? 1 : 0) +
    you.units.filter((u) => u.card.signature === 'spark').length
  )
}

// The bot and the pending-block forecast need exactly the same view of
// pre-damage changes. Locked combat already includes the actual reward.
export function combatBonus(b: BattleView, timing: 'attack' | 'block') {
  const { mechanic: m, you, foe } = b
  if (m?.timing !== timing || !readyFor(m, you, foe)) return
  const units = you.units.map((unit) => {
    if (unit.card.signature === 'ward') return { ...unit, ward: true }
    if (unit.card.signature === 'grow')
      return { ...unit, attack: unit.attack + 1, health: unit.health + 1, maxHealth: unit.maxHealth + 1 }
    return unit
  })
  const healing =
    (m.reward === 'mend' ? 3 : m.reward === 'drain' ? 1 : 0) +
    units.filter((u) => u.card.signature === 'mend').length * 2 +
    units.filter((u) => u.card.signature === 'spark' && u.card.keyword === 'Lifesteal').length
  const fatigue = m.reward === 'draw' && you.deckSize === 0 ? you.fatigue + 1 : 0
  return { units, healing, fatigue, wins: worldDamage(b) >= foe.life && healing + you.life > fatigue }
}

export function targets(battle: BattleView, index: number): string[] {
  return legalTargets(battle, battle.hand[index])
}

function legalTargets(battle: BattleView, card: Card): string[] {
  if (!card || (battle.edition === 2 && ['Land', 'Artifact', 'Enchantment'].includes(cardType(card))))
    return []
  const effect = card.effect
  if (effect === 'burn') return [battle.foe.id, ...battle.foe.units.map((unit) => unit.id)]
  if (effect === 'grow') return battle.you.units.map((unit) => unit.id)
  if (effect === 'frost') {
    const choices = battle.foe.units.filter((unit) => !unit.frozen).map((unit) => unit.id)
    const top = battle.stack?.at(-1)
    if (
      top &&
      top.side === battle.foe.id &&
      hasUndertow(card) &&
      top.card.cost <= battle.you.lands.filter((land) => land.school === 'Tide').length
    )
      choices.push(UNDERTOW)
    return choices
  }
  return []
}

/** Concord rewards a focused draft without ruling out a splash. */
export function castCost(battle: BattleView, index: number): number {
  const card = battle.hand[index]
  if (!card) return Infinity
  if (battle.edition === 2) return card.cost
  const count = battle.you.units.filter((unit) => unit.card.school === card.school).length
  return count >= 2 ? Math.max(card.cost - 1, 1) : card.cost
}

/** Pay school symbols first, then spend spare sources for generic costs.
 * Break ties by preserving colors needed for follow-up plays. */
export function payment(battle: BattleView, index: number): number[] | null {
  const { you, hand } = battle
  const card = hand[index]
  const cost = castCost(battle, index)
  if (!card || cost > you.mana) return null
  if (battle.edition !== 2 || cost === 0) return []
  const slots = you.lands.map((_, i) => i).filter((i) => !you.spent.includes(i))
  if (slots.length < cost) return null
  const matching = (id: number) => you.lands[id].school === card.school
  const required = pips(card)
  const use = slots.filter(matching).slice(0, required)
  if (use.length < required) return null
  const rest = slots.filter((i) => !use.includes(i))
  const available = new Map<School, number>()
  for (const i of rest) {
    const key = you.lands[i].school
    available.set(key, (available.get(key) ?? 0) + 1)
  }
  const followUp = hand.filter(
    (other, j) =>
      j !== index &&
      other.cost > 0 &&
      other.cost <= you.mana - cost &&
      ((battle.phase === 'main' && battle.active === you.id) || cardType(other) === 'Reaction'),
  )
  function score(slot: number) {
    const school = you.lands[slot].school
    const count = available.get(school)!
    const lost = followUp.filter((other) => other.school === school && pips(other) === count).length
    return count - lost * 20
  }
  while (use.length < cost) {
    let best = 0
    for (let i = 1; i < rest.length; i++) if (score(rest[i]) > score(rest[best])) best = i
    const slot = rest.splice(best, 1)[0]
    use.push(slot)
    const key = you.lands[slot].school
    available.set(key, available.get(key)! - 1)
  }
  return use
}

export function validPayment(battle: BattleView, index: number, lands: number[]) {
  const { you } = battle
  const card = battle.hand[index]
  if (
    !battle.stack ||
    !card ||
    cardType(card) === 'Land' ||
    !Array.isArray(lands) ||
    lands.length !== card.cost ||
    lands.length > you.mana ||
    new Set(lands).size !== lands.length
  )
    return false
  let matching = 0
  for (const slot of lands) {
    if (!Number.isInteger(slot) || !you.lands[slot] || you.spent.includes(slot)) return false
    if (you.lands[slot].school === card.school) matching++
  }
  return matching >= pips(card)
}

export function responding(battle: Pick<BattleView, 'phase' | 'stack'>) {
  return !!battle.stack?.length || battle.phase === 'clash'
}

export function canCast(battle: BattleView, index: number) {
  const { you, hand, phase, priority } = battle
  const card = hand[index]
  if (
    !Number.isInteger(index) ||
    !card ||
    you.id !== priority ||
    phase === 'finished' ||
    payment(battle, index) === null
  )
    return false
  if (battle.edition === 2) {
    const type = cardType(card)
    if ((phase === 'block' || responding(battle)) && type !== 'Reaction') return false
    if (type === 'Land') return !you.landPlayed
    if (type === 'Artifact' || type === 'Enchantment') return true
  }
  if (card.kind === 'creature') return phase === 'main' && you.units.length < UNIT_LIMIT
  if (card.effect === 'rally' && !you.units.length) return false
  if (card.effect === 'blast' && !battle.foe.units.length) return false
  if (card.effect === 'grow' || card.effect === 'frost') return targets(battle, index).length > 0
  return true
}

interface Side extends Omit<SideView, 'handSize' | 'deckSize' | 'creatureCast'> {
  deck: Card[]
  hand: Card[]
  counts: Partial<Record<School | 'creature' | 'spell', number>>
}
export interface Duel extends Omit<BattleView, 'you' | 'foe' | 'hand'> {
  sides: [Side, Side]
  serial: number
  rule: Rule
}

type Entrant = { id: string; name: string; deck: Card[] }

/** The incoming deck is already shuffled. Keep its relative order, drawing
 * three lands and four nonlands with at least one early play when possible. */
function opening(deck: Card[]) {
  const lands: number[] = [],
    spells: number[] = []
  deck.forEach((c, i) => (cardType(c) === 'Land' ? lands : spells).push(i))
  const matches = (i: number) => lands.filter((j) => deck[j].school === deck[i].school)
  const early = spells.find((i) => {
    const c = deck[i]
    const conditional =
      ['Reaction', 'Ritual'].includes(cardType(c)) &&
      ['grow', 'frost', 'rally', 'blast'].includes(c.effect ?? '')
    return !conditional && c.cost <= 3 && matches(i).length >= pips(c)
  })
  const hand = spells.slice(0, 4)
  if (early !== undefined && !hand.includes(early)) hand[3] = early
  const sources = new Set<number>()
  for (const i of [early, ...hand]) {
    if (i === undefined) continue
    const available = matches(i).slice(0, pips(deck[i]))
    for (const slot of available) if (sources.size < 3) sources.add(slot)
  }
  for (const slot of lands) if (sources.size < 3) sources.add(slot)
  const keep = new Set([...hand, ...sources])
  return { hand: deck.filter((_, i) => keep.has(i)), deck: deck.filter((_, i) => !keep.has(i)) }
}

export function beginDuel(
  a: Entrant,
  b: Entrant,
  rule: Rule,
  edition?: number,
  postcombat = false,
  responses = false,
  mechanic?: Mechanic,
): Duel {
  function side({ id, name, deck }: Entrant): Side {
    return {
      id,
      name,
      life: edition === 2 ? 20 : 18,
      mana: 0,
      maxMana: 0,
      ...(edition === 2 ? opening(deck) : { hand: deck.slice(0, 5), deck: deck.slice(5) }),
      lands: [],
      spent: [],
      landPlayed: false,
      permanents: [],
      units: [],
      grave: [],
      fatigue: 0,
      counts: {},
    }
  }
  const design = edition === 2 && mechanic ? parseMechanic(mechanic) : undefined
  if (edition === 2 && mechanic && !design) throw Error('Invalid world mechanic.')
  const duel: Duel = {
    ...(design && { mechanic: design }),
    sides: [side(a), side(b)],
    events: [],
    edition,
    ...(edition === 2 && postcombat ? { postcombat: true } : {}),
    ...(edition === 2 && responses ? { stack: [], passes: 0 } : {}),
    serial: 0,
    phase: 'main',
    turn: 1,
    rule,
    active: a.id,
    priority: a.id,
    attackers: [],
    winner: null,
    log: [a.name + ' plays first.'],
  }
  if (edition !== 2) duel.sides[0].maxMana = duel.sides[0].mana = 1
  emit(duel, duel.sides[0], 'turn', { after: 1 })
  return duel
}

function getSides(duel: Duel, id: string): [Side, Side] {
  const [a, b] = duel.sides
  if (a.id === id) return [a, b]
  if (b.id === id) return [b, a]
  throw Error('You are not in this duel.')
}

export function duelView(duel: Duel, id: string): BattleView {
  const { phase, turn, priority, attackers, active, winner, log } = duel
  const [you, foe] = getSides(duel, id)
  function visible({ hand, deck, counts, ...side }: Side): SideView {
    return {
      ...side,
      lands: side.lands ?? [],
      spent: side.spent ?? [],
      landPlayed: side.landPlayed ?? false,
      creatureCast: !!counts?.creature,
      ...(duel.mechanic && { nonlandCasts: (counts.creature ?? 0) + (counts.spell ?? 0) }),
      permanents: side.permanents ?? [],
      handSize: hand.length,
      deckSize: deck.length,
    }
  }
  return {
    phase,
    edition: duel.edition,
    ...(duel.mechanic && { mechanic: duel.mechanic }),
    ...(duel.postcombat ? { postcombat: true, afterCombat: !!duel.afterCombat } : {}),
    ...(duel.stack ? { stack: duel.stack, passes: duel.passes, blocks: duel.blocks } : {}),
    events: duel.events ?? [],
    turn,
    active,
    priority,
    attackers,
    log,
    winner,
    you: visible(you),
    foe: visible(foe),
    hand: you.hand,
  }
}

function note(duel: Duel, text: string) {
  if (duel.log.length >= 40) duel.log.shift()
  duel.log.push(text)
}

function emit(
  duel: Duel,
  side: Side,
  type: BattleEvent['type'],
  details: Partial<Omit<BattleEvent, 'type' | 'seq' | 'side'>> = {},
) {
  const history = (duel.events ??= [])
  const seq = (history.at(-1)?.seq ?? 0) + 1
  if (history.length >= 64) history.shift()
  history.push({ seq, type, side: side.id, ...details })
  if (details.text) note(duel, details.text)
}

function life(duel: Duel, side: Side, change: number, source?: string) {
  if (!change) return
  side.life += change
  emit(duel, side, change < 0 ? 'damage' : 'heal', {
    source,
    target: side.id,
    amount: Math.abs(change),
    before: side.life - change,
    after: side.life,
  })
}

function finish(duel: Duel, winner: Side) {
  duel.phase = 'finished'
  delete duel.afterCombat
  if (duel.stack) {
    for (const pending of duel.stack) getSides(duel, pending.side)[0].grave.push(pending.card)
    duel.stack = []
    duel.passes = 0
    delete duel.blocks
  }
  duel.winner = winner.id
  duel.priority = ''
  duel.attackers = []
  emit(duel, winner, 'win', { text: winner.name + ' wins the duel.' })
}

function draw(duel: Duel, side: Side, count: number) {
  for (let n = 0; n < count; n++) {
    const card = side.deck.shift()
    if (card) {
      side.hand.push(card)
      emit(duel, side, 'draw', { amount: 1, before: side.hand.length - 1, after: side.hand.length })
    } else {
      life(duel, side, -++side.fatigue)
      note(duel, side.name + ' takes ' + side.fatigue + ' fatigue damage.')
    }
  }
}

function mana(duel: Duel, side: Side, amount: number, indices: number[] = []) {
  const before = side.mana
  side.mana += amount
  if (amount !== 0) emit(duel, side, 'mana', { before, after: side.mana, amount, indices })
}

// The old rule key is retained in the archive for world generation. Only one
// rule system may award bonuses in any given match.
function legacyRule(duel: Duel, rule: Rule) {
  return !duel.mechanic && duel.rule === rule
}

function twinMoons(duel: Duel, side: Side) {
  if (legacyRule(duel, 'tide') && [3, 6].includes(side.maxMana)) {
    emit(duel, side, 'trigger', { text: 'Twin Moons gives ' + side.name + ' an extra draw.' })
    draw(duel, side, 1)
  }
}

function endTurn(duel: Duel) {
  const [previous, next] = getSides(duel, duel.active)
  for (const side of duel.sides) {
    side.counts = {}
    delete side.mechanicUsed
    for (const unit of side.units) {
      unit.health = unit.maxHealth
      if (side === previous && unit.frozen > 0) unit.frozen--
      if (side === next) unit.sick = unit.tapped = false
    }
  }
  duel.phase = 'main'
  delete duel.afterCombat
  duel.priority = duel.active = next.id
  duel.attackers = []
  duel.turn++
  emit(duel, next, 'turn', { before: duel.turn - 1, after: duel.turn })
  if (duel.edition === 2) {
    next.landPlayed = false
    mana(duel, next, next.lands.length - next.mana, next.spent)
    next.spent = []
  } else {
    next.maxMana = Math.min(10, next.maxMana + 1)
    const bonus = duel.turn === 2 || duel.turn === 4 ? 1 : 0
    mana(duel, next, next.maxMana + bonus - next.mana)
    if (bonus) note(duel, next.name + ' gains 1 bonus Flux for going second.')
  }
  draw(duel, next, 1)
  if (duel.edition === 2 && duel.turn === 2) {
    emit(duel, next, 'trigger', { text: next.name + ' draws an extra card for going second.' })
    draw(duel, next, 1)
  }
  if (duel.edition !== 2) twinMoons(duel, next)
  if (next.life <= 0) finish(duel, previous)
}

function growth(duel: Duel, side: Side, unit: Unit, amount: number) {
  unit.attack += amount
  unit.maxHealth += amount
  unit.health += amount
  emit(duel, side, 'grow', {
    target: unit.id,
    amount,
    before: unit.attack - amount,
    after: unit.attack,
  })
}

// All event handlers are closed over the engine's fixed reward vocabulary.
// Set the latch before paying out. Rewards and creature bonuses are not casts.
function triggerWorld(duel: Duel, timing: Timing, ...actors: Side[]) {
  const m = duel.mechanic
  if (!m || m.timing !== timing) return
  // Simultaneous casualties share a condition snapshot. One player's reward
  // must never change whether the other player earned the same death trigger.
  const eligible = actors.filter((side) => readyFor(m, side, getSides(duel, side.id)[1]))
  for (const side of eligible) {
    const foe = getSides(duel, side.id)[1]
    side.mechanicUsed = true
    const label = m.name + ' · ' + side.name
    switch (m.reward) {
      case 'draw':
        emit(duel, side, 'trigger', { text: label + ' draws a card.' })
        draw(duel, side, 1)
        break
      case 'mend':
        emit(duel, side, 'trigger', { text: label + ' gains 3 life.' })
        life(duel, side, 3, side.id)
        break
      case 'spark':
        emit(duel, side, 'trigger', { text: label + ' deals 2 damage to ' + foe.name + '.' })
        life(duel, foe, -2, side.id)
        break
      case 'drain':
        emit(duel, side, 'trigger', {
          text: label + ' deals 1 damage to ' + foe.name + ' and gains 1 life.',
        })
        life(duel, foe, -1, side.id)
        life(duel, side, 1, side.id)
        break
    }
    for (const u of side.units) {
      const source = { source: u.id, card: u.card }
      const title = m.name + ' · ' + u.card.name
      switch (u.card.signature) {
        case 'grow':
          emit(duel, side, 'trigger', { ...source, target: u.id, text: title + ' gets +1/+1.' })
          growth(duel, side, u, 1)
          break
        case 'ward':
          if (u.ward) break
          u.ward = true
          emit(duel, side, 'trigger', {
            ...source,
            target: u.id,
            unit: { ...u },
            text: title + ' gains Shield.',
          })
          break
        case 'spark':
          emit(duel, side, 'trigger', {
            ...source,
            target: foe.id,
            text: title + ' deals 1 damage to ' + foe.name + '.',
          })
          life(duel, foe, -1, u.id)
          if (u.card.keyword === 'Lifesteal') life(duel, side, 1, u.id)
          break
        case 'mend':
          emit(duel, side, 'trigger', {
            ...source,
            target: side.id,
            text: title + ' gives ' + side.name + ' 2 life.',
          })
          life(duel, side, 2, u.id)
          break
      }
    }
  }
}

function hurt(duel: Duel, side: Side, unit: Unit, damage: number, source: string, venom = false): number {
  if (damage <= 0) return 0
  if (unit.ward) {
    unit.ward = false
    emit(duel, side, 'shield', {
      source,
      target: unit.id,
      amount: damage,
      text: unit.card.name + '’s shield breaks.',
    })
    return 0
  }
  const before = unit.health
  unit.health = venom ? 0 : unit.health - damage
  emit(duel, side, 'damage', {
    source,
    target: unit.id,
    amount: damage,
    before,
    after: Math.max(unit.health, 0),
  })
  return damage
}

function clearDead(duel: Duel) {
  const lastWords: [Side, Unit][] = []
  const bereaved: Side[] = []
  for (const side of duel.sides) {
    const count = side.units.length
    side.units = side.units.filter((unit) => {
      if (unit.health > 0) return true
      emit(duel, side, 'death', {
        target: unit.id,
        card: unit.card,
        text: unit.card.name + ' falls.',
      })
      side.grave.push(unit.card)
      if (duel.edition === 2 && unit.card.art === 14) lastWords.push([side, unit])
      return false
    })
    if (side.units.length < count) bereaved.push(side)
  }
  // All casualties leave together before any death triggers resolve.
  if (bereaved.length) triggerWorld(duel, 'fall', ...bereaved)
  for (const [side, unit] of lastWords) {
    emit(duel, side, 'trigger', {
      source: unit.id,
      card: unit.card,
      text: unit.card.name + ' gives ' + side.name + ' two draws.',
    })
    draw(duel, side, 2)
  }
  const [active] = getSides(duel, duel.active)
  duel.attackers = duel.attackers.filter((id) =>
    active.units.some((unit) => unit.id === id && !unit.frozen),
  )
}

function summon(duel: Duel, caster: Side, card: Card, first: boolean) {
  const unit: Unit = {
    id: 'u' + ++duel.serial,
    card,
    attack: card.power,
    health: card.health,
    maxHealth: card.health,
    tapped: false,
    sick: card.keyword !== 'Haste',
    frozen: 0,
    ward: card.keyword === 'Shield' || (legacyRule(duel, 'mist') && first),
  }
  emit(duel, caster, 'cast', {
    source: unit.id,
    unit: { ...unit },
    card,
    text: duel.stack ? card.name + ' enters the battlefield.' : caster.name + ' casts ' + card.name + '.',
  })
  if (first && legacyRule(duel, 'bloom')) {
    emit(duel, caster, 'trigger', {
      target: unit.id,
      text: 'Heartwood gives ' + card.name + ' +1/+1.',
    })
    growth(duel, caster, unit, 1)
  }
  if (first && legacyRule(duel, 'mist') && card.keyword !== 'Shield')
    emit(duel, caster, 'trigger', {
      target: unit.id,
      text: 'Silver Veil shields ' + card.name + '.',
    })
  caster.units.push(unit)
  triggerWorld(duel, 'enter', caster)
  if (duel.edition === 2) {
    if (first)
      for (const relic of caster.permanents) {
        if (cardType(relic) !== 'Artifact') continue
        emit(duel, caster, 'trigger', {
          target: unit.id,
          card: relic,
          text: `${card.name} is the first creature ${caster.name} cast this turn. ${relic.name} gives it +1/+1.`,
        })
        growth(duel, caster, unit, 1)
      }
    if (card.art === 13) {
      emit(duel, caster, 'trigger', {
        source: unit.id,
        card,
        text: card.name + ' restores ' + caster.units.length + ' life.',
      })
      life(duel, caster, caster.units.length, unit.id)
    }
    if (legendary(card) && caster.units.length > 1) {
      emit(duel, caster, 'trigger', {
        source: unit.id,
        card,
        text: card.name + ' gives its allies +1/+1.',
      })
      for (const ally of caster.units) if (ally !== unit) growth(duel, caster, ally, 1)
    }
  }
}

function enchantmentHit(duel: Duel, caster: Side, foe: Side, card: Card) {
  emit(duel, caster, 'trigger', {
    card,
    target: foe.id,
    text: card.name + ' hits ' + foe.name + ' for 1.',
  })
  life(duel, foe, -1, caster.id)
}

function enchantments(duel: Duel, caster: Side, foe: Side) {
  if (duel.edition !== 2 || duel.active !== caster.id) return
  for (const card of caster.permanents)
    if (cardType(card) === 'Enchantment') enchantmentHit(duel, caster, foe, card)
}

function resolveSpell(
  duel: Duel,
  caster: Side,
  foe: Side,
  card: Card,
  chosen: Unit | undefined,
  schoolCount: number,
) {
  const type = duel.edition === 2 ? cardType(card) : null
  if (type === 'Artifact' || type === 'Enchantment') caster.permanents.push(card)
  if (type === 'Enchantment' && duel.stack) enchantmentHit(duel, caster, foe, card)
  if (!duel.stack) enchantments(duel, caster, foe)
  if (type === 'Artifact') {
    emit(duel, caster, 'trigger', {
      card,
      text: card.name + ' gives ' + caster.name + ' an extra draw.',
    })
    draw(duel, caster, 1)
  } else if (type !== 'Enchantment') {
    const amount = card.amount ?? 1
    switch (card.effect) {
      case 'burn':
        if (chosen) hurt(duel, foe, chosen, amount, caster.id)
        else life(duel, foe, -amount, caster.id)
        break
      case 'heal':
        life(duel, caster, amount, caster.id)
        break
      case 'draw':
        draw(duel, caster, amount)
        break
      case 'grow':
        growth(duel, caster, chosen!, amount)
        break
      case 'frost':
        chosen!.frozen = amount
        emit(duel, foe, 'freeze', { source: caster.id, target: chosen!.id, amount })
        break
      case 'siphon':
        life(duel, foe, -amount, caster.id)
        life(duel, caster, amount, caster.id)
        break
      case 'rally':
        caster.units.forEach((unit) => growth(duel, caster, unit, amount))
        break
      case 'blast':
        foe.units.forEach((unit) => hurt(duel, foe, unit, amount, caster.id))
        break
      default:
        throw Error('Unknown spell effect.')
    }
    caster.grave.push(card)
    if (duel.edition === 2 && legendary(card)) {
      const landPlayed = caster.landPlayed && caster.lands.at(-1)?.school === card.school
      const draws = schoolCount - 1 + Number(landPlayed)
      if (draws) {
        emit(duel, caster, 'trigger', {
          card,
          text: card.name + ' draws ' + draws + ' for ' + caster.name + '.',
        })
        draw(duel, caster, draws)
      }
    }
  }
}

function castBonuses(duel: Duel, caster: Side, foe: Side, { card, first, schoolCount }: PendingSpell) {
  if (card.kind === 'spell' && first && legacyRule(duel, 'embers')) {
    emit(duel, caster, 'trigger', { target: foe.id, text: 'Starfall hits ' + foe.name + ' for 2.' })
    life(duel, foe, -2, caster.id)
  }
  if (legacyRule(duel, 'echo') && schoolCount === 2) {
    emit(duel, caster, 'trigger', { text: 'Resonance gives ' + caster.name + ' an extra draw.' })
    draw(duel, caster, 1)
  }
}

function checkLife(duel: Duel, caster: Side, foe: Side) {
  if (caster.life <= 0) finish(duel, foe)
  else if (foe.life <= 0) finish(duel, caster)
}

function resolvePending(duel: Duel, pending: PendingSpell, legacyText?: string) {
  const { side, card, target, first, schoolCount } = pending
  const [caster, foe] = getSides(duel, side)
  if (target && !legalTargets(duelView(duel, side), card).includes(target)) {
    caster.grave.push(card)
    emit(duel, caster, 'fizzle', {
      card,
      target,
      text: card.name + ' has no legal target and goes to the discard pile.',
    })
    return
  }
  if (target === UNDERTOW) {
    const stopped = duel.stack!.pop()!
    caster.grave.push(card)
    foe.grave.push(stopped.card)
    emit(duel, caster, 'cast', { source: caster.id, target, card, text: card.name + ' resolves.' })
    emit(duel, foe, 'fizzle', {
      source: UNDERTOW,
      card: stopped.card,
      target: stopped.target,
      text: 'Undertow counters ' + stopped.card.name + '. It goes to the discard pile.',
    })
    return
  }
  if (card.kind === 'creature') summon(duel, caster, card, first)
  else {
    const chosen = [...caster.units, ...foe.units].find((unit) => unit.id === target)
    emit(duel, caster, 'cast', {
      source: caster.id,
      target,
      card,
      text: legacyText ?? card.name + ' resolves.',
    })
    resolveSpell(duel, caster, foe, card, chosen, schoolCount)
  }
  if (!duel.stack) castBonuses(duel, caster, foe, pending)
  clearDead(duel)
  checkLife(duel, caster, foe)
}

// Two consecutive passes resolve only the top spell, or deal combat damage
// on an empty stack after blocks. Every resolution opens a fresh decision.
function passPriority(duel: Duel) {
  if (!duel.passes) {
    duel.passes = 1
    duel.priority = getSides(duel, duel.priority)[1].id
    return
  }
  duel.passes = 0
  const top = duel.stack!.pop()
  if (!top) return combatDamage(duel, duel.blocks!)
  resolvePending(duel, top)
  if (duel.winner) return
  // With no pending spells, a defender resumes declaring blocks.
  duel.priority =
    !duel.stack!.length && duel.phase === 'block' ? getSides(duel, duel.active)[1].id : duel.active
}

function advanceResponses(duel: Duel) {
  while (responding(duel)) {
    const current = duelView(duel, duel.priority)
    if (current.hand.some((c, i) => cardType(c) === 'Reaction' && canCast(current, i))) return
    passPriority(duel)
  }
}

function cast(duel: Duel, caster: Side, foe: Side, action: Extract<CombatAction, { type: 'cast' }>) {
  const current = duelView(duel, caster.id)
  const { index, target } = action
  if (!canCast(current, index)) throw Error('You cannot play that card now.')
  const allowed = targets(current, index)
  if (allowed.length ? !target || !allowed.includes(target) : target != null)
    throw Error('Choose a valid target.')
  const cost = castCost(current, index)
  if (action.lands !== undefined && !validPayment(current, index, action.lands))
    throw Error('Choose unspent lands that match the cost.')
  const paid = action.lands ?? payment(current, index)!
  const card = caster.hand.splice(index, 1)[0]
  const modern = duel.edition === 2
  const chosen = [...caster.units, ...foe.units].find((unit) => unit.id === target)
  const land = modern && cardType(card) === 'Land'
  const text =
    caster.name +
    (land ? ' plays ' : ' casts ') +
    card.name +
    (target === UNDERTOW
      ? ' to counter ' + duel.stack!.at(-1)!.card.name
      : target
        ? ' on ' + (chosen?.card.name ?? foe.name)
        : '') +
    '.'
  if (land) {
    caster.lands.push(card)
    caster.landPlayed = true
    caster.maxMana = caster.lands.length
    const indices = [caster.lands.length - 1]
    emit(duel, caster, 'land', { source: caster.id, card, indices, text })
    mana(duel, caster, 1, indices)
    twinMoons(duel, caster)
    triggerWorld(duel, 'land', caster)
    checkLife(duel, caster, foe)
    return
  }
  if (modern) caster.spent.push(...paid)
  mana(duel, caster, -cost, paid)
  const kindCount = (caster.counts[card.kind] = (caster.counts[card.kind] ?? 0) + 1)
  const schoolCount = (caster.counts[card.school] = (caster.counts[card.school] ?? 0) + 1)
  const pending = { side: caster.id, card, target, first: kindCount === 1, schoolCount }
  if (duel.stack) {
    duel.stack.push(pending)
    emit(duel, caster, 'queue', {
      source: caster.id,
      card,
      target,
      text,
      first: pending.first,
      schoolCount,
    })
  }
  if (duel.mechanic) {
    if (card.kind === 'spell') triggerWorld(duel, 'spell', caster)
    if ((caster.counts.creature ?? 0) + (caster.counts.spell ?? 0) === 2)
      triggerWorld(duel, 'second', caster)
    if (duel.stack && duel.stack.length > 1) triggerWorld(duel, 'answer', caster)
  }
  if (!duel.stack) return resolvePending(duel, pending, text)
  // Cast triggers happen once even if the target disappears before resolution.
  if (card.kind === 'spell') enchantments(duel, caster, foe)
  castBonuses(duel, caster, foe, pending)
  checkLife(duel, caster, foe)
  if (duel.winner) return
  // Announcing a spell yields to the opponent. Passing back resolves it.
  duel.passes = 1
  duel.priority = foe.id
  advanceResponses(duel)
}

function attack(duel: Duel, attackers: string[]) {
  const [you, foe] = getSides(duel, duel.active)
  if (!Array.isArray(attackers)) throw Error('Choose ready attackers only.')
  if (duel.afterCombat && attackers.length) throw Error('You already had combat this turn.')
  const ready = you.units.filter((unit) => canAttack(unit) && attackers.includes(unit.id))
  if (ready.length !== attackers.length) throw Error('Choose ready attackers only.')
  if (!ready.length) return endTurn(duel)
  duel.phase = 'block'
  duel.attackers = ready.map((unit) => unit.id)
  duel.priority = foe.id
  for (const unit of ready) {
    unit.tapped = unit.card.keyword !== 'Vigilance'
    emit(duel, you, 'attack', {
      source: unit.id,
      target: foe.id,
      card: unit.card,
      amount: unit.attack,
    })
  }
  note(duel, you.name + ' attacks with ' + ready.map((unit) => unit.card.name).join(', ') + '.')
  triggerWorld(duel, 'attack', you)
  checkLife(duel, you, foe)
  if (duel.winner) return
  const defender = duelView(duel, foe.id)
  if (
    !ready.some((unit) => foe.units.some((b) => canBlock(b, unit))) &&
    !foe.hand.some((_, i) => canCast(defender, i))
  )
    block(duel, {})
}

function block(duel: Duel, blocks: Record<string, string>) {
  const [you, foe] = getSides(duel, duel.active)
  if (!blocks || typeof blocks !== 'object' || Array.isArray(blocks))
    throw Error('Choose valid blockers.')
  const pairs = new Map(Object.entries(blocks))
  const attackers = you.units.filter((unit) => duel.attackers.includes(unit.id))
  const blockers = new Map(foe.units.map((unit) => [unit.id, unit]))
  if (new Set(pairs.values()).size !== pairs.size) throw Error('Each blocker can defend once.')
  for (const [from, to] of pairs) {
    const attacker = attackers.find((unit) => unit.id === from)
    const blocker = blockers.get(to)
    if (!attacker || !blocker || !canBlock(blocker, attacker)) throw Error('That block is not legal.')
  }
  // All blocks are locked before any damage. Even a defeated defender gets its strike.
  for (const attacker of attackers) {
    const blocker = blockers.get(pairs.get(attacker.id) ?? '')
    if (blocker)
      emit(duel, foe, 'block', {
        source: blocker.id,
        target: attacker.id,
        card: blocker.card,
        text: blocker.card.name + ' blocks ' + attacker.card.name + '.',
      })
  }
  if (pairs.size) {
    triggerWorld(duel, 'block', foe)
    checkLife(duel, foe, you)
    if (duel.winner) return
  }
  if (!duel.stack || !attackers.length) return combatDamage(duel, blocks)
  duel.phase = 'clash'
  duel.blocks = { ...blocks }
  duel.priority = duel.active
  duel.passes = 0
  emit(duel, you, 'clash', {
    text: pairs.size ? 'Blocks are locked. Damage is pending.' : 'No blocks. Damage is pending.',
  })
  advanceResponses(duel)
}

function combatDamage(duel: Duel, blocks: Record<string, string>) {
  const [you, foe] = getSides(duel, duel.active)
  const attackers = you.units.filter((unit) => duel.attackers.includes(unit.id))
  const blockers = new Map(foe.units.filter((unit) => !unit.frozen).map((unit) => [unit.id, unit]))
  delete duel.blocks
  let damage = 0
  for (const attacker of attackers) {
    const assigned = blocks[attacker.id]
    const blocker = blockers.get(assigned)
    // Losing the blocker does not undo a block. Only Trample can carry
    // damage through the vacated lane.
    if (assigned && !blocker && attacker.card.keyword !== 'Trample') continue
    let dealt = attacker.attack
    if (blocker) {
      const excess =
        attacker.card.keyword === 'Trample' ? Math.max(0, attacker.attack - blocker.health) : 0
      dealt =
        hurt(
          duel,
          foe,
          blocker,
          attacker.attack - excess,
          attacker.id,
          attacker.card.keyword === 'Venom',
        ) + excess
      const returned = hurt(
        duel,
        you,
        attacker,
        blocker.attack,
        blocker.id,
        blocker.card.keyword === 'Venom',
      )
      if (blocker.card.keyword === 'Lifesteal') life(duel, foe, returned, blocker.id)
      damage += excess
    } else damage += dealt
    if (attacker.card.keyword === 'Lifesteal') life(duel, you, dealt, attacker.id)
  }
  life(duel, foe, -damage, you.id)
  if (damage) note(duel, foe.name + ' takes ' + damage + ' damage.')
  clearDead(duel)
  if (foe.life <= 0) finish(duel, you)
  else if (you.life <= 0) finish(duel, foe)
  else if (duel.postcombat) {
    // Attacks are spent, but damage, mana, land drops and triggers last through
    // both main phases. Check plays only after all combat death draws resolve.
    duel.phase = 'main'
    duel.afterCombat = true
    duel.attackers = []
    duel.priority = you.id
    const current = duelView(duel, you.id)
    if (!you.hand.some((_, i) => canCast(current, i))) return endTurn(duel)
    emit(duel, you, 'postcombat', { text: you.name + ' begins their second main phase.' })
  } else endTurn(duel)
}

export function fight(duel: Duel, id: string, action: CombatAction) {
  const [you, foe] = getSides(duel, id)
  if (duel.winner) throw Error('The duel has ended.')
  if (action.type === 'concede') {
    note(duel, you.name + ' concedes.')
    return finish(duel, foe)
  }
  if (duel.priority !== id) throw Error('Wait for the other duelist.')
  if (action.type === 'cast') return cast(duel, you, foe, action)
  if (responding(duel)) {
    if (action.type !== 'pass') throw Error('Cast a reaction or pass.')
    emit(duel, you, 'pass', { text: you.name + ' passes.' })
    passPriority(duel)
    return advanceResponses(duel)
  }
  if (action.type === 'attack' && duel.phase === 'main') return attack(duel, action.attackers)
  if (action.type === 'block' && duel.phase === 'block') return block(duel, action.blocks)
  throw Error('That move is not available now.')
}
