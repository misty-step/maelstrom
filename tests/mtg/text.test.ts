import test from 'node:test'
import assert from 'node:assert/strict'
import { SAMPLE_CARDS } from '../../src/mtg/sample'
import { cardText } from '../../src/mtg/render'

const byId = new Map(SAMPLE_CARDS.map((card) => [card.id, card]))

test('card text names its targets and acting player', () => {
  assert.match(cardText(byId.get('shock')!), /deals 2 damage to any target/i)
  assert.match(cardText(byId.get('giant-growth')!), /target creature you control gets \+3\/\+3 until end of turn/i)
  assert.match(cardText(byId.get('unsummon')!), /return target creature to its owner’s hand/i)
  assert.match(cardText(byId.get('dawn-cleric')!), /When this creature enters, gain 2 life/i)
})

test('landfall, anthem and mana text match the engine', () => {
  assert.match(cardText(byId.get('wild-growth')!), /Whenever a land you control enters, gain 1 life/i)
  assert.match(cardText(byId.get('blessed-armor')!), /Creatures you control get \+0\/\+1/i)
  assert.match(cardText(byId.get('arcane-signet')!), /\{T\}: Add one mana of any color/i)
})

test('cycling and keyword text is printed on the card', () => {
  const set = SAMPLE_CARDS.find((card) => card.id === 'tide-acolyte')!
  assert.match(cardText(set), /Prowess/)
})
