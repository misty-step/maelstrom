import { writeFileSync } from 'node:fs'
import { fight, duelView, responding } from '../../src/duel'
import { deal, fork, recipes, rng } from './game'
import { decide, evaluate } from './policies'
import assert from 'node:assert/strict'

// Find reachable positions under System 1 self-play or System 1 vs Random.
const scenes = new Map()
for (let i = 0; i < recipes.length && scenes.size < 4; i++) {
  const g = deal(i, 0),
    next = rng(71239 + i * 4)
  for (let step = 0; !g.winner && step < 500; step++) {
    const { moves, pick } = decide(g, i >= 3 && g.priority === 'b' ? 1 : 0, next)
    const v = duelView(g, g.priority)
    const slots = new Set(moves.flatMap((m) => (m.type === 'cast' ? [m.index] : [])))
    const save = (label: string) => {
      if (!scenes.has(label)) scenes.set(label, { label, i, step, g: fork(g) })
    }
    if (moves.length <= 13) {
      if (
        slots.size >= 3 &&
        moves.some((m) => m.type === 'attack' && m.attackers.length) &&
        v.foe.units.length &&
        v.you.units.length >= 2 &&
        moves.some((m) => m.type === 'cast' && m.target)
      )
        save('Main phase')
      if (g.stack?.length && slots.size > 0 && moves.length >= 3) save('Reaction')
      if (!responding(v) && g.phase === 'block' && moves.length >= 5) save('Defense')
      if (moves.length >= 4 && evaluate(v, pick).score >= 100) save('Finisher')
    }
    fight(g, g.priority, pick)
  }
}
console.table([...scenes.values()].map(({ label, i, step, g }) => [label, i, step, g.turn]))
assert.equal(scenes.size, 4)
writeFileSync(
  '.local/positions.json',
  JSON.stringify(['Main phase', 'Reaction', 'Defense', 'Finisher'].map((x) => scenes.get(x))),
)
