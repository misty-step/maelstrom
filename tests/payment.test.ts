import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beginDuel, duelView, fight } from '../src/duel'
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

test('Quick payment previews colored sources and offers a choice when a different color can be held back', () => {
  const html = render(['Tide', 'Dusk', 'Bloom'])
  assert.match(html, /Choose lands/)
  assert.match(html, /Choose target · <span class="mana-cost-inline compact"[^>]*aria-label="\{1\}\{U\}"/)
  assert.match(html, /Uses blue, black/)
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
  assert.match(paid, /Uses blue, white/)
})

test('Land plays and games with the previous rules keep their original single action', () => {
  const land = render(['Tide', 'Dusk', 'Dawn'], landCard('Dawn', 9))
  assert.match(land, /Play land · White/)
  assert.doesNotMatch(land, /Choose lands|Uses /)
  const old = render(['Tide', 'Dusk', 'Dawn'], wave, [], false)
  assert.doesNotMatch(old, /Choose lands/)
  assert.match(old, /Uses blue, black/)
  const first = render(['Tide', 'Dusk', 'Dawn'], wave, [], false, 1)
  assert.doesNotMatch(first, /Choose lands|Uses /)
  assert.match(first, /Choose target · <span class="mana-cost-inline compact"[^>]*aria-label="\{2\}"/)
})

function frostReply(withCreature: boolean, cost = 2) {
  const glow: Card = {
    ...wave,
    id: 'glow',
    name: 'Glowfish',
    kind: 'creature',
    effect: undefined,
    power: 1,
    health: 1,
    cost: 1,
  }
  const frost: Card = { ...wave, id: 'ice', name: 'Frozen Cove', effect: 'frost', amount: 1 }
  const spell = { ...wave, amount: 1, cost }
  const owner = { id: 'a', name: 'Ash', deck: withCreature ? [glow, spell] : [spell] }
  const guest = { id: 'b', name: 'Reed', deck: [frost] }
  const duel = beginDuel(owner, guest, 'tide', 2, true, true)
  const [a, b] = duel.sides
  a.lands = Array.from({ length: 4 }, () => landCard('Tide', 9))
  a.mana = a.maxMana = a.lands.length
  if (withCreature) fight(duel, 'a', { type: 'cast', index: 0 })
  b.lands = [landCard('Tide', 9), landCard('Tide', 9), landCard('Dawn', 9)]
  b.mana = b.maxMana = b.lands.length
  fight(duel, 'a', { type: 'cast', index: 0, target: 'b' })
  assert.equal(duel.priority, 'b')
  return renderToStaticMarkup(
    createElement(ManaChoice, {
      battle: duelView(duel, 'b'),
      index: 0,
      disabled: false,
      onCast() {},
    }),
  )
}

test('Undertow names the pending spell and only offers creature selection when a second target exists', () => {
  const only = frostReply(false)
  assert.match(
    only,
    /Counter Boiling Wave · <span class="mana-cost-inline compact"[^>]*aria-label="\{1\}\{U\}"/,
  )
  assert.match(only, /Choose lands/)
  assert.doesNotMatch(only, /Freeze creature|Choose target/)
  const both = frostReply(true)
  assert.match(
    both,
    /Counter Boiling Wave · <span class="mana-cost-inline compact"[^>]*aria-label="\{1\}\{U\}"/,
  )
  assert.match(
    both,
    /Freeze creature · <span class="mana-cost-inline compact"[^>]*aria-label="\{1\}\{U\}"/,
  )
  const creatureOnly = frostReply(true, 3)
  assert.doesNotMatch(creatureOnly, /Counter/)
  assert.match(
    creatureOnly,
    /Choose target · <span class="mana-cost-inline compact"[^>]*aria-label="\{1\}\{U\}"/,
  )
})
