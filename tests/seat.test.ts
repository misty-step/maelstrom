import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createRoom, joinRoom, view, type Action, type Room } from '../src/engine'
import { botMove } from '../src/strategy'
import { generateWorld } from '../src/world'

const world = generateWorld(['A town of clocks'], [], 121)
const host = { id: 'a', name: 'Mae' }
const friend = { id: 'b', name: 'Rae' }
const third = { id: 'c', name: 'Nico' }

function lobby() {
  return joinRoom(createRoom('PARTY2', host, false, 72), friend)
}

function build(room: Room) {
  act(room, host.id, { type: 'start' }, world)
  while (room.stage === 'draft') {
    for (const p of room.players) if (!p.bot) act(room, p.id, { type: 'pick', index: 0 })
  }
}

function battle(room: Room) {
  build(room)
  for (const p of room.players) {
    if (!p.bot) act(room, p.id, { type: 'deck', indices: view(room, p.id).recommended })
  }
}

function finish(room: Room) {
  let moves = 0
  while (room.stage === 'battle') {
    assert.ok(++moves < 500)
    const d = room.duels.find((duel) => !duel.winner)!
    assert.equal(room.players.find((p) => p.id === d.priority)?.bot, false)
    act(room, d.priority, botMove(view(room, d.priority).battle!))
  }
  assert.equal(room.stage, 'complete')
  assert.ok(room.champion)
  assert.equal(room.duels.length, room.players.length - 1)
}

test('Only a lobby host can remove bots. Refilling gaps keeps identities and names distinct', () => {
  const room = createRoom('PARTY2', { id: 'a', name: 'vesper' }, true)
  joinRoom(room, friend)
  act(room, 'a', { type: 'bot' })
  assert.throws(() => act(room, 'b', { type: 'removeBot', id: 'bot1' }))
  assert.throws(() => act(room, 'a', { type: 'removeBot', id: 'b' }))
  assert.throws(() => act(room, 'a', { type: 'removeBot', id: 'bot3' }))
  const flint = room.players.find((p) => p.id === 'bot2')
  act(room, 'a', { type: 'removeBot', id: 'bot1' })
  while (room.players.length < 8) act(room, 'a', { type: 'bot' })
  assert.equal(room.players.find((p) => p.id === 'bot2'), flint)
  assert.equal(new Set(room.players.map((p) => p.name.toLowerCase())).size, 8)
  assert.equal(new Set(room.players.map((p) => p.id)).size, 8)
  assert.throws(() => view(room, 'bot1'))
})

test('Transfer keeps both seats. A departing host passes hosting to the next human, skipping bots', () => {
  const room = createRoom('PARTY2', host, true)
  assert.throws(() => act(room, 'a', { type: 'leave' }))
  joinRoom(room, friend)
  joinRoom(room, third)
  for (const id of ['a', 'bot1', 'missing']) {
    assert.throws(() => act(room, 'a', { type: 'transfer', id }))
  }
  assert.throws(() => act(room, 'b', { type: 'transfer', id: 'c' }))
  act(room, 'a', { type: 'transfer', id: 'c' })
  assert.equal(room.host, 'c')
  assert.equal(room.players.length, 4)
  assert.throws(() => act(room, 'a', { type: 'start' }, world))
  act(room, 'a', { type: 'leave' })
  assert.throws(() => view(room, 'a'))
  act(room, 'c', { type: 'leave' })
  assert.equal(room.host, 'b')
  assert.deepEqual(room.players.map((p) => p.id), ['bot1', 'b'])
  act(room, 'b', { type: 'start' }, world)
  assert.equal(room.stage, 'draft')
})

test('Only verified absence allows host recovery or dismissal. Departed guests can rejoin the lobby', () => {
  const room = joinRoom(lobby(), third)
  act(room, 'a', { type: 'bot' })
  const before = JSON.stringify(room)
  const forged = { type: 'claim', hostAway: true } as const
  assert.throws(() => act(room, 'b', forged))
  assert.throws(() => act(room, 'a', forged, undefined, { hostAway: true }))
  assert.throws(() => act(room, 'c', { type: 'claim' }, undefined, { hostAway: false }))
  const dismiss = { type: 'dismiss', id: 'c', awayId: 'c' } as const
  assert.throws(() => act(room, 'a', dismiss))
  assert.throws(() => act(room, 'b', dismiss, undefined, { awayId: 'c' }))
  assert.throws(() => act(room, 'a', dismiss, undefined, { awayId: 'b' }))
  for (const id of ['a', 'bot1']) {
    assert.throws(() => act(room, 'a', { type: 'dismiss', id }, undefined, { awayId: id }))
  }
  assert.equal(JSON.stringify(room), before)
  act(room, 'a', dismiss, undefined, { awayId: 'c' })
  assert.throws(() => view(room, 'c'))
  act(room, 'b', { type: 'claim' }, undefined, { hostAway: true })
  assert.equal(room.host, 'b')
  assert.throws(() => view(room, 'a'))
  joinRoom(room, host)
  assert.equal(view(room, 'a').host, 'b')
  assert.equal(room.players.length, 3)
})

