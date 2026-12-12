import assert from 'node:assert/strict'
import test from 'node:test'
import { act, createRoom, joinRoom, view, type Room } from '../src/engine'
import { featuredWorld } from '../src/featured'
import { compact, cursor, expand, type Game } from '../src/snapshot'
import { botMove, draftChoice } from '../src/strategy'

const players = ['Wren', 'Cole', 'Jun', 'Nyx'].map((name) => ({ id: name.toLowerCase(), name }))
const host = players[0].id
function start() {
  const room = createRoom('STAR42', players[0], false, 24167)
  for (const player of players.slice(1)) joinRoom(room, player)
  act(room, host, { type: 'idea', idea: '{"$card":"fake"} ∙ €' })
  act(room, host, { type: 'start' }, featuredWorld())
  return room
}

function snapshot(room: Room, id: string, version: number): Game {
  return { code: room.code, version, view: view(room, id), redraft: true, sourceTitle: room.world?.name }
}

// Detach the original response from the mutable room as a network client would.
function read(room: Room, id: string): Game {
  return JSON.parse(JSON.stringify(snapshot(room, id, 1)))
}

test('Compact updates preserve every visible card and public action through a four-seat tournament', (t) => {
  const room = start()
  let version = 1
  const prior = new Map(players.map(({ id }) => [id, read(room, id)]))
  const bytes = new Map<string, { full: number; changed: number; count: number }>()
  function check(id: string, phase: string) {
    const base = prior.get(id)!
    const current = snapshot(room, id, version)
    const full = JSON.stringify(current)
    const delta = compact(current, cursor(base))
    assert.ok(delta)
    const next = expand(delta, base)
    assert.deepEqual(next, JSON.parse(full))
    assert.equal(next.view.world, base.view.world)
    if (base.view.previousBattle) assert.equal(next.view.previousBattle, base.view.previousBattle)
    for (const b of [next.view.battle, next.view.previousBattle]) {
      if (!b) continue
      assert.ok(!('deck' in b.foe) && !('hand' in b.foe))
      assert.ok(b.events.every((e) => e.type !== 'draw' || (!e.card && !e.unit)))
    }
    prior.set(id, next)
    const tally = bytes.get(phase) ?? { full: 0, changed: 0, count: 0 }
    tally.full += Buffer.byteLength(full)
    tally.changed += Buffer.byteLength(delta)
    tally.count++
    bytes.set(phase, tally)
    return next
  }

  for (let pick = 0; pick < 45; pick++) {
    for (const { id } of players) {
      const v = view(room, id)
      act(room, id, { type: 'pick', index: draftChoice(v.pack, v.pool, v.world!.rule, v.edition) })
      version++
      if (id === host) {
        const waiting = check(host, 'locked pick')
        assert.deepEqual(waiting.view.pack, [])
        assert.equal(waiting.view.pool.length, pick + 1)
      }
    }
    const next = check(host, pick === 44 ? 'builder' : 'new pack')
    assert.equal(next.view.pack.length, pick === 44 ? 0 : 15 - ((pick + 1) % 15))
  }
  for (const { id } of players) {
    act(room, id, { type: 'deck', indices: view(room, id).recommended })
    version++
    check(id, 'deck lock')
  }
  for (const { id } of players) check(id, 'first hand')
  const openings = new Map(prior)
  let firstWinner = ''
  let rolled = false
  while (room.stage === 'battle') {
    assert.ok(version < 1200)
    const duel = room.duels.find((d) => !d.winner)!
    const round = room.round
    const actor = duel.priority
    act(room, actor, botMove(view(room, actor).battle!))
    version++
    for (const { id } of duel.sides) {
      const next = check(id, round === 1 ? 'semifinal' : 'final')
      if (!rolled && round === 1 && next.view.battle!.events[0].seq > 1) {
        // A player who missed the entire retained event window must recover
        // exactly the last 64 events, with no duplicates or resurrected actions.
        const opening = openings.get(id)!
        const changed = compact(next, cursor(opening))!
        assert.deepEqual(expand(changed, opening), next)
        assert.throws(() => expand(changed, next), /Missing duel history/)
        rolled = true
      }
    }
    if (round === 1 && duel.winner) {
      if (!firstWinner) {
        firstWinner = duel.winner
        assert.equal(room.round, 1)
        assert.equal(check(firstWinner, 'waiting for opponent').view.battle!.winner, firstWinner)
      } else {
        for (const id of [firstWinner, duel.winner]) {
          const player = check(id, 'round change')
          assert.equal(player.view.previousBattle!.winner, id)
          assert.equal(player.view.previousBattle!.events.at(-1)?.type, 'win')
          assert.notEqual(player.view.previousBattle!.foe.id, player.view.battle!.foe.id)
        }
      }
    }
  }
  assert.ok(rolled)
  assert.equal(room.duels.length, 3)
  const champion = prior.get(room.champion!)!
  assert.equal(champion.view.champion, room.champion)
  const missing = structuredClone(champion)
  delete missing.view.previousBattle
  assert.throws(() => expand(compact(champion, cursor(champion))!, missing), /Missing previous duel/)
  for (const [name, { full, changed, count }] of bytes) {
    t.diagnostic(
      `${name} (${count}), JSON bytes ${full} → ${changed} (${(full / changed).toFixed(1)}× smaller)`,
    )
    assert.ok(changed < full / 3)
  }
})

test('Missing or unrelated cursors return a full view and corrupt deltas cannot bind to another seat', () => {
  const room = start()
  const initial = read(room, host)
  const other = read(room, players[1].id)
  const redraft = createRoom('NEXT42', players[0], true, 892)
  const lobby = read(redraft, host)
  assert.equal(compact(lobby, cursor(initial)), undefined)
  act(redraft, host, { type: 'start' }, featuredWorld())
  const next = read(redraft, host)
  const staleWorld = structuredClone(initial)
  staleWorld.view.world!.id = 'different'
  for (const header of [
    null,
    '',
    cursor(lobby),
    cursor(next),
    cursor(other),
    cursor(staleWorld),
    cursor(initial).replace(',0,', ',-1,'),
  ]) {
    assert.equal(compact(initial, header), undefined)
  }
  const delta = compact(initial, cursor(initial))!
  assert.throws(() => expand(delta, other), /Wrong table/)
  assert.throws(() => expand(delta, next), /Wrong table/)
  const broken = JSON.parse(delta)
  broken.view.pack[0] = { $card: 'missing' }
  assert.throws(() => expand(JSON.stringify(broken), initial), /Unknown card reference/)
  assert.deepEqual(expand(delta, initial), initial)
})

test('An unfinished first-edition table can resume while the client reuses its card catalog', () => {
  const room = createRoom('OLDER2', players[0], true, 923)
  delete room.edition
  act(room, host, { type: 'start' }, featuredWorld())
  const initial = read(room, host)
  for (let i = 0; i < 30; i++) act(room, host, { type: 'pick', index: 0 })
  const build = read(room, host)
  const current = expand(compact(build, cursor(initial))!, initial)
  assert.deepEqual(current, build)
  act(room, host, { type: 'deck', indices: build.view.recommended })
  const battle = read(room, host)
  assert.equal(battle.view.battle!.you.life, 18)
  assert.deepEqual(expand(compact(battle, cursor(current))!, current), battle)
})
