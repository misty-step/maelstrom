import assert from 'node:assert/strict'
import test from 'node:test'
import { autoLands, cardType, landCard, pips } from '../src/edition'
import {
  beginDuel,
  canCast,
  castCost,
  duelView,
  fight,
  payment,
  targets,
  type Duel,
  type Unit,
} from '../src/duel'
import { act, createRoom, joinRoom, view } from '../src/engine'
import { botMove, draftChoice } from '../src/strategy'
import { generateWorld, SCHOOLS, type Card, type Rule, type School } from '../src/world'

const world = generateWorld([], [], 8931)
const card = (art: number, changes: Partial<Card> = {}): Card => ({
  ...world.cards.find((c) => c.school === 'Ember' && c.art === art)!,
  ...changes,
})
const land = (school: School = 'Ember') => landCard(school, world.seed)
const first = { id: 'a', name: 'Aria' }
const second = { id: 'b', name: 'Bran' }
function deck(school: School = 'Ember', set = world) {
  const spells = set.cards.filter((c) => c.school === school)
  return [...spells, ...autoLands(spells).map((s) => landCard(s, set.seed))]
}
function duel(rule: Rule = 'tide', postcombat = false) {
  return beginDuel({ ...first, deck: deck() }, { ...second, deck: deck('Tide') }, rule, 2, postcombat)
}
function fund(d: Duel, index: number, schools: School[]) {
  const s = d.sides[index]
  s.lands = schools.map(land)
  s.spent = []
  s.mana = s.maxMana = schools.length
}
function unit(id: string, c: Card): Unit {
  return {
    id,
    card: c,
    sick: false,
    tapped: false,
    attack: c.power,
    health: c.health,
    maxHealth: c.health,
    frozen: 0,
    ward: c.keyword === 'Shield',
  }
}
const cast = (d: Duel, index = 0, target?: string) =>
  fight(d, d.priority, { type: 'cast', index, target })
const pass = (d: Duel) => fight(d, d.priority, { type: 'attack', attackers: [] })

test('A 45-pick draft validates 23 picks and 17 school lands before locking a seat', () => {
  const r = createRoom('TABLE1', first, false, 222)
  joinRoom(r, second)
  act(r, 'a', { type: 'start' }, world)
  for (let pick = 0; pick < 45; pick++) {
    for (const seat of r.players) {
      const v = view(r, seat.id)
      assert.equal(v.edition, 2)
      assert.equal(v.pack.length, 15 - (pick % 15))
      if (pick % 15 === 0) {
        assert.ok(['mythic', 'rare'].includes(v.pack[0].rarity))
        assert.ok(v.pack.slice(1, 4).every((c) => c.rarity === 'uncommon'))
        assert.ok(v.pack.slice(4).every((c) => c.rarity === 'common'))
        for (const s of SCHOOLS) assert.ok(v.pack.slice(4).filter((c) => c.school === s).length >= 2)
      }
      act(r, seat.id, { type: 'pick', index: draftChoice(v.pack, v.pool, world.rule, 2) })
    }
  }
  const { pool, recommended: indices } = view(r, 'a')
  assert.equal(pool.length, 45)
  assert.equal(indices.length, 23)
  const suggested = autoLands(indices.map((i) => pool[i]))
  assert.equal(suggested.length, 17)
  for (const index of indices)
    assert.ok(suggested.filter((s) => s === pool[index].school).length >= pips(pool[index]))
  for (const lands of [[], suggested.slice(1), [...suggested, 'Tide'], ['Fake', ...suggested.slice(1)]]) {
    assert.throws(
      () => act(r, 'a', { type: 'deck', indices, lands: lands as School[] }),
      /17 basic lands/,
    )
    assert.equal(r.players[0].deck, null)
  }
  const lands: School[] = [...Array<School>(8).fill('Dusk'), ...Array<School>(9).fill('Dawn')]
  act(r, 'a', { type: 'deck', indices, lands })
  assert.ok(!('lands' in view(r, 'b').players[0]))
  const old = structuredClone(r)
  delete old.postcombat
  act(old, 'b', { type: 'deck', indices: view(old, 'b').recommended })
  assert.ok(!view(old, 'a').battle?.postcombat)
  act(r, 'b', { type: 'deck', indices: view(r, 'b').recommended })
  assert.equal(view(r, 'a').battle?.postcombat, true)
  const a = r.duels[0].sides.find((s) => s.id === 'a')!
  assert.equal(a.hand.length + a.deck.length, 40)
  assert.deepEqual(
    [...a.hand, ...a.deck]
      .filter((c) => cardType(c) === 'Land')
      .map((c) => c.school)
      .sort(),
    lands.sort(),
  )
})

