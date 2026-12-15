import type { CardDef, Color, GameState, SetDef, TargetRef } from './types'
import { COLORS } from './types'
import { manaValue } from './mana'
import {
  activatableAbilities,
  canAttack,
  canBlock,
  castableSpells,
  cycableCards,
  effectivePower,
  effectiveToughness,
  hasKeyword,
  playableLands,
} from './engine'
import type { GameAction } from './engine'

function identityCounts(set: SetDef, pool: string[]): Record<Color, number> {
  const counts = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  for (const id of pool) {
    const card = set.cards.find((c) => c.id === id)
    if (!card) continue
    for (const color of card.identity.length ? card.identity : card.colors) counts[color]++
  }
  return counts
}

function topColors(counts: Record<Color, number>): Color[] {
  return [...COLORS].sort((a, b) => counts[b] - counts[a])
}

function cardScore(card: CardDef, colors: Color[], pool: string[]): number {
  let score = card.rarity === 'mythic' ? 9 : card.rarity === 'rare' ? 6 : card.rarity === 'uncommon' ? 3 : 1
  const identity = card.identity.length ? card.identity : card.colors
  if (!identity.length) score += 3
  else score += identity.every((color) => colors.includes(color)) ? 4 : identity.some((color) => colors.includes(color)) ? 1 : -4
  if (card.types.includes('creature')) score += 2
  if (card.types.includes('land')) score += 1
  if (manaValue(card.cost) <= 3) score += 1
  if (manaValue(card.cost) >= 6) score -= 1
  if (card.mechanics?.length) score += 2
  if (pool.length < 8 && card.types.includes('creature')) score += 2
  return score
}

export function botDraftPick(set: SetDef, pool: string[], pack: string[], seed: number): number {
  const counts = identityCounts(set, pool)
  let colors = topColors(counts)
  if (pool.length < 4) colors = colors.slice(0, 2)
  else colors = colors.filter((c) => counts[c] > 0).slice(0, 2)
  let best = 0
  let bestScore = -Infinity
  pack.forEach((id, index) => {
    const card = set.cards.find((c) => c.id === id)
    if (!card) return
    const score = cardScore(card, colors, pool) + ((seed + index * 7) % 5) / 10
    if (score > bestScore) {
      bestScore = score
      best = index
    }
  })
  return best
}

export function botBuild(set: SetDef, pool: string[], seed: number): { deck: number[]; lands: Record<Color, number> } {
  const counts = identityCounts(set, pool)
  const colors = topColors(counts).slice(0, 2)
  const scored = pool.map((id, index) => {
    const card = set.cards.find((c) => c.id === id)!
    return { index, card, score: cardScore(card, colors, pool) + ((seed + index * 13) % 7) / 10 }
  })
  const creatures = scored.filter((s) => s.card.types.includes('creature')).sort((a, b) => b.score - a.score)
  const others = scored.filter((s) => !s.card.types.includes('creature')).sort((a, b) => b.score - a.score)
  const deck: number[] = []
  for (const entry of creatures.slice(0, 15)) deck.push(entry.index)
  for (const entry of others) {
    if (deck.length >= 23) break
    deck.push(entry.index)
  }
  for (const entry of creatures) {
    if (deck.length >= 23) break
    if (!deck.includes(entry.index)) deck.push(entry.index)
  }
  for (const entry of scored) {
    if (deck.length >= 23) break
    if (!deck.includes(entry.index)) deck.push(entry.index)
  }
  const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  for (const index of deck) {
    const card = set.cards.find((c) => c.id === pool[index])!
    for (const pip of card.cost.pips) pips[pip]++
  }
  const lands = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  const active = COLORS.filter((c) => pips[c] > 0)
  if (!active.length) for (const color of colors) lands[color] = color === colors[0] ? 9 : 8
  else {
    const total = active.reduce((n, c) => n + pips[c], 0)
    let left = 17
    for (const color of active) {
      const share = Math.max(1, Math.round((pips[color] / total) * 17))
      lands[color] = Math.min(share, left)
      left -= lands[color]
    }
    while (left > 0) {
      const color = [...active].sort((a, b) => pips[b] - lands[b] - (pips[a] - lands[a]))[0]
      lands[color]++
      left--
    }
  }
  return { deck, lands }
}

export function botAction(state: GameState, player: string, seed = 1): GameAction {
  const pending = state.pending
  if (pending?.kind === 'attackers' && pending.player === player) {
    const attackers = state.battlefield.filter((p) => p.controller === player && canAttack(state, p)).map((p) => p.iid)
    return { type: 'attack', attackers }
  }
  if (pending?.kind === 'blockers' && pending.player === player) {
    const blocks: Record<string, string[]> = {}
    const used = new Set<string>()
    for (const attackerId of state.combat?.attackers ?? []) {
      const attacker = state.battlefield.find((p) => p.iid === attackerId)
      if (!attacker) continue
      const candidates = state.battlefield
        .filter((p) => p.controller === player && !used.has(p.iid) && canBlock(state, p, attacker))
        .sort((a, b) => {
          const aKills = effectivePower(state, a) >= effectiveToughness(state, attacker) ? 1 : 0
          const bKills = effectivePower(state, b) >= effectiveToughness(state, attacker) ? 1 : 0
          const aDies = effectivePower(state, attacker) >= effectiveToughness(state, a) ? 0 : 1
          const bDies = effectivePower(state, attacker) >= effectiveToughness(state, b) ? 0 : 1
          return bKills + bDies - (aKills + aDies)
        })
      if (hasKeyword(state, attacker, 'menace')) {
        if (candidates.length >= 2) {
          blocks[attackerId] = [candidates[0].iid, candidates[1].iid]
          used.add(candidates[0].iid)
          used.add(candidates[1].iid)
        }
        continue
      }
      if (candidates.length) {
        blocks[attackerId] = [candidates[0].iid]
        used.add(candidates[0].iid)
      }
    }
    return { type: 'block', blocks }
  }
  if (pending?.kind === 'discard' && pending.player === player) {
    const hand = state.players[player].hand
    return { type: 'discard', card: [...hand].sort((a, b) => manaValue(b.def.cost) - manaValue(a.def.cost))[0].iid }
  }
  if (pending) return { type: 'pass' }
  const land = playableLands(state, player)[0]
  if (land) return { type: 'playLand', card: land.iid }
  const spells = castableSpells(state, player)
  if (spells.length) {
    const spell = [...spells].sort((a, b) => {
      const removal = (c: typeof a) => c.card.def.abilities.some((ab) => ab.kind === 'spell' && ab.effects.some((e) => e.kind === 'destroy' || e.kind === 'damage')) ? 1 : 0
      return removal(b) - removal(a) || manaValue(b.card.def.cost) - manaValue(a.card.def.cost)
    })[0]
    return { type: 'cast', card: spell.card.iid, kicked: spell.kicked, flashback: spell.flashback }
  }
  const ability = activatableAbilities(state, player)[0]
  if (ability) return { type: 'activate', permanent: ability.permanent.iid, ability: ability.index }
  const cycle = cycableCards(state, player)[0]
  if (cycle) return { type: 'cycle', card: cycle.iid }
  return { type: 'pass' }
}
