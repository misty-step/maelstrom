// node --import tsx scripts/blue-audit.mts edition.json seed pods samples decisions
// Offline paired policy and card experiments. Never install a searcher with
// knowledge of deck lists in a live game. The opponent's hand is unknown.
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { deal, draft, stream } from '../src/simulation'
import { DraftEvidence } from '../src/draftEvidence'
import { best } from '../src/bell'
import { Game, shuffle } from '../src/bell/runtime'
import { decision, settle } from '../src/bell/turn'
import { playout } from './blue-replays.mts'
import type { Move } from '../src/bell/model'
import type { World, Card } from '../src/world'

const [file, ...args] = process.argv.slice(2)
const [seed, pods, samples, budget] = args.map(Number)
if (
  args.length !== 4 ||
  ![seed, pods, samples, budget].every((n) => Number.isSafeInteger(n) && n >= 0) ||
  !pods ||
  Boolean(samples) !== Boolean(budget)
)
  throw Error('Expected seed, positive pod count, samples and decisions (enable both or neither)')
const world: World = JSON.parse(readFileSync(file, 'utf8'))
const rng = stream(seed)
const next = () => Math.floor(rng() * 2 ** 32)
const evidence = new DraftEvidence(world)
type Trial = {
  pod: number
  i: number
  draftSeed: number
  gameSeed: number
  a: string
  b: string
  win: 'a' | 'b' | 'draw'
  base?: number
  matched?: number
  swap?: number
  bodies?: number
  creatures?: number
  spells?: number
  singles?: { from: string; to: string; won: number }[]
} & Partial<
  Record<'blue' | 'other' | 'both', number> & Record<'blueMoves' | 'otherMoves' | 'bothMoves', string[]>
>
const log: Trial[] = []
const stats = { rollouts: 0, choices: 0, changes: 0 }
const player = (g: Game) => g.d.priority
type Seat = ReturnType<typeof draft>[number]