test('Opening hands retain the shuffled deck contents and a playable turn-three line', () => {
  const spells = [
    ...Array<Card>(22).fill(card(15)),
    card(1, { school: 'Bloom', cost: 2, rarity: 'rare' }),
  ]
  const cards = [...spells, ...Array<Card>(15).fill(land()), land('Bloom'), land('Bloom')]
  const d = beginDuel({ ...first, deck: cards }, { ...second, deck: cards }, 'mist', 2)
  const a = d.sides[0]
  assert.equal(a.life, 20)
  assert.equal(a.mana, 0)
  assert.equal(a.hand.length, 7)
  assert.equal(a.deck.length, 33)
  assert.equal(a.hand.filter((c) => cardType(c) === 'Land').length, 3)
  assert.ok(a.hand.includes(spells[22]))
  assert.equal(a.hand.filter((c) => cardType(c) === 'Land' && c.school === 'Bloom').length, 2)
  assert.deepEqual([...a.hand, ...a.deck].map((c) => c.id).sort(), cards.map((c) => c.id).sort())
  pass(d)
  assert.equal(d.sides[1].hand.length, 9)
  assert.equal(d.sides[1].mana, 0)
  assert.equal(d.events.filter((e) => e.type === 'draw').length, 2)
  assert.ok(d.events.some((e) => e.type === 'trigger' && e.text?.includes('going second')))
})

test('One land per turn, real school symbols, generic payment and refresh', () => {
  const d = duel('mist')
  const [a] = d.sides
  a.hand = [land(), land(), card(1, { cost: 2, rarity: 'rare' })]
  assert.deepEqual(payment(duelView(d, 'a'), 0), [])
  cast(d)
  assert.equal(a.mana, 1)
  assert.equal(a.landPlayed, true)
  const saved = structuredClone(d)
  assert.throws(() => cast(d))
  assert.deepEqual(d, saved)
  pass(d)
  pass(d)
  cast(d)
  assert.equal(a.mana, 2)
  assert.deepEqual(payment(duelView(d, 'a'), 0), [0, 1])
  cast(d)
  assert.equal(a.mana, 0)
  assert.deepEqual(a.spent, [0, 1])
  const event = d.events.findLast((e) => e.type === 'mana')!
  assert.deepEqual([event.amount, event.before, event.after, event.indices], [-2, 2, 0, [0, 1]])
  assert.ok(d.events.findLast((e) => e.type === 'cast')?.unit?.ward)
  pass(d)
  assert.equal(a.mana, 0)
  pass(d)
  assert.equal(a.mana, 2)
  assert.deepEqual(a.spent, [])
  assert.equal(a.landPlayed, false)
  fund(d, 0, ['Ember', 'Tide', 'Dusk'])
  a.hand = [card(1, { cost: 3, rarity: 'rare' })]
  assert.equal(payment(duelView(d, 'a'), 0), null)
  assert.throws(() => cast(d))
  a.hand = [card(1, { cost: 2 }), card(0, { cost: 1 })]
  fund(d, 0, ['Ember', 'Ember', 'Tide'])
  assert.deepEqual(payment(duelView(d, 'a'), 0), [0, 2])
  cast(d)
  assert.equal(canCast(duelView(d, 'a'), 0), true)
  a.hand = [card(1, { cost: 2 })]
  assert.equal(castCost(duelView(d, 'a'), 0), 2)
})

test('Twin Moons triggers when a land raises capacity, never during a later untap', () => {
  const d = duel()
  fund(d, 0, ['Ember', 'Tide'])
  d.sides[0].hand = [land()]
  cast(d)
  assert.equal(d.sides[0].hand.length, 1)
  pass(d)
  pass(d)
  assert.equal(d.sides[0].hand.length, 2)
  assert.equal(d.events.filter((e) => e.text?.includes('Twin Moons')).length, 1)
})

