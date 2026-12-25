import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { duelView, type Duel } from '../../src/duel'
import { crowded } from './crowded'
import { legal, evaluate } from './policies'
import positions from './.local/positions.json'

const g = crowded()
const cases = [
  ...(positions as unknown as { g: Duel; label: string }[]),
  { g, label: 'Six attackers and six blockers' },
]
const results = cases.map(({ label, g }) => {
  const t = performance.now()
  const v = duelView(g, g.priority),
    moves = legal(v)
  const enumerate = performance.now() - t
  const durations: number[] = []
  let best = -Infinity
  for (const m of moves) {
    const t = performance.now()
    const { score } = evaluate(v, m)
    durations.push(performance.now() - t)
    best = Math.max(score, best)
  }
  const total = performance.now() - t
  assert(Number.isFinite(best))
  durations.sort((a, b) => a - b)
  const n = durations.length
  return {
    label,
    n,
    enumerate,
    total,
    p95: durations[Math.ceil(n * 0.95) - 1],
    max: durations[n - 1],
    slow: durations.filter((t) => t >= 1).length,
  }
})
assert.equal(results.at(-1)?.n, 13327)
console.table(results)
writeFileSync('stress.json', JSON.stringify(results, null, 2) + '\n')
