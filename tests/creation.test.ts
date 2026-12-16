import test from 'node:test'
import assert from 'node:assert/strict'
import { briefKey, checkoutKey, checkoutContext, saved, remember } from '../src/briefStore'
import { validateIdea } from '../src/ideas'
import { inspirations, suggestionDeck } from '../src/inspiration'

test('Every suggestion is an eligible brief and the whole deck is dealt before repeats', () => {
  assert.ok(inspirations.length >= 64)
  const next = suggestionDeck()
  let current = ''
  for (let round = 0; round < 4; round++) {
    const seen = new Set<string>()
    for (let i = 0; i < inspirations.length; i++) {
      const text = next(current)
      assert.notEqual(text, current)
      assert.equal(validateIdea(text), null, text)
      assert.ok(!seen.has(text))
      current = text
      seen.add(text)
    }
    assert.deepEqual(seen, new Set(inspirations))
  }
})
test('A set needs a visible original idea within the limit', () => {
  for (const bad of [null, [], 12, '', '  \t\n', '\u200b\u2060', 'x'.repeat(161), 'Dominaria'])
    assert.ok(validateIdea(bad))
  for (const idea of ['風', '🐋', 'x'.repeat(160)]) assert.equal(validateIdea(idea), null)
})
test('A returning player recovers the latest purpose of checkout even if resuming a previously opened order', () => {
  const solo = briefKey('player', true)
  remember(solo, 'Wells and raiders')
  assert.equal(saved(briefKey('player', false)), '')
  assert.equal(saved(briefKey('other', true)), '')
  const key = checkoutKey('player')
  remember(key, 'solo:' + saved(solo))
  assert.deepEqual(checkoutContext('player', 'OLD234'), { table: '', idea: 'Wells and raiders' })
  assert.deepEqual(checkoutContext('other', ''), { table: '' })
  remember(key, 'table:WAVE23')
  assert.deepEqual(checkoutContext('player', 'OLD234'), { table: 'WAVE23' })
  remember(key, '')
  remember(solo, '')
  assert.equal(saved(solo), '')
  assert.deepEqual(checkoutContext('player', 'OLD234'), { table: 'OLD234' })
})
