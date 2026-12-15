import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beginDuel,
  canCast,
  duelView,
  fight,
  responding,
  UNDERTOW,
  type Duel,
  type Unit,
} from '../src/duel'
import { landCard, cardType, hasUndertow, autoLands } from '../src/edition'
import { botMove } from '../src/strategy'
import { SCHOOLS, generateWorld, type Card, type Effect, type School } from '../src/world'

const set = generateWorld([], [], 8931)
const ember = set.cards.filter((c) => c.school === 'Ember')
const land = landCard('Ember', set.seed)
const instant = (effect: Effect, amount: number): Card => ({
  ...ember[16],
  effect,
  amount,
  cost: 1,
})
function body(id: string, size: number, keyword?: Card['keyword']): Unit {
  return {
    id,
    card: { ...ember[1], keyword, power: size, health: size },
    attack: size,
    health: size,
    maxHealth: size,
    sick: false,
    tapped: false,
    frozen: 0,
    ward: keyword === 'Shield',
  }
}
function setup(hand: Card[], reply: Card[], responses = true) {
  const deck = [...ember, ...Array(17).fill(land)]
  const d = beginDuel(
    { id: 'a', name: 'Aria', deck },
    { id: 'b', name: 'Bran', deck },
    'tide',
    2,
    true,
    responses,
  )
  for (const [i, side] of d.sides.entries()) {
    side.hand = i === 0 ? hand : reply
    side.spent = []
    side.lands = [land, land, land, land]
    side.mana = side.maxMana = side.lands.length
  }
  return d
}
function move(d: Duel) {
  const action = botMove(duelView(d, d.priority))
  fight(d, d.priority, action)
  return action
}

test('A bot saves the endangered ally with the smallest sufficient trick and lets a shield absorb damage', () => {
  for (const shield of [false, true]) {
    const d = setup([instant('burn', 3)], [instant('grow', 1), instant('grow', 2)])
    const defender = d.sides[1]
    defender.units = [body('sentry', 4), body('moth', 2, shield ? 'Shield' : undefined)]
    fight(d, 'a', { type: 'cast', index: 0, target: 'moth' })
    assert.equal(d.priority, 'b')
    if (shield) assert.deepEqual(move(d), { type: 'pass' })
    else {
      assert.deepEqual(move(d), { type: 'cast', index: 1, target: 'moth' })
      assert.deepEqual(move(d), { type: 'pass' })
    }
    assert.equal(d.stack?.length, 0)
    assert.equal(defender.units[1].health, shield ? 2 : 1)
    assert.equal(defender.units[1].ward, false)
  }
})

test('A bot removes a target before a pending buff resolves, but passes on an unrelated spell', () => {
  const d = setup([instant('grow', 2)], [land, ember[0], instant('burn', 2)])
  d.sides[0].units = [body('fox', 2)]
  fight(d, 'a', { type: 'cast', index: 0, target: 'fox' })
  assert.deepEqual(move(d), { type: 'cast', index: 2, target: 'fox' })
  assert.equal(d.sides[0].units.length, 0)
  assert.equal(d.events.at(-1)?.type, 'fizzle')
  const next = setup([ember[0]], [land, instant('burn', 2)])
  fight(next, 'a', { type: 'cast', index: 0 })
  assert.deepEqual(move(next), { type: 'pass' })
  assert.equal(next.sides[0].units.length, 1)
})

test('A bot heals through lethal damage or wins first with its own instant', () => {
  for (const lethal of [false, true]) {
    const d = setup([instant('burn', 3)], [instant('heal', 4), instant('burn', 2)])
    d.sides[1].life = 2
    if (lethal) d.sides[0].life = 2
    fight(d, 'a', { type: 'cast', index: 0, target: 'b' })
    if (lethal) {
      assert.deepEqual(move(d), { type: 'cast', index: 1, target: 'a' })
      assert.equal(d.winner, 'b')
    } else {
      assert.deepEqual(move(d), { type: 'cast', index: 0 })
      assert.deepEqual(move(d), { type: 'pass' })
      assert.equal(d.sides[1].life, 3)
    }
  }
})

test('A bot holds growth until blocks to turn a losing trade around, preserving earlier table play', () => {
  for (const enabled of [true, false]) {
    const d = setup([instant('grow', 2)], [], enabled)
    const [a, b] = d.sides
    a.units = [body('fox', 2)]
    b.units = [body('sentry', 3)]
    if (!enabled) assert.deepEqual(move(d), { type: 'cast', index: 0, target: 'fox' })
    assert.deepEqual(move(d), { type: 'attack', attackers: ['fox'] })
    fight(d, 'b', { type: 'block', blocks: { fox: 'sentry' } })
    if (enabled) {
      assert.equal(d.phase, 'clash')
      assert.deepEqual(move(d), { type: 'cast', index: 0, target: 'fox' })
    }
    assert.equal(a.units[0].attack, 4)
    assert.equal(b.units.length, 0)
  }
})

