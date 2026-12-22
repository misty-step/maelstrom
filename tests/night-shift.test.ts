import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asYou } from '../src/asYou'
import { readFilters, writeFilters } from '../src/SetLibrary'
import type { View } from '../src/engine'

const table = (name: string) =>
  ({
    me: 'a',
    world: { name: 'Set' },
    players: [{ id: 'a', name }],
    log: [`Turn 2 · ${name}`, `${name} casts Moth.`, `${name}’s turn`, `Moth enters for ${name}.`],
  }) as unknown as View

test('a generated guest name reads as You to its owner and chosen names stay', () => {
  const read = asYou(table('Mage #CFD02EB4')) as View & { log: string[] }
  assert.equal(read.players[0].name, 'You')
  assert.deepEqual(read.log, ['Turn 2 · You', 'You cast Moth.', 'Your turn', 'Moth enters for you.'])
  const named = table('Ada')
  assert.equal(asYou(named), named)
})

test('gallery filters round-trip through the address and keep other parameters', () => {
  const filters = { legends: true, school: '' as const, kind: 'Land', rarity: 'rare' }
  const search = writeFilters('?table=ABC234', 'moth', filters)
  assert.equal(new URLSearchParams(search).get('table'), 'ABC234')
  assert.deepEqual(readFilters(search), { query: 'moth', filters })
  assert.equal(writeFilters(search, '', readFilters('').filters), '?table=ABC234')
  assert.equal(readFilters('?color=Nope').filters.school, '')
})