// Conceal both future draws and the opponent's actual hand, even when all
// samples use the same seed. Reference IDs in a library encode deal order.
function sample(g: Game, random: () => number) {
  const d = structuredClone({ ...g.d, log: [], moments: [] })
  for (const p of d.sides) {
    const hidden = p.id === player(g) ? p.library : p.hand.concat(p.library)
    const values = hidden.map((r) => r.n).sort((a, b) => a - b)
    shuffle(values, random)
    hidden.forEach((r, i) => (r.n = values[i]))
  }
  d.entropy = Math.floor(random() * 4294967295) + 1
  return d
}
// Look at meaningful spells, priority passes and trigger choices. Compare
// legal alternatives on the same determinizations. Ties keep the public bot.
function options(moves: Move[], base: number) {
  const ranked = moves.map((_, i) => i).sort((a, b) => moves[b].score - moves[a].score)
  const pass = moves.findIndex((m) => m.kind === 'pass')
  return [...new Set([base, pass, ...ranked])].filter((i) => i >= 0).slice(0, 3)
}
function search(g: Game, moves: Move[], base: number, random: () => number) {
  const choices = options(moves, base)
  const scores = choices.map(() => 0)
  for (let j = 0; j < samples; j++) {
    const d = sample(g, random)
    choices.forEach((i, k) => {
      const test = new Game(structuredClone(d), world)
      const winner = playout(test, i)
      scores[k] += winner === player(g) ? 1 : winner === 'draw' ? 0.5 : 0
      stats.rollouts++
    })
  }
  stats.choices++
  const pick = choices[scores.indexOf(Math.max(...scores))]
  stats.changes += Number(pick !== base)
  return pick
}
function replay(g: Game, which: string[], gameSeed: number) {
  const counts = new Map<string, number>()
  const changes: string[] = []
  for (let k = 0; !g.d.winner; k++) {
    if (k > 2500 || g.d.turn > 120) throw Error('Replay limit')
    const id = player(g),
      count = counts.get(id) ?? 0
    const moves = decision(g),
      base = best(moves)
    let i = base
    if (
      which.includes(id) &&
      count < budget &&
      moves.length > 1 &&
      !g.d.payment &&
      moves[base].kind !== 'play' &&
      (g.d.pending.length || moves.some((m) => m.kind === 'cast' || m.kind === 'activate'))
    ) {
      counts.set(id, count + 1)
      i = search(g, moves, base, stream(gameSeed ^ ((count + 1) * 131071) ^ Number(id)))
      if (i !== base)
        changes.push(g.d.turn + ' ' + id + ' ' + moves[base].label + ' -> ' + moves[i].label)
    }
    moves[i].go()
    settle(g)
  }
  return { winner: g.d.winner, changes }
}
// Exchange printed designs between matched, private-to-one-deck commons.
// Costs, lane, land base, draw positions and spell/creature type stay fixed.
// Do this symmetrically so we don't just give one player extra resources.
function swap(blue: Seat, other: Seat, random: () => number) {
  const candidates = (a: Seat, b: Seat) =>
    world.cards.filter((c) => c.rarity === 'common' && a.slots.has(c.bell!) && !b.slots.has(c.bell!))
  const src = candidates(blue, other).filter((c) => c.school === 'Tide')
  const dst = candidates(other, blue).filter((c) => c.school !== 'Tide')
  shuffle(src, random)
  shuffle(dst, random)
  const replacements = new Map<Card, Card>()
  for (const c of src) {
    const i = dst.findIndex(
      (d) => c.cost === d.cost && c.kind === d.kind && (c.kind === 'creature' || c.subtype === d.subtype),
    )
    if (i < 0) continue
    const [d] = dst.splice(i, 1)
    replacements.set(c, d)
    replacements.set(d, c)
  }
  const pairs = [...replacements.entries()].filter(([c]) => c.school === 'Tide')
  const variant = (only: 'all' | 'bodies' | 'creature' | 'spell' | Card): World => ({
    ...world,
    cards: world.cards.map((c) => {
      const d = replacements.get(c)
      if (!d) return c
      const stats = { power: d.power, health: d.health }
      if (typeof only === 'object' && only !== c && only !== d) return c
      if ((only === 'creature' || only === 'spell') && only !== c.kind) return c
      return only === 'bodies'
        ? { ...c, ...stats }
        : { ...d, id: c.id, bell: c.bell, school: c.school, symbols: c.symbols }
    }),
  })
  return { pairs, variant }
}
for (let pod = 0; pod < pods; pod++) {
  const draftSeed = next(),
    order = stream(next()),
    deals = Array.from({ length: 8 }, next)
  const seats = draft(world, draftSeed, evidence)
  shuffle(seats, order)
  for (let i = 0; i < 16; i++) {
    const match = Math.floor(i / 2),
      a = seats[match % 4],
      b = seats[4 + ((match + Math.floor(match / 4)) % 4)]
    const reverse = !!(i % 2),
      gameSeed = deals[match]
    const game = (w = world) => deal(w, a, b, gameSeed, reverse)
    const base = game().play()
    const row: Trial = {
      pod,
      i,
      draftSeed,
      gameSeed,
      a: a.lane,
      b: b.lane,
      win: base === a.id ? 'a' : base === b.id ? 'b' : 'draw',
    }
    log.push(row)
    if (a.lane.includes('T') === b.lane.includes('T')) continue
    const [blue, other] = a.lane.includes('T') ? [a, b] : [b, a]
    const result = (s: string) => (s === blue.id ? 1 : s === other.id ? 0 : 0.5)
    row.base = result(base)
    const exchange = swap(blue, other, stream(gameSeed))
    row.matched = exchange.pairs.length
    const outcome = (only: Parameters<typeof exchange.variant>[0]) =>
      result(game(exchange.variant(only)).play())
    row.swap = outcome('all')
    row.bodies = outcome('bodies')
    if (!samples) {
      row.creatures = outcome('creature')
      row.spells = outcome('spell')
      row.singles = exchange.pairs.map(([c, d]) => ({ from: c.name, to: d.name, won: outcome(c) }))
    }
    if (samples && budget) {
      const seats = { both: [blue.id, other.id], blue: [blue.id], other: [other.id] }
      for (const key of ['both', 'blue', 'other'] as const) {
        const r = replay(game(), seats[key], gameSeed)
        row[key] = result(r.winner)
        row[`${key}Moves`] = r.changes
        if (!r.changes.length) assert.equal(row[key], row.base)
      }
    }
  }
  if ((pod + 1) % 4 === 0) console.error(world.name, seed, pod + 1, new Date().toISOString())
}
console.log(JSON.stringify({ world: world.name, seed, pods, samples, budget, stats, log }))
