import assert from 'node:assert/strict'
import test from 'node:test'
import { applyScript } from '../src/bell/script'
import { bellWorld } from '../src/bellSet'
import { DraftEvidence } from '../src/draftEvidence'
import { simulate } from '../src/simulation'

function edition() {
  const world = bellWorld()
  delete world.bellLaw
  world.design!.families = [
    { name: 'Chorus', when: 'enter', condition: 'always', story: 'The choir welcomes every arrival.' },
    { name: 'Salvage', when: 'attack', condition: 'relic', story: 'The miners need tools to dig.' },
  ]
  world.extras = world.extras!.filter((c) => c.bell! <= 125)
  for (const c of world.cards) {
    c.kind = 'creature'
    c.cost = 1
    c.power = 4
    c.health = 2
    c.symbols = [c.school]
    c.subtype = 'Giant'
    delete c.invocation
    applyScript(c, 'Haste;m1:drain2/heal;m2:drain', world)
  }
  return world
}

test('Family evidence separates printed coverage from real triggers and matched replays', () => {
  const world = edition()
  const before = JSON.stringify(world)
  const s = simulate(world, 2, 73)
  assert.equal(s.completed, 2, JSON.stringify(s.failures))
  assert.equal(s.packs, 24)
  assert.equal(s.openingPack?.length, 15)
  const opened = s.openingPack!.map(({ slot, name }) => {
    const card = world.cards.find((c) => c.bell === slot)!
    assert.deepEqual({ slot, name }, { slot: card.bell, name: card.name })
    return card
  })
  assert.equal(new Set(opened).size, 15)
  assert.equal(opened.filter((c) => c.rarity === 'common').length, 11)
  assert.equal(s.pickTension.tested, 16)
  assert.ok(s.pickTension.changed > 0 && s.pickTension.example)
  const [first, other] = s.pickTension.example.picks
  assert.notEqual(first.slot, other.slot)
  const [live, dormant] = s.families
  for (const f of s.families) {
    assert.equal(f.printed, 120)
    assert.equal(f.commons, 60)
    assert.equal(f.packs, 24)
  }
  assert.equal(dormant.games, 0)
  assert.equal(dormant.busiestShare, null)
  assert.equal(dormant.busiestSlot, null)
  assert.ok(s.warnings.some((w) => w.includes('Salvage never triggered')))
  assert.equal(live.games, 2)
  assert.equal(live.triggers, s.abilities.triggersQueued)
  assert.equal(
    live.triggers,
    live.bySlot.reduce((n, row) => n + row.triggers, 0),
  )
  assert.ok(live.slots > 1 && live.commonSlots > 0)
  assert.equal(live.busiestSlot, live.bySlot[0].slot)
  const paired = live.withoutBusiest
  assert.equal(paired.baselineGames, 2)
  assert.equal(paired.baselineSlots, live.slots)
  assert.ok(paired.baselineLeaderGames > 0)
  assert.equal(paired.games, 2)
  assert.equal(paired.completed, 2)
  assert.ok(paired.slots > 0)
  assert.equal(JSON.stringify(world), before)
  assert.deepEqual(simulate(world, 2, 73), s)
})

test('A single-card family fails its replay despite normal triggers throughout the other decks', () => {
  const world = edition()
  const leader = simulate(world, 2, 73).families[0].busiestSlot
  for (const c of world.cards) {
    if (c.bell !== leader) applyScript(c, 'Haste;enter:drain2/heal;m2:drain', world)
  }
  const report = simulate(world, 2, 73)
  const [family] = report.families
  assert.equal(family.printed, 1)
  assert.equal(family.busiestSlot, leader)
  assert.equal(family.busiestShare, 1)
  assert.ok(family.triggers < report.abilities.triggersQueued)
  assert.equal(family.withoutBusiest.completed, 2)
  assert.ok(family.withoutBusiest.baselineLeaderGames > 0)
  assert.equal(family.withoutBusiest.games, 0)
  assert.equal(family.withoutBusiest.slots, 0)
  assert.ok(report.warnings.some((w) => w.includes('Chorus disappeared')))
})

test('A lone trigger source disappears under replay without removing the creature or its other abilities', () => {
  const world = edition()
  const evidence = new DraftEvidence(world)
  const a = { id: 'a', lane: 'BD' }
  const b = { id: 'b', lane: 'A' }
  const slot = world.cards[0].bell!
  for (let i = 0; i < 35; i++) {
    const hit = { family: 0, slot, controller: i % 2 ? a.id : b.id }
    evidence.played([hit, hit], a, b, (variant) => {
      if (i === 0) throw Error('Failed trial')
      const lead = variant.cards[0]
      assert.deepEqual(lead.script!.keywords, ['Haste'])
      assert.deepEqual(lead.script!.rules, [world.cards[0].script!.rules[1]])
      assert.deepEqual(variant.cards[1], world.cards[1])
      return []
    })
  }
  const report = evidence.report()
  const [live] = report.families
  assert.equal(live.games, 35)
  assert.equal(live.bySlot[0].games, 35)
  assert.equal(live.bySlot[0].triggers, 70)
  assert.equal(live.slots, 1)
  assert.equal(live.busiestShare, 1)
  assert.deepEqual(live.pairs, ['BD'])
  assert.equal(report.replayError, 'Failed trial')
  assert.deepEqual(live.withoutBusiest, {
    attempted: 32,
    completed: 31,
    failed: 1,
    baselineGames: 31,
    baselineLeaderGames: 31,
    baselineSlots: 1,
    games: 0,
    slots: 0,
  })
})

test('Optional tokens cannot substitute for a missing land', () => {
  const world = edition()
  world.extras![0].bell = 127
  assert.throws(() => simulate(world, 1, 1), /distinct slots/)
})
