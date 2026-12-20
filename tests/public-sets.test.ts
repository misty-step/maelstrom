import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { listed, premieres, shelf } from '../src/catalog'
import { cardType, legendary } from '../src/edition'
import { readEdition, screenEdition } from '../src/originality'
import { curated, publishedArt } from '../src/publicEditions'
import { findEdition, printSheets, SetIndex } from '../src/PublicSets'
import { scoreFor } from '../src/score'

test('Permanent public URLs resolve exactly one listed edition and never arbitrary IDs', () => {
  assert.equal(new Set(shelf.map((entry) => entry.id)).size, shelf.length)
  for (const entry of shelf) {
    assert.equal(listed(entry.id), entry)
    const path = '/sets/' + entry.slug
    assert.equal(findEdition(path), entry)
    assert.equal(findEdition(path + '/'), entry)
    assert.equal(findEdition(path + '/preview'), undefined)
    // The build copies the original Bell paintings into dist/art/bell.
    const source = ('public' + entry.cover).replace('public/art/bell/', 'design/thirteenth-bell/art/')
    assert.ok(statSync(source).size > 0)
  }
  const privateId = crypto.randomUUID()
  assert.equal(listed(privateId), undefined)
  assert.equal(findEdition('/sets/' + privateId), undefined)
})

test('Curated releases round-trip without player inputs and include every scripted card and painting', () => {
  assert.ok(premieres.length > 0)
  assert.deepEqual(new Set(premieres.map((entry) => entry.id)), new Set(curated.keys()))
  const tiles = new Set<string>()
  for (const entry of premieres) {
    const world = curated.get(entry.id)!
    assert.equal(world.name, entry.title)
    assert.deepEqual(world.ideas, [])
    assert.deepEqual(world.parents, [])
    assert.deepEqual(screenEdition(readEdition(JSON.stringify(world))), world)
    assert.equal(world.cards.length, entry.size)
    assert.ok(world.cards.every((card) => card.script))
    const all = [...world.cards, ...(world.extras ?? [])]
    assert.ok(all.length >= 125 && all.length <= 128, world.name + ' total ' + all.length)
    assert.equal(new Set(all.map((card) => card.id)).size, all.length)
    for (const { sheet, name } of all) {
      assert.ok(sheet && publishedArt.has(sheet.id), name)
      assert.ok(Number.isInteger(sheet.tile) && sheet.tile >= 0 && sheet.tile < 24, name)
      const key = sheet.id + '/' + sheet.tile
      assert.ok(!tiles.has(key), name)
      tiles.add(key)
    }
  }
  for (const id of publishedArt) assert.ok(statSync('public/editions/' + id + '.webp').size > 0)
})

test('Print sheets include each card, land and token in order without a blank page', () => {
  for (const world of curated.values()) {
    const all = [...world.cards, ...world.extras!]
    const sheets = printSheets(world)
    assert.equal(sheets.length, Math.ceil(all.length / 9))
    assert.ok(sheets.slice(0, -1).every((page) => page.length === 9))
    assert.equal(sheets.at(-1)?.length, all.length % 9 || 9)
    assert.deepEqual(sheets.flat(), all)
    const exact = { ...world, cards: world.cards.slice(0, 18), extras: [] }
    assert.equal(printSheets(exact).length, 2)
  }
})

test('Living Free Sets catalog showcases Crossing the Rubicon, Under the Eternal Sky, and The Copper Canopy with complete Legendaries and non-woodblock art', () => {
  const promoted = [
    {
      slug: 'crossing-the-rubicon',
      title: 'Crossing the Rubicon',
      icons: [
        'Julius Caesar, Crossing the Rubicon',
        'Cleopatra, Queen of the Nile',
        'The Rubicon',
        'The Senate Floor',
        'Standard of the Thirteenth Legion',
        'Pax Romana',
      ],
    },
    {
      slug: 'under-the-eternal-sky',
      title: 'Under the Eternal Sky',
      icons: [
        'Genghis Khan, Unifier of the Steppe',
        'Subutai, Master of the Feigned Retreat',
        'The Silver Paiza',
        'Karakorum',
        'Oath of the Eternal Sky',
      ],
    },
    {
      slug: 'the-copper-canopy',
      title: 'The Copper Canopy',
      icons: [
        'Vespera, Kiln-Crown Sovereign',
        'Orenth, Captain of the Gale-Barge',
        'Crown-Kiln Spire',
        'Grand Keystone Loom',
        'Moth-Sanctuary Loom',
      ],
    },
  ]
  assert.deepEqual(
    premieres.slice(0, 3).map((e) => e.slug),
    promoted.map((p) => p.slug),
  )
  for (const spec of promoted) {
    const entry = findEdition('/sets/' + spec.slug)!
    assert.ok(entry, spec.slug)
    assert.equal(entry.title, spec.title)
    assert.ok(entry.released.length >= 8)
    const world = curated.get(entry.id)!
    assert.notEqual(world.design?.process, 'woodblock')
    assert.doesNotMatch(world.design?.style ?? '', /woodblock|linocut|vermilion spot/i)
    const legends = world.cards.filter((c) => legendary(c))
    const types = new Set(legends.map((c) => cardType(c)))
    for (const required of ['Creature', 'Artifact', 'Land', 'Enchantment'] as const) {
      assert.ok(types.has(required), `${spec.title} missing Legendary ${required}`)
    }
    const names = new Set(world.cards.map((c) => c.name))
    for (const icon of spec.icons) assert.ok(names.has(icon), `${spec.title} missing ${icon}`)
  }
  const catalogHtml = renderToStaticMarkup(h(SetIndex))
  for (const entry of shelf) {
    assert.ok(catalogHtml.includes(entry.title), entry.title)
    assert.ok(catalogHtml.includes(entry.hook), entry.hook)
    assert.ok(catalogHtml.includes(entry.released), entry.released)
    assert.ok(catalogHtml.includes(entry.size + ' cards'), entry.title)
  }
  assert.equal(catalogHtml.match(/class="free-badge">Free</g)?.length, shelf.length)
  assert.doesNotMatch(catalogHtml, /0 players|0 games|0 ratings/i)
})

test('A redraft keeps its score, while changing the world or rule changes the music', () => {
  const [a, b] = [...curated.values()]
  const score = scoreFor(a.name, a.ruleName)
  assert.deepEqual(scoreFor(a.name, a.ruleName), score)
  assert.notDeepEqual(scoreFor(a.name, b.ruleName).melody, score.melody)
  assert.notDeepEqual(scoreFor(b.name, a.ruleName).melody, score.melody)
  assert.ok(score.light >= 0 && score.light < 360)
})
