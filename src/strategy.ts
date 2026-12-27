import {
  type Unit,
  type BattleView,
  type CombatAction,
  canCast,
  payment,
  canAttack,
  combatBonus,
  worldDamage,
  canBlock,
  responding,
  targets,
  UNDERTOW,
} from './duel'
import { SCHOOLS, type Card, type Rule } from './world'
import { cardType, hasUndertow, pips } from './edition'
import { readyFor, type Mechanic, type Timing } from './mechanic'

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

// Grade the actual two-school plans. Spells from authored editions have no
// legacy effect number, so feeding them to merit() would yield NaN.
const interaction = (c: Card) =>
  /destroy target|damage to (any|target)|exile target|counter target|return target .* to its|fight/i.test(
    c.text,
  )
function bellMerit(c: Card) {
  const rarity = { common: 0, uncommon: 0.47, rare: 0.89, mythic: 1.2 }[c.rarity]
  const isLand = cardType(c) === 'Land'
  const body = c.kind === 'creature' ? 0.34 * (c.power + c.health) - 0.59 * c.cost : isLand ? 0.85 : 0
  const keyword = /flying|deathtouch|lifelink|double strike|shield/i.test(c.text) ? 0.45 : 0
  return (
    2.3 +
    (c.invocation ? 0.33 : 0) +
    rarity +
    body +
    keyword +
    (interaction(c) ? 1.14 : 0) -
    Math.max(0, c.cost - 4) * 0.25
  )
}
function bellShortlist(pool: Card[], size: number) {
  let best = -Infinity,
    allowed: number[] = []
  for (let a = 0; a < 5; a++)
    for (let b = a + 1; b < 5; b++) {
      const pair = [SCHOOLS[a], SCHOOLS[b]]
      const lane = 'ETBDA'[a] + 'ETBDA'[b]
      for (const third of SCHOOLS.filter((s) => !pair.includes(s))) {
        const rank = pool
          .map((c, i) => {
            const req = cardType(c) === 'Land' ? [c.school] : (c.symbols ?? [])
            const off = req.filter((s) => !pair.includes(s))
            const penalty = off.some((s) => s !== third)
              ? 12
              : off.length
                ? 2.5 + off.length * 0.6 + (c.cost < 3 ? 1 : 0)
                : 0
            return { i, score: bellMerit(c) + (c.lanes?.includes(lane) ? 0.57 : 0) - penalty }
          })
          .sort((x, y) => y.score - x.score)
        const selected = rank.slice(0, size)
        const n = selected.filter((x) => pool[x.i].kind === 'creature').length
        const early = selected.filter((x) => pool[x.i].kind === 'creature' && pool[x.i].cost <= 2).length
        const score =
          selected.reduce((total, x) => total + x.score, 0) -
          Math.max(0, 14 - n) * 1.3 -
          Math.max(0, 6 - early)
        if (score > best) {
          best = score
          allowed = rank
            .filter((x, j) => j < size || pool[x.i].symbols?.every((s) => pair.includes(s)))
            .map((x) => x.i)
        }
      }
    }
  return new Set(allowed)
}
function modernMerit(card: Card) {
  if (card.bell) return bellMerit(card)
  const type = cardType(card)
  if (type === 'Artifact') return 5.1 - card.cost * 0.48
  if (type === 'Enchantment') return 4.4 - card.cost * 0.54
  const bonus = card.art === 13 ? 1.1 : card.art === 14 ? 1.6 : card.art === 15 ? 1 : 0
  return merit(card) + bonus - Math.max(0, card.cost - 3) * 0.36
}

function synergy(card: Card, m?: Mechanic) {
  if (!m) return 0
  const creature = card.kind === 'creature'
  let score = card.signature ? 1.15 : 0
  if (m.condition === 'company' && creature && card.cost <= 3) score += 0.3
  if (m.timing === 'answer' && cardType(card) === 'Reaction') score += card.cost <= 2 ? 2.6 : 1.5
  if (m.timing === 'second' && card.cost <= 2) score += 0.55
  if (m.timing === 'spell' && !creature) score += 0.7
  if (m.timing === 'enter' && creature) score += 0.45
  if (m.timing === 'fall' && creature && card.art === 14) score += 1
  if (m.timing === 'attack' && (card.keyword === 'Haste' || card.keyword === 'Flying')) score += 0.85
  if (m.timing === 'block' && (card.keyword === 'Guard' || card.keyword === 'Vigilance')) score += 0.85
  return score
}