test('Artifacts persist, draw once and grow only the first creature. Enchantments trigger on entry and friendly spells', () => {
  const d = duel()
  const [a, b] = d.sides
  fund(d, 0, Array(10).fill('Ember'))
  a.hand = [
    card(20, { cost: 1, effect: 'grow' }),
    card(19, { cost: 1, effect: 'frost' }),
    card(0),
    card(0),
    card(18, { cost: 1, effect: 'heal', amount: 3 }),
  ]
  assert.deepEqual(targets(duelView(d, 'a'), 0), [])
  assert.throws(() => cast(d, 0, 'b'))
  cast(d)
  assert.equal(b.life, 19)
  assert.deepEqual(targets(duelView(d, 'a'), 0), [])
  cast(d)
  assert.equal(b.life, 18)
  assert.equal(a.permanents.length, 2)
  assert.equal(a.grave.length, 0)
  assert.equal(a.deck.length, 32)
  cast(d)
  cast(d)
  assert.equal(a.units[0].attack, card(0).power + 1)
  assert.equal(a.units[1].attack, card(0).power)
  assert.equal(b.life, 18)
  cast(d)
  assert.equal(b.life, 17)
  assert.equal(a.life, 23)
  assert.equal(a.grave.length, 1)
  pass(d)
  pass(d)
  a.hand = [card(0)]
  cast(d)
  assert.equal(a.units[2].attack, card(0).power + 1)
})

test('Only instants work on defense and an enchantment does not trigger on the opponent’s turn', () => {
  const d = duel()
  const [a, b] = d.sides
  a.units = [unit('moth', card(1))]
  b.hand = [land(), card(0), card(19), card(20), card(22), card(18, { effect: 'frost', amount: 1 })]
  b.permanents = [card(20)]
  fund(d, 1, Array(8).fill('Ember'))
  fight(d, 'a', { type: 'attack', attackers: ['moth'] })
  assert.equal(d.phase, 'block')
  for (let i = 0; i < 5; i++) assert.equal(canCast(duelView(d, 'b'), i), false)
  assert.throws(() => cast(d, 1))
  cast(d, 5, 'moth')
  assert.equal(a.life, 20)
  assert.deepEqual(d.attackers, [])
  fight(d, 'b', { type: 'block', blocks: {} })
  assert.equal(a.units[0].frozen, 0)
  assert.equal(b.life, 20)
})

test('Rares and legends trigger alongside the world rule, including a matching land for legendary spells', () => {
  const d = duel('echo')
  const [a] = d.sides
  fund(d, 0, Array(12).fill('Ember'))
  a.hand = [
    land(),
    card(13, { cost: 2 }),
    card(15, { cost: 2 }),
    card(22, { cost: 2, effect: 'heal', amount: 1 }),
  ]
  cast(d)
  cast(d)
  assert.equal(a.life, 21)
  assert.equal(a.deck.length, 33)
  cast(d)
  assert.equal(a.units[0].attack, card(13).power + 1)
  assert.equal(a.units[1].attack, card(15).power)
  assert.equal(a.deck.length, 32)
  cast(d)
  assert.equal(a.deck.length, 29)
  assert.equal(a.life, 22)
})

test('Public combat events preserve pairs, shields, damage and death draws without exposing hidden cards', () => {
  const d = duel()
  const [a, b] = d.sides
  a.units = [unit('raider', card(14, { power: 5, health: 2, keyword: 'Trample' }))]
  b.units = [unit('guardian', card(1, { power: 3, health: 2, keyword: 'Shield' }))]
  a.deck[0] = card(2, { name: 'Private next draw' })
  fight(d, 'a', { type: 'attack', attackers: ['raider'] })
  fight(d, 'b', { type: 'block', blocks: { raider: 'guardian' } })
  const events = duelView(d, 'b').events
  assert.deepEqual(
    events.map((e) => e.seq),
    events.map((_, i) => i + 1),
  )
  assert.deepEqual(
    events
      .filter((e) => ['attack', 'block', 'shield', 'death'].includes(e.type))
      .map((e) => [e.type, e.source, e.target]),
    [
      ['attack', 'raider', 'b'],
      ['block', 'guardian', 'raider'],
      ['shield', 'raider', 'guardian'],
      ['death', undefined, 'raider'],
    ],
  )
  assert.equal(a.units.length, 0)
  assert.equal(a.hand.length, 9)
  assert.equal(b.units[0].ward, false)
  assert.equal(b.life, 17)
  assert.equal(events.filter((e) => e.type === 'draw' && e.side === 'a').length, 2)
  assert.ok(!JSON.stringify(duelView(d, 'b')).includes('Private next draw'))
  assert.ok(events.filter((e) => e.type === 'draw').every((e) => !e.card && !e.unit))
  const hit = events.find((e) => e.type === 'damage' && e.target === 'b')!
  assert.deepEqual([hit.before, hit.after, hit.amount], [20, 17, 3])
})

