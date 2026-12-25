import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { duelView, fight, type Duel } from '../../src/duel'
import { deal, recipes } from './game'
import { chooseFast, decide } from './policies'
import positions from './.local/positions.json'
import { crowded } from './crowded'
let matched = 0
function check(g: Duel) {
  const pick = chooseFast(duelView(g, g.priority))
  assert.deepEqual(pick, decide(g, 0, () => 0).pick)
  matched++
  return pick
}
const full = crowded()
for (const x of positions as unknown as { g: Duel }[]) check(x.g)
check(full)
const times: number[] = []
for (const [i] of recipes.entries()) {
  const g = deal(i, 0)
  for (let step = 0; step < 500 && !g.winner; step++) {
    const t = performance.now()
    const pick = chooseFast(duelView(g, g.priority))
    times.push(performance.now() - t)
    assert.deepEqual(pick, decide(g, 0, () => 0).pick)
    matched++
    fight(g, g.priority, pick)
  }
  assert(g.winner)
}
function stats(ts: number[]) {
  ts.sort((a, b) => a - b)
  const n = ts.length
  return {
    n,
    median: ts[Math.ceil(n * 0.5) - 1],
    p95: ts[Math.ceil(n * 0.95) - 1],
    max: ts[n - 1],
    slow: ts.filter((x) => x >= 1).length,
  }
}
const worst: number[] = []
const baseline = check(full)
for (let i = 0; i < 1000; i++) {
  const t = performance.now()
  const m = chooseFast(duelView(full, full.priority))
  worst.push(performance.now() - t)
  assert.deepEqual(m, baseline)
}
const result = { matched, selfPlay: stats(times), sixBySix: stats(worst) }
console.log(result)
writeFileSync('fast.json', JSON.stringify(result, null, 2) + '\n')
