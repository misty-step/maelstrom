import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import catalog from '../src/themeArt.json' with { type: 'json' }

import { planArt } from './plan-art.mjs'
import { generateWorld } from '../src/world.ts'

test('Every searchable painting has a named subject, a compatible slot and a distinct square original', async () => {
  const art = new URL('../public/art/', import.meta.url)
  const images = new Set()
  const ids = new Set()
  const subjects = new Set()
  const slots = Array(23).fill(0)
  const schools = new Set(['Ember', 'Tide', 'Bloom', 'Dusk', 'Dawn'])
  for (const { id, school, subject, tags, kind } of catalog) {
    assert.match(id, /^(?:[a-z0-9]+\/)*[a-z0-9]+-\d+$/)
    assert.ok(!ids.has(id), id)
    ids.add(id)
    assert.ok(schools.has(school), id)
    assert.match(subject, /^[A-Za-z][A-Za-z '-]{1,15}$/)
    assert.ok(!subjects.has(subject), subject)
    subjects.add(subject)
    assert.ok(tags.split(' ').length >= 3, id)
    const slot = Number(id.split('-').at(-1))
    assert.ok(Number.isInteger(slot) && slot >= 0 && slot < slots.length, id)
    slots[slot]++
    const role =
      slot === 13 || slot === 15 ? 'legend' : slot === 19 ? 'artifact' : slot < 16 ? 'creature' : 'spell'
    assert.equal(kind, role, id)
    const data = await readFile(new URL(id + '.webp', art))
    const { width, height } = await sharp(data).metadata()
    assert.equal(width, height, id)
    assert.ok(width >= 440, id)
    const digest = hash('sha256', data)
    assert.ok(!images.has(digest), id + ' duplicates another file')
    images.add(digest)
  }
  // Five schools per set and four preceding sets leave at least five
  // distinct candidates per slot for the incoming table.
  for (const count of slots) assert.ok(count >= 5 * 5)
})

test('The one-sheet brief reserves five legends, ranks mismatches, and excludes private lobby fields', () => {
  const world = generateWorld([], [], 42)
  world.name = 'Clockwork Knights'
  world.lore = 'A clockwork army of knights crosses the desert before sunrise.'
  world.ideas = ['PRIVATE LOBBY']
  for (const c of world.cards) {
    c.illustration = c.school.toLowerCase() + '0-' + c.art
    c.flavor = 'PRIVATE TEST'
  }
  const result = planArt({ view: { world, me: 'PRIVATE USER' } })
  assert.equal(result.cells.length, 24)
  assert.equal(new Set(result.cells.map((c) => c.slot)).size, 24)
  assert.equal(result.cells.slice(0, 5).filter((c) => c.type === 'legend').length, 5)
  assert.ok(result.cells.slice(5).every((c) => c.hits === 0))
  assert.ok(!JSON.stringify(result).includes('PRIVATE'))
  assert.ok(result.brief.includes(world.name))
  world.cards.reverse()
  assert.deepEqual(planArt({ world }), result)
  world.cards[0].illustration = '../../outside'
  assert.throws(() => planArt(world), /Invalid card/)
})

test('The art tool cannot create an image or read a world inside the working tree', async () => {
  const { privatePlan } = await import('./plan-art.mjs')
  await assert.rejects(
    privatePlan(new URL('../src/themeArt.json', import.meta.url)),
    /outside this checkout/,
  )
  const { spawnSync } = await import('node:child_process')
  const run = spawnSync(process.execPath, ['scripts/plan-art.mjs', 'world.json', '--approved'], {
    encoding: 'utf8',
  })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /Unknown option/)
})