function pickValue(
  card: Card,
  pool: Card[],
  legacy: Rule,
  modern = false,
  mechanic?: Mechanic,
  evaluate = modernMerit,
) {
  const rule = mechanic || card.bell ? undefined : legacy
  const creatures = pool.filter((c) => c.kind === 'creature')
  const early = creatures.filter((c) => c.cost <= 2).length
  const school = creatures.filter((c) => c.school === card.school).length
  const duplicate = pool.filter((c) => c.id === card.id).length
  const needsUnits = creatures.length < 0.64 * pool.length
  const needsEarly = early < 0.24 * pool.length
  const costly = pool.filter((c) => c.cost >= 5).length
  const unit = card.kind === 'creature'
  return (
    (modern ? evaluate(card) : merit(card)) +
    synergy(card, mechanic) +
    (card.bell
      ? Math.min(1.3, pool.filter((p) => p.lanes?.some((l) => card.lanes?.includes(l))).length * 0.13)
      : 0) +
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

export function draftChoice(
  pack: Card[],
  pool: Card[],
  rule: Rule,
  edition?: number,
  mechanic?: Mechanic,
  evaluate = modernMerit,
) {
  let best = -Infinity,
    choice = 0
  for (let i = 0; i < pack.length; i++) {
    const card = pack[i]
    const modern = edition === 2
    let score = pickValue(card, pool, rule, modern, mechanic, evaluate)
    if (modern) {
      const support = pool.filter((c) => c.school === card.school).length
      // Stay open during early picks, then defend the two schools that can
      // support the most double-symbol spells without forcing a third color.
      const ahead = SCHOOLS.filter((s) => pool.filter((c) => c.school === s).length > support).length
      score += Math.min(support, 5) * 0.18
      if (card.bell && card.symbols?.some((s) => s !== card.school && !pool.some((p) => p.school === s)))
        score -= Math.min(2, pool.length * 0.18)
      if (ahead >= 2) score -= Math.min(2.6, pool.length * 0.18) + 0.4 * (pips(card) - 1)
    }
    if (score > best) {
      best = score
      choice = i
    }
  }
  return choice
}

// Commit to a playable pair *before* filling the curve. If every pair is
// short, complete it from one other school, preferring single-symbol spells
// that can wait for their land. A 45-pick pool always fits three schools.
function shortlist(pool: Card[], size: number, mechanic?: Mechanic) {
  const grade = pool.map((c) => modernMerit(c) + synergy(c, mechanic))
  const splashGrade = grade.map((value, i) => value - (pool[i].cost <= 2 ? 1.5 : 0))
  const groups = SCHOOLS.map((school) =>
    pool
      .flatMap((c, i) => (c.school === school ? [i] : []))
      .sort((a, b) => pips(pool[a]) - pips(pool[b]) || splashGrade[b] - splashGrade[a]),
  )
  let bestTier = Infinity
  let bestScore = -Infinity
  let allowed: Set<number> | undefined
  for (const [i, a] of groups.entries()) {
    for (const b of groups.slice(i + 1)) {
      const main = a.concat(b)
      const missing = Math.max(0, size - main.length)
      if (missing && bestTier === 0) continue
      const options = missing ? groups.filter((g) => g !== a && g !== b && g.length >= missing) : [[]]
      for (const group of options) {
        const splash = group.slice(0, missing)
        const tier = missing === 0 ? 0 : splash.some((j) => pips(pool[j]) === 2) ? 2 : 1
        if (tier > bestTier) continue
        const candidates = main.concat(splash)
        const creatures = candidates.filter((j) => pool[j].kind === 'creature')
        const early = creatures.filter((j) => pool[j].cost <= 2)
        const quality = candidates
          .map((j) => grade[j])
          .sort((x, y) => y - x)
          .slice(0, size)
          .reduce((sum, n) => sum + n, 0)
        const score =
          quality + Math.min(7, early.length) * 1.2 + Math.min(15, creatures.length) - missing * 2
        if (tier < bestTier || score > bestScore) {
          bestTier = tier
          bestScore = score
          allowed = new Set(candidates)
        }
      }
    }
  }
  // A partial draft can still need four or five schools to fill 23 slots.
  return allowed
}

/** Allocate early creatures and reliable interaction, then fill gaps by value. */
export function recommend(pool: Card[], rule: Rule, size = 20, mechanic?: Mechanic): number[] {
  const result: number[] = []
  const chosen: Card[] = []
  const modern = size === 23
  const allowed = pool[0]?.bell
    ? bellShortlist(pool, size)
    : modern
      ? shortlist(pool, size, mechanic)
      : undefined
  function add(predicate: (card: Card) => boolean, minimum: number) {
    while (result.length < size && chosen.filter(predicate).length < minimum) {
      let best = -Infinity,
        index = -1
      for (let i = 0; i < pool.length; i++) {
        if (result.includes(i) || !predicate(pool[i])) continue
        const card = pool[i]
        if (allowed && !allowed.has(i)) continue
        const score = pickValue(card, chosen, rule, modern, mechanic)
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
  add((card) => card.kind === 'creature' && card.cost <= 2, modern ? 7 : 5)
  add((card) => card.kind === 'creature' && card.cost <= 4, modern ? 12 : 9)
  if (modern && mechanic?.timing === 'answer') add((card) => cardType(card) === 'Reaction', 5)
  add((card) => card.kind === 'creature', modern ? 15 : 12)
  add(
    (card) =>
      (!modern || !['Enchantment', 'Artifact'].includes(cardType(card))) &&
      ((card.bell && interaction(card)) ||
        card.effect === 'burn' ||
        card.effect === 'blast' ||
        card.effect === 'frost'),
    3,
  )
  add(() => true, size)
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

function wouldTrigger(b: BattleView, timing: Timing) {
  return b.mechanic?.timing === timing && readyFor(b.mechanic, b.you, b.foe)
}

function defensivePlan(battle: BattleView) {
  const { you, foe, attackers } = battle
  const enemies = foe.units.filter((u) => attackers.includes(u.id))
  const bonus = combatBonus(battle, 'block')
  const defenders = bonus?.units ?? you.units
  let best = -Infinity,
    bestBlocks: Record<string, string> = {}
  const plan: Record<string, string> = {}
  // At most six creatures on each side. Enumerate all legal assignments so an
  // awkward flying attacker cannot steal the last blocker from a more lethal one.
  function assign(i: number, used: number, remaining: number, score: number) {
    if (i === enemies.length) {
      if (used && bonus) remaining += bonus.healing - bonus.fatigue
      const total =
        score +
        Math.min(0, remaining - 5) * 0.8 +
        (remaining <= 0 ? -1000 : 0) +
        (used && bonus ? (bonus.wins ? 2000 : 2) : 0)
      if (total > best) {
        best = total
        bestBlocks = { ...plan }
      }
      return
    }
    const enemy = enemies[i]
    assign(i + 1, used, remaining - enemy.attack, score)
    for (let j = 0; j < defenders.length; j++) {
      const defender = defenders[j]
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

// Prefer a land that unlocks the most useful play now, then work toward
// double-symbol cards in hand. Never infer future draws or the opposing hand.
function landChoice(battle: BattleView) {
  const { hand, you } = battle
  let choice = -1,
    best = -1
  for (const [index, land] of hand.entries()) {
    if (cardType(land) !== 'Land' || !canCast(battle, index)) continue
    const same = you.lands.filter((c) => c.school === land.school).length
    let value = same === 0 ? 0.7 : 0
    for (const card of hand) {
      if (card.school !== land.school || cardType(card) === 'Land') continue
      if (pips(card) === same + 1) value += card.cost <= you.mana + 1 ? modernMerit(card) : 0.65
      if (pips(card) > same + 1) value += 0.2
    }
    if (value > best) {
      best = value
      choice = index
    }
  }
  return choice
}

function boost(unit: Unit, amount: number) {
  return { ...unit, attack: unit.attack + amount, health: unit.health + amount }
}

// Compare cancellation with the other available plays. Save Undertow for a
// lasting threat, to protect our own spell or when the next effect is lethal.
function counterValue({ stack, you, foe, phase }: BattleView, incoming: number) {
  const top = stack?.at(-1)
  if (!top || top.side !== foe.id) return 0
  if (incoming >= you.life) return 400
  if (top.target === UNDERTOW) return 200
  const { card, target } = top
  if (card.kind === 'creature')
    return card.cost >= 3 || card.power >= 3 || card.power >= you.life ? 20 : 0
  if (['Artifact', 'Enchantment'].includes(cardType(card))) return 15
  const hit = card.amount ?? 1
  if (card.effect === 'blast')
    return you.units.filter((ally) => !ally.ward && ally.health <= hit).length * 24
  if (card.effect === 'burn' || card.effect === 'siphon') {
    const ally = you.units.find((unit) => unit.id === target)
    return (ally && !ally.ward && ally.health <= hit) || incoming >= 4 ? 8 : 0
  }
  if (card.effect === 'rally' && foe.units.length >= 2) return 10
  if (card.effect === 'draw' && hit >= 2 && foe.deckSize >= hit) return 10
  if (phase === 'clash' && (card.effect === 'grow' || card.effect === 'frost')) return 5
  return 0
}

// Reconsider one pending spell at a time. Once it resolves the engine offers a
// fresh decision, so don't spend two answers to the same threat.
function response(battle: BattleView): CombatAction {
  const { you, foe, hand, attackers, blocks } = battle
  const top = battle.stack?.at(-1)
  const spell =
    top?.side === foe.id && ['Reaction', 'Ritual'].includes(cardType(top.card)) ? top : undefined
  const effect = spell?.card.effect
  const hit = spell?.card.amount ?? 1
  const attacking = battle.active === you.id
  const [offense, defense] = attacking ? [you, foe] : [foe, you]
  // Only evaluate combat once all the intervening spells have resolved.
  const pairs = top
    ? []
    : offense.units
        .filter((unit) => attackers.includes(unit.id))
        .map((attacker) => {
          const id = blocks?.[attacker.id]
          const blocker = defense.units.find((unit) => unit.id === id && !unit.frozen)
          const tramples = attacker.card.keyword === 'Trample'
          const damage = !id
            ? attacker.attack
            : tramples
              ? Math.max(0, attacker.attack - (blocker?.health ?? 0))
              : 0
          return { attacker, blocker, tramples, damage }
        })
  // Each blocking lifestealer restores life before combat damage reaches its controller.
  const damage = pairs.reduce((total, { attacker, blocker, damage }) => {
    const gain = blocker?.card.keyword === 'Lifesteal' && !attacker.ward ? blocker.attack : 0
    return total + damage - gain
  }, 0)
  const incoming =
    effect === 'siphon' || (effect === 'burn' && spell?.target === you.id) ? hit : attacking ? 0 : damage

  const trigger =
    (top && wouldTrigger(battle, 'answer')) ||
    wouldTrigger(battle, 'spell') ||
    (you.nonlandCasts === 1 && wouldTrigger(battle, 'second'))
  let best = 0
  let move: CombatAction = { type: 'pass' }
  function consider(index: number, score: number, target?: string) {
    const value = score - hand[index].cost / 10
    if (value <= best) return
    best = value
    move = { type: 'cast', index, ...(target ? { target } : {}) }
  }
  for (const [index, card] of hand.entries()) {
    if (cardType(card) !== 'Reaction' || !canCast(battle, index)) continue
    const n = card.amount ?? 1
    const burn = card.effect === 'burn'
    const drain = card.effect === 'siphon'
    if (trigger) {
      const target = targets(battle, index)[0]
      const worthwhile = worldDamage(battle) >= foe.life ? 1500 : 2
      consider(index, worthwhile, target)
    }
    if (hasUndertow(card) && targets(battle, index).includes(UNDERTOW))
      consider(index, counterValue(battle, incoming), UNDERTOW)
    if (burn || drain) {
      const target = burn ? foe.id : undefined
      if (n >= foe.life) consider(index, 1000, target)
      else if (attacking && damage < foe.life && damage + n >= foe.life) consider(index, 200, target)
    }
    if ((drain || card.effect === 'heal') && incoming >= you.life)
      consider(index, incoming < you.life + n ? 300 : 100)
    if (burn && (effect === 'grow' || effect === 'rally')) {
      for (const enemy of foe.units) {
        if (effect === 'grow' && enemy.id !== spell?.target) continue
        if (!enemy.ward && enemy.health <= n) consider(index, 10 + strength(enemy), enemy.id)
      }
    }
    if (card.effect === 'grow' && (effect === 'burn' || effect === 'blast')) {
      for (const ally of you.units) {
        if (effect === 'burn' && ally.id !== spell?.target) continue
        if (!ally.ward && hit >= ally.health && hit < ally.health + n)
          consider(index, 10 + strength(ally), ally.id)
      }
    }
    for (const { attacker, blocker, tramples, damage: dealt } of pairs) {
      const ally = attacking ? attacker : blocker
      const enemy = attacking ? blocker : attacker
      if (card.effect === 'grow' && ally) {
        const larger = boost(ally, n)
        if (enemy && !kills(ally, enemy) && kills(larger, enemy))
          consider(index, 4 + strength(enemy), ally.id)
        if (enemy && kills(enemy, ally) && !kills(enemy, larger))
          consider(index, 5 + strength(ally), ally.id)
        if (!attacking && tramples && damage >= you.life && damage - Math.min(dealt, n) < you.life)
          consider(index, 300, ally.id)
        if (attacking && damage < foe.life) {
          const extra = tramples
            ? Math.max(0, larger.attack - (blocker?.health ?? 0)) - dealt
            : dealt
              ? n
              : 0
          if (damage + extra >= foe.life) consider(index, 200, ally.id)
        }
      }
      if (!enemy || enemy.frozen || !(burn || card.effect === 'frost')) continue
      if (burn && (enemy.ward || enemy.health > n)) continue
      if (attacking && tramples && damage < foe.life && damage - dealt + attacker.attack >= foe.life)
        consider(index, 200, enemy.id)
      if (!attacking && dealt > 0 && incoming >= you.life)
        consider(index, (incoming - dealt < you.life ? 300 : 100) + dealt, enemy.id)
      if (ally && kills(enemy, ally) && (burn || !kills(ally, enemy) || strength(ally) > strength(enemy)))
        consider(index, 5 + strength(ally), enemy.id)
      if (burn && !attacking && (!ally || !kills(ally, enemy)))
        consider(index, 3 + strength(enemy), enemy.id)
    }
  }
  return move
}

// In worlds powered by replies, hold the cheapest live answer. Keep
// developing the board when no defender is in play or an attack is lethal.
function reserveAnswer(b: BattleView) {
  if (b.mechanic?.timing !== 'answer' || !b.foe.handSize || !b.you.units.length) return -1
  let choice = -1
  for (const [index, card] of b.hand.entries()) {
    if (cardType(card) !== 'Reaction' || !canCast(b, index)) continue
    if (choice < 0 || b.hand[choice].cost > card.cost) choice = index
  }
  return choice
}

/** Uses the same redacted information a player sees. */
export function botMove(battle: BattleView): CombatAction {
  const { you, foe, hand, phase, attackers } = battle
  if (responding(battle)) return response(battle)
  const modern = battle.edition === 2
  const tricks = battle.stack !== undefined
  if (modern && phase === 'main' && !you.landPlayed) {
    const land = landChoice(battle)
    if (land >= 0) {
      // Set up a signature creature first when the land would immediately
      // reward it. A land that wins the game now takes precedence.
      if (battle.mechanic?.timing === 'land' && worldDamage(battle) < foe.life) {
        const signature = hand.findIndex((card, i) => card.signature && canCast(battle, i))
        if (signature >= 0) return { type: 'cast', index: signature }
      }
      return { type: 'cast', index: land }
    }
  }
  let best = 0.01,
    play: CombatAction | null = null
  const reserve = phase === 'main' ? reserveAnswer(battle) : -1
  const consider = (index: number, score: number, target?: string) => {
    if (reserve >= 0 && score < 7 && you.life > 5) {
      if (reserve === index) return
      const paid = payment(battle, index)!
      const next = {
        ...battle,
        you: { ...you, mana: you.mana - paid.length, spent: [...you.spent, ...paid] },
      }
      if (!payment(next, reserve)) score -= 4
    }
    if (score > best) {
      best = score
      play = { type: 'cast', index, target }
    }
  }
  hand.forEach((card, index) => {
    if (!canCast(battle, index)) return
    const n = card.amount ?? 1
    if (modern) {
      const type = cardType(card)
      if (
        type !== 'Land' &&
        ((type !== 'Creature' && wouldTrigger(battle, 'spell')) ||
          (you.nonlandCasts === 1 && wouldTrigger(battle, 'second')))
      ) {
        const amount = worldDamage(battle)
        if (
          amount >= foe.life ||
          (amount && card.effect === 'burn' && amount + n >= foe.life && type === 'Reaction')
        )
          consider(index, 130, targets(battle, index)[0])
      }
      if (type === 'Land') return
      if (type === 'Artifact')
        return consider(index, you.deckSize ? modernMerit(card) + (you.mana > card.cost ? 3 : 0) : 0)
      if (type === 'Enchantment') return consider(index, foe.life <= 1 ? 100 : modernMerit(card))
    }
    if (card.kind === 'creature')
      return consider(
        index,
        (modern ? modernMerit(card) : merit(card)) + card.cost * 0.55 + synergy(card, battle.mechanic),
      )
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
        if (
          tricks &&
          hasUndertow(card) &&
          phase === 'main' &&
          foe.handSize &&
          (battle.afterCombat || !you.units.some(canAttack))
        )
          return
        for (const enemy of foe.units) {
          if (!enemy.frozen && (phase === 'main' ? !enemy.tapped : attackers.includes(enemy.id)))
            consider(index, 0.7 * strength(enemy) + (phase === 'block' ? 3 : 0), enemy.id)
        }
        break
      case 'heal':
        if (tricks && cardType(card) === 'Reaction' && (phase === 'block' || you.life >= 7)) return
        return consider(index, you.life < 7 ? 7 : 1)
      case 'rally':
        return consider(index, you.units.length >= 2 ? 3 + you.units.length : 1)
      case 'draw':
        return consider(index, you.deckSize >= n + 2 ? 3 : 0)
      case 'grow':
        // Wait for a committed blocker or an opposing spell before revealing a trick.
        if (tricks && cardType(card) === 'Reaction' && (phase === 'block' || !battle.afterCombat)) return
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
  if (battle.afterCombat) return { type: 'attack', attackers: [] }
  const bonus = combatBonus(battle, 'attack')
  const ready = (bonus?.units ?? you.units).filter(canAttack)
  if (bonus?.wins && ready.length) return { type: 'attack', attackers: [ready[0].id] }
  const blockers = foe.units.filter((unit) => !unit.tapped && !unit.frozen)
  const overwhelming = ready.length > blockers.length + 1
  let growth = 0
  if (tricks) {
    for (const [i, card] of hand.entries()) {
      if (card.effect === 'grow' && cardType(card) === 'Reaction' && canCast(battle, i))
        growth = Math.max(growth, card.amount ?? 1)
    }
  }
  const attack = ready.filter((unit) => {
    if (overwhelming || foe.life <= 3 || you.deckSize <= 2) return true
    const defenders = blockers.filter((b) => canBlock(b, unit))
    if (
      defenders.every((b) => exchange(unit, b) >= -1.2) ||
      (unit.card.keyword === 'Trample' && unit.attack >= 4)
    )
      return true
    // Only commit one attacker on the strength of a trick in hand.
    if (!growth) return false
    const larger = boost(unit, growth)
    if (!defenders.every((b) => exchange(larger, b) >= -1.2)) return false
    growth = 0
    return true
  })
  return { type: 'attack', attackers: attack.map((unit) => unit.id) }
}
