// Probe the same card pattern in two sets. Run offline against completed
// output from blue-audit.mts with the exact same seed and pod count.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { best, beginBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { decision, settle } from '../src/bell/turn'
import { autoLands, basic } from '../src/edition'
import { stream } from '../src/simulation'
import { replays } from './blue-replays.mts'
import { SCHOOLS, type World, type Card } from '../src/world'

const [file, audit, mode, ...extra] = process.argv.slice(2)
assert(
  file && audit && (!mode || mode === '--printed-mix') && !extra.length,
  'Use world.json audit.json [--printed-mix]',
)
const printed = mode === '--printed-mix'
const world: World = JSON.parse(readFileSync(file, 'utf8'))
const data = JSON.parse(readFileSync(audit, 'utf8'))
const { seed, world: name } = data
// Only creatures with a mandatory one-mode, one-effect enter trigger.
function returns(c: Card) {
  return c.script!.rules.filter(
    (r) =>
      c.kind === 'creature' &&
      r.when === 'enter' &&
      r.modes.length === 1 &&
      r.modes[0].length === 1 &&
      r.modes[0][0].effect === 'rescue',
  )
}
const affected = world.cards.filter((c) => returns(c).length && c.symbols!.includes('Tide'))
const slots = new Set(affected.map((c) => c.bell))
const vanilla = {
  ...world,
  cards: world.cards.map((c) =>
    !slots.has(c.bell)
      ? c
      : { ...c, script: { ...c.script!, rules: c.script!.rules.filter((r) => !returns(c).includes(r)) } },
  ),
}
// Remove a move from the bot's consideration only. Casting remains legal.
// Never suppress the mandatory choice after a cast.
const trace = []
function play(g: Game, id: string, hold: 'always' | 'alone' | 'never') {
  let casts = 0,
    alone = 0
  const lines: string[] = []
  for (let k = 0; !g.d.winner; k++) {
    if (k > 2500 || g.d.turn > 120) throw Error('Game limit')
    let moves = decision(g)
    if (g.d.priority === id && !g.d.payment) {
      const empty = !g.side(id).field.some((u) => g.card(u).kind === 'creature')
      const tracked = (m: (typeof moves)[number]) => m.kind === 'cast' && slots.has(g.find(m.source!)!.n)
      if (hold === 'always' || (hold === 'alone' && empty)) moves = moves.filter((m) => !tracked(m))
      const pick = moves[best(moves)]
      if (tracked(pick)) {
        casts++
        alone += Number(empty)
        lines.push(
          'Turn ' +
            g.d.turn +
            ' · ' +
            pick.label +
            ' · ' +
            (empty
              ? 'alone'
              : g
                  .side(id)
                  .field.filter((u) => g.card(u).kind === 'creature')
                  .map((u) => g.card(u).name)
                  .join(', ')),
        )
      }
    }
    moves[best(moves)].go()
    settle(g)
  }
  return { won: g.d.winner === id ? 1 : g.d.winner === 'draw' ? 0.5 : 0, casts, alone, lines }
}
const repeats = []
for (const { index, pod, blue, other, game, base } of replays(world, data)) {
  const { won, casts, alone, lines } = play(game(), blue.id, 'never')
  assert.equal(base, won)
  const held = play(game(), blue.id, 'always').won
  const deferred = play(game(), blue.id, 'alone').won
  const removed = play(game(vanilla), blue.id, 'never').won
  if (alone >= 2 && won === 0 && deferred === 1) trace.push({ index, lines })
  repeats.push({
    index,
    pod,
    won,
    casts,
    alone,
    held,
    deferred,
    removed,
    blueCards: blue.picks.filter((c) => c.symbols!.includes('Tide')).length,
    opponentBlue: other.picks.filter((c) => c.symbols!.includes('Tide')).length,
  })
}
// A second population, with no drafting, bots picking cards, or rares.
// Keep the historical eight-creature control by default. Explicitly opt in
// to a set's printed mix to measure colors with different spell counts.
// Each blue pair faces all six non-blue pairs, cutting a random spell.
const combinations = SCHOOLS.flatMap((s, i) => SCHOOLS.slice(i + 1).map((t) => [s, t]))
function seat(schools: (typeof combinations)[number], id: string, random: () => number) {
  const commons = world.cards.filter((c) => schools.includes(c.school) && c.rarity === 'common')
  assert.equal(commons.length, 24)
  const spells = commons.filter((c) => c.kind === 'spell')
  assert(spells.length > 0, 'Cannot cut a spell from this pair')
  if (!printed)
    assert.equal(
      spells.length,
      8,
      'Expected eight spells in this pair. For asymmetric sets use --printed-mix.',
    )
  const skip = spells[Math.floor(random() * spells.length)]
  const picks = commons.filter((c) => c !== skip)
  const deck = picks.concat(autoLands(picks).map((s) => basic(world, s)))
  assert.equal(deck.length, 40)
  return { id, name: id, deck }
}
const mix = SCHOOLS.map((school) => {
  const commons = world.cards.filter((c) => c.school === school && c.rarity === 'common')
  assert.equal(commons.length, 12)
  return { school, spells: commons.filter((c) => c.kind === 'spell').length }
})
const pairs = []
const rand = stream(seed ^ 0x4a8a1bfc)
for (let round = 0; round < 16; round++)
  for (const x of combinations.filter((s) => s.includes('Tide')))
    for (const y of combinations.filter((s) => !s.includes('Tide'))) {
      const a = seat(x, 'blue', rand),
        b = seat(y, 'other', rand),
        drop = Math.floor(rand() * 2 ** 32)
      for (const reverse of [false, true]) {
        const d = beginBell(a, b, world, stream(drop))
        if (reverse) {
          d.sides.reverse()
          d.active = d.priority = b.id
        }
        const r = play(new Game(d, world), a.id, 'never')
        pairs.push({ round, x: x.join('/'), y: y.join('/'), reverse, won: r.won })
      }
    }
console.log(
  JSON.stringify({
    name,
    seed,
    printed,
    mix,
    affected: affected.map((c) => c.name),
    trace,
    repeats,
    pairs,
  }),
)