test('One growth trick supports a single risky attacker and can stop lethal trample', () => {
  const d = setup([instant('grow', 2)], [])
  d.sides[0].units = [body('fox', 2), body('moth', 2)]
  d.sides[1].units = [body('sentry', 3), body('raven', 3)]
  assert.deepEqual(move(d), { type: 'attack', attackers: ['fox'] })

  const defense = setup([], [instant('grow', 1)])
  defense.sides[0].units = [body('giant', 5, 'Trample')]
  defense.sides[1].units = [body('scout', 2)]
  defense.sides[1].life = 3
  fight(defense, 'a', { type: 'attack', attackers: ['giant'] })
  fight(defense, 'b', { type: 'block', blocks: { giant: 'scout' } })
  assert.deepEqual(move(defense), { type: 'cast', index: 0, target: 'scout' })
  assert.equal(defense.sides[1].life, 1)
})

test('A bot recognizes lethal unblocked damage on both sides of a locked combat', () => {
  const d = setup([instant('grow', 1)], [instant('frost', 1)])
  d.sides[0].units = [body('fox', 2)]
  d.sides[1].life = 3
  fight(d, 'a', { type: 'attack', attackers: ['fox'] })
  fight(d, 'b', { type: 'block', blocks: {} })
  assert.deepEqual(move(d), { type: 'cast', index: 0, target: 'fox' })
  assert.deepEqual(move(d), { type: 'pass' })
  assert.deepEqual(move(d), { type: 'cast', index: 0, target: 'fox' })
  assert.equal(d.sides[1].life, 3)
  assert.equal(d.turn, 2)
})

const undertow = set.cards.find(hasUndertow)!
const tide = landCard('Tide', set.seed)
const cancel = { type: 'cast', index: 0, target: UNDERTOW }

test('Undertow stops lethal damage, dangerous creatures and a board clear', () => {
  for (const threat of [instant('burn', 3), ember[4], instant('blast', 2)]) {
    const d = setup([threat], [undertow])
    const [attacker, defender] = d.sides
    defender.lands = Array(4).fill(tide)
    defender.units = [body('sentry', 2), body('fox', 1)]
    defender.life = 3
    fight(d, 'a', { type: 'cast', index: 0, target: threat.effect === 'burn' ? 'b' : undefined })
    assert.deepEqual(move(d), cancel)
    assert.equal(defender.life, 3)
    assert.equal(defender.units.length, 2)
    assert.equal(attacker.units.length, 0)
    assert.equal(attacker.grave[0], threat)
  }
})

test('An affordable freeze cannot cancel an expensive creature without enough Tide lands', () => {
  const d = setup([ember[4]], [undertow])
  d.sides[0].units = [body('sentry', 2)]
  d.sides[1].lands = [tide, land, land, land]
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.deepEqual(move(d), { type: 'pass' })
  assert.equal(d.sides[0].units.length, 2)
})

test('Both bots can contest the same creature with Undertow even on an empty field', () => {
  const d = setup([ember[4], undertow], [undertow])
  const [a, b] = d.sides
  a.lands = [land, land, land, tide, tide, tide]
  a.maxMana = a.mana = a.lands.length
  b.lands = Array(4).fill(tide)
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.deepEqual(move(d), cancel)
  assert.equal(d.stack?.length, 2)
  assert.deepEqual(move(d), cancel)
  assert.equal(a.units[0].card, ember[4])
  assert.deepEqual(a.grave, [undertow])
  assert.deepEqual(b.grave, [undertow])
})

test('Seeded duels complete with legal replies, passes and locked combat decisions', (t) => {
  let replies = 0,
    passes = 0,
    counters = 0,
    clashes = 0
  const games = process.env.MAELSTROM_BALANCE === 'full' ? 1000 : 100
  let random = 4291
  for (let seed = 0; seed < games; seed++) {
    const world = generateWorld([], [], seed)
    function deck(school: School) {
      const cards = world.cards.filter((c) => c.school === school)
      const lands = autoLands(cards).map((s) => landCard(s, world.seed))
      const deck = [...cards, ...lands]
      for (let i = deck.length - 1; i > 0; i--) {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0
        const j = Math.floor((random / 4294967296) * (i + 1))
        ;[deck[i], deck[j]] = [deck[j], deck[i]]
      }
      return deck
    }
    const d = beginDuel(
      { id: 'a', name: 'Aria', deck: deck(SCHOOLS[seed % 5]) },
      { id: 'b', name: 'Bran', deck: deck(SCHOOLS[(seed + 1 + (Math.floor(seed / 5) % 4)) % 5]) },
      world.rule,
      2,
      true,
      true,
    )
    for (let i = 0; !d.winner && i < 400; i++) {
      const b = duelView(d, d.priority)
      const action = botMove(b)
      if (responding(b)) {
        if (b.phase === 'clash') clashes++
        if (action.type === 'cast') {
          replies++
          if (action.target === UNDERTOW) counters++
          assert.equal(cardType(b.hand[action.index]), 'Reaction')
          assert.ok(canCast(b, action.index))
        } else {
          passes++
          assert.equal(action.type, 'pass')
        }
      }
      fight(d, d.priority, action)
    }
    assert.ok(d.winner)
  }
  t.diagnostic(JSON.stringify({ games, replies, passes, clashes, counters }))
  assert.ok(replies && passes && clashes)
})
