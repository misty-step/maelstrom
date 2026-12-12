import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoom, joinRoom, act, view, type Room } from '../src/engine'
import {
  beginDuel,
  canAttack,
  canBlock,
  canCast,
  castCost,
  duelView,
  fight,
  type Duel,
  type Unit,
} from '../src/duel'
import { botMove, draftChoice } from '../src/strategy'
import { generateWorld, type Card, type Keyword, type Rule } from '../src/world'

const host = { id: 'a', name: 'Mae' }
const guest = { id: 'b', name: 'Ion' }
const world = generateWorld(['Starlit fjords'], [], 17)
const summon: Card = {
  id: 'unit',
  cost: 1,
  name: 'Moth',
  power: 2,
  health: 2,
  school: 'Bloom',
  text: '',
  kind: 'creature',
  art: 1,
  rarity: 'common',
}
const burn: Card = { ...summon, kind: 'spell', name: 'Flare', effect: 'burn', amount: 2 }
function unit(id: string, keyword?: Keyword): Unit {
  return {
    id,
    card: { ...summon, keyword },
    sick: false,
    tapped: false,
    frozen: 0,
    ward: keyword === 'Shield',
    health: 2,
    maxHealth: 2,
    attack: 2,
  }
}
function duel(cards: Card[], rule: Rule = 'echo') {
  return beginDuel(
    { ...host, deck: [...cards, ...Array(20 - cards.length).fill(summon)] },
    { ...guest, deck: Array(20).fill(summon) },
    rule,
  )
}
const pass = (d: Duel) => fight(d, d.active, { type: 'attack', attackers: [] })

test('Private lobby, simultaneous passes, late join and reconnect', () => {
  const r = createRoom('CODE01', host)
  assert.throws(() => act(r, 'a', { type: 'start' }, world))
  joinRoom(r, guest)
  act(r, 'b', { type: 'idea', idea: 'A lighthouse' })
  assert.equal(view(r, 'a').players[1].idea, 'A lighthouse')
  assert.throws(() => act(r, 'b', { type: 'start' }, world))
  act(r, 'a', { type: 'start' }, world)
  assert.throws(() => joinRoom(r, { id: 'c', name: 'Late' }))
  assert.throws(() => view(r, 'c'))
  const pack = view(r, 'a').pack
  assert.equal(pack.length, 15)
  assert.equal(new Set(pack.map((c) => c.id)).size, 15)
  assert.equal(new Set(pack.map((c) => c.school)).size, 5)
  assert.equal(pack.filter((c) => c.rarity === 'uncommon').length, 3)
  assert.equal(pack.filter((c) => c.rarity === 'common').length, 11)
  assert.ok(['rare', 'mythic'].includes(pack[0].rarity))
  assert.ok(pack.slice(1, 4).every((c) => c.rarity === 'uncommon'))
  assert.ok(pack.slice(4).every((c) => c.rarity === 'common'))
  assert.throws(() => act(r, 'a', { type: 'pick', index: -1 }))
  act(r, 'a', { type: 'pick', index: 2 })
  assert.deepEqual(view(r, 'a').pack, [])
  assert.throws(() => act(r, 'a', { type: 'pick', index: 0 }))
  const resumed = view(joinRoom(JSON.parse(JSON.stringify(r)), host), 'a')
  assert.equal(resumed.pool.length, 1)
  assert.equal(resumed.pool[0].id, pack[2].id)
  assert.ok(!('pack' in view(r, 'b').players[0]))
  assert.ok(!('pool' in view(r, 'b').players[0]))
  assert.ok(!('random' in view(r, 'b')))
  act(r, 'b', { type: 'pick', index: 0 })
  assert.deepEqual(
    view(r, 'b').pack,
    pack.filter((_, i) => i !== 2),
  )
})

function playDraft(r: Room) {
  const packSize = r.edition === 2 ? 15 : 10
  const deckSize = r.edition === 2 ? 23 : 20
  for (let n = 0; n < packSize * 3; n++) {
    for (const p of r.players.filter((p) => !p.bot)) {
      const v = view(r, p.id)
      assert.equal(v.pack.length, packSize - (n % packSize))
      assert.equal(v.pick, 1 + (n % packSize))
      assert.equal(v.round, 1 + Math.floor(n / packSize))
      act(r, p.id, { type: 'pick', index: draftChoice(v.pack, v.pool, v.world!.rule, v.edition) })
    }
  }
  assert.equal(r.stage, 'build')
  for (const p of r.players.filter((p) => !p.bot)) {
    const v = view(r, p.id)
    assert.equal(v.pool.length, packSize * 3)
    assert.equal(new Set(v.recommended).size, deckSize)
    assert.throws(() => act(r, p.id, { type: 'deck', indices: new Array(deckSize).fill(1) }))
    assert.throws(() =>
      act(r, p.id, { type: 'deck', indices: [...v.recommended.slice(1), packSize * 3] }),
    )
    act(r, p.id, { type: 'deck', indices: v.recommended })
  }
  assert.equal(r.stage, 'battle')
}

