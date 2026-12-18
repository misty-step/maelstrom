// An offline diagnostic with perfect hindsight. A single different choice,
// then both sides resume the ordinary policy on the unchanged random stream.
// This gives the losing seat a huge information advantage in both directions.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { best } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { decision, settle } from '../src/bell/turn'
import type { World } from '../src/world'
import { playout, replays } from './blue-replays.mts'

const [file, log] = process.argv.slice(2)
const world: World = JSON.parse(readFileSync(file, 'utf8'))
const audit = JSON.parse(readFileSync(log, 'utf8'))
const records = []
let rollouts = 0
for (const { index, pod, game, blue, other, base } of replays(world, audit)) {
  if (base === 0.5) continue
  const loser = base === 1 ? other : blue
  const g = game()
  let flip: { turn: number; from: string; to: string } | null = null
  let tried = 0
  for (let k = 0; !g.d.winner; k++) {
    if (k > 2500 || g.d.turn > 120) throw Error('Game limit')
    const moves = decision(g),
      choice = best(moves)
    if (
      !flip &&
      g.d.priority === loser.id &&
      moves.length > 1 &&
      !g.d.payment &&
      moves[choice].kind !== 'play' &&
      (g.d.pending.length || moves.some((m) => m.kind === 'cast' || m.kind === 'activate'))
    ) {
      for (let i = 0; i < moves.length; i++) {
        if (i === choice) continue
        const test = new Game(structuredClone({ ...g.d, log: [], moments: [] }), world)
        const move = decision(test)[i]
        assert.equal(move.label, moves[i].label)
        move.go()
        settle(test)
        tried++
        rollouts++
        if (playout(test) === loser.id) {
          flip = { turn: g.d.turn, from: moves[choice].label, to: moves[i].label }
          break
        }
      }
    }
    moves[choice].go()
    settle(g)
  }
  assert.equal(g.d.winner, base === 1 ? blue.id : other.id)
  records.push({ index, pod, loser: loser === blue ? 'blue' : 'other', tried, flip })
}
console.log(JSON.stringify({ world: world.name, seed: audit.seed, rollouts, records }))
