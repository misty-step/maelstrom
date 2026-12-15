import { bellWorld } from '../src/bellSet'
import { beginBell, stepBellBot } from '../src/bell'
import { autoLands, basic } from '../src/edition'
import { SCHOOLS, type World } from '../src/world'
import { recommend, draftChoice } from '../src/strategy'
import { createRoom, joinRoom, act, view } from '../src/engine'
import { commissionWorld } from '../src/gamemaster'
import assert from 'node:assert/strict'

// Repeatable draw order independent of the application's private shuffle.
let seed = 41704
Math.random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 2 ** 32
}
const n = Number(process.argv[2] || 10)
const totals = { drafts: 0, games: 0, draws: 0, first: 0, turns: 0, actions: 0, slow: 0 }
const pairStats: Record<string, { won: number; games: number }> = {}
const draws = new Set<number>(),
  played = new Set<number>()
function trial(world: World) {
  const room = createRoom('TEST', { id: '0', name: 'A' }, false, seed)
  for (let i = 1; i < 8; i++) joinRoom(room, { id: String(i), name: 'Seat ' + i })
  act(room, '0', { type: 'start' }, world)
  for (let j = 0; j < 45; j++)
    for (const p of room.players) {
      const { pack, pool } = view(room, p.id)
      act(room, p.id, { type: 'pick', index: draftChoice(pack, pool, world.rule, 2) })
    }
  totals.drafts++
  const entrants = room.players.map((p) => {
    const { pool } = view(room, p.id)
    const picks = recommend(pool, world.rule, 23).map((i) => pool[i])
    const lands = autoLands(picks)
    const school = SCHOOLS.filter((s) => lands.includes(s))
      .sort((a, b) => lands.filter((l) => l === b).length - lands.filter((l) => l === a).length)
      .slice(0, 2)
      .sort()
      .join('/')
    const deck = picks.concat(lands.map((s) => basic(world, s)))
    for (const c of picks) draws.add(c.bell!)
    assert.equal(deck.length, 40)
    assert.ok(picks.every((c) => c.symbols!.every((s) => lands.includes(s))))
    return { ...p, deck, school }
  })
  for (let a = 0; a < 7; a++)
    for (let b = a + 1; b < 8; b++) {
      const players = [entrants[a], entrants[b]]
      const d = beginBell(players[0], players[1], world)
      let actions = 0
      const early = new Set<string>()
      try {
        while (!d.winner) {
          assert.ok(++actions < 2500)
          stepBellBot(d, world)
          for (const s of d.sides) if (d.turn <= 6 && s.spells) early.add(s.id)
          for (const i of d.stack) if (i.kind === 'spell') played.add(i.source.n)
        }
      } catch (err) {
        console.error({ seed, game: totals.games, phase: d.phase, turn: d.turn, log: d.log.slice(-6) })
        throw err
      }
      totals.games++
      totals.actions += actions
      totals.slow += 2 - early.size
      totals.draws += Number(d.winner === 'draw')
      totals.first += Number(d.winner === players[0].id)
      totals.turns += d.turn
      for (const p of players) {
        const stats = (pairStats[p.school] ??= { won: 0, games: 0 })
        stats.games++
        stats.won += Number(p.id === d.winner)
      }
    }
}
for (let i = 0; i < n; i++)
  trial(
    process.argv[3]
      ? await commissionWorld(
          ['Falling stars over rooftop gardens', 'hummingbird pirates'],
          undefined,
          i + 571,
        )
      : bellWorld(),
  )
console.log(
  JSON.stringify({
    totals,
    pairStats,
    drafted: draws.size,
    observedOnStack: played.size,
    firstRate: totals.first / totals.games,
    averageTurns: totals.turns / totals.games,
    slowRate: totals.slow / (totals.games * 2),
  }),
)