function playBracket(r: Room) {
  let steps = 0
  while (r.stage === 'battle') {
    assert.ok(++steps < 1200)
    const current = r.duels.find((d) => !d.winner)!
    const { battle } = view(r, current.priority)
    assert.ok(battle)
    assert.ok(!('hand' in battle.foe) && !('deck' in battle.foe) && !('counts' in battle.foe))
    act(r, current.priority, botMove(battle))
  }
  assert.equal(r.stage, 'complete')
  assert.equal(r.duels.length, r.players.length - 1)
  assert.ok(r.bracket.every((m) => m.winner))
  assert.equal(r.players.filter((p) => !p.eliminated).length, 1)
  assert.equal(r.champion, r.players.find((p) => !p.eliminated)?.id)
}

test('A saved table without an edition keeps the smaller draft, deck and original mana rules', () => {
  const room = createRoom('LEGACY', host, false, 78)
  delete room.edition
  joinRoom(room, guest)
  act(room, 'a', { type: 'start' }, world)
  playDraft(room)
  const d = room.duels[0]
  assert.equal(d.sides[0].life, 18)
  assert.equal(d.sides[0].hand.length, 5)
  assert.equal(d.sides[0].mana, 1)
  // Old snapshots have no animation history or second-edition resources.
  const old = JSON.parse(
    JSON.stringify(room, (key, value) =>
      ['events', 'lands', 'spent', 'permanents', 'landPlayed'].includes(key) ? undefined : value,
    ),
  ) as Room
  assert.deepEqual(view(old, 'a').battle!.events, [])
  playBracket(old)
})

test('Full solo draft against bots resolves to a champion through every world rule', () => {
  for (const rule of ['echo', 'mist', 'bloom', 'embers', 'tide'] as Rule[]) {
    const room = createRoom('SOLO01', host, true, 3000)
    act(room, 'a', { type: 'start' }, { ...world, rule })
    playDraft(room)
    playBracket(room)
  }
})

test('Two through eight simultaneous seats can draft, build and finish a bracket with byes', () => {
  for (let n = 2; n <= 8; n++) {
    const room = createRoom('DRAFT1', host, false, n)
    for (let i = 1; i < n; i++) joinRoom(room, { id: 'p' + i, name: 'Player ' + i })
    act(room, 'a', { type: 'start' }, world)
    playDraft(room)
    playBracket(room)
    assert.equal(room.round, Math.ceil(Math.log2(n)))
  }
})

test('Bot-only matches advance while human players wait, and concessions settle the table', () => {
  const room = createRoom('BOT001', host, true, 42)
  for (let i = 0; i < 6; i++) act(room, 'a', { type: 'bot' })
  assert.throws(() => act(room, 'a', { type: 'bot' }))
  act(room, 'a', { type: 'start' }, world)
  playDraft(room)
  assert.equal(room.duels.filter((d) => !d.winner).length, 1)
  act(room, 'a', { type: 'concede' })
  assert.equal(room.stage, 'complete')
  assert.notEqual(room.champion, 'a')
})

test('Separate rounds invalidate stale actions, independent matches keep their sequence', () => {
  const room = createRoom('BRACK1', host, false, 7)
  for (let n = 1; n <= 3; n++) joinRoom(room, { id: 'seat' + n, name: 'Player' })
  act(room, 'a', { type: 'start' }, world)
  playDraft(room)
  const [first, second] = room.duels
  const seq = room.players.map((p) => p.seq)
  act(room, first.active, { type: 'concede' })
  for (const [i, p] of room.players.entries())
    assert.equal(p.seq, seq[i] + Number(first.sides.some((s) => s.id === p.id)))
  act(room, second.active, { type: 'concede' })
  for (const [i, p] of room.players.entries()) assert.ok(p.seq > seq[i] + 1)
  assert.equal(room.round, 2)
  const advanced = view(room, second.winner!)
  assert.equal(advanced.previousBattle?.winner, second.winner)
  assert.equal(advanced.previousBattle?.events.at(-1)?.type, 'win')
  assert.ok(!('hand' in advanced.previousBattle!.foe))
  assert.notEqual(advanced.battle?.foe.id, advanced.previousBattle?.foe.id)
  assert.equal(view(room, second.active).previousBattle, undefined)
  playBracket(room)
})

