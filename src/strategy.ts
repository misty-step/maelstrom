import { type Unit, type BattleView, type CombatAction, canCast, canAttack, canBlock } from './duel'
import type { Card, Rule } from './world'

function merit(card: Card) {
  if (card.kind === 'creature') {
    const trait = {
      Flying: 1.55,
      Shield: 1.35,
      Haste: 0.85,
      Guard: 0.5,
      Venom: 1.1,
      Trample: 0.65,
      Lifesteal: 1.35,
      Vigilance: 1.2,
    }
    return (
      2 +
      0.56 * card.power +
      0.42 * card.health -
      0.65 * card.cost +
      (card.keyword ? trait[card.keyword] : 0)
    )
  }
  const value = {
    burn: 4.7,
    draw: 3,
    frost: 2.6,
    rally: 4.2,
    siphon: 3.3,
    grow: 3.4,
    heal: 1.4,
    blast: 4.6,
  }
  return value[card.effect!] + 0.23 * (card.amount ?? 1) - 0.2 * card.cost
}

function pickValue(card: Card, pool: Card[], rule: Rule) {
  const creatures = pool.filter((c) => c.kind === 'creature')
  const early = creatures.filter((c) => c.cost <= 2).length
  const school = creatures.filter((c) => c.school === card.school).length
  const duplicate = pool.filter((c) => c.id === card.id).length
  const needsUnits = creatures.length < 0.64 * pool.length
  const needsEarly = early < 0.24 * pool.length
  const costly = pool.filter((c) => c.cost >= 5).length
  const unit = card.kind === 'creature'
  return (
    merit(card) +
    Math.min(school, 6) * (rule === 'echo' ? 0.24 : 0.13) -
    duplicate * 0.4 +
    (unit && needsUnits ? 1.6 : 0) +
    (unit && needsEarly && card.cost <= 2 ? 1.8 : 0) +
    (unit && (rule === 'bloom' || rule === 'mist') ? 0.45 : 0) +
    (!unit && rule === 'embers' ? 0.6 : 0) -
    (card.cost >= 5 && costly >= 4 ? 1.7 : 0) -
    ((card.effect === 'grow' || card.effect === 'rally') && creatures.length < pool.length / 2 ? 0.9 : 0)
  )
}

export function draftChoice(pack: Card[], pool: Card[], rule: Rule) {
  let best = -Infinity,
    choice = 0
  for (let i = 0; i < pack.length; i++) {
    const score = pickValue(pack[i], pool, rule)
    if (score > best) {
      best = score
      choice = i
    }
  }
  return choice
}

/** Allocate early creatures and reliable interaction, then fill gaps by value. */
export function recommend(pool: Card[], rule: Rule): number[] {
  const result: number[] = []
  const chosen: Card[] = []
  function add(predicate: (card: Card) => boolean, minimum: number) {
    while (result.length < 20 && chosen.filter(predicate).length < minimum) {
      let best = -Infinity,
        index = -1
      for (let i = 0; i < pool.length; i++) {
        if (result.includes(i) || !predicate(pool[i])) continue
        const score = pickValue(pool[i], chosen, rule)
        if (score > best) {
          best = score
          index = i
        }
      }
      if (index < 0) break
      result.push(index)
      chosen.push(pool[index])
    }
  }
  add((card) => card.kind === 'creature' && card.cost <= 2, 5)
  add((card) => card.kind === 'creature' && card.cost <= 4, 9)
  add((card) => card.kind === 'creature', 12)
  add((card) => card.effect === 'burn' || card.effect === 'blast' || card.effect === 'frost', 3)
  add(() => true, 20)
  return result.sort((a, b) => a - b)
}

function strength(unit: Unit) {
  return (
    0.85 * unit.attack +
    0.57 * unit.maxHealth +
    (unit.ward ? 1.8 : 0) +
    (unit.card.keyword === 'Flying' || unit.card.keyword === 'Lifesteal' ? 1.2 : 0)
  )
}

function kills(a: Unit, b: Unit) {
  return !b.ward && a.attack > 0 && (a.attack >= b.health || a.card.keyword === 'Venom')
}

function exchange(a: Unit, b: Unit) {
  return (kills(a, b) ? strength(b) : b.ward ? 1.5 : 0) - (kills(b, a) ? strength(a) : a.ward ? 1.5 : 0)
}

