import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { duelView, fight, type Duel } from '../../src/duel'
import { landCard } from '../../src/edition'
import { generateWorld } from '../../src/world'
import { recipes, duel, fork, deal, rng } from './game'
import { decide, legal, after, search } from './policies'
import { run } from './oracles'
import { pairs, scores } from './scores.json'
import positions from './.local/positions.json'

const audit = run()
assert.deepEqual(audit, JSON.parse(readFileSync('audit.json', 'utf8')))
assert(audit.ledger.every((r) => r.ok))
assert.equal(audit.specimens.length, 115)
assert(audit.specimens.every((r) => r.checks.every((c) => c.ok)))
for (const g of audit.gaps) {
  const failed = g.checks.filter((c) => !c.ok)
  assert.equal(failed.length, 1)
  assert.equal(
    failed[0].label,
    g.kind === 'legend' ? 'Signed · face mentions growth' : 'Edge · legal / accepted',
  )
}

// Apply every choice in the interactive samples and make sure no other
// branch (including search) has written through to the parent.
for (const { g } of positions as unknown as { g: Duel }[]) {
  const before = JSON.stringify(g)
  const v = duelView(g, g.priority),
    moves = legal(v)
  assert(moves.length >= 2)
  assert.equal(new Set(moves.map((m) => JSON.stringify(m))).size, moves.length)
  for (const move of moves) after(g, move)
  for (let i = 0; i < 4; i++) assert.deepEqual(decide(g, i, rng(77)), decide(g, i, rng(77)))
  assert.equal(JSON.stringify(g), before)
}

// Both cast sequences can win. The search must prefer finishing now.
const g = duel(recipes[0])
const a = g.sides[0]
a.lands = Array(3).fill(landCard('Ember', 9003))
a.mana = a.maxMana = 3
a.hand = [a.lands[0], generateWorld([], [], 9003).cards[16]]
g.sides[1].life = 2
const now = search(g, { type: 'cast', index: 1, target: 'b' })
const later = search(g, { type: 'cast', index: 0 })
assert(now > later && later > 0)
assert.equal(after(g, decide(g, 3, rng(0)).pick).winner, 'a')

const readGames = (path: string) =>
  readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((row) => row.split(',').map(Number))
const rows = readGames('games.csv'),
  pilot = readGames('pilot/games.csv')
assert.equal(rows.length, 9216)
const keys = new Set()
for (const [k, row] of rows.entries()) {
  const [recipe, rep, n, s, w, turns, mn, ms] = row
  assert(recipe >= 0 && recipe < 192 && rep >= 0 && rep < 4 && n !== s)
  assert(w === n || w === s)
  assert(turns > 0 && mn > 0 && ms > 0)
  assert.deepEqual(rows[k ^ 1].slice(0, 4), [recipe, rep, s, n])
  keys.add(row.slice(0, 4).join('/'))
  if (n !== 3 && s !== 3) assert.deepEqual(row, pilot[k])
}
assert.equal(keys.size, rows.length)
for (const [i, s] of scores.entries()) {
  const played = rows.filter((r) => r[2] === i || r[3] === i)
  assert.equal(played.length, 4608)
  assert.equal(s.games, played.length)
  assert.equal(s.w, played.filter((r) => r[4] === i).length)
  assert.equal(
    s.turns,
    played.reduce((n, r) => n + r[5], 0),
  )
  for (const [k, n] of [s.moves, s.chances, s.misses].entries())
    assert.equal(
      n,
      played.reduce((t, r) => t + r[6 + 2 * k + Number(r[3] === i)], 0),
    )
}
for (const p of pairs) {
  const games = rows.filter((r) => [r[2], r[3]].includes(p.i) && [r[2], r[3]].includes(p.j))
  assert.equal(games.length, 1536)
  assert.equal(games.filter((r) => r[4] === p.i).length, p.win)
  assert.equal(games.filter((r) => r[4] === p.j).length, p.loss)
  assert.equal(p.sweeps + p.split + p.swept, 768)
  assert.equal(p.sweeps * 2 + p.split, p.win)
}
assert(scores[0].p95 < 1)
console.log(
  'Verified all card records, paired schedule, aggregates, stable controls and immediate-win regression.',
)

// A full trace per seat per timing for every matchup, or optionally all games.
let replayed = 0
for (const row of rows) {
  const [id, rep, n, s, w, turns, mn, ms, , , , , trace] = row
  if (!process.argv.includes('--full') && (id % 24 !== 0 || rep !== 0)) continue
  const initial = deal(id, rep)
  assert(initial.sides.every((s) => s.hand.length === 7 && s.deck.length === 33))
  const g = fork(initial),
    next = rng(71239 + id * 4 + rep)
  let hash = 2166136261
  for (let k = 0; k < mn + ms && !g.winner; k++) {
    const { moves, pick } = decide(g, g.priority === 'a' ? n : s, next)
    hash = Math.imul(hash ^ moves.indexOf(pick), 16777619) >>> 0
    fight(g, g.priority, pick)
  }
  assert.deepEqual([g.winner, g.turn, hash], [w === n ? 'a' : 'b', turns, trace])
  replayed++
}
console.log('Replayed', replayed, 'complete games with matching action traces.')
