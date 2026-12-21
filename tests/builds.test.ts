import test from 'node:test'
import assert from 'node:assert/strict'
import { autoLands, pips } from '../src/edition'
import { recommend } from '../src/strategy'
import { manaWarning } from '../src/Table'
import { generateWorld, SCHOOLS, type Card, type School } from '../src/world'

function creature(school: School, power: number, cost = 3, double = false): Card {
  return {
    id: school + power,
    school,
    kind: 'creature',
    rarity: double ? 'rare' : 'common',
    cost,
    power,
    health: 3,
    art: 2,
    name: school + ' Moth',
    text: '',
  }
}

function build(pool: Card[]) {
  const picks = recommend(pool, 'echo', 23)
  assert.equal(picks.length, 23)
  assert.equal(new Set(picks).size, 23)
  const cards = picks.map((i) => pool[i])
  const lands = autoLands(cards)
  assert.equal(lands.length, 17)
  assert.equal(manaWarning(cards, lands), '')
  return cards
}

test('A complete pair beats stronger but scattered picks, even with duplicate card IDs', () => {
  const pool = SCHOOLS.flatMap((s, i) =>
    Array<Card>([12, 9, 11, 7, 6][i]).fill(creature(s, [5, 9, 1, 7, 7][i])),
  )
  const cards = build(pool)
  assert.deepEqual(new Set(cards.map((c) => c.school)), new Set(['Ember', 'Bloom']))
  assert.equal(cards.filter((c) => c.school === 'Ember').length, 12)
})

test('A five-way draft needs just one splash, choosing single symbols over a third double cost', () => {
  const pool = SCHOOLS.flatMap((s) => Array<Card>(9).fill(creature(s, 3, 3, s !== 'Dawn')))
  const cards = build(pool)
  assert.equal(new Set(cards.map((c) => c.school)).size, 3)
  const single = cards.filter((c) => pips(c) === 1)
  assert.equal(single.length, 5)
  assert.ok(single.every((c) => c.school === 'Dawn'))
})

test('The auto-builder covers real mixed pools and keeps each viable two-school deck focused', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const world = generateWorld([], [], seed)
    const pool = Array.from({ length: 45 }, (_, i) => world.cards[(seed + 37 * i) % world.cards.length])
    const [a, b] = SCHOOLS.map((s) => pool.filter((c) => c.school === s).length).sort((x, y) => y - x)
    const deck = build(pool)
    assert.ok(new Set(deck.map((c) => c.school)).size <= (a + b >= 23 ? 2 : 3))
  }
})

test('Auto lands support late, early and double-symbol splashes even with a lopsided pool', () => {
  const main = Array<Card>(22).fill(creature('Ember', 3, 2))
  for (const [cost, sources] of [
    [4, 3],
    [2, 4],
    [5, 6],
  ]) {
    const cards = [...main, creature('Tide', 4, cost, sources === 6)]
    const lands = autoLands(cards)
    assert.equal(lands.length, 17)
    assert.equal(lands.filter((s) => s === 'Tide').length, sources)
    assert.equal(manaWarning(cards, lands), '')
  }
})

test('A partial pool may need five schools. Impossible mana requirements still yield 17 playable lands', () => {
  const pool = SCHOOLS.flatMap((s) => Array<Card>(5).fill(creature(s, 3, 3, true)))
  const deck = recommend(pool, 'echo', 23).map((i) => pool[i])
  assert.equal(deck.length, 23)
  const lands = autoLands(deck)
  assert.equal(lands.length, 17)
  for (const s of SCHOOLS) assert.ok(lands.filter((l) => l === s).length >= 3)
  assert.match(manaWarning(deck, lands), /Low on/)
})

test('Authored commitments can exceed the land budget. Auto lands always gives 17 and warns on impossible prices', () => {
  const pile = SCHOOLS.map((s) => ({ ...creature(s, 8, 8), symbols: Array<School>(8).fill(s) }))
  const lands = autoLands(pile)
  assert.equal(lands.length, 17)
  assert.ok(SCHOOLS.every((s) => lands.filter((l) => l === s).length >= 3))
  assert.match(manaWarning(pile, lands), /need (?:\{R\}){8}/)
  const possible = pile.slice(0, 2)
  const pair = autoLands(possible)
  assert.equal(pair.length, 17)
  assert.equal(manaWarning(possible, pair), '')
  assert.equal(autoLands([{ ...creature('Ember', 2), symbols: [] }]).length, 17)
})
