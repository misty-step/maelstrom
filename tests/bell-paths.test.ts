import test from 'node:test'
import assert from 'node:assert/strict'
import { arrow } from '../src/bellPaths'

const card = { x: 220, y: 360, w: 80, h: 100 }
const foe = { x: 120, y: 180, w: 80, h: 100 }

test('Attack and block arrows face the corresponding player and stop before the crest', () => {
  const block = arrow(card, foe, 'block')
  assert.equal(block.path, 'M220 300 C220 270 120 270 120 240')
  assert.equal(block.tip, 'translate(120 240) rotate(-90)')
  const attack = arrow(foe, { x: 45, y: 485, w: 64, h: 28 }, 'attack')
  assert.equal(attack.tip, 'translate(45 467) rotate(90)')
})

test('A pending spell enters from the side on desktop and from below on a narrow table', () => {
  const stack = { x: 800, y: 190, w: 200, h: 60 }
  assert.equal(arrow(stack, foe, 'stack').tip, 'translate(164 180) rotate(180)')
  assert.equal(arrow({ ...stack, x: 190, y: 650 }, foe, 'stack').tip, 'translate(120 234) rotate(-90)')
  assert.equal(arrow(stack, { ...stack, y: 266 }, 'stack').tip, 'translate(700 266)')
})

test('Two adjacent cards link above their artwork even with a small gap', () => {
  const aim = arrow(card, { ...card, x: 305 }, 'aim')
  assert.equal(aim.path, 'M220 306 C220 271 305 271 305 306')
  assert.equal(aim.tip, 'translate(305 306) rotate(90)')
})
