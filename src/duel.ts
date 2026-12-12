import type { Card, Rule, School } from './world'

export type CombatAction =
  | { type: 'cast'; index: number; target?: string }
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
  handSize: number
  deckSize: number
  units: Unit[]
  grave: Card[]
  fatigue: number
}

export interface BattleView {
  you: SideView
  foe: SideView
  hand: Card[]
  phase: 'main' | 'block' | 'finished'
  turn: number
  active: string
  priority: string
  attackers: string[]
  log: string[]
  winner: string | null
}

export const UNIT_LIMIT = 6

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

export function targets(battle: BattleView, index: number): string[] {
  const effect = battle.hand[index]?.effect
  if (effect === 'burn') return [battle.foe.id, ...battle.foe.units.map((unit) => unit.id)]
  if (effect === 'grow') return battle.you.units.map((unit) => unit.id)
  if (effect === 'frost') return battle.foe.units.filter((unit) => !unit.frozen).map((unit) => unit.id)
  return []
}

/** Concord rewards a focused draft without ruling out a splash. */
export function castCost(battle: BattleView, index: number): number {
  const card = battle.hand[index]
  if (!card) return Infinity
  const count = battle.you.units.filter((unit) => unit.card.school === card.school).length
  return count >= 2 ? Math.max(card.cost - 1, 1) : card.cost
}

export function canCast(battle: BattleView, index: number) {
  const { you, hand, phase, priority } = battle
  const card = hand[index]
  if (
    !Number.isInteger(index) ||
    !card ||
    you.id !== priority ||
    phase === 'finished' ||
    castCost(battle, index) > you.mana
  )
    return false
  if (card.kind === 'creature') return phase === 'main' && you.units.length < UNIT_LIMIT
  if (card.effect === 'rally' && !you.units.length) return false
  if (card.effect === 'blast' && !battle.foe.units.length) return false
  if (card.effect === 'grow' || card.effect === 'frost') return targets(battle, index).length > 0
  return true
}

