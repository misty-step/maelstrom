import assert from 'node:assert/strict'
import test from 'node:test'
import { proofCost } from '../scripts/edition-proof.mts'
import { beginBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { bellWorld } from '../src/bellSet'
import type { School } from '../src/world'

test('Illustrated prices and actual payments distinguish 3, 2R, 1RR, RRR and mixed colors', () => {
  const world = bellWorld()
  const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
  const examples: [School[], string, string, boolean[]][] = [
    [[], '3', '3 mana · any kind', [true, true, true, true]],
    [['Ember'], '2R', '3 mana · 1 red + 2 of any kind', [false, true, true, true]],
    [['Ember', 'Ember'], '1RR', '3 mana · 2 red + 1 of any kind', [false, false, true, true]],
    [['Ember', 'Ember', 'Ember'], 'RRR', '3 mana · 3 red', [false, false, false, true]],
    [['Ember', 'Tide'], '1RU', '3 mana · 1 red + 1 blue + 1 of any kind', [false, true, true, false]],
  ]
  for (const [symbols, notation, price, outcomes] of examples) {
    const card = { ...world.cards[0], cost: 3, symbols }
    const rendered = proofCost(card)
    assert.equal(rendered.signs.join(''), notation)
    assert.equal(rendered.price, price)
    for (let red = 0; red <= 3; red++) {
      const d = beginBell(seat('a'), seat('b'), world)
      const g = new Game(d, world)
      const p = d.sides[0]
      for (let i = 0; i < 3; i++) g.token(p, i < red ? 25 : 50)
      assert.equal(
        g.plans(p, card.cost, symbols).length > 0,
        outcomes[red],
        notation + ' with ' + red + ' red',
      )
    }
  }
  assert.throws(() => proofCost({ ...world.cards[0], symbols: undefined }), /Missing or unknown/)
  assert.throws(
    () => proofCost({ ...world.cards[0], cost: 1, symbols: ['Tide', 'Dusk'] }),
    /Invalid mana/,
  )
})
