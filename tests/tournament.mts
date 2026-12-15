import type { BattleView } from '../src/engine'
import assert from 'node:assert/strict'
import { Client } from './api-driver.ts'
import { autoLands } from '../src/edition'
import { botMove, draftChoice } from '../src/strategy'

const url = new URL(process.argv[2] || 'http://127.0.0.1:8787')
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Remote playtests require HTTPS.')
const client = new Client(url.origin)
await client.call('guest', {})
try {
  let state = await client.call<Awaited<ReturnType<Client['table']>>>('rooms', { worldId: 'moonfall' })
  for (let i = 0; i < 7; i++) state = await client.act(state, { type: 'bot' })
  state = await client.act(state, { type: 'start' })
  assert.equal(state.view.world?.rule, 'mist')
  assert.equal(state.view.edition, 2)
  assert.equal(state.view.players.length, 8)
  for (let i = 0; i < 45; i++) {
    const v = state.view
    assert.equal(v.pack.length, 15 - (i % 15))
    state = await client.act(state, {
      type: 'pick',
      index: draftChoice(v.pack, v.pool, v.world!.rule, v.edition),
    })
  }
  const reloaded = await client.table(state.code)
  assert.deepEqual(reloaded, state)
  const { pool, recommended: indices } = reloaded.view
  assert.equal(pool.length, 45)
  const lands = autoLands(indices.map((i) => pool[i]))
  state = await client.act(reloaded, { type: 'deck', indices, lands })
  assert.equal(state.view.battle?.you.life, 20)
  let moves = 0
  const events = new Set<string>()
  while (state.view.stage === 'battle') {
    assert.ok(++moves < 500)
    const b: BattleView = state.view.battle!
    assert.equal(b.priority, state.view.me)
    assert.ok(!('hand' in b.foe) && !('deck' in b.foe))
    assert.equal(b.you.mana, b.you.lands.length - b.you.spent.length)
    assert.equal(b.foe.mana, b.foe.lands.length - b.foe.spent.length)
    state = await client.act(state, botMove(b))
    for (const e of state.view.battle!.events) events.add(e.type)
  }
  const { view } = await client.table(state.code)
  assert.equal(view.stage, 'complete')
  assert.equal(view.bracket.length, 7)
  assert.equal(view.round, 3)
  assert.ok(view.bracket.every((m) => m.winner))
  assert.equal(view.bracket.at(-1)?.winner, view.champion)
  assert.ok(events.has('land') && events.has('cast') && events.has('mana'))
  console.log({
    world: view.world!.name,
    seats: view.players.length,
    picks: view.pool.length,
    rounds: view.round,
    duels: view.bracket.length,
    moves,
    events: [...events],
  })
} finally {
  await client.call('logout', {})
}
