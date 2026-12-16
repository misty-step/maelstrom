import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BellTable } from '../src/BellTable'
import { handStatus, shortfall } from '../src/BellPieces'
import { bellWorld } from '../src/bellSet'
import { beginBell } from '../src/bell'
import { Game as Resolver } from '../src/bell/runtime'
import { createRoom, view } from '../src/engine'
import { compact, cursor, expand } from '../src/snapshot'
import { CardContext } from '../src/ui'

function table() {
  const world = bellWorld()
  const entry = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
  const room = createRoom('TEMPO2', entry('Lark'), true, 941)
  room.world = world
  room.stage = 'battle'
  const d = beginBell(entry('Lark'), entry('Finch'), world)
  room.bellDuels = [d]
  d.turn = 3
  d.phase = 'First main'
  const g = new Resolver(d, world)
  const [a, b] = d.sides
  a.hand = [{ id: g.uid(), n: 3, owner: a.id }]
  const snapshot = () => ({ code: room.code, version: 1, view: view(room, a.id) })
  return { world, entry, room, d, g, a, b, snapshot }
}
test('The hand reports missing colors, generic mana, prism and discounts using resolver prices', () => {
  const { a, g, snapshot } = table()
  const need = () => {
    const d = snapshot().view.bell!
    return shortfall(d.hand[0], d.me)
  }
  const hint = () => {
    const d = snapshot().view.bell!
    return handStatus(d.hand[0], d.me, false).hint
  }
  assert.deepEqual(need(), { missing: ['Ember'], generic: 1 })
  assert.equal(hint(), 'Need 1 red mana and 1 more mana of any kind')
  a.mana = 2
  assert.equal(hint(), 'Need 1 red mana')
  assert.deepEqual(need(), { missing: ['Ember'], generic: 0 })
  const prism = g.token(a, 62)
  assert.deepEqual(need(), { missing: [], generic: 0 })
  prism.tapped = true
  a.mana = 0
  a.nextReduction = 2
  assert.deepEqual(need(), { missing: ['Ember'], generic: 0 })
  g.token(a, 25)
  assert.deepEqual(need(), { missing: [], generic: 0 })
})

test('Mana choices distinguish colorless sources from colored requirements and keep repeated colors together', () => {
  const { a, g } = table()
  g.token(a, 25)
  g.token(a, 25)
  g.token(a, 50)
  a.mana = 1
  assert.equal(g.plans(a, 4, ['Ember', 'Ember'])[0].label, '1 colorless + 2 red + 1 blue')
  assert.deepEqual(g.plans(a, 4, ['Ember', 'Ember', 'Ember']), [])
})

test('A still board shows attackers, blockers, forecast, mana, spent sources and status icons', () => {
  const { g, a, b, d, snapshot, world } = table()
  g.token(a, 25).tapped = true
  g.token(a, 50)
  const attack = g.token(a, 3)
  const guard = g.token(b, 128)
  attack.attack = attack.blocked = attack.tapped = true
  attack.sick = false
  guard.shield = 1
  guard.blocks = [attack.id]
  guard.freeze = true
  d.phase = 'After blocks'
  const noop = () => {}
  const html = renderToStaticMarkup(
    h(
      CardContext.Provider,
      { value: { modern: true, responses: true, world } },
      h(BellTable, {
        v: snapshot().view,
        act: noop,
        inspect: noop,
        showBracket: noop,
        onSettled: noop,
        busy: false,
      }),
    ),
  )
  for (const needle of [
    'charging',
    'bracing',
    'battle-crest',
    'hit-count',
    'terrain spent',
    '1 mana available',
    'data-hint="Need 1 red mana"',
    'Ready · 1 blue mana',
    'Exhausted · 1 red mana',
    'Skips its next refresh',
    'Prevent the next 1 damage',
    'Playback',
  ])
    assert.ok(html.includes(needle), needle)
})

test('A knockout retains the last hit through a round change, then reuses its public history', () => {
  const { g, a, b, d, snapshot, entry, world, room } = table()
  g.record({ kind: 'turn', seat: a.id })
  const base = structuredClone(snapshot())
  g.damage(b.id, 20)
  d.winner = a.id
  room.bellDuels!.push(beginBell(entry(a.id), entry('Robin'), world))
  const game = snapshot()
  const next = expand(compact(game, cursor(base))!, base)
  assert.deepEqual(next, JSON.parse(JSON.stringify(game)))
  assert.equal(next.view.previousBell?.moments.at(-1)?.kind, 'hit')
  assert.equal(next.view.bell?.foe.id, 'Robin')
  assert.equal(expand(compact(game, cursor(next))!, next).view.previousBell, next.view.previousBell)
  base.view.bell!.moments = []
  assert.throws(
    () => expand(compact(game, [game.code, world.id, a.id, b.id, 1, ''].join(','))!, base),
    /Missing duel history/,
  )
})
