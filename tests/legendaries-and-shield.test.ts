import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFile } from '../src/designFile'
import { cardType, legendary } from '../src/edition'
import { reminders } from '../src/reminders'
import { beginBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { decision, settle } from '../src/bell/turn'
import { SCHOOLS } from '../src/world'
import { rows, plan } from './designer-fixture'

function editionWithAllLegendaries() {
  const allRows = SCHOOLS.flatMap((_, i) => rows(i))
  // Replace slot 19 (Ember rare, index 18) with Legendary Artifact
  allRows[18] =
    'Standard of the Thirteenth|3|Legendary Artifact|-|enter:summon;exhaust2:burn2|Gilded eagle banner hoisted over marching cohorts|Follow the bronze wing across the river.|EA'
  // Replace slot 20 (Ember rare, index 19) with Legendary Land
  allRows[19] =
    'The Rubicon|0|Legendary Land|-|exhaust2:summon|Icy river ford lit by red legion torches|Once crossed, there is no road back.|EA'
  // Replace slot 119 (Dawn rare, index 4*24+18 = 114) with Legendary Enchantment
  allRows[114] =
    'Pax Romana|5|Legendary Enchantment|-|enter:beast;upkeep:heal2|Sunlit travertine colonnade framing peaceful market stalls|Peace bought in bronze endures in marble.|DA'
  const res = compileFile({
    id: 'legend-test',
    seed: 77,
    ideas: ['Roman civil war'],
    plan,
    rows: allRows,
  })
  assert.deepEqual(res.issues ?? [], [])
  return res.world!
}

test('Compiler and classifier support Legendary Artifacts, Legendary Lands, and Legendary Enchantments', () => {
  const world = editionWithAllLegendaries()
  const artifact = world.cards.find((c) => c.name === 'Standard of the Thirteenth')!
  const land = world.cards.find((c) => c.name === 'The Rubicon')!
  const enchantment = world.cards.find((c) => c.name === 'Pax Romana')!

  assert.equal(cardType(artifact), 'Artifact')
  assert.equal(legendary(artifact), true)
  assert.equal(artifact.art, 19)

  assert.equal(cardType(land), 'Land')
  assert.equal(legendary(land), true)
  assert.equal(land.cost, 0)
  assert.deepEqual(land.symbols, [])
  assert.equal(land.art, 23)
  assert.match(land.text, /^Exhaust → Add one red mana\./)
  assert.match(land.text, /Pay 2 mana and exhaust this → Create/)

  assert.equal(cardType(enchantment), 'Enchantment')
  assert.equal(legendary(enchantment), true)
  assert.equal(enchantment.art, 20)

  for (const card of [artifact, land, enchantment]) {
    assert.ok(
      reminders(card, world).some((r) => r.name === 'Legendary'),
      'Expected Legendary reminder for ' + card.name,
    )
  }
})

test('Legendary Land can be played as a land, taps for mana, cannot pay its own exhaust cost, and obeys the Legend Rule', () => {
  const world = editionWithAllLegendaries()
  const rubicon = world.cards.find((c) => c.name === 'The Rubicon')!
  const basicEmber = world.extras!.find((c) => c.bell === 25)!
  const deckA = [rubicon, rubicon, ...Array(38).fill(basicEmber)]
  const deckB = Array(40).fill(basicEmber)
  const d = beginBell({ id: 'a', name: 'A', deck: deckA }, { id: 'b', name: 'B', deck: deckB }, world, () => 0.5)
  const g = new Game(d, world)
  // Put player A directly into First main with 2 Rubicons and a 1-cost card so Turn 3 holds priority
  const cheapCard = world.cards.find((c) => c.school === 'Ember' && c.kind === 'creature' && c.cost > 0 && c.cost <= 2)!
  d.phase = 'First main'
  d.turn = 3
  d.active = d.priority = 'a'
  const sideA = g.side('a')
  sideA.kept = true
  g.side('b').kept = true
  sideA.hand = [
    { id: 'r1', n: rubicon.bell!, owner: 'a' },
    { id: 'r2', n: rubicon.bell!, owner: 'a' },
    { id: 'c1', n: cheapCard.bell!, owner: 'a' },
  ]
  sideA.field = [{ ...g.object({ id: 'l1', n: basicEmber.bell!, owner: 'a' }), sick: false }]

  // Play first Legendary Land
  const playMove = decision(g).find((m) => m.kind === 'play' && m.source === 'r1')
  assert.ok(playMove, 'Should allow playing Legendary Land as land drop')
  playMove.go()
  settle(g)
  assert.equal(d.active, 'a')
  assert.equal(sideA.land, true)

  // Verify The Rubicon can tap for red mana to pay for cheapCard (2 red sources now available)
  assert.equal(g.plans(sideA, 2, ['Ember']).length > 0, true, 'Legendary Land should produce red mana')

  // With only 1 other basic land + The Rubicon on field, The Rubicon CANNOT pay its own exhaust2 cost!
  const selfActivate = decision(g).find((m) => m.kind === 'activate' && m.label.includes('The Rubicon'))
  assert.equal(selfActivate, undefined, 'Legendary Land must not tap itself to pay its own exhaust2 cost')

  // Add a second basic land -> now 2 other sources can pay exhaust2 while exhausting The Rubicon!
  sideA.field.push({ ...g.object({ id: 'l2', n: basicEmber.bell!, owner: 'a' }), sick: false })
  const activateMove = decision(g).find((m) => m.kind === 'activate' && m.label.includes('The Rubicon'))
  assert.ok(activateMove, 'Should activate Legendary Land exhaust2 using 2 other mana sources')
  activateMove.go()
  settle(g)
  // Resolve the token creation trigger on the stack
  while (d.stack.length) {
    decision(g).find((m) => m.kind === 'pass')!.go()
    settle(g)
  }
  const rubiconUnit = sideA.field.find((u) => u.n === rubicon.bell)!
  assert.equal(rubiconUnit.tapped, true)
  assert.ok(sideA.field.some((u) => u.n === 127), 'Should have created token from Legendary Land ability')

  // Test Legend Rule on Legendary Land: enter second copy -> must prompt Keep choice without 0/0 stats
  sideA.land = false
  d.phase = 'First main'
  d.active = d.priority = 'a'
  const playSecond = decision(g).find((m) => m.kind === 'play' && m.source === 'r2')
  assert.ok(playSecond)
  playSecond.go()
  settle(g)
  assert.ok(d.legend, 'Legend rule should trigger for duplicate Legendary Land')
  const legendChoices = decision(g)
  assert.equal(legendChoices.length, 2)
  assert.doesNotMatch(legendChoices[0].label, /0\/0/, 'Non-creature legend label must not print 0/0')
  legendChoices[0].go()
  settle(g)
  assert.equal(sideA.field.filter((u) => u.n === rubicon.bell).length, 1)
})
