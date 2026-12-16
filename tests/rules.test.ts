import { color } from '../src/colors'
import test from 'node:test'
import assert from 'node:assert/strict'
import { beginDuel, fight } from '../src/duel'
import { cardType, landCard } from '../src/edition'
import { cardRules, keywordName, keywordText, printed } from '../src/rules'
import { generateWorld } from '../src/world'

const world = generateWorld(['Cities beyond giants'], [], 821)
const relic = { ...world.cards.find((c) => c.school === 'Ember' && c.art === 19)!, name: 'Cities Relic' }

test('Cities Relic identifies the caster, the triggering cast and the lasting bonus on both surfaces', () => {
  assert.match(printed(relic), /On entry, draw a card/)
  assert.match(printed(relic), /first creature you cast each turn gets \+1\/\+1 permanently/)
  assert.match(cardRules(relic), /When this artifact enters, draw a card/)
  assert.match(cardRules(relic), /in play when you cast your first creature each turn/)
  assert.match(cardRules(relic), /that creature gets \+1\/\+1 permanently/)
  assert.equal(printed(relic, false), relic.text)
  assert.equal(cardRules(relic, false), relic.text)
})

test('Each copy draws on entry and stacks only on the first creature cast, even across turn cleanup', () => {
  const creature = world.cards.find((c) => c.school === 'Ember' && c.art === 0)!
  const land = landCard('Ember', world.seed)
  const deck = [relic, relic, creature, creature, ...Array(17).fill(land)]
  const duel = beginDuel({ id: 'a', name: 'A', deck }, { id: 'b', name: 'B', deck }, 'mist', 2)
  const [side] = duel.sides
  side.lands = Array(10).fill(land)
  side.mana = side.maxMana = side.lands.length
  const before = side.deck.length
  for (let i = 0; i < 4; i++) fight(duel, 'a', { type: 'cast', index: 0 })
  assert.equal(side.deck.length, before - 2)
  fight(duel, 'a', { type: 'attack', attackers: [] })
  assert.deepEqual(
    side.units.map((u) => [u.attack, u.health]),
    [
      [creature.power + 2, creature.health + 2],
      [creature.power, creature.health],
    ],
  )
})

test('Inspection explains targeting, timing and familiar ability names without leaking old spell effects', () => {
  assert.equal(keywordName('Guard'), 'Reach')
  assert.equal(keywordName('Venom'), 'Deathtouch')
  assert.equal(keywordName('Lifesteal'), 'Lifelink')
  assert.match(keywordText('Flying'), /Flying or Reach/)
  assert.match(keywordText('Vigilance'), /exhaust this creature/)
  for (const c of world.cards) {
    const text = cardRules(c)
    assert.doesNotMatch(text, /undefined|Guard|Venom|Lifesteal/)
    if (cardType(c) === 'Enchantment') {
      assert.match(text, /another noncreature spell on your turn/)
      assert.doesNotMatch(text, /Freeze|Draw|restore/)
    } else if (cardType(c) === 'Artifact') {
      assert.equal(text, cardRules(relic))
    } else if (c.art === 22) {
      assert.ok(text.includes(color(c.school) + ' card you played earlier this turn, including lands'))
    } else if (c.effect === 'grow') {
      assert.match(text, /Target creature you control/)
      assert.match(text, /permanently/)
    } else if (c.effect === 'frost') {
      assert.match(text, /target opposing creature/)
    }
  }
})
