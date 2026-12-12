import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beginDuel, duelView } from '../src/duel'
import { landCard } from '../src/edition'
import type { Card, School } from '../src/world'

const hook = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { ManaChoice } = await import('../src/ManaChoice')
hook.deregister()

const wave: Card = {
  id: 'wave',
  name: 'Boiling Wave',
  kind: 'spell',
  effect: 'burn',
  cost: 2,
  school: 'Tide',
  rarity: 'common',
  art: 17,
  power: 0,
  health: 0,
  text: '',
}

function render(schools: School[], card = wave, spent: number[] = [], responses = true, edition = 2) {
  const a = { id: 'a', name: 'Ash', deck: [card] }
  const b = { id: 'b', name: 'Reed', deck: [card] }
  const duel = beginDuel(a, b, 'echo', edition, true, responses)
  const you = duel.sides[0]
  you.lands = schools.map((school) => landCard(school, 9))
  you.spent = spent
  you.mana = you.lands.length - spent.length
  const battle = duelView(duel, 'a')
  return renderToStaticMarkup(
    createElement(ManaChoice, { battle, index: 0, disabled: false, onCast() {} }),
  )
}

test('Quick payment previews colored sources and offers a choice when a different school can be held back', () => {
  const html = render(['Tide', 'Dusk', 'Bloom'])
  assert.match(html, /Choose lands/)
  assert.match(html, /Choose target · 2 mana/)
  assert.match(html, /Uses Tide, Dusk/)
  assert.match(html, /aria-expanded="false"/)
  assert.match(render(['Tide', 'Tide', 'Dawn']), /Choose lands/)
  assert.match(
    render(['Tide', 'Tide', 'Dawn', 'Dusk'], { ...wave, cost: 3, rarity: 'rare' }),
    /Choose lands/,
  )
})

test('Identical, compulsory, fully committed and spent lands do not add a spurious choice', () => {
  assert.doesNotMatch(render(['Tide', 'Dusk', 'Dusk']), /Choose lands/)
  assert.doesNotMatch(render(['Tide', 'Tide', 'Dawn'], { ...wave, rarity: 'rare' }), /Choose lands/)
  assert.doesNotMatch(render(['Tide', 'Dusk', 'Dawn'], { ...wave, cost: 3 }), /Choose lands/)
  const paid = render(['Tide', 'Dusk', 'Dawn'], wave, [1])
  assert.doesNotMatch(paid, /Choose lands/)
  assert.match(paid, /Uses Tide, Dawn/)
})

test('Land plays and games with the previous rules keep their original single action', () => {
  const land = render(['Tide', 'Dusk', 'Dawn'], landCard('Dawn', 9))
  assert.match(land, /Play land · Dawn/)
  assert.doesNotMatch(land, /Choose lands|Uses /)
  const old = render(['Tide', 'Dusk', 'Dawn'], wave, [], false)
  assert.doesNotMatch(old, /Choose lands/)
  assert.match(old, /Uses Tide, Dusk/)
  const first = render(['Tide', 'Dusk', 'Dawn'], wave, [], false, 1)
  assert.doesNotMatch(first, /Choose lands|Uses /)
  assert.match(first, /Choose target · 2 mana/)
})
