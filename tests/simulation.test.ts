import test from 'node:test'
import assert from 'node:assert/strict'
import { applyScript } from '../src/bell/script'
import { bellWorld } from '../src/bellSet'
import { simulate } from '../src/simulation'

test('paired trials reproduce real drafts and legal decisions without touching saves or room randomness', (t) => {
  const world = bellWorld()
  const before = JSON.stringify(world)
  t.mock.method(Math, 'random', () => assert.fail('Unseeded random call'))
  const random = Math.random
  const first = simulate(world, 8, 12)
  assert.deepEqual(simulate(world, 8, 12), first)
  assert.equal(JSON.stringify(world), before)
  assert.equal(Math.random, random)
  assert.equal(first.completed, 8, JSON.stringify(first.failures))
  assert.equal(first.firstSeat.games, 8)
  assert.equal(first.decks.total, 8)
  assert.equal(first.abilities.triggersQueued, 0)
  assert.equal(first.abilities.activations, 0)
  assert.equal(first.firstSeat.draftSE, null)
  assert.equal(first.pairSpread, null)
  assert.equal(first.pairs.length, 10)
  assert.equal(
    first.pairs.reduce((s, p) => s + p.decks, first.monoDecks),
    8,
  )
  assert.equal(
    first.pairs.reduce((s, p) => s + p.games, first.monoDecks * 2),
    16,
  )
  assert.ok(first.cards.drafted >= first.cards.inDecks)
  assert.ok(first.cards.inDecks >= first.cards.cast)
  assert.ok(first.cards.cast > 0 && first.decisions.multiSourceMenus > 0)
  assert.ok(first.turns.mean && first.turns.mean > 1)
  assert.ok(!first.warnings.some((w) => w.includes('never triggered')))
})

test('the evaluation distinguishes an inaccessible set rule and uncastable cards from a successful rollout', () => {
  const world = bellWorld()
  world.bellLaw = { event: 'craft', reward: 'heal' }
  for (const c of world.cards) c.cost = 100
  const r = simulate(world, 2, 914)
  assert.equal(r.completed, 2)
  assert.equal(r.law.triggers, 0)
  assert.equal(r.cards.cast, 0)
  assert.equal(r.decisions.noCastByTurnSix, 1)
  assert.ok(r.cards.stranded.length > 0)
  assert.ok(r.warnings.some((w) => w.includes('never triggered')))
  assert.ok(r.warnings.some((w) => w.includes('costs and sources')))
})

test('a pod that cannot deal packs remains in the denominator and carries a replayable failure', () => {
  const world = bellWorld()
  for (const c of world.cards) c.rarity = 'common'
  const r = simulate(world, 17, 44)
  assert.equal(r.failed, 17)
  assert.equal(r.completed, 0)
  assert.equal(r.failures[0].game, 1)
  assert.equal(r.failures[1].game, 17)
  assert.match(r.failures[0].reason, /fill a pack/)
  assert.equal(r.turns.mean, null)
  assert.equal(r.firstSeat.rate, null)
  assert.ok(r.pairs.every((p) => p.rate === null))
})

test('simulation bounds reject ambiguous trials, malformed slot lists and invalid seed inputs', () => {
  const world = bellWorld()
  for (const n of [0, 1.2, NaN, 10001]) assert.throws(() => simulate(world, n, 1))
  assert.throws(() => simulate(world, 1, Infinity))
  const illegal = bellWorld()
  illegal.cards[0].bell = 126
  assert.throws(() => simulate(illegal, 1, 1), /distinct slots/)
  const duplicate = bellWorld()
  duplicate.cards[0].id = duplicate.cards[1].id
  assert.throws(() => simulate(duplicate, 1, 1), /distinct slots/)
  world.cards[0] = world.cards[1]
  assert.throws(() => simulate(world, 1, 1), /distinct slots/)
})

test('actual script execution and world-law triggers are observed separately from merely casting a card', () => {
  const world = bellWorld()
  world.bellLaw = { event: 'craft', reward: 'heal' }
  for (const c of world.cards) {
    c.cost = 1
    c.kind = 'spell'
    c.subtype = 'Sorcery'
    c.symbols = [c.school]
    applyScript(c, 'drain4/draw', world)
  }
  const result = simulate(world, 2, 5)
  assert.equal(result.completed, 2, JSON.stringify(result.failures))
  assert.equal(result.law.games, 2)
  const branches = result.cards.scriptBranches
  assert.equal(branches.total, 240)
  assert.equal(result.abilities.triggersQueued, 0)
  assert.ok(result.abilities.resolutionAttempts >= branches.reached)
  assert.ok(branches.reached > 0 && branches.reached < branches.total)
  assert.ok(branches.unseenOnCastCards.length > 0)
})

test('queued triggers, paid activations and law choices count distinct events, independently of slot number', () => {
  const world = bellWorld()
  for (const c of world.cards) {
    c.cost = 1
    c.kind = 'spell'
    c.subtype = 'Artifact'
    c.symbols = [c.school]
    applyScript(c, 'enter:heal;tap1:drain2', world)
  }
  const result = simulate(world, 2, 88)
  assert.equal(result.completed, 2, JSON.stringify(result.failures))
  assert.equal(result.law.triggers, 0)
  assert.ok(result.abilities.triggersQueued > 0)
  assert.ok(result.abilities.activations > 0)
  assert.equal(result.decks.fewerThanSixEarlyCreatures, 8)
})
