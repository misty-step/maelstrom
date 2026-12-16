// Full seeded, reproducible 8-seat drafts, using exactly the decisions shown
// to players. Each run covers all 95 approved combinations of event and reward.
// node --import tsx tests/gamemaster-tournament.mts [repetitions]
import assert from 'node:assert/strict'
import { commissionWorld } from '../src/gamemaster'
import { composeLaw, events, rewards } from '../src/gamemasterGame'
import { act, createRoom, joinRoom, view } from '../src/engine'
import { draftChoice } from '../src/strategy'
import { bellBot } from '../src/bell'
import { SCHOOLS } from '../src/world'

let seed = 60315
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
const themes = [
  'Pirates who collect forgotten names',
  'A singing moon',
  'The migrating mountains',
  'A village of tiny woodcutters',
  'Mushroom trains',
  'A library that rearranges its readers',
  'Dancing jellyfish',
  'A giant pastry competition',
]
const totals = { sets: 0, games: 0, turns: 0, moves: 0, first: 0, maxRoomBytes: 0, reloads: 0 }
const spellIds = new Set<number>()
const laws = new Set<string>()
const schoolResults: Record<string, { wins: number; games: number }> = {}

async function tournament(event: string, reward: string) {
  const design = { event, reward, law: 'The Appointment' }
  if (composeLaw('', 0, design).law.reward !== reward) return
  const world = await commissionWorld(themes, { run: async () => ({ response: design }) }, seed)
  assert.deepEqual(world.bellLaw, { event, reward })
  let room = createRoom('DEMO', { id: '0', name: 'Zero' }, false, seed)
  for (let i = 1; i < 8; i++) joinRoom(room, { id: String(i), name: 'Seat ' + i })
  act(room, '0', { type: 'start' }, world)
  const ids = room.players.map((p) => p.id)
  for (let p = 0; p < 45; p++)
    for (const id of ids) {
      const { pool, pack } = view(room, id)
      assert.equal(pool.length, p)
      assert.equal(pack.length, 15 - (p % 15))
      act(room, id, { type: 'pick', index: draftChoice(pack, pool, world.rule, 2) })
    }
  const plan = new Map<string, string>()
  for (const id of ids) {
    const { pool, recommended } = view(room, id)
    const schools = SCHOOLS.map((s) => ({
      s,
      count: recommended.filter((i) => pool[i].symbols?.includes(s)).length,
    }))
    plan.set(
      id,
      schools
        .sort((a, b) => b.count - a.count)
        .slice(0, 2)
        .map((x) => x.s)
        .sort()
        .join('/'),
    )
    act(room, id, { type: 'deck', indices: recommended })
  }
  let moves = 0
  try {
    while (room.stage === 'battle') {
      // Alternate pairings so independent matches finish in different orders.
      const active = room.bellDuels!.filter((d) => !d.winner)
      const d = active[moves % active.length]
      const id = d.priority
      const board = view(room, id).bell!
      assert.ok(board.legal.length && ++moves < 12_000)
      assert.equal(typeof board.foe.hand, 'number')
      for (const item of d.stack) {
        if (item.kind === 'spell') spellIds.add(item.source.n)
        if (item.mode === 'world-law') laws.add(event + '/' + reward)
      }
      act(room, id, bellBot(board))
      if (moves % 41 === 0) {
        const snapshot = JSON.stringify(room)
        totals.maxRoomBytes = Math.max(totals.maxRoomBytes, new TextEncoder().encode(snapshot).byteLength)
        room = JSON.parse(snapshot)
        totals.reloads++
      }
    }
  } catch (error) {
    console.error({ event, reward, seed, moves, round: room.round })
    throw error
  }
  assert.equal(room.stage, 'complete')
  assert.equal(room.round, 3)
  assert.equal(room.bellDuels!.length, 7)
  assert.ok(room.champion)
  assert.ok(room.bracket.every((m) => m.winner))
  totals.sets++
  totals.moves += moves
  for (const d of room.bellDuels!) {
    totals.games++
    totals.turns += d.turn
    totals.first += Number(d.sides[0].id === d.winner)
    for (const p of d.sides) {
      const stats = (schoolResults[plan.get(p.id)!] ??= { wins: 0, games: 0 })
      stats.wins += Number(p.id === d.winner)
      stats.games++
    }
  }
}

for (let i = 0; i < Number(process.argv[2] ?? 1); i++)
  for (const event of Object.keys(events))
    for (const reward of Object.keys(rewards)) await tournament(event, reward)
console.log(JSON.stringify({ ...totals, visibleSpells: spellIds.size, laws: laws.size, schoolResults }))
