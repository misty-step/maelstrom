import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { featuredWorld } from '../src/featured'
import { CardContext, artPath } from '../src/ui'
import { generateWorld, SCHOOLS } from '../src/world'
import { cardType } from '../src/edition'

const hook = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { SetLibrary, SchoolGuide, indexSet, browse } = await import('../src/SetLibrary')
hook.deregister()

const world = featuredWorld()
const all = { school: '', kind: '', rarity: '' } as const
const index = indexSet(world.cards, true)

test('The full set opens with an illustrated twelve-card page and keeps the rest out of the DOM', () => {
  const html = render(h(SetLibrary, { world, inspect() {} }))
  assert.match(html, /Card gallery/)
  assert.match(html, /1–12 of 115/)
  assert.equal(html.match(/class="set-painting"/g)?.length, 12)
  assert.equal(html.match(/<img /g)?.length, 12)
  for (const { card } of index.slice(0, 12)) assert.ok(html.includes(artPath(card)))
  assert.ok(!html.includes(artPath(index[12].card)))
  assert.doesNotMatch(html, /card-row/)
  assert.match(html, /Filter by rarity/)
  assert.match(html, /Filter by card type/)
  assert.match(html, /Filter by school/)
  assert.match(html, /Search this set/)
  assert.match(html, /[0-9] power, [0-9] health/)
  assert.match(html, /Previous page" disabled/)
  assert.match(html, /Next page"/)
})

test('Pagination covers every card exactly once without moving the original set', () => {
  for (const w of [world, generateWorld(['Cities on giants'], [], 9)]) {
    const order = w.cards.slice()
    const items = indexSet(w.cards, true)
    const pages = Array.from({ length: 10 }, (_, n) => browse(items, '', all, n))
    assert.deepEqual(
      pages.map((p) => p.cards.length),
      [12, 12, 12, 12, 12, 12, 12, 12, 12, 7],
    )
    assert.deepEqual(new Set(pages.flatMap((p) => p.cards.map((item) => item.card))), new Set(order))
    assert.deepEqual(w.cards, order)
    for (const school of SCHOOLS) {
      const p = browse(items, '', { ...all, school }, 42)
      assert.deepEqual([p.count, p.current, p.start, p.cards.length], [23, 1, 12, 11])
      assert.ok(p.cards.every((e) => e.card.school === school))
    }
  }
})

test('Names, keyword aliases, colors, types and rarity can be combined when searching the set', () => {
  const find = (q: string) => browse(index, q, all, 0)
  assert.equal(find(' OPALINE    Ranger ').cards[0].card.name, 'Opaline Ranger')
  assert.ok(find('Reach').cards.some((e) => e.card.name === 'Opaline Ranger'))
  assert.ok(find('guard').cards.some((e) => e.card.name === 'Opaline Ranger'))
  assert.equal(find('white').count, 23)
  assert.equal(find('legendary sorcery').count, 5)
  assert.equal(find('common').count, world.cards.filter((c) => c.rarity === 'common').length)
  assert.equal(find('nonexistent').count, 0)
  const q = browse(index, '', { school: 'Dusk', kind: 'Creature', rarity: 'rare' }, 0)
  assert.ok(q.cards.length)
  assert.ok(
    q.cards.every(
      (e) => e.card.school === 'Dusk' && cardType(e.card) === 'Creature' && e.card.rarity === 'rare',
    ),
  )
  const legacy = render(
    h(CardContext.Provider, { value: { modern: false, world } }, h(SetLibrary, { world, inspect() {} })),
  )
  assert.doesNotMatch(legacy, /Artifact|Enchantment|Legendary |Instant|Sorcery/)
  assert.match(legacy, /Spell/)
})

test('All five schools are explained visually and basic lands are introduced before play', () => {
  const html = render(h(SchoolGuide))
  assert.equal(html.match(/<svg /g)?.length, 5)
  for (const school of SCHOOLS) assert.ok(html.includes(school))
  for (const color of ['red', 'blue', 'green', 'black', 'white'])
    assert.ok(html.includes('<small>' + color + '</small>'))
  assert.match(html, /mana color/)
  assert.match(html, /17 basic lands/)
  assert.match(html, /23 picks/)
  assert.match(html, /one land per turn/)
})

test('Undertow is discoverable in the gallery and is never promised at an older table', () => {
  const results = browse(index, 'undertow', all, 0)
  assert.equal(results.count, 1)
  const card = results.cards[0].card
  assert.equal(card.name, 'Starglass Lance')
  assert.match(results.cards[0].label, /counter the opposing spell/)
  assert.match(results.cards[0].label, /number of Tide lands you control/)
  const old = indexSet(world.cards, true, false)
  assert.equal(browse(old, 'undertow', all, 0).count, 0)
  assert.match(old.find((entry) => entry.card === card)!.label, /Freeze target opposing creature/)
})

test('A fresh set shows all of its signature creatures together and supports filtering them by school', async () => {
  const { authorSet } = await import('../src/generation')
  const w = authorSet(generateWorld(['Spider librarians trading in forgotten maps'], [], 17))
  const cards = indexSet(w.cards, true)
  const screen = render(h(SetLibrary, { world: w, inspect() {} }))
  assert.match(screen, /value="signature"/)
  assert.ok(screen.includes(w.ruleName + ' creatures'))
  const filter = { ...all, kind: 'signature' }
  const subset = browse(cards, '', filter, 0)
  assert.equal(subset.count, 25)
  for (const school of SCHOOLS) {
    const found = browse(cards, '', { ...filter, school }, 0)
    assert.equal(found.count, 5)
    assert.ok(found.cards.every((c) => c.card.signature && c.label.includes(w.ruleName)))
  }
  assert.equal(browse(cards, '', all, 0).count, 115)
})
