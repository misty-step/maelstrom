import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginDuel,
  canCast,
  duelView,
  fight,
  responding,
  targets,
  UNDERTOW,
  validPayment,
  type Duel,
  type Unit,
} from '../src/duel'
import { hasUndertow, landCard } from '../src/edition'
import { generateWorld, type Card, type Effect, type Keyword, type Rule, type School } from '../src/world'

const world = generateWorld(['Cities beyond giants'], [], 821)
const land = (school: School = 'Ember') => landCard(school, world.seed)
const card = (art: number) => world.cards.find((c) => c.school === 'Ember' && c.art === art)!
function spell(effect: Effect, amount = 2): Card {
  return { ...card(16), name: effect, amount, effect, cost: 1, rarity: 'common' }
}
function unit(id: string, keyword?: Keyword): Unit {
  return {
    id,
    card: { ...card(0), keyword },
    attack: 3,
    health: 2,
    maxHealth: 2,
    tapped: false,
    sick: false,
    frozen: 0,
    ward: false,
  }
}
function duel(left: Card[], right: Card[], rule: Rule = 'mist', responses = true) {
  const player = (id: string) => ({ id, name: id.toUpperCase(), deck: Array(12).fill(land()) })
  const d = beginDuel(player('a'), player('b'), rule, 2, true, responses)
  d.sides[0].hand = left
  d.sides[1].hand = right
  for (const s of d.sides) {
    s.lands = Array(5).fill(land())
    s.mana = s.maxMana = s.lands.length
  }
  return d
}
function play(d: Duel, target?: string) {
  fight(d, d.priority, { type: 'cast', index: 0, target })
}
function pass(d: Duel) {
  fight(d, d.priority, { type: 'pass' })
}

test('Casting pays now and commits a target. Only the answering player can respond with an instant.', () => {
  const d = duel([spell('burn')], [land(), card(0), spell('draw'), card(19), card(20), spell('heal')])
  const [a, b] = d.sides
  assert.throws(() => pass(d))
  play(d, 'b')
  assert.equal(a.mana, 4)
  assert.equal(a.hand.length, 0)
  assert.equal(a.grave.length, 0)
  assert.equal(b.life, 20)
  const v = duelView(d, 'b')
  assert.equal(v.priority, 'b')
  assert.equal(v.active, 'a')
  assert.ok(responding(v))
  assert.deepEqual(
    v.hand.map((_, i) => canCast(v, i)),
    [false, false, false, false, false, true],
  )
  assert.equal(v.stack?.at(-1)?.target, 'b')
  const other = duelView(d, 'a')
  assert.ok(!('hand' in other.foe) && !('deck' in other.foe))
  assert.deepEqual(other.stack, v.stack)
  const before = structuredClone(d)
  assert.throws(() => fight(d, 'a', { type: 'pass' }))
  assert.throws(() => fight(d, 'b', { type: 'attack', attackers: [] }))
  assert.throws(() => fight(d, 'b', { type: 'block', blocks: {} }))
  assert.throws(() => play(d))
  assert.deepEqual(d, before)
  pass(d)
  assert.equal(b.life, 18)
  assert.equal(d.priority, 'a')
  assert.equal(a.grave.length, 1)
  assert.equal(responding(d), false)
})

test('A reply saves a creature before lethal damage, with a new decision between spells even after reload', () => {
  const d = duel([spell('burn'), spell('heal')], [spell('grow'), spell('heal')])
  d.sides[1].units = [unit('fox')]
  play(d, 'fox')
  play(d, 'fox')
  assert.deepEqual(
    d.stack?.map((p) => p.card.effect),
    ['burn', 'grow'],
  )
  const restored: Duel = JSON.parse(JSON.stringify(d))
  for (const state of [d, restored]) {
    const saved = state.sides[1].units[0]
    assert.equal(saved.health, 2)
    pass(state)
    assert.equal(saved.health, 4)
    assert.equal(state.priority, 'a')
    assert.equal(state.passes, 0)
    pass(state)
    assert.equal(state.priority, 'b')
    assert.equal(saved.health, 4)
    pass(state)
    assert.equal(saved.health, 2)
    assert.equal(saved.maxHealth, 4)
    assert.deepEqual(state.stack, [])
    assert.deepEqual(
      state.events.filter((e) => e.type === 'cast').map((e) => e.card?.effect),
      ['grow', 'burn'],
    )
  }
  assert.deepEqual(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(restored)))
})

test('Three nested spells resolve newest first. A vanished target never redirects damage to its controller.', () => {
  const d = duel([spell('burn'), spell('burn')], [spell('grow')])
  const [a, b] = d.sides
  b.units = [unit('fox')]
  play(d, 'fox')
  play(d, 'fox')
  play(d, 'fox')
  assert.deepEqual(
    d.events.filter((e) => e.type === 'fizzle').map((e) => e.card?.effect),
    ['grow', 'burn'],
  )
  assert.equal(a.grave.length, 2)
  assert.equal(b.grave.length, 2)
  assert.equal(b.life, 20)
  assert.equal(a.mana, 3)
  assert.equal(b.mana, 4)
  assert.equal(d.priority, 'a')
  assert.deepEqual(d.stack, [])
})

