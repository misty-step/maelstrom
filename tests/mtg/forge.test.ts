import test from 'node:test'
import assert from 'node:assert/strict'
import { forgeSet } from '../../src/mtg/forge'
import { validateCard } from '../../src/mtg/cards'
import type { CardDef, Color, GameState } from '../../src/mtg/types'
import {
  applyAction,
  canAttack,
  canBlock,
  castableSpells,
  createGame,
  cycableCards,
  playableLands,
  activatableAbilities,
  hasKeyword,
} from '../../src/mtg/engine'

const set = forgeSet({ seed: 42, ideas: ['A city beneath a frozen moon', 'Librarians who trade memories'] })

test('the forge creates a complete, valid set', () => {
  assert.equal(set.cards.length, 180)
  assert.equal(set.mechanics.length, 2)
  assert.equal(set.archetypes.length, 10)
  assert.ok(set.name.length > 2)
  assert.ok(set.lore.length > 20)
  assert.equal(new Set(set.cards.map((card) => card.id)).size, set.cards.length)
  assert.equal(new Set(set.cards.map((card) => card.name)).size, set.cards.length)
  for (const card of set.cards) {
    assert.deepEqual(validateCard(card), [], card.name + ': ' + card.text)
    if (!card.types.includes('land')) assert.ok(card.text.length > 0, card.name + ' has no text')
  }
  for (const mechanic of set.mechanics) {
    assert.ok(mechanic.cards.length >= 3, mechanic.name + ' is not distributed')
    assert.ok(set.cards.filter((card) => card.mechanics?.includes(mechanic.id)).length >= 3)
  }
  for (const archetype of set.archetypes) assert.ok(archetype.signpost)
})

function deckFor(colors: Color[], seed: number): CardDef[] {
  const pool = set.cards.filter((card) => card.colors.length > 0 && card.colors.every((color) => colors.includes(color)))
  const creatures = pool.filter((card) => card.types.includes('creature'))
  const spells = pool.filter((card) => !card.types.includes('creature') && !card.types.includes('land'))
  const lands = colors.map((color) => set.basicLands[color])
  const deck: CardDef[] = []
  for (let i = 0; i < 15; i++) deck.push(creatures[(i * 7 + seed) % creatures.length])
  for (let i = 0; i < 8; i++) deck.push(spells[(i * 5 + seed) % spells.length])
  for (let i = 0; i < 17; i++) deck.push(lands[i % lands.length])
  return deck
}

function playToEnd(state: GameState) {
  for (let guard = 0; guard < 1200 && !state.winner; guard++) {
    const player = state.priority
    if (state.pending?.kind === 'attackers') {
      const attackers = state.battlefield.filter((card) => card.controller === state.active && canAttack(state, card)).map((card) => card.iid)
      applyAction(state, state.pending.player, { type: 'attack', attackers })
    } else if (state.pending?.kind === 'blockers') {
      const blocks: Record<string, string[]> = {}
      const used = new Set<string>()
      for (const attackerId of state.combat?.attackers ?? []) {
        const attacker = state.battlefield.find((card) => card.iid === attackerId)
        if (!attacker || hasKeyword(state, attacker, 'menace')) continue
        const blocker = state.battlefield.find((card) => card.controller === state.pending!.player && !used.has(card.iid) && canBlock(state, card, attacker))
        if (blocker) {
          blocks[attackerId] = [blocker.iid]
          used.add(blocker.iid)
        }
      }
      applyAction(state, state.pending.player, { type: 'block', blocks })
    } else if (state.pending?.kind === 'discard') {
      const hand = state.players[state.pending.player].hand
      applyAction(state, state.pending.player, { type: 'discard', card: hand[0].iid })
    } else {
      const land = playableLands(state, player)[0]
      const cast = castableSpells(state, player)[0]
      const ability = activatableAbilities(state, player)[0]
      const cycle = cycableCards(state, player)[0]
      if (land) applyAction(state, player, { type: 'playLand', card: land.iid })
      else if (cast) applyAction(state, player, { type: 'cast', card: cast.card.iid, kicked: cast.kicked, flashback: cast.flashback })
      else if (ability) applyAction(state, player, { type: 'activate', permanent: ability.permanent.iid, ability: ability.index })
      else if (cycle) applyAction(state, player, { type: 'cycle', card: cycle.iid })
      else applyAction(state, player, { type: 'pass' })
    }
  }
  assert.ok(state.winner, 'the duel did not finish')
}

for (const [a, b] of [['W', 'U'], ['B', 'R'], ['R', 'G'], ['G', 'W']] as [Color, Color][]) {
  test('a generated ' + a + ' versus ' + b + ' duel finishes under the engine', () => {
    const state = createGame({
      id: 'forge-' + a + b,
      seed: 9 + a.charCodeAt(0) + b.charCodeAt(0),
      players: [
        { id: 'a', name: 'A', deck: deckFor([a], 1) },
        { id: 'b', name: 'B', deck: deckFor([b], 2) },
      ],
    })
    playToEnd(state)
  })
}
