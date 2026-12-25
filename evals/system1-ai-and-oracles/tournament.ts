import { writeFileSync } from 'node:fs'
import { fight } from '../../src/duel'
import { deal, fork, recipes, rng } from './game'
import { bots, decide, after } from './policies'
import assert from 'node:assert/strict'

const clock = bots.map(() => [] as number[])
const rows: string[] = [
  'recipe,rep,north,south,winner,turns,nMoves,sMoves,nChances,sChances,nMiss,sMiss,trace',
]
const pairs: {
  i: number
  j: number
  win: number
  loss: number
  draw: number
  turns: number
  sweeps: number
  split: number
  swept: number
  se: number
}[] = []
const stat = bots.map((name) => ({
  name,
  games: 0,
  w: 0,
  d: 0,
  turns: 0,
  chances: 0,
  misses: 0,
  elo: 1500,
}))
let widest = 0
for (let i = 0; i < 4; i++)
  for (let j = i + 1; j < 4; j++) {
    const p = { i, j, win: 0, loss: 0, draw: 0, turns: 0, sweeps: 0, split: 0, swept: 0, se: 0 }
    const clusters: number[] = []
    for (let recipe = 0; recipe < recipes.length; recipe++) {
      if (recipe % 48 === 0) console.log({ i, j, recipe })
      let points = 0
      for (let rep = 0; rep < 4; rep++) {
        const initial = deal(recipe, rep)
        let pair = 0
        for (const seats of [
          [i, j],
          [j, i],
        ]) {
          const g = fork(initial),
            next = rng(71239 + recipe * 4 + rep)
          const moves = [0, 0],
            chances = [0, 0],
            misses = [0, 0]
          let trace = 2166136261
          for (let step = 0; step < 500 && !g.winner; step++) {
            const side = Number(g.priority === 'b'),
              bot = seats[side]
            const t = performance.now()
            const { moves: options, pick } = decide(g, bot, next)
            const dt = performance.now() - t
            clock[bot].push(dt)
            moves[side]++
            widest = Math.max(widest, options.length)
            trace = Math.imul(trace ^ options.indexOf(pick), 16777619) >>> 0
            // The referee alone sees hidden cards. Include automatic passes but
            // no additional discretionary move, and count only actual choices.
            if (options.length > 1) {
              const wins = after(g, pick).winner === g.priority
              if (wins || options.some((m) => m !== pick && after(g, m).winner === g.priority)) {
                chances[side]++
                if (!wins) misses[side]++
              }
            }
            fight(g, g.priority, pick)
          }
          const winner = g.winner ? seats[Number(g.winner === 'b')] : -1
          rows.push(
            [recipe, rep, ...seats, winner, g.turn, ...moves, ...chances, ...misses, trace].join(','),
          )
          if (winner === i) {
            p.win++
            pair++
          } else if (winner === j) p.loss++
          else {
            p.draw++
            pair += 0.5
          }
          p.turns += g.turn
          seats.forEach((bot, k) => {
            const s = stat[bot]
            s.games++
            s.turns += g.turn
            s.w += Number(winner === bot)
            s.d += Number(winner < 0)
            s.chances += chances[k]
            s.misses += misses[k]
          })
        }
        points += pair
        if (pair === 2) p.sweeps++
        else if (pair === 0) p.swept++
        else p.split++
      }
      clusters.push(points / 8)
    }
    const n = clusters.length,
      mean = (p.win + 0.5 * p.draw) / (8 * n)
    p.se = Math.sqrt(clusters.reduce((a, x) => a + (x - mean) ** 2, 0) / (n * (n - 1)))
    pairs.push(p)
    console.log(p)
  }
// Simultaneous batch Elo fit. Mean 1500, logistic scale 400.
for (let epoch = 0; epoch < 300; epoch++) {
  const delta = bots.map(() => 0)
  for (const p of pairs) {
    const expected = 1 / (1 + 10 ** ((stat[p.j].elo - stat[p.i].elo) / 400))
    const correction = 80 * ((p.win + p.draw * 0.5) / (p.win + p.loss + p.draw) - expected)
    delta[p.i] += correction
    delta[p.j] -= correction
  }
  stat.forEach((s, i) => (s.elo += delta[i]))
}
const scores = stat.map((s, i) => {
  const t = clock[i].sort((a, b) => a - b),
    n = t.length
  const q = (p: number) => t[Math.ceil(p * n) - 1]
  return {
    ...s,
    elo: Math.round(s.elo),
    moves: n,
    mean: t.reduce((a, b) => a + b) / n,
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    max: q(1),
    slow: t.filter((x) => x >= 1).length,
  }
})
assert.equal(rows.length, 9217)
console.table(scores)
writeFileSync('games.csv', rows.join('\n') + '\n')
writeFileSync(
  'scores.json',
  JSON.stringify({ runtime: process.version, widest, pairs, scores }, null, 2) + '\n',
)
