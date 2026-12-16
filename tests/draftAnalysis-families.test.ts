import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { applyScript } from '../src/bell/script'
import { bellWorld } from '../src/bellSet'
import { cardLinks } from '../src/draftAnalysis'
import { DraftLens } from '../src/DraftNight'
import { CardContext } from '../src/ui'

function edition() {
  const world = bellWorld()
  const families = [
    { name: 'Double Take', when: 'pair', condition: 'behind', story: 'Run it back.' },
    { name: 'Fanfare', when: 'muster', condition: 'crowd', story: 'The troupe grows.' },
    { name: 'Keepsake', when: 'hit', condition: 'veteran', story: 'Carry the prize.' },
  ]
  world.design!.families = families
  const source = world.cards[0]
  const listener = world.cards[2]
  return { world, families, source, listener }
}

test('The draft lens uses the current edition and the chosen mode can make a token', () => {
  const { world, families, source, listener } = edition()
  applyScript(source, 'enter:draw/beast', world)
  applyScript(listener, 'm2:heal', world)
  const [link] = cardLinks([source, source], true, listener, families)
  assert.equal(link.first, source)
  assert.equal(link.second, listener)
  assert.match(link.reason, /when a creature token enters under your control/)
  assert.match(link.reason, /if you control at least three creatures, Fanfare can trigger/)
  assert.deepEqual(cardLinks([listener, source, listener], true, undefined, families), [link])
  assert.deepEqual(cardLinks([source], true, listener), [])
  const lens = h(DraftLens, { cards: [source], candidate: listener, modern: true, draft: true })
  assert.match(render(h(CardContext.Provider, { value: { modern: true, world } }, lens)), /1 synergy/)
  assert.doesNotMatch(render(lens), /1 synergy/)
})

test('Cheap spells help with the second cast and the life condition still matters', () => {
  const { world, families, source, listener } = edition()
  applyScript(source, 'enter:draw', world)
  applyScript(listener, 'm1:drain', world)
  source.cost = 2
  const [link] = cardLinks([listener], true, source, families)
  assert.match(link.reason, /cheap spell/)
  assert.match(
    link.reason,
    /you cast your second spell of the turn, if you have less life than your opponent/,
  )
  source.cost = 3
  assert.deepEqual(cardLinks([listener], true, source, families), [])
})

test('The first card can enable a condition without supplying the event', () => {
  const { world, families, source, listener } = edition()
  applyScript(source, 'enter:grow', world)
  applyScript(listener, 'm3:draw', world)
  const [link] = cardLinks([listener], true, source, families)
  assert.match(link.reason, /when the second card deals combat damage to a player/)
  assert.match(link.reason, /if you control a creature with a \+1\/\+1 counter, Keepsake can trigger/)
  applyScript(source, 'enter:boost', world)
  assert.deepEqual(cardLinks([listener], true, source, families), [])
})

test('Family names, card prose and printed slot numbers cannot manufacture a link', () => {
  const { world, families, source, listener } = edition()
  applyScript(source, 'enter:draw', world)
  applyScript(listener, 'm2:heal', world)
  source.text = 'Create three creature tokens. Fanfare.'
  source.lanes = listener.lanes = ['ET']
  assert.deepEqual(cardLinks([source], true, listener, families), [])
  applyScript(source, 'enter:summon', world)
  assert.deepEqual(cardLinks([source], true, listener, families.slice(0, 1)), [])
  delete listener.script!.rules[0].family
  assert.deepEqual(cardLinks([source], true, listener, families), [])
})
