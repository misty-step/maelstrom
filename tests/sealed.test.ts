import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, createRoom, joinRoom, view, type Room } from '../src/engine'
import { bellWorld } from '../src/bellSet'
import { bellBot } from '../src/bell'
import { featuredWorld } from '../src/featured'
import { botMove } from '../src/strategy'
import { Builder, planFor } from '../src/Table'
import { FormatChoice } from '../src/Sealed'
import { Lobby } from '../src/Party'
import { measurePace, type Night } from '../src/nightReport'
import { compact, cursor, expand } from '../src/snapshot'

const host = { id: 'host', name: 'Sky' }
const guest = { id: 'guest', name: 'Rain' }
function seats(solo = false) {
  const room = createRoom('TEST23', host, solo, 782, 'sealed')
  if (!solo) joinRoom(room, guest)
  return room
}

test('Sealed deals six private packs to every seat and restores them on reconnect', () => {
  const room = seats()
  assert.throws(() => act(room, guest.id, { type: 'start' }, bellWorld()))
  act(room, host.id, { type: 'start' }, bellWorld())
  assert.equal(room.stage, 'build')
  assert.equal(room.round, 0)
  assert.equal(room.pick, 0)
  assert.throws(() => act(room, host.id, { type: 'pick', index: 0 }))
  assert.throws(() => act(room, host.id, { type: 'start' }, bellWorld()))
  assert.throws(() => joinRoom(room, { id: 'late', name: 'Wind' }))
  const restored: Room = JSON.parse(JSON.stringify(room))
  const again = act(seats(), host.id, { type: 'start' }, bellWorld())
  for (const player of room.players) {
    const v = view(room, player.id)
    assert.equal(v.format, 'sealed')
    assert.deepEqual(v.pack, [])
    assert.equal(v.pool.length, 90)
    assert.deepEqual(
      v.pool.map((c) => c.id),
      player.pool,
    )
    assert.deepEqual(
      view(restored, player.id).pool.map((c) => c.id),
      player.pool,
    )
    assert.deepEqual(
      view(again, player.id).pool.map((c) => c.id),
      player.pool,
    )
    assert.ok(v.players.every((p) => !('pool' in p || 'pack' in p || 'deck' in p)))
    for (let i = 0; i < 90; i += 15) {
      const pack = v.pool.slice(i, i + 15)
      assert.equal(new Set(pack.map((c) => c.id)).size, 15)
      assert.ok(['rare', 'mythic'].includes(pack[0].rarity))
      assert.ok(pack.slice(1, 4).every((c) => c.rarity === 'uncommon'))
      assert.ok(pack.slice(4).every((c) => c.rarity === 'common'))
    }
  }
  assert.notDeepEqual(room.players[0].pool, room.players[1].pool)
})

test('Deck locks validate and preserve physical copies across six packs, including the last index', () => {
  const room = act(seats(), host.id, { type: 'start' }, featuredWorld())
  const v = view(room, host.id)
  const ids = v.pool.map((c) => c.id)
  const copy = ids.findIndex((id, i) => ids.indexOf(id) !== i)
  assert.ok(copy > 0)
  const indices = [...new Set([89, copy, ids.indexOf(ids[copy]), ...v.recommended])].slice(0, 23)
  assert.deepEqual(planFor(v, JSON.stringify({ seen: 90, indices })).indices, indices)
  for (const bad of [indices.slice(1), [...indices.slice(1), copy], [90, ...indices.slice(1)]])
    assert.throws(() => act(room, host.id, { type: 'deck', indices: bad }), /23/)
  assert.throws(() => act(room, host.id, { type: 'deck', indices, lands: [] }), /17/)
  act(room, host.id, { type: 'deck', indices })
  assert.throws(() => act(room, host.id, { type: 'deck', indices }), /locked/)
  const base = { code: v.code, version: 1, view: v }
  const locked = { ...base, version: 2, view: view(room, host.id) }
  assert.deepEqual(expand(compact(locked, cursor(base))!, base)!.view.recommended, indices)
  assert.equal(room.stage, 'build')
  act(room, guest.id, { type: 'handoff' })
  assert.equal(room.stage, 'battle')
  assert.deepEqual(room.players[0].deck, indices)
  assert.equal(room.players[1].deck?.length, 23)
})

test('Solo Sealed and a full eight-seat bracket reach a champion by playing legal moves', () => {
  for (const [world, count] of [
    [featuredWorld(), 2],
    [bellWorld(), 8],
  ] as const) {
    const room = seats(true)
    while (room.players.length < count) act(room, host.id, { type: 'bot' })
    act(room, host.id, { type: 'start' }, world)
    const initial = view(room, host.id)
    assert.equal(new Set(initial.recommended).size, 23)
    for (const seat of room.players.slice(1)) {
      assert.equal(seat.pool.length, 90)
      assert.equal(new Set(seat.deck).size, 23)
      assert.ok(seat.deck!.every((i) => !!seat.pool[i]))
      assert.throws(() => view(room, seat.id))
    }
    act(room, host.id, { type: 'deck', indices: initial.recommended })
    let actions = 0
    while (room.stage === 'battle') {
      assert.ok(++actions < 4000)
      const v = view(room, host.id)
      act(room, host.id, v.bell ? bellBot(v.bell) : botMove(v.battle!))
    }
    assert.ok(actions > 0)
    assert.equal(room.stage, 'complete')
    assert.equal(room.bracket.length, count - 1)
    assert.ok(room.champion)
    assert.equal(view(room, host.id).winningDeck?.length, 40)
  }
})

test('Sealed setup, invitation, pack inspection and table timings skip all picks and passing', () => {
  const noop = () => {}
  const room = seats()
  const props = () => ({ v: view(room, host.id), busy: false, act: noop, inspect: noop })
  const selector = renderToStaticMarkup(h(FormatChoice, { busy: false, change: noop }))
  assert.match(selector, /Draft/)
  assert.match(selector, /Sealed/)
  const lobby = renderToStaticMarkup(h(Lobby, props()))
  assert.match(lobby, /Start Sealed/)
  assert.doesNotMatch(lobby, /Start draft/)
  act(room, host.id, { type: 'start' }, bellWorld())
  const html = renderToStaticMarkup(h(Builder, props()))
  assert.equal(html.match(/aria-label="Pack /g)?.length, 6)
  assert.equal(html.match(/aria-label="Inspect /g)?.length, 15)
  assert.match(html, /Build deck/)
  assert.doesNotMatch(html, /Lock pick/)
  const night: Night = {}
  measurePace(night, room, true, 100)
  act(room, host.id, { type: 'deck', indices: view(room, host.id).recommended })
  measurePace(night, room, false, 500)
  assert.equal(night.pace?.passes, 0)
  assert.equal(night.pace?.build, 100)
  assert.equal(night.pace?.sealed, true)
})

test('Existing rooms with no format and new rooms default to Draft', () => {
  for (const legacy of [true, false]) {
    const room = createRoom('TEST23', host, true, 782)
    if (legacy) delete room.format
    act(room, host.id, { type: 'start' }, bellWorld())
    const v = view(room, host.id)
    assert.equal(v.format, 'draft')
    assert.equal(v.stage, 'draft')
    assert.equal(v.pack.length, 15)
    assert.equal(v.pool.length, 0)
  }
})
