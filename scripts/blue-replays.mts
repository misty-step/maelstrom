// Reconstitute the exact deals from a blue-audit log. Match both the seeds
// and the lane assignments before measuring any proposed change in play.
import assert from 'node:assert/strict'
import { best } from '../src/bell'
import { decision, settle } from '../src/bell/turn'
import { Game, shuffle } from '../src/bell/runtime'
import { deal, draft, stream } from '../src/simulation'
import { DraftEvidence } from '../src/draftEvidence'
import type { World } from '../src/world'

type RecordRow = {
  pod: number
  i: number
  a: string
  b: string
  draftSeed: number
  gameSeed: number
  base?: number
}

export function* replays(
  world: World,
  audit: { seed: number; pods: number; log: RecordRow[]; world: string },
) {
  const { seed, pods, log } = audit
  assert.equal(audit.world, world.name)
  assert.equal(pods * 16, log.length)
  const rng = stream(seed)
  const next = () => Math.floor(rng() * 2 ** 32)
  const evidence = new DraftEvidence(world)
  for (let pod = 0; pod < pods; pod++) {
    const draftSeed = next()
    const seats = draft(world, draftSeed, evidence)
    shuffle(seats, stream(next()))
    const deals = Array.from({ length: 8 }, next)
    for (let i = 0; i < 16; i++) {
      const index = pod * 16 + i
      const record = log[index]
      const j = Math.floor(i / 2),
        a = seats[j % 4],
        b = seats[4 + ((j + Math.floor(j / 4)) % 4)]
      assert.deepEqual(
        [pod, i, draftSeed, deals[j], a.lane, b.lane],
        [record.pod, record.i, record.draftSeed, record.gameSeed, record.a, record.b],
      )
      if (a.lane.includes('T') === b.lane.includes('T')) continue
      assert.ok(record.base !== undefined)
      const [blue, other] = a.lane.includes('T') ? [a, b] : [b, a]
      const game = (w = world) => deal(w, a, b, record.gameSeed, !!(i % 2))
      yield { index, pod, game, blue, other, base: record.base }
    }
  }
}

export function playout(g: Game, forced?: number) {
  for (let k = 0; !g.d.winner; k++) {
    if (k > 2500 || g.d.turn > 120) throw Error('Play limit')
    const moves = decision(g)
    moves[k === 0 && forced !== undefined ? forced : best(moves)].go()
    settle(g)
  }
  return g.d.winner
}
