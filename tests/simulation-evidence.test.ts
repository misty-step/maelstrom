import assert from 'node:assert/strict'
import test from 'node:test'
import { applyScript } from '../src/bell/script'
import { bellWorld } from '../src/bellSet'
import { pairs } from '../src/director'
import { simulate } from '../src/simulation'
import type { Invocation } from '../src/world'

// Every new arrival triggers the rule if it is the first that turn.
// Copies should create more possible targets, not extra reward types.
function probe(reward: Invocation) {
  const world = bellWorld()
  world.design!.commission = 2
  world.bellLaw = { event: 'titan', reward: 'heal' }
  for (const c of world.cards) {
    c.cost = 1
    c.kind = 'creature'
    c.subtype = 'Giant'
    c.power = 4
    c.health = 2
    c.symbols = [c.school]
    c.lanes = pairs
    applyScript(c, 'Haste;enter:drain2', world)
    c.invocation = reward
  }
  return world
}

test('A single reward repeated across issuers does not inflate choice coverage', () => {
  const { law, warnings, completed } = simulate(probe('heal'), 2, 73)
  assert.equal(completed, 2)
  assert.equal(law.choiceGames, 2)
  assert.equal(law.bothPlayersGames, 2)
  assert.equal(law.variedGames, 0)
  assert.equal(law.commonChoiceGames, 0)
  assert.deepEqual(law.rewards, [{ reward: 'heal', offered: law.triggers, chosen: law.triggers }])
  assert.ok(warnings.some((w) => w.includes('never offered distinct rewards')))
})

test('The editor sees reward offers separately from bot preferences, with editable slot numbers', () => {
  const w = probe('study')
  const { law, warnings } = simulate(w, 2, 73)
  assert.equal(law.variedGames, 2)
  assert.equal(law.commonChoiceGames, 2)
  assert.equal(law.rewards.find((r) => r.reward === 'study')?.offered, law.triggers)
  assert.equal(law.rewards.find((r) => r.reward === 'study')?.chosen, 0)
  assert.ok(warnings.some((w) => w.includes('tied bot scores')))
  assert.ok(law.overlooked.length && law.overlooked.length <= 5)
  for (const c of law.overlooked) {
    assert.equal(w.cards.find((a) => a.bell === c.slot)?.invocation, c.reward)
    assert.ok(c.casts > 0 && c.chosen === 0)
  }
  assert.ok(law.overlooked.some((c) => c.offered > 0))
})

test('Actual in-pair common play and decisions are counted once per seat and game', () => {
  const w = probe('grow')
  const r = simulate(w, 4, 73)
  assert.equal(r.completed, 4)
  assert.equal(r.law.alternatives, r.law.triggers)
  assert.equal(r.law.rewards.find((reward) => reward.reward === 'grow')?.chosen, r.law.alternatives)
  assert.ok(r.pairs.some((p) => p.taggedCasts > 0))
  for (const p of r.pairs) {
    assert.ok(p.taggedGames <= p.games && p.taggedGames <= p.taggedCasts)
    assert.ok(p.taggedSlots <= p.taggedCasts && p.taggedSlots <= p.tagged)
    assert.ok(p.choiceGames <= p.lawGames && p.lawGames <= p.games)
    assert.equal(p.exampleSlots.length, Math.min(3, p.tagged - p.taggedSlots))
    assert.ok(p.exampleSlots.every((n) => w.cards.find((c) => c.bell === n)?.rarity === 'common'))
  }
  for (const c of w.cards) c.lanes = []
  const unsupported = simulate(w, 2, 73)
  assert.ok(unsupported.pairs.every((p) => !p.tagged && !p.taggedGames && !p.exampleSlots.length))
  assert.ok(unsupported.warnings.some((s) => s.includes('no common tagged')))
})

test('Higher rarities cannot prove common access and every issuer reaches the editor', () => {
  const w = probe('grow')
  const issuers = w.cards.filter((c) => c.rarity !== 'common').slice(0, 15)
  for (const c of w.cards) if (!issuers.includes(c)) delete c.invocation
  const { law, warnings } = simulate(w, 4, 73)
  assert.ok(law.variedGames > 0)
  assert.equal(law.commonChoiceGames, 0)
  assert.ok(warnings.some((w) => w.includes('No common offered')))
  assert.deepEqual(
    law.issuers.map((c) => c.slot),
    issuers.map((c) => c.bell),
  )
  assert.ok(law.issuers.some((c) => !c.offered))
  assert.equal(
    law.issuers.reduce((n, c) => n + c.chosen, 0),
    law.alternatives,
  )
})
