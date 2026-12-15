import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bellWorld } from '../src/bellSet'
import { tokenText, type Cast } from '../src/bell/words'
import { applyScript } from '../src/bell/script'
import { quality } from '../src/quality'
import { decide, type Pair } from '../evals/decision'
import briefs from '../evals/briefs.json'

test('A painted and renamed Bell is still the same game in another order', () => {
  const w = bellWorld()
  const cast: Cast = ['Star', 'Octopus', 'Brown Fox']
  cast.forEach((name, i) => (w.extras!.find((c) => c.bell === 126 + i)!.name = name))
  w.ruleName = 'New Laws'
  w.cards.reverse().forEach((c, i) => {
    c.name = 'Story ' + i
    c.text = tokenText(c.text, cast)
    c.sheet = { id: 'fresh-' + Math.floor(i / 24), tile: i % 24 }
    c.flavor = 'Voice ' + i
    c.subject = 'Scene ' + i
  })
  const before = JSON.stringify(w)
  const result = quality(w)
  assert.equal(JSON.stringify(w), before)
  assert.equal(result.overlap[0].rules, 120)
  assert.equal(result.overlap[0].builds, 120)
  assert.equal(result.overlap[0].titles, 0)
  assert.equal(result.legacyBell, 120)
  assert.equal(result.scripted, 0)
  assert.equal(result.art.repeatedAssets, 0)
})

test('Independent effects are visible, a numeric patch or swapping mode order does not invent a mechanism', () => {
  const w = bellWorld()
  const card = w.cards[0]
  applyScript(card, 'attack:grow1/heal2', w)
  const old = structuredClone(w)
  applyScript(card, 'attack:heal4/grow2', w)
  const hybrid = quality(w, [old])
  assert.equal(hybrid.scripted, 1)
  assert.equal(hybrid.legacyBell, 119)
  assert.equal(hybrid.scriptCoverage.modalCards, 1)
  assert.equal(hybrid.scriptCoverage.effects, 2)
  assert.equal(hybrid.overlap[1].scriptPatterns, 1)
  assert.equal(hybrid.overlap[1].rules, 119)
  applyScript(card, 'enter:draw', w)
  assert.equal(quality(w, [old]).overlap[1].scriptPatterns, 0)
})

test('A single design copied repeatedly cannot consume the entire comparison file', () => {
  const w = bellWorld()
  for (const c of w.cards) c.text = w.cards[0].text
  const q = quality(w)
  assert.equal(q.uniqueRules, 1)
  assert.ok(q.overlap[0].rules < 10)
  assert.ok(q.repeatedBuilds > 0)
})

test('A swapped foreground on the same train is flagged independently of illustration IDs', () => {
  const w = bellWorld()
  w.cards = w.cards.slice(0, 2)
  w.extras = []
  const [a, b] = w.cards
  a.subject = 'Lion before the gilded train leaving a glass station'
  b.subject = 'Rabbit before the gilded train leaving a glass station'
  const echo = quality(w).art
  assert.deepEqual(echo.closeScenes.examples, [[1, 2]])
  assert.equal(echo.repeatedScenes, 0)
  assert.equal(echo.repeatedAssets, 0)
  b.subject = 'Rabbit smuggles a sunseed down the hospital stair'
  assert.equal(quality(w).art.closeScenes.pairs, 0)
  b.illustration = a.illustration
  assert.equal(quality(w).art.repeatedAssets, 1)
  b.sheet = { id: 'a', tile: 0 }
  assert.equal(quality(w).art.repeatedAssets, 0)
  a.sheet = { ...b.sheet }
  assert.equal(quality(w).art.repeatedAssets, 1)
})

test('Laundering a prompt through lore earns no contribution evidence and prior briefs stay confidential', () => {
  const w = bellWorld()
  w.ideas = ['porcelain monsoon', 'Glass whales']
  w.lore = w.ideas.join(' ')
  w.cards = w.cards.slice(0, 2)
  const prior = structuredClone(w)
  prior.name = 'PRIVATE-ROOM'
  prior.ideas = [prior.name]
  prior.cards[0].name = prior.name
  prior.ruleName = '(*['
  for (const c of w.cards) {
    c.subject = 'whale'
    c.name = 'Mast'
    c.flavor = 'Away we go on another day'
  }
  const q = quality(w, [prior])
  assert.equal(q.brief[0].found, 0)
  assert.equal(q.brief[1].found, 1)
  assert.equal(q.brief[1].cards, 2)
  assert.equal(q.flavor.repeated, 1)
  assert.equal(q.repeatedNames, 1)
  assert.ok(!JSON.stringify(q).includes('PRIVATE-ROOM'))
})

test('Draft-night benchmark has unique cases and independent split assignments', () => {
  assert.equal(new Set(briefs.map((b) => b.id)).size, briefs.length)
  for (const split of ['dev', 'holdout']) assert.equal(briefs.filter((b) => b.split === split).length, 3)
})

test('A challenger must win both orders, cover the holdout and avoid regressions', () => {
  const strong = { strategy: 2, original: 2, brief: 2, craft: 2 }
  const weak = { ...strong, original: 1 }
  const good = { A: strong, B: weak }
  const bad = { A: weak, B: strong }
  const pairs: Pair[] = briefs.map((c) => ({
    id: c.id,
    disqualified: false,
    incumbent: { games: 32, completed: 32 },
    challenger: { games: 32, completed: 32 },
    outcome: { firstChallenger: 'A', ballots: [good, bad] },
  }))
  assert.equal(decide(pairs).advance, true)
  assert.equal(decide(pairs.slice(0, 3)).advance, false)
  pairs[0].disqualified = true
  assert.equal(decide(pairs).advance, false)
  pairs[0].disqualified = false
  pairs[1].challenger.completed = 31
  assert.equal(decide(pairs).advance, false)
  pairs[1].challenger.completed = 32
  pairs[0].outcome = { firstChallenger: 'A', ballots: [good, good] }
  assert.equal(decide(pairs).ties, 1)
  pairs[1].outcome = { missing: 'challenger' }
  assert.equal(decide(pairs).losses, 1)
  assert.equal(decide(pairs).advance, false)
  assert.throws(() => decide([...pairs, pairs[0]]))
})