test('Lobby management stops at draft start. A solo player cannot hand the table to bots', () => {
  const room = createRoom('PARTY2', host, true)
  assert.throws(() => act(room, 'a', { type: 'handoff' }))
  act(room, 'a', { type: 'start' }, world)
  const before = JSON.stringify(room)
  const stale: Action[] = [
    { type: 'claim' },
    { type: 'leave' },
    { type: 'dismiss', id: 'bot1' },
    { type: 'removeBot', id: 'bot1' },
    { type: 'transfer', id: 'bot1' },
    { type: 'handoff' },
  ]
  for (const action of stale) {
    assert.throws(() => act(room, 'a', action, undefined, { hostAway: true, awayId: 'bot1' }))
  }
  assert.equal(JSON.stringify(room), before)
})

test('Draft handoff preserves a locked pick, makes missing picks and gives read-only access on reload', () => {
  const room = joinRoom(lobby(), third)
  act(room, 'a', { type: 'start' }, world)
  const card = view(room, 'a').pack[4]
  act(room, 'a', { type: 'pick', index: 4 })
  act(room, 'a', { type: 'handoff' })
  assert.equal(room.host, 'b')
  assert.deepEqual(view(room, 'a').pool, [card])
  act(room, 'b', { type: 'pick', index: 1 })
  act(room, 'c', { type: 'handoff' })
  assert.equal(room.pick, 2)
  const saved = JSON.parse(JSON.stringify(room)) as Room
  for (const id of ['a', 'c']) {
    const mine = view(saved, id)
    assert.equal(mine.pool.length, 2)
    assert.equal(mine.pack.length, 0)
    assert.equal(mine.players.find((p) => p.id === id)?.bot, true)
    assert.throws(() => act(saved, id, { type: 'pick', index: 0 }))
    assert.throws(() => act(saved, id, { type: 'handoff' }))
  }
  assert.throws(() => act(saved, 'b', { type: 'handoff' }))
  while (saved.stage === 'draft') act(saved, 'b', { type: 'pick', index: 0 })
  assert.equal(saved.players[0].deck?.length, 23)
  assert.equal(saved.players[2].deck?.length, 23)
  act(saved, 'b', { type: 'deck', indices: view(saved, 'b').recommended })
  finish(saved)
})

test('Build handoff respects locked lands and decks, then submits the last outstanding deck', () => {
  const room = joinRoom(lobby(), third)
  build(room)
  const deck = Array.from({ length: 23 }, (_, index) => index)
  const lands = Array(17).fill('Tide')
  act(room, 'b', { type: 'deck', indices: deck, lands })
  act(room, 'b', { type: 'handoff' })
  assert.deepEqual(room.players[1].deck, deck)
  assert.deepEqual(room.players[1].lands, lands)
  act(room, 'a', { type: 'deck', indices: view(room, 'a').recommended })
  const suggested = view(room, 'c').recommended
  act(room, 'c', { type: 'handoff' })
  assert.deepEqual(room.players[2].deck, suggested)
  assert.equal(room.stage, 'battle')
  finish(room)
})

test('A bot takes priority immediately, without exposing the opposing hand or accepting stale moves', () => {
  const room = lobby()
  battle(room)
  const actor = room.duels[0].priority
  const other = actor === 'a' ? 'b' : 'a'
  const seq = view(room, other).seq
  act(room, actor, { type: 'handoff' })
  const watch = view(room, actor)
  assert.ok(watch.battle)
  assert.equal(watch.battle.priority, other)
  assert.ok(!('hand' in watch.battle.foe))
  assert.ok(view(room, other).seq > seq)
  assert.throws(() => act(room, actor, { type: 'concede' }))
  finish(room)
  assert.throws(() => act(room, other, { type: 'handoff' }))
})

test('Handing off a bye or a waiting defender keeps the bracket moving without skipping the active player', () => {
  const room = joinRoom(lobby(), third)
  battle(room)
  const bye = room.bracket.find((match) => !match.b)!.a
  const d = room.duels[0]
  const waiting = d.sides.find((side) => side.id !== d.priority)!.id
  const actor = d.priority
  const before = JSON.stringify(d)
  act(room, bye, { type: 'handoff' })
  act(room, waiting, { type: 'handoff' })
  assert.equal(JSON.stringify(d), before)
  act(room, actor, { type: 'concede' })
  assert.equal(room.champion === bye || room.champion === waiting, true)
  finish(room)
})