function defensivePlan(battle: BattleView) {
  const { you, foe, attackers } = battle
  const enemies = foe.units.filter((u) => attackers.includes(u.id))
  let best = -Infinity,
    bestBlocks: Record<string, string> = {}
  const plan: Record<string, string> = {}
  // At most six creatures on each side. Enumerate all legal assignments so an
  // awkward flying attacker cannot steal the last blocker from a more lethal one.
  function assign(i: number, used: number, remaining: number, score: number) {
    if (i === enemies.length) {
      const total = score + Math.min(0, remaining - 5) * 0.8 + (remaining <= 0 ? -1000 : 0)
      if (total > best) {
        best = total
        bestBlocks = { ...plan }
      }
      return
    }
    const enemy = enemies[i]
    assign(i + 1, used, remaining - enemy.attack, score)
    for (let j = 0; j < you.units.length; j++) {
      const defender = you.units[j]
      if (used & (1 << j) || !canBlock(defender, enemy)) continue
      const overflow = enemy.card.keyword === 'Trample' ? Math.max(0, enemy.attack - defender.health) : 0
      const gain = defender.card.keyword === 'Lifesteal' && !enemy.ward ? defender.attack : 0
      plan[enemy.id] = defender.id
      assign(
        i + 1,
        used | (1 << j),
        remaining - overflow + gain,
        score + 0.72 * (enemy.attack - overflow + gain) + exchange(defender, enemy),
      )
      delete plan[enemy.id]
    }
  }
  assign(0, 0, you.life, 0)
  return bestBlocks
}

/** Uses the same redacted information a player sees. */
export function botMove(battle: BattleView): CombatAction {
  const { you, foe, hand, phase, attackers } = battle
  let best = 0.01,
    play: CombatAction | null = null
  const consider = (index: number, score: number, target?: string) => {
    if (score > best) {
      best = score
      play = { type: 'cast', index, target }
    }
  }
  hand.forEach((card, index) => {
    if (!canCast(battle, index)) return
    const n = card.amount ?? 1
    if (card.kind === 'creature') return consider(index, merit(card) + card.cost * 0.55)
    switch (card.effect) {
      case 'siphon':
        return consider(index, foe.life <= n ? 100 : you.life <= 7 ? 7 : 2)
      case 'burn':
        consider(index, foe.life <= n ? 100 : foe.life <= 6 ? 3 : you.deckSize < 5 ? 1 : 0, foe.id)
        for (const enemy of foe.units) {
          if (!enemy.ward && enemy.health <= n)
            consider(index, 4 + strength(enemy) + (attackers.includes(enemy.id) ? 3 : 0), enemy.id)
        }
        break
      case 'frost':
        for (const enemy of foe.units) {
          if (!enemy.frozen && (phase === 'main' ? !enemy.tapped : attackers.includes(enemy.id)))
            consider(index, 0.7 * strength(enemy) + (phase === 'block' ? 3 : 0), enemy.id)
        }
        break
      case 'heal':
        return consider(index, you.life < 7 ? 7 : 1)
      case 'rally':
        return consider(index, you.units.length >= 2 ? 3 + you.units.length : 1)
      case 'draw':
        return consider(index, you.deckSize >= n + 2 ? 3 : 0)
      case 'grow':
        for (const ally of you.units) {
          const use = phase === 'block' ? !ally.tapped : canAttack(ally)
          consider(
            index,
            !use ? 1 : ally.card.keyword === 'Flying' || ally.card.keyword === 'Lifesteal' ? 6 : 4,
            ally.id,
          )
        }
        break
      case 'blast':
        consider(
          index,
          foe.units.reduce((value, u) => value + (u.ward ? 0.8 : u.health <= n ? strength(u) : 0), 0),
        )
        break
    }
  })
  if (play) return play
  if (phase === 'block') return { type: 'block', blocks: defensivePlan(battle) }
  const ready = you.units.filter(canAttack)
  const blockers = foe.units.filter((unit) => !unit.tapped && !unit.frozen)
  const overwhelming = ready.length > blockers.length + 1
  const attack = ready.filter((unit) => {
    if (overwhelming || foe.life <= 3 || you.deckSize <= 2) return true
    const trades = blockers.filter((b) => canBlock(b, unit)).map((b) => exchange(unit, b))
    return (
      !trades.length ||
      Math.min(...trades) >= -1.2 ||
      (unit.card.keyword === 'Trample' && unit.attack >= 4)
    )
  })
  return { type: 'attack', attackers: attack.map((unit) => unit.id) }
}
