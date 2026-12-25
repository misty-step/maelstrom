import { bellWorld } from '../../src/bellSet'
import { beginBell } from '../../src/bell'
import { Game } from '../../src/bell/runtime'
import { applyScript, prepareScriptTriggers } from '../../src/bell/script'
import { decision, settle } from '../../src/bell/turn'
import type { Family } from '../../src/families'
import assert from 'node:assert/strict'

export function table() {
  const world = bellWorld()
  const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
  const d = beginBell(seat('a'), seat('b'), world, () => 0.25)
  const [p, q] = d.sides
  d.turn = 3
  d.phase = 'First main'
  p.hand = []
  q.hand = []
  const g = new Game(d, world)
  function design(name: string, family: Family, spec: string) {
    world.design!.families = [family]
    const card = g.card(2)
    card.name = name
    applyScript(card, spec, world)
    return card
  }
  const enter = (n: number) => g.enter(p, { owner: p.id, id: g.uid(), n })
  function resolve() {
    let steps = 0
    while (d.pending.length || d.stack.length) {
      assert(++steps <= 64, 'Trigger chain failed to stop')
      prepareScriptTriggers(g)
      const first = d.pending[0]
      if (first) {
        assert.equal(first.opts.length, 1, 'Choose a mode explicitly for this example')
        g.queue(first, first.opts[0])
      } else g.finish(d.stack.pop()!)
    }
  }
  function advance(phase: string) {
    for (let i = 0; i < 36 && d.phase !== phase; i++) {
      if (d.phase === 'Cleanup') {
        settle(g)
        continue
      }
      const pass = decision(g).find((m) => m.kind === 'pass')
      assert(pass, 'Expected pass in ' + d.phase)
      pass.go()
    }
    assert.equal(d.phase, phase)
  }
  return { g, d, p, q, enter, design, resolve, advance }
}