test('Death-trigger fatigue can end a duel and a bounded public timeline survives resumption', () => {
  const d = duel()
  const [a, b] = d.sides
  a.units = [unit('u1', card(14, { health: 1, keyword: undefined }))]
  b.units = [unit('u2', card(1))]
  a.deck = []
  a.life = 2
  fight(d, 'a', { type: 'attack', attackers: ['u1'] })
  fight(d, 'b', { type: 'block', blocks: { u1: 'u2' } })
  assert.equal(d.winner, 'b')
  assert.equal(d.events.at(-1)?.type, 'win')
  const long = duel()
  while (!long.winner) pass(long)
  const snapshot = JSON.parse(JSON.stringify(long)) as Duel
  assert.equal(snapshot.events.length, 64)
  assert.ok(snapshot.events[0].seq > 1)
  assert.equal(snapshot.events.at(-1)!.seq - snapshot.events[0].seq, 63)
})

test('Both blockers are declared before damage, then all deaths precede the first death trigger', () => {
  const d = duel()
  const [a, b] = d.sides
  const doomed = card(14, { keyword: undefined, power: 3, health: 2 })
  a.units = [unit('u1', doomed), unit('u2', doomed)]
  b.units = [unit('u3', doomed), unit('u4', doomed)]
  fight(d, 'a', { type: 'attack', attackers: ['u1', 'u2'] })
  fight(d, 'b', { type: 'block', blocks: { u1: 'u3', u2: 'u4' } })
  const types = d.events.map((e) => e.type)
  assert.equal(types.filter((t) => t === 'block').length, 2)
  assert.equal(types.filter((t) => t === 'death').length, 4)
  assert.ok(types.lastIndexOf('block') < types.indexOf('damage'))
  assert.ok(types.lastIndexOf('damage') < types.indexOf('death'))
  assert.ok(types.lastIndexOf('death') < types.indexOf('trigger'))
})

for (const responses of [false, true])
  test(
    'Seeded, complete bot duels use the same colored payment rules and both seats win ' +
      (responses ? 'with responses' : 'before responses'),
    (t) => {
      let random = 12341
      function shuffle<T>(cards: T[]) {
        for (let i = cards.length - 1; i > 0; i--) {
          random = (Math.imul(random, 1664525) + 1013904223) >>> 0
          const j = Math.floor((random / 4294967296) * (i + 1))
          ;[cards[i], cards[j]] = [cards[j], cards[i]]
        }
        return cards
      }
      let firstWins = 0
      let turns = 0
      let games = 0
      const worlds = process.env.WILD_MAGIC_BALANCE === 'full' ? 500 : 50
      for (let n = 0; n < worlds; n++) {
        const set = generateWorld([], [], n)
        for (const [i, a] of SCHOOLS.entries())
          for (const b of SCHOOLS.slice(i + 1)) {
            const [left, right] = shuffle([shuffle(deck(a, set)), shuffle(deck(b, set))])
            const d = beginDuel(
              { ...first, deck: left },
              { ...second, deck: right },
              set.rule,
              2,
              true,
              responses,
            )
            for (let steps = 0; steps < 300 && !d.winner; steps++) {
              const b = duelView(d, d.priority)
              const move = botMove(b)
              if (move.type === 'cast') {
                assert.ok(canCast(b, move.index))
                const indices = payment(b, move.index)!
                const card = b.hand[move.index]
                assert.equal(indices.length, card.cost)
                assert.ok(
                  indices.filter((i) => b.you.lands[i].school === card.school).length >= pips(card),
                )
              }
              fight(d, b.you.id, move)
            }
            assert.ok(d.winner)
            turns += d.turn
            games++
            if (d.winner === 'a') firstWins++
          }
      }
      t.diagnostic(
        JSON.stringify({ games, responses, firstSeat: firstWins / games, meanTurns: turns / games }),
      )
      assert.ok(firstWins / games > 0.4 && firstWins / games < 0.6)
    },
  )

