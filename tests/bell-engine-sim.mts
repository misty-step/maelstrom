// Reproducible pair gauntlet. Run with node --import tsx tests/bell-engine-sim.mts [games] [seed] [study].
import assert from 'node:assert/strict'
import { bellWorld } from '../src/bellSet'
import sheets from '../src/bellSheets.json'
import { beginBell, bellBot, bellView, fightBell, stepBellBot } from '../src/bell'
import { autoLands, basic } from '../src/edition'
import { SCHOOLS } from '../src/world'
import { shuffle } from '../src/bell/runtime'

const count = Number(process.argv[2] ?? 1000)
const seed = Number(process.argv[3] ?? 130013)
let state = seed
Math.random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
const world = bellWorld()
const study = process.argv[4] === 'study'
if (study) {
  for (const card of world.cards) {
    const [, mana, , stats] = sheets[card.bell! - 1].split('|')
    const [power, health] = stats === '-' ? [0, 0] : stats.split('/').map(Number)
    Object.assign(card, { power, health, cost: (parseInt(mana) || 0) + card.symbols!.length })
  }
}
const pairs = SCHOOLS.flatMap((a, i) => SCHOOLS.slice(i + 1).map((b) => [a, b]))
function deck(i: number) {
  const pair = pairs[i]
  const cards = world.cards.filter((c) => c.symbols?.every((s) => pair.includes(s)))
  const picks = cards.flatMap((c) =>
    Array(c.rarity === 'common' ? 6 : c.rarity === 'uncommon' ? 3 : 1).fill(c),
  )
  shuffle(picks)
  const choose = (n: number, predicate: (r: (typeof cards)[number]) => boolean) => {
    const result = []
    for (let j = 0; j < picks.length && result.length < n; j++)
      if (predicate(picks[j])) result.push(...picks.splice(j--, 1))
    return result
  }
  const spells = [
    ...choose(6, (r) => r.kind === 'creature' && r.cost <= 2),
    ...choose(8, (r) => r.kind === 'creature' && r.cost >= 3),
    ...choose(9, (r) => true),
  ]
  return [...spells, ...autoLands(spells).map((s) => basic(world, s))]
}
const scores = pairs.map((pair) => ({ pair: pair.join(' + '), games: 0, wins: 0 }))
let turns = 0,
  actions = 0,
  maxActions = 0,
  maxTurn = 0,
  first = 0,
  draws = 0,
  worst = 0
const t0 = performance.now()
for (let i = 0; i < count; i++) {
  const a = i % 10
  const b = (a + 1 + (Math.floor(i / 10) % 9)) % 10
  const game = beginBell(
    { id: 'A', name: 'Lark', deck: deck(a) },
    { id: 'B', name: 'Sable', deck: deck(b) },
    world,
  )
  let n = 0
  try {
    while (!game.winner) {
      assert.ok(n++ < 3000, 'stalled')
      if (i % 100 === 0) {
        const v = bellView(game, game.priority, world)
        fightBell(game, game.priority, bellBot(v), world)
      } else stepBellBot(game, world)
      if (i % 20 === 0) worst = Math.max(worst, JSON.stringify(game).length)
    }
  } catch (e) {
    console.error({
      seed,
      i,
      n,
      turn: game.turn,
      phase: game.phase,
      priority: game.priority,
      log: game.log,
    })
    throw e
  }
  scores[a].games++
  scores[b].games++
  if (game.winner === 'draw') draws++
  else scores[game.winner === 'A' ? a : b].wins++
  if (game.winner === 'A') first++
  turns += game.turn
  actions += n
  maxActions = Math.max(maxActions, n)
  maxTurn = Math.max(maxTurn, game.turn)
}
console.log({
  seed,
  count,
  first,
  draws,
  turns: turns / count,
  actions: actions / count,
  maxTurn,
  maxActions,
  worst,
  study,
  ms: Math.round(performance.now() - t0),
})
console.table(scores.map((s) => ({ ...s, winPercent: Math.round((100 * s.wins) / s.games) })))
