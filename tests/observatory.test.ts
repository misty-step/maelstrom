import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { renderCue, soundOn, toggleAudio, type Cue } from '../src/audio'
import { beginDuel, canBlock, fight } from '../src/duel'
import { cardType, landCard, legendary, showcase } from '../src/edition'
import { featuredWorld } from '../src/featured'
import { flavor } from '../src/flavor'
import { cardRules, Rule } from '../src/ui'
import { generateWorld, SCHOOLS } from '../src/world'

const world = featuredWorld()
const named = (name: string) => world.cards.find((c) => c.name === name)!

test('Silver Veil explains the Ranger and Dragoon surviving their first clash and dying on the second', () => {
  const [fern, dragoon, ranger] = ['Fern Swiftwing', 'Magma Dragoon', 'Opaline Ranger'].map(named)
  const a = {
    id: 'a',
    name: 'Vesper',
    deck: [fern, dragoon, ...Array(16).fill(landCard('Bloom', world.seed))],
  }
  const b = { id: 'b', name: 'Diver', deck: [ranger, ...Array(16).fill(landCard('Dusk', world.seed))] }
  const d = beginDuel(a, b, world.rule, 2)
  const [foe, you] = d.sides
  foe.lands = [
    landCard('Bloom', world.seed),
    landCard('Ember', world.seed),
    landCard('Ember', world.seed),
  ]
  foe.mana = foe.maxMana = 3
  you.lands = [landCard('Dusk', world.seed), landCard('Tide', world.seed)]
  you.mana = you.maxMana = 2
  fight(d, 'a', { type: 'cast', index: 0 })
  fight(d, 'a', { type: 'attack', attackers: [] })
  fight(d, 'b', { type: 'cast', index: 0 })
  fight(d, 'b', { type: 'attack', attackers: [] })
  fight(d, 'a', { type: 'cast', index: 0 })
  const [swift, rider] = foe.units
  const [guard] = you.units
  assert.ok(guard.ward && rider.ward && canBlock(guard, swift))
  const defend = () => fight(d, 'b', { type: 'block', blocks: { [rider.id]: guard.id } })
  fight(d, 'a', { type: 'attack', attackers: [swift.id, rider.id] })
  defend()
  assert.equal(you.life, 19)
  assert.ok(!guard.ward && !rider.ward)
  assert.deepEqual(
    d.events.filter((e) => e.type === 'shield').map((e) => e.amount),
    [4, 3],
  )
  assert.ok(!canBlock(rider, guard))
  assert.equal(foe.units.length, 2)
  assert.equal(you.units.length, 1)
  fight(d, 'b', { type: 'attack', attackers: [] })
  fight(d, 'a', { type: 'attack', attackers: [rider.id] })
  defend()
  assert.deepEqual(you.grave, [ranger])
  assert.deepEqual(foe.grave, [dragoon])
  assert.deepEqual(foe.units, [swift])
  assert.match(renderToStaticMarkup(createElement(Rule, { world })), /prevents the next hit/)
  assert.match(cardRules(ranger), /Reach/)
  assert.doesNotMatch(cardRules(fern), /Guard/)
})

test('A preview has distinct schools, a legend, a noncreature and contrasting abilities', () => {
  for (const w of [world, ...Array.from({ length: 90 }, (_, i) => generateWorld([], [], i))]) {
    const cards = showcase(w)
    assert.equal(new Set(cards.map((c) => c.school)).size, 3)
    assert.ok(cards.every((c) => w.cards.includes(c)))
    assert.ok(legendary(cards[1]))
    assert.notEqual(cardType(cards[0]), 'Creature')
    assert.notEqual(cards[1].keyword, cards[2].keyword)
    const lines = [...w.cards, ...SCHOOLS.map((s) => landCard(s, w.seed))].map((c) => flavor(c, w))
    assert.equal(new Set(lines).size, 120)
    assert.ok(lines.every((line) => line.length > 10))
  }
  assert.match(flavor(named('Starwhale Alchemist'), world), /level a pier/)
})

test('All tactile cues produce bounded, distinct PCM with quiet hover and clean fades', () => {
  const names: Cue[] = [
    'hover',
    'click',
    'soft',
    'pick',
    'turn',
    'reveal',
    'cast',
    'clash',
    'win',
    'loss',
    'deal',
    'land',
    'shield',
    'hurt',
    'fall',
    'draw',
    'open',
    'close',
    'error',
    'type',
  ]
  const peaks = names.map((key) => {
    const pcm = renderCue(key)
    assert.ok(pcm.every(Number.isFinite))
    assert.equal(Math.abs(pcm.at(-1)!), 0)
    const peak = pcm.reduce((p, v) => Math.max(p, Math.abs(v)), 0)
    assert.ok(peak > 0.01 && peak < 0.25)
    return peak
  })
  assert.ok(peaks[0] < peaks[1] / 2 && peaks[1] < peaks[7])
  assert.notDeepEqual(renderCue('hover', 24000, 1), renderCue('hover', 24000, 2))
  const enabled = soundOn()
  assert.equal(toggleAudio(), !enabled)
  assert.equal(toggleAudio(), enabled)
})