test('Combat returns priority to the attacker only for a legal second main phase', () => {
  const d = duel('tide', true)
  const [a, b] = d.sides
  a.hand = [land(), card(0, { cost: 1, keyword: 'Haste' })]
  a.units = [unit('vigilant', card(1, { keyword: 'Vigilance', health: 4, power: 2 }))]
  b.units = [unit('defender', card(1, { keyword: undefined, health: 4, power: 1 }))]
  fight(d, 'a', { type: 'attack', attackers: ['vigilant'] })
  assert.equal(d.phase, 'block')
  fight(d, 'b', { type: 'block', blocks: { vigilant: 'defender' } })
  assert.deepEqual(
    [d.active, d.priority, d.turn, d.phase, d.afterCombat, d.attackers],
    ['a', 'a', 1, 'main', true, []],
  )
  assert.equal(d.events.at(-1)?.type, 'postcombat')
  assert.equal(duelView(d, 'b').afterCombat, true)
  assert.deepEqual([a.units[0].health, b.units[0].health], [3, 2])
  const restored = JSON.parse(JSON.stringify(d)) as Duel
  for (const move of ['land', 'creature']) {
    const action = botMove(duelView(restored, 'a'))
    assert.equal(action.type, 'cast', move)
    fight(restored, 'a', action)
  }
  assert.equal(restored.sides[0].units.length, 2)
  assert.deepEqual(botMove(duelView(restored, 'a')), { type: 'attack', attackers: [] })
  for (const { id } of restored.sides[0].units)
    assert.throws(() => fight(restored, 'a', { type: 'attack', attackers: [id] }), /combat/)
  assert.equal(restored.priority, 'a')
  pass(restored)
  assert.equal(restored.priority, 'b')
  assert.equal(restored.turn, 2)
  assert.ok(!duelView(restored, 'a').afterCombat)
  assert.equal(restored.sides[0].units[0].health, 4)
})

test('A late relic cannot reward the second creature even after combat. Its next bonus lasts', () => {
  const d = duel('echo', true)
  const [a, b] = d.sides
  fund(d, 0, ['Ember', 'Ember', 'Ember'])
  const creature = card(1, { cost: 1, keyword: undefined })
  const relic = card(19, { cost: 1, name: 'Cities Relic' })
  a.units = [unit('scout', creature)]
  a.hand = [land(), creature, relic, land(), creature]
  b.hand = []
  cast(d)
  cast(d)
  assert.equal(duelView(d, 'b').foe.creatureCast, true)
  assert.equal(duelView(d, 'a').you.creatureCast, true)
  fight(d, 'a', { type: 'attack', attackers: ['scout'] })
  assert.equal(d.afterCombat, true)
  assert.equal(a.mana, 3)
  assert.equal(a.units[0].tapped, true)
  cast(d)
  assert.equal(a.deck.length, 31) // relic entry and Resonance across the two main phases
  assert.equal(a.spent.length, 2)
  assert.throws(() => cast(d), /cannot play/)
  cast(d, 1)
  assert.equal(a.units[2].attack, creature.power)
  assert.ok(!d.events.some((e) => e.type === 'grow'))
  pass(d)
  pass(d)
  assert.equal(duelView(d, 'a').you.creatureCast, false)
  a.hand = [creature]
  cast(d)
  assert.equal(a.units[3].attack, creature.power + 1)
  assert.equal(a.units[3].maxHealth, creature.health + 1)
  const event = d.events.findLast((e) => e.type === 'trigger' && e.card?.name === 'Cities Relic')
  assert.match(event!.text!, /first creature/)
  assert.equal(event!.target, a.units[3].id)
  pass(d)
  assert.equal(a.units[3].attack, creature.power + 1)
  assert.equal(a.units[3].health, creature.health + 1)
})

test('Old duels and attacks with no legal follow-up bypass the second main phase', () => {
  for (const enabled of [false, true]) {
    const d = duel('tide', enabled)
    const [a, b] = d.sides
    a.units = [unit('scout', card(1))]
    b.hand = []
    a.hand = enabled ? [card(1)] : [land()]
    fight(d, 'a', { type: 'attack', attackers: ['scout'] })
    assert.equal(d.turn, 2)
    assert.equal(d.priority, 'b')
    assert.ok(!d.events.some((e) => e.type === 'postcombat'))
  }
})

test('Combat death draws can open a second main phase for an otherwise empty hand', () => {
  const d = duel('tide', true)
  const [a, b] = d.sides
  a.hand = []
  a.deck = [land(), card(1, { cost: 1 })]
  a.units = [unit('scout', card(14, { health: 1, keyword: undefined }))]
  b.units = [unit('sentry', card(1, { power: 2 }))]
  fight(d, 'a', { type: 'attack', attackers: ['scout'] })
  fight(d, 'b', { type: 'block', blocks: { scout: 'sentry' } })
  assert.equal(d.afterCombat, true)
  assert.equal(a.hand.length, 2)
  assert.equal(d.events.at(-2)?.type, 'draw')
  assert.equal(d.events.at(-1)?.type, 'postcombat')
  assert.equal(duelView(d, 'a').you.creatureCast, false)
  assert.equal(canCast(duelView(d, 'a'), 0), true)
})
