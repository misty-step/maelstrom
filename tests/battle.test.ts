import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beginDuel, duelView, fight, type Duel, type Unit } from '../src/duel'
import { createRoom, view } from '../src/engine'
import type { Card, Keyword } from '../src/world'

// Exercise the actual React battle view without a browser or CSS bundler.
const hook = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { Battle, blockPlan } = await import('../src/Battle')
hook.deregister()

const moth: Card = {
  id: 'moth',
  name: 'Ivory Moth',
  power: 2,
  health: 2,
  kind: 'creature',
  school: 'Tide',
  rarity: 'common',
  text: '',
  cost: 1,
  art: 0,
}
const frost: Card = { ...moth, id: 'ice', name: 'Frostfall', kind: 'spell', effect: 'frost' }
const ember = { id: 'ember', name: 'Ember', deck: [...Array(19).fill(moth), frost] }
const ash = { id: 'ash', name: 'Ash', deck: [frost, ...Array(19).fill(moth)] }
const unassigned = { pairs: {}, pending: null }
function unit(id: string, keyword?: Keyword): Unit {
  return {
    id,
    card: { ...moth, keyword },
    attack: 2,
    health: 2,
    maxHealth: 2,
    sick: false,
    tapped: false,
    frozen: 0,
    ward: keyword === 'Shield',
  }
}
function attacked(attackers: Unit[], blockers: Unit[]) {
  const d = beginDuel(ember, ash, 'echo')
  d.sides[1].mana = d.sides[1].maxMana = 1
  d.sides[0].units = attackers
  d.sides[1].units = blockers
  fight(d, ember.id, { type: 'attack', attackers: attackers.map((a) => a.id) })
  return d
}
function render(duel: Duel, who: string) {
  const room = createRoom('TABLE', who === ember.id ? ember : ash, false, 1)
  const v = { ...view(room, who), battle: duelView(duel, who) }
  return renderToStaticMarkup(
    createElement(Battle, { v, busy: false, act() {}, inspect() {}, showBracket() {} }),
  )
}

test('Pair in either order, replace an existing block, undo and never resolve mid-selection', () => {
  const duel = attacked([unit('a'), unit('b', 'Flying')], [unit('d', 'Guard'), unit('e')])
  const b = duelView(duel, ash.id)
  const start = blockPlan(b, unassigned)
  const pending = blockPlan(b, start.choose('b')!)
  assert.equal(pending.submit, null)
  assert.equal(pending.choose('e'), null)
  assert.deepEqual(pending.choose('b'), unassigned)
  const paired = blockPlan(b, pending.choose('d')!)
  assert.deepEqual(paired.pairs, { b: 'd' })
  assert.deepEqual(paired.choose('d'), unassigned)
  const reversed = blockPlan(b, start.choose('d')!)
  assert.deepEqual(reversed.choose('b'), pending.choose('d'))
  const replacing = blockPlan(b, paired.choose('a')!)
  assert.equal(replacing.submit, null)
  const replaced = blockPlan(b, replacing.choose('d')!)
  assert.deepEqual(replaced.submit, { type: 'block', blocks: { a: 'd' } })
  fight(duel, ash.id, replaced.submit!)
  assert.equal(duel.sides[1].life, 16)
})

test('A defensive spell invalidates just its own pairing and legal choices stay current', () => {
  const duel = attacked([unit('a'), unit('b')], [unit('c'), unit('d')])
  const plan = { pairs: { a: 'c', b: 'd' }, pending: null }
  fight(duel, ash.id, { type: 'cast', index: 0, target: 'a' })
  const after = blockPlan(duelView(duel, ash.id), plan)
  assert.deepEqual(after.pairs, { b: 'd' })
  assert.equal(after.choices.has('a'), false)
  assert.equal(after.damage, 0)
  fight(duel, ash.id, after.submit!)
  assert.equal(duel.sides[1].life, 18)
  assert.equal(duel.turn, 2)
})

test('Combat forecast agrees with resolution for trample, lifesteal and shield', () => {
  for (const ward of [true, false]) {
    const duel = attacked(
      [{ ...unit('a', 'Trample'), attack: 7, ward }, unit('b')],
      [unit('d', 'Lifesteal')],
    )
    const b = duelView(duel, ash.id)
    const plan = blockPlan(b, { pairs: { a: 'd' }, pending: null })
    assert.equal(plan.damage, 7)
    assert.equal(plan.healing, ward ? 0 : 2)
    fight(duel, ash.id, plan.submit!)
    assert.equal(duel.sides[1].life, b.you.life - plan.damage + plan.healing)
  }
})

test('Impossible blockers never invite pairing and dangerous incoming damage is explicit', () => {
  const duel = attacked([unit('a', 'Flying')], [unit('b'), { ...unit('c', 'Guard'), tapped: true }])
  duel.sides[1].life = 2
  const b = duelView(duel, ash.id)
  assert.equal(blockPlan(b, unassigned).choices.size, 0)
  assert.equal(blockPlan(duelView(duel, ember.id), unassigned).submit, null)
  const html = render(duel, ash.id)
  assert.match(html, /Lethal damage/)
  assert.match(html, /Cast a defensive spell/)
  assert.match(html, /Take 2/)
  assert.match(html, /Inspect Ivory Moth, 2 power, 2 health, Flying/)
  assert.match(html, /View all 5 cards in your hand, 1 playable/)
  assert.doesNotMatch(html, /Assign Ivory Moth/)
  assert.match(render(duel, ember.id), /Waiting for blocks/)
})

test('Battle renders ready and resting creatures distinctly without hiding their abilities', () => {
  const duel = beginDuel(ember, ash, 'echo')
  duel.sides[0].units = [unit('a', 'Vigilance'), { ...unit('b', 'Flying'), ward: true, sick: true }]
  const html = render(duel, ember.id)
  assert.match(html, /Attack with Ivory Moth, 2 power, 2 health, Vigilance/)
  assert.match(html, /Inspect Ivory Moth, 2 power, 2 health, Flying, Shield, Resting/)
  assert.match(html, /View all 5 cards in your hand, 5 playable/)
  assert.match(html, /Select all attackers/)
  assert.match(html, /End turn/)
  assert.doesNotMatch(html, /Frostfall/)
})