interface Side extends Omit<SideView, 'handSize' | 'deckSize'> {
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

export function beginDuel(a: Entrant, b: Entrant, rule: Rule): Duel {
  function side({ id, name, deck }: Entrant): Side {
    return {
      id,
      name,
      life: 18,
      mana: 0,
      maxMana: 0,
      hand: deck.slice(0, 5),
      deck: deck.slice(5),
      units: [],
      grave: [],
      fatigue: 0,
      counts: {},
    }
  }
  const duel: Duel = {
    sides: [side(a), side(b)],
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
  duel.sides[0].maxMana = duel.sides[0].mana = 1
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
    return { ...side, handSize: hand.length, deckSize: deck.length }
  }
  return {
    phase,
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

function finish(duel: Duel, winner: Side) {
  duel.phase = 'finished'
  duel.winner = winner.id
  duel.priority = ''
  duel.attackers = []
  note(duel, winner.name + ' wins the duel.')
}

function draw(duel: Duel, side: Side, count: number) {
  for (let n = 0; n < count; n++) {
    const card = side.deck.shift()
    if (card) side.hand.push(card)
    else {
      side.life -= ++side.fatigue
      note(duel, side.name + ' takes ' + side.fatigue + ' fatigue damage.')
    }
  }
}

function endTurn(duel: Duel) {
  const [previous, next] = getSides(duel, duel.active)
  for (const side of duel.sides) {
    side.counts = {}
    for (const unit of side.units) {
      unit.health = unit.maxHealth
      if (side === previous && unit.frozen > 0) unit.frozen--
      if (side === next) unit.sick = unit.tapped = false
    }
  }
  duel.phase = 'main'
  duel.priority = duel.active = next.id
  duel.attackers = []
  duel.turn++
  next.mana = next.maxMana = Math.min(10, next.maxMana + 1)
  // A temporary second-seat boost leaves the normal mana curve and draw triggers intact.
  if (duel.turn === 2 || duel.turn === 4) {
    next.mana++
    note(duel, next.name + ' gains 1 bonus mana for going second.')
  }
  draw(duel, next, 1)
  if (duel.rule === 'tide' && [3, 6].includes(next.maxMana)) {
    note(duel, 'Twin Moons gives ' + next.name + ' an extra draw.')
    draw(duel, next, 1)
  }
  if (next.life <= 0) finish(duel, previous)
}

function growth(unit: Unit, amount: number) {
  unit.attack += amount
  unit.maxHealth += amount
  unit.health += amount
}

function hurt(unit: Unit, damage: number, venom = false): number {
  if (damage <= 0) return 0
  if (unit.ward) {
    unit.ward = false
    return 0
  }
  unit.health = venom ? 0 : unit.health - damage
  return damage
}

function clearDead(duel: Duel) {
  for (const side of duel.sides) {
    side.units = side.units.filter((unit) => {
      if (unit.health > 0) return true
      note(duel, unit.card.name + ' falls.')
      side.grave.push(unit.card)
      return false
    })
  }
  const [active] = getSides(duel, duel.active)
  duel.attackers = duel.attackers.filter((id) =>
    active.units.some((unit) => unit.id === id && !unit.frozen),
  )
}

function cast(duel: Duel, caster: Side, foe: Side, action: Extract<CombatAction, { type: 'cast' }>) {
  const current = duelView(duel, caster.id)
  const { index, target } = action
  if (!canCast(current, index)) throw Error('You cannot play that card now.')
  const allowed = targets(current, index)
  if (allowed.length ? !target || !allowed.includes(target) : target != null)
    throw Error('Choose a valid target.')
  caster.mana -= castCost(current, index)
  const card = caster.hand.splice(index, 1)[0]
  const kindCount = (caster.counts[card.kind] = (caster.counts[card.kind] ?? 0) + 1)
  const schoolCount = (caster.counts[card.school] = (caster.counts[card.school] ?? 0) + 1)
  const first = kindCount === 1
  const chosen = [...caster.units, ...foe.units].find((unit) => unit.id === target)
  note(
    duel,
    caster.name + ' plays ' + card.name + (target ? ' on ' + (chosen?.card.name ?? foe.name) : '') + '.',
  )
  if (card.kind === 'creature') {
    const unit: Unit = {
      id: 'u' + ++duel.serial,
      card,
      attack: card.power,
      health: card.health,
      maxHealth: card.health,
      tapped: false,
      sick: card.keyword !== 'Haste',
      frozen: 0,
      ward: card.keyword === 'Shield' || (duel.rule === 'mist' && first),
    }
    if (first && duel.rule === 'bloom') growth(unit, 1)
    caster.units.push(unit)
  } else {
    const amount = card.amount ?? 1
    switch (card.effect) {
      case 'burn':
        if (chosen) hurt(chosen, amount)
        else foe.life -= amount
        break
      case 'heal':
        caster.life += amount
        break
      case 'draw':
        draw(duel, caster, amount)
        break
      case 'grow':
        growth(chosen!, amount)
        break
      case 'frost':
        chosen!.frozen = amount
        break
      case 'siphon':
        foe.life -= amount
        caster.life += amount
        break
      case 'rally':
        caster.units.forEach((unit) => growth(unit, amount))
        break
      case 'blast':
        foe.units.forEach((unit) => hurt(unit, amount))
        break
      default:
        throw Error('Unknown spell effect.')
    }
    caster.grave.push(card)
    if (first && duel.rule === 'embers') {
      foe.life -= 2
      note(duel, 'Starfall hits ' + foe.name + ' for 2.')
    }
  }
  if (duel.rule === 'echo' && schoolCount === 2) {
    note(duel, 'Resonance gives ' + caster.name + ' an extra draw.')
    draw(duel, caster, 1)
  }
  clearDead(duel)
  if (caster.life <= 0) finish(duel, foe)
  else if (foe.life <= 0) finish(duel, caster)
}

function attack(duel: Duel, attackers: string[]) {
  const [you, foe] = getSides(duel, duel.active)
  if (!Array.isArray(attackers)) throw Error('Choose ready attackers only.')
  const ready = you.units.filter((unit) => canAttack(unit) && attackers.includes(unit.id))
  if (ready.length !== attackers.length) throw Error('Choose ready attackers only.')
  if (!ready.length) return endTurn(duel)
  duel.phase = 'block'
  duel.attackers = ready.map((unit) => unit.id)
  duel.priority = foe.id
  for (const unit of ready) unit.tapped = unit.card.keyword !== 'Vigilance'
  note(duel, you.name + ' attacks with ' + ready.map((unit) => unit.card.name).join(', ') + '.')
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
  let damage = 0
  for (const attacker of attackers) {
    const blocker = blockers.get(pairs.get(attacker.id) ?? '')
    let dealt = attacker.attack
    if (blocker) {
      const excess =
        attacker.card.keyword === 'Trample' ? Math.max(0, attacker.attack - blocker.health) : 0
      dealt = hurt(blocker, attacker.attack - excess, attacker.card.keyword === 'Venom') + excess
      const returned = hurt(attacker, blocker.attack, blocker.card.keyword === 'Venom')
      if (blocker.card.keyword === 'Lifesteal') foe.life += returned
      damage += excess
      note(duel, blocker.card.name + ' blocks ' + attacker.card.name + '.')
    } else damage += dealt
    if (attacker.card.keyword === 'Lifesteal') you.life += dealt
  }
  foe.life -= damage
  if (damage) note(duel, foe.name + ' takes ' + damage + ' damage.')
  clearDead(duel)
  if (foe.life <= 0) finish(duel, you)
  else endTurn(duel)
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
  if (action.type === 'attack' && duel.phase === 'main') return attack(duel, action.attackers)
  if (action.type === 'block' && duel.phase === 'block') return block(duel, action.blocks)
  throw Error('That move is not available now.')
}