test('Mana, targets, phase, attack readiness and initiative are authoritative', () => {
  const d = duel([summon, burn])
  assert.throws(() => fight(d, 'b', { type: 'cast', index: 0 }))
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.equal(canAttack(d.sides[0].units[0]), false)
  assert.equal(canCast(duelView(d, 'a'), 0), false)
  assert.throws(() => fight(d, 'a', { type: 'attack', attackers: ['u1'] }))
  pass(d)
  assert.equal(d.sides[1].mana, 2)
  assert.equal(d.sides[1].maxMana, 1)
  pass(d)
  assert.equal(canAttack(d.sides[0].units[0]), true)
  assert.throws(() => fight(d, 'a', { type: 'attack', attackers: ['u1', 'u1'] }))
  assert.throws(() => fight(d, 'a', { type: 'cast', index: 0, target: 'a' }))
  assert.throws(() => fight(d, 'a', { type: 'cast', index: 0, target: 'u1' }))
  fight(d, 'a', { type: 'cast', index: 0, target: 'b' })
  assert.equal(d.sides[1].life, 16)
  pass(d)
  assert.equal(d.sides[1].mana, 3)
  pass(d)
  pass(d)
  assert.equal(d.sides[1].mana, 3)
})

test('Blocking resolves simultaneous strikes, trample, venom, shields and vigilance', () => {
  const d = duel([])
  const [a, b] = d.sides
  a.units = [{ ...unit('a1', 'Trample'), attack: 5 }, unit('a2', 'Vigilance'), unit('a3', 'Venom')]
  b.units = [unit('b1', 'Shield'), { ...unit('b2'), health: 6, maxHealth: 6 }]
  fight(d, 'a', { type: 'attack', attackers: ['a1', 'a2', 'a3'] })
  assert.equal(d.phase, 'block')
  assert.equal(a.units[0].tapped, true)
  assert.equal(a.units[1].tapped, false)
  assert.throws(() => fight(d, 'b', { type: 'block', blocks: { a1: 'b1', a2: 'b1' } }))
  assert.equal(b.units[0].ward, true)
  fight(d, 'b', { type: 'block', blocks: { a1: 'b1', a3: 'b2' } })
  assert.equal(b.life, 13)
  assert.equal(a.units.length, 1)
  assert.equal(b.units.length, 1)
  assert.equal(b.units[0].ward, false)
  assert.equal(canBlock(unit('b'), unit('a', 'Flying')), false)
  assert.ok(canBlock(unit('b', 'Guard'), unit('a', 'Flying')))
  assert.ok(canBlock(unit('b', 'Flying'), unit('a', 'Flying')))
})

test('Defender can freeze an attacker, attack damage heals through Lifesteal', () => {
  const d = duel([])
  const [a, b] = d.sides
  a.units = [unit('a1', 'Lifesteal'), unit('a2')]
  b.hand = [{ ...burn, effect: 'frost' }]
  b.mana = 1
  fight(d, 'a', { type: 'attack', attackers: ['a1', 'a2'] })
  fight(d, 'b', { type: 'cast', index: 0, target: 'a2' })
  assert.deepEqual(d.attackers, ['a1'])
  fight(d, 'b', { type: 'block', blocks: {} })
  assert.equal(a.life, 20)
  assert.equal(b.life, 16)
  assert.equal(a.units[1].frozen, 1)
  pass(d)
  assert.equal(canAttack(a.units[1]), false)
})

test('Echo draws once, Concord discounts focused schools, and opening creature triggers work', () => {
  const d = duel([summon, summon, { ...summon, cost: 4 }])
  d.sides[0].mana = 6
  fight(d, 'a', { type: 'cast', index: 0 })
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.equal(castCost(duelView(d, 'a'), 0), 3)
  fight(d, 'a', { type: 'cast', index: 0 })
  assert.equal(d.sides[0].hand.length, 3)
  for (const rule of ['bloom', 'mist'] as const) {
    const match = duel([summon, summon], rule)
    match.sides[0].mana = 2
    fight(match, 'a', { type: 'cast', index: 0 })
    fight(match, 'a', { type: 'cast', index: 0 })
    const [first, second] = match.sides[0].units
    assert.equal(first.attack, rule === 'bloom' ? 3 : 2)
    assert.equal(first.ward, rule === 'mist')
    assert.equal(second.attack, 2)
    assert.equal(second.ward, false)
  }
})

test('Unopposed spell, draw and fatigue wins end play immediately', () => {
  const d = duel([burn, burn], 'embers')
  d.sides[0].mana = 2
  d.sides[1].life = 6
  fight(d, 'a', { type: 'cast', index: 0, target: 'b' })
  assert.equal(d.sides[1].life, 2)
  fight(d, 'a', { type: 'cast', index: 0, target: 'b' })
  assert.equal(d.winner, 'a')
  assert.throws(() => pass(d))
  const t = duel([], 'tide')
  for (let i = 0; i < 4; i++) pass(t)
  assert.equal(t.sides[0].hand.length, 8)
  t.sides[1].deck = []
  t.sides[1].life = 1
  pass(t)
  assert.equal(t.winner, 'a')
})