test('Cast triggers fire once on announcement. Creature entry and enchantment entry wait for resolution.', () => {
  const d = duel([{ ...card(20), cost: 3 }, spell('grow'), { ...card(0), cost: 1 }], [spell('burn')])
  const [a, b] = d.sides
  a.units = [unit('wolf')]
  play(d)
  assert.equal(b.life, 20)
  assert.equal(a.permanents.length, 0)
  pass(d)
  assert.equal(b.life, 19)
  play(d, 'wolf')
  assert.equal(b.life, 18)
  play(d, 'wolf')
  assert.equal(b.life, 18)
  assert.ok(d.events.some((e) => e.type === 'fizzle'))
  b.hand = [spell('heal')]
  play(d)
  assert.equal(a.units.length, 0)
  pass(d)
  assert.equal(a.units.length, 1)
  assert.ok(a.units[0].ward)
})

test('A lethal reply or concession clears pending spells and ends the duel without further priority.', () => {
  for (const concede of [false, true]) {
    const d = duel([spell('burn', 25)], [spell('siphon', 21)])
    play(d, 'b')
    if (concede) fight(d, 'a', { type: 'concede' })
    else play(d)
    assert.equal(d.winner, 'b')
    assert.equal(d.phase, 'finished')
    assert.equal(d.priority, '')
    assert.ok(!responding(d))
    assert.ok(!d.events.some((e) => e.type === 'cast' && e.side === 'a'))
    assert.equal(d.sides[0].grave.length, 1)
    assert.throws(() => pass(d))
  }
})

test('Manual payment validates every slot, exact cost and school, and preserves the chosen spare color', () => {
  const rare = { ...spell('heal'), cost: 3, rarity: 'rare' as const }
  const d = duel([rare, spell('heal')], [])
  const [a] = d.sides
  a.lands = [land(), land(), land('Tide'), land('Bloom'), land()]
  a.mana = 4
  a.spent = [4]
  const before = structuredClone(d)
  for (const lands of [
    [0, 2, 3],
    [1, 1, 2],
    [0, 1],
    [0, 1, 4],
    [0, 1, 5],
    [0, 1, -1],
    [0, 1, 1.5],
    [0, 1, 2, 3],
  ]) {
    assert.ok(!validPayment(duelView(d, 'a'), 0, lands))
    assert.throws(() => fight(d, 'a', { type: 'cast', index: 0, lands }))
    assert.deepEqual(d, before)
  }
  fight(d, 'a', { type: 'cast', index: 0, lands: [0, 3, 1] })
  assert.deepEqual(a.spent, [4, 0, 3, 1])
  assert.equal(a.mana, 1)
  assert.ok(!canCast(duelView(d, 'a'), 0))
})

function blocked(keyword?: Keyword) {
  const d = duel([spell('burn'), land()], [])
  d.sides[0].units = [unit('lion', keyword)]
  d.sides[1].units = [unit('wolf')]
  fight(d, 'a', { type: 'attack', attackers: ['lion'] })
  fight(d, 'b', { type: 'block', blocks: { lion: 'wolf' } })
  return d
}
test('Removing a committed blocker leaves a blocked attacker. Trample alone gets through.', () => {
  for (const keyword of [undefined, 'Trample', 'Lifesteal'] as const) {
    const d = blocked(keyword)
    assert.equal(d.phase, 'clash')
    assert.deepEqual(d.blocks, { lion: 'wolf' })
    assert.equal(d.priority, 'a')
    assert.throws(() => fight(d, 'a', { type: 'attack', attackers: [] }))
    assert.throws(() => fight(d, 'b', { type: 'block', blocks: {} }))
    play(d, 'wolf')
    assert.equal(d.sides[1].life, keyword === 'Trample' ? 17 : 20)
    assert.equal(d.sides[0].life, 20)
    assert.equal(d.sides[0].units[0].health, 2)
    assert.ok(d.afterCombat)
    assert.equal(d.blocks, undefined)
    assert.equal(d.sides[1].units.length, 0)
  }
})
test('Both players can act after blocks. Surviving blockers deal damage with their new stats.', () => {
  const d = blocked()
  const [a, b] = d.sides
  b.hand = [spell('grow')]
  pass(d)
  assert.equal(d.priority, 'b')
  play(d, 'wolf')
  pass(d)
  assert.equal(b.units[0].health, 4)
  assert.equal(d.phase, 'clash')
  pass(d)
  assert.equal(a.units.length, 0)
  assert.equal(b.units[0].health, 1)
  assert.equal(b.life, 20)
  assert.equal(d.phase, 'main')
})
test('An answered instant before blocks returns control to the defender, with the correct legal attackers.', () => {
  const d = duel([spell('grow')], [spell('frost')])
  d.sides[0].units = [unit('lion'), unit('bee')]
  d.sides[1].units = [unit('wolf')]
  fight(d, 'a', { type: 'attack', attackers: ['lion', 'bee'] })
  play(d, 'lion')
  play(d, 'bee')
  assert.equal(d.phase, 'block')
  assert.equal(d.priority, 'b')
  assert.deepEqual(d.attackers, ['bee'])
  fight(d, 'b', { type: 'block', blocks: { bee: 'wolf' } })
  assert.equal(d.sides[1].life, 20)
  assert.equal(d.sides[1].units.length, 0)
})
test('No pause for unplayable instants, lands or tables saved before responses existed', () => {
  const d = duel([land(), spell('burn')], [spell('grow')])
  play(d)
  assert.ok(!d.events.some((e) => e.type === 'queue'))
  play(d, 'b')
  assert.equal(d.sides[1].life, 18)
  const old = duel([spell('burn')], [spell('heal')], 'mist', false)
  play(old, 'b')
  assert.equal(old.stack, undefined)
  assert.equal(old.sides[1].life, 18)
  assert.equal(old.priority, 'a')
  assert.ok(!old.events.some((e) => e.type === 'queue'))
  assert.throws(() => pass(old))
})

