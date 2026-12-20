import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { featuredWorld } from '../src/featured'
import { CardContext, PrintMark, artPath } from '../src/ui'
import { act, createRoom, joinRoom, view } from '../src/engine'
import { Builder, Draft } from '../src/Table'
import { generateWorld, SCHOOLS } from '../src/world'
import { cardType, landCard } from '../src/edition'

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
  assert.match(html, /Filter by color/)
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
  assert.equal(find('legendary ritual').count, 5)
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
  assert.doesNotMatch(legacy, /Artifact|Enchantment|Legendary |Reaction|Ritual/)
  assert.match(legacy, /Spell/)
})

test('All five colors are explained visually and basic lands are introduced before play', () => {
  const html = render(h(SchoolGuide))
  assert.equal(html.match(/<svg /g)?.length, 5)
  for (const school of SCHOOLS) assert.ok(!html.includes(school))
  for (const color of ['Red', 'Blue', 'Green', 'Black', 'White'])
    assert.ok(html.includes('<b>' + color + '</b>'))
  assert.match(html, /any mana, including colorless/)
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
  assert.match(results.cards[0].label, /number of blue lands you control/)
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

test('Faction names filter the gallery and a card number stays fixed across sorting, duplicate picks and reloads', () => {
  const factions = ['Lampsmiths', 'Boatwrights', 'Peatkeepers', 'Mothkeepers', 'Glaziers']
  const set = { ...world, design: { source: 'local' as const, motifs: [], factions } }
  const gallery = render(h(SetLibrary, { world: set, inspect() {} }))
  const cards = indexSet(set.cards, true, true, factions)
  for (const [i, name] of factions.entries()) {
    assert.ok(gallery.includes(name))
    const found = browse(cards, name, all, 0)
    assert.equal(found.count, 23)
    assert.ok(found.cards.every(({ card }) => card.school === SCHOOLS[i]))
  }
  const card = set.cards[8]
  const mark = render(h(PrintMark, { world: set, card }))
  assert.match(mark, /#009 \/ 115/)
  for (const query of ['#009', '#9']) {
    const found = browse(cards, query, all, 0)
    assert.equal(found.count, 1)
    assert.equal(found.cards[0].card.id, card.id)
  }
  assert.equal(render(h(PrintMark, { world: structuredClone(set), card: { ...card } })), mark)
  assert.equal(render(h(PrintMark, { world: set, card: landCard('Bloom', set.seed) })), '')
})

test('Friends see the correct pass recipient and who is still picking or building, without revealing other hands', () => {
  const room = createRoom('M4G2CK', { id: 'a', name: 'Lee' }, false, 115)
  joinRoom(room, { id: 'b', name: 'Rowan' })
  joinRoom(room, { id: 'c', name: 'Kai' })
  act(room, 'a', { type: 'start' }, world)
  const screen = () =>
    render(
      h(room.stage === 'draft' ? Draft : Builder, {
        v: view(room, 'a'),
        busy: false,
        act() {},
        inspect() {},
      }),
    )
  for (let i = 0; i < 45; i++) {
    if (i === 0 || i === 30) assert.match(screen(), /Pass left to <b>Rowan/)
    if (i === 15) assert.match(screen(), /Pass right to <b>Kai/)
    if (i === 14) assert.match(screen(), /Next · Pack 2/)
    if (i === 44) assert.match(screen(), /Next · Build your deck/)
    act(room, 'a', { type: 'pick', index: 0 })
    act(room, 'b', { type: 'pick', index: 0 })
    if (!i) {
      const waiting = screen()
      assert.match(waiting, /2 of 3 ready/)
      assert.match(waiting, /Kai<\/span><b>Choosing/)
      assert.doesNotMatch(waiting, /aria-label="Select /)
    }
    act(room, 'c', { type: 'pick', index: 0 })
  }
  assert.match(screen(), /0 of 3 ready/)
  act(room, 'a', { type: 'deck', indices: view(room, 'a').recommended })
  const waiting = screen()
  assert.match(waiting, /1 of 3 ready/)
  assert.match(waiting, /Rowan<\/span><b>Building/)
  assert.match(waiting, /Review deck/)
  assert.doesNotMatch(waiting, /class="deck-toggle"/)
})

test('Legendary combines with card type across the three illustrated premieres', async () => {
  const { curated } = await import('../src/publicEditions')
  for (const w of [...curated.values()].slice(0, 3)) {
    const cards = indexSet(w.cards, true)
    for (const kind of ['Artifact', 'Land', 'Enchantment']) {
      const result = browse(cards, '', { ...all, legends: true, kind }, 0)
      assert.ok(result.count > 0)
      for (const { card, label } of result.cards) {
        assert.equal(card.subtype, 'Legendary ' + kind)
        assert.ok(label.includes(card.subtype))
        assert.deepEqual([card.power, card.health], [0, 0])
      }
    }
  }
})
