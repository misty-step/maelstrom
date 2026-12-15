import test from 'node:test'
import assert from 'node:assert/strict'
import { forgeSet } from '../../src/mtg/forge'
import { act, createRoom, startRoom, view } from '../../src/mtg/room'

test('a solo table drafts, builds and starts a duel', () => {
  const set = forgeSet({ seed: 7, ideas: ['A city beneath a frozen moon'] })
  const room = createRoom('ABC123', { id: 'a', name: 'A' }, true, 123)
  startRoom(room, set)
  for (let guard = 0; guard < 80 && room.stage === 'draft'; guard++) {
    const snapshot = view(room, 'a')
    assert.ok(snapshot.pack.length > 0)
    act(room, 'a', { type: 'pick', index: 0 })
  }
  assert.equal(room.stage, 'build')
  const build = view(room, 'a')
  assert.equal(build.recommended.deck.length, 23)
  act(room, 'a', { type: 'deck', indices: build.recommended.deck, lands: build.recommended.lands })
  assert.equal(room.stage, 'battle')
  const battle = view(room, 'a').battle
  assert.ok(battle)
  assert.ok(battle.you.hand.length > 0)
  assert.equal(battle.opponent.hand.length, 0)
  act(room, 'a', { type: 'concede' })
  const after = view(room, 'a')
  assert.ok(after.battle)
  assert.equal(after.battle?.winner, 'bot1')
})