const lance = world.cards.find(hasUndertow)!
function tide(d: Duel, side: number, count: number) {
  const s = d.sides[side]
  s.lands = s.lands.map((c, i) => (i < count ? land('Tide') : c))
}

test('Undertow counts even tapped Tide lands, spends mana, and cancels entry without undoing cast effects', () => {
  const artifact = { ...card(19), cost: 3 }
  const d = duel([artifact], [lance], 'embers')
  const [a, b] = d.sides
  tide(d, 1, 3)
  b.spent = [0]
  b.mana--
  const before = a.deck.length
  play(d)
  assert.equal(b.life, 18)
  assert.deepEqual(targets(duelView(d, 'b'), 0), [UNDERTOW])
  play(d, UNDERTOW)
  assert.equal(a.deck.length, before)
  assert.deepEqual(a.permanents, [])
  assert.deepEqual(a.grave, [artifact])
  assert.deepEqual(b.grave, [lance])
  assert.equal(a.mana, 2)
  assert.equal(b.mana, 4 - lance.cost)
  assert.equal(b.life, 18)
  assert.equal(a.life, 18)
  assert.deepEqual(d.stack, [])
  assert.equal(d.events.at(-1)?.source, UNDERTOW)
})

test('Freezing a creature remains an alternate choice. A forged counter outside the Tide limit fails atomically', () => {
  const d = duel([{ ...card(0), cost: 4 }], [lance])
  const [a, b] = d.sides
  a.units = [unit('fox')]
  tide(d, 1, 3)
  play(d)
  assert.deepEqual(targets(duelView(d, 'b'), 0), ['fox'])
  const saved = structuredClone(d)
  assert.throws(() => play(d, UNDERTOW), /valid target/)
  assert.deepEqual(d, saved)
  play(d, 'fox')
  assert.equal(a.units[0].frozen, lance.amount)
  assert.equal(a.units.length, 2)
  assert.equal(b.grave.length, 1)
})

test('An answer to Undertow removes only the counter directly beneath it and preserves the original spell', () => {
  const d = duel([spell('burn'), lance], [lance])
  tide(d, 0, 3)
  tide(d, 1, 3)
  play(d, 'b')
  play(d, UNDERTOW)
  const resumed: Duel = JSON.parse(JSON.stringify(d))
  assert.equal(resumed.priority, 'a')
  play(resumed, UNDERTOW)
  assert.equal(resumed.sides[1].life, 18)
  assert.deepEqual(resumed.stack, [])
  assert.equal(resumed.sides[0].grave.length, 2)
  assert.equal(resumed.sides[1].grave.length, 1)
  assert.equal(resumed.events.filter((e) => e.type === 'fizzle').length, 1)
})

test('Auto-payment on an opposing turn reserves mana for another instant before a creature', () => {
  const cards = generateWorld([], [], 53).cards
  const take = (school: School, art: number) => cards.find((c) => c.school === school && c.art === art)!
  const d = duel([card(0)], [take('Ember', 16), take('Tide', 18), take('Bloom', 0)])
  const [, b] = d.sides
  b.lands = [land(), land('Tide'), land('Bloom')]
  b.mana = b.maxMana = 3
  play(d)
  assert.equal(d.priority, 'b')
  play(d, 'a')
  assert.deepEqual(b.spent, [0, 2])
  assert.equal(d.priority, 'b')
  assert.ok(canCast(duelView(d, 'b'), 0))
  play(d, 'a')
  assert.equal(b.mana, 0)
  assert.deepEqual(d.stack, [])
})
