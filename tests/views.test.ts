import { manaLetter } from '../src/manaCost'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stat } from 'node:fs/promises'
import { color } from '../src/colors'
import { Lobby } from '../src/Party'
import { Draft, Builder, Result, planFor, planKey, poolChoices, manaWarning } from '../src/Table'
import { CardFace, CardInspection, artPath, coverArt, cardRules, keywordName, costLabel, CardContext } from '../src/ui'
import { createRoom, act, view } from '../src/engine'
import { generateWorld, SCHOOLS } from '../src/world'
import { cardType, landCard, pips, trait } from '../src/edition'
import { featuredWorld } from '../src/featured'
import { botMove } from '../src/strategy'

test('The draft and builder present all and only the local seat’s available choices', () => {
  const seat = { id: 'host', name: 'Linnet' }
  const room = createRoom('H7M4YK', seat, true, 984)
  const noop = () => {}
  const props = () => ({ v: view(room, seat.id), act: noop, inspect: noop, busy: false })
  const lobby = renderToStaticMarkup(h(Lobby, props()))
  assert.match(lobby, /H7M4YK/)
  assert.match(lobby, /Start draft/)
  act(room, seat.id, { type: 'start' }, featuredWorld())
  for (let pick = 0; pick < 45; pick++) {
    const html = renderToStaticMarkup(h(Draft, props()))
    const pack = props().v.pack
    assert.equal(pack.length, 15 - (pick % 15))
    assert.equal(html.match(/aria-keyshortcuts="[0-9qwert]"/g)?.length, pack.length)
    assert.doesNotMatch(html, /Ask Game Master|Hide Game Master|gm-coach|gm-toggle|aria-keyshortcuts="G"/i)
    assert.match(html, /Pick <b>\d+<\/b> \/ 15/)
    if (pack.length === 1) {
      const [only] = pack
      const rules = cardRules(only)
      assert.ok(html.includes(costLabel(only)))
      assert.ok(html.includes(rules || 'No abilities'))
    }
    assert.equal(html.match(/aria-label="Select /g)?.length, pack.length)
    for (const c of pack) assert.ok(html.includes(artPath(c)))
    assert.equal(html.includes('disabled=""'), pack.length !== 1)
    act(room, seat.id, { type: 'pick', index: 0 })
  }
  const builder = renderToStaticMarkup(h(Builder, props()))
  assert.equal(builder.match(/aria-label="Remove /g)?.length, 23)
  assert.equal(builder.match(/aria-label="Add /g)?.length, 22)
  assert.match(builder, /Ready to duel/)
  for (const label of [
    'Gallery',
    'List',
    'Curve',
    'Deck',
    'Bench',
    'Sort picks by',
    'Filter by color',
    'All colors',
    'Blue',
    'Red',
    'Black',
    'Green',
    'White',
    'Filter by cost',
    '17 lands',
  ])
    assert.ok(builder.includes(label), label)
  assert.equal(builder.match(/aria-label="Inspect /g)?.length, 45)
  act(room, seat.id, { type: 'deck', indices: props().v.recommended })
  for (let i = 0; i < 400 && room.stage === 'battle'; i++) act(room, seat.id, botMove(props().v.battle!))
  assert.equal(room.stage, 'complete')
  const result = renderToStaticMarkup(
    h(Result, { ...props(), guest: true, redraft: noop, home: noop, save: noop }),
  )
  assert.match(result, /Victory|Defeat/)
  assert.match(result, /Redraft world/)
})

test('A saved card keeps its painting and every illustrated slot has a local asset', async () => {
  const paths = new Set<string>()
  for (const w of [
    featuredWorld(),
    ...Array.from({ length: 65 }, (_, i) => generateWorld([], [], i * 13)),
  ]) {
    const arts = w.cards.map((c) => artPath(c))
    assert.equal(new Set(arts).size, 115)
    assert.deepEqual(arts, JSON.parse(JSON.stringify(w.cards)).map(artPath))
    for (const src of arts) paths.add(src)
    paths.add(coverArt(w.seed))
    for (const school of SCHOOLS) paths.add(artPath(landCard(school, w.seed)))
  }
  assert.ok(paths.size >= 460)
  await Promise.all(
    [...paths].map(async (path) => assert.ok((await stat('public' + path)).size > 1000, path)),
  )
  for (const card of featuredWorld().cards) {
    const thumb = renderToStaticMarkup(h(CardFace, { card }))
    assert.ok(thumb.includes(artPath(card)))
    assert.ok(thumb.includes(card.name))
    assert.ok(thumb.includes(costLabel(card)))
    assert.ok(thumb.includes(cardType(card)))
    assert.match(thumb, /class="card-face thumb /)
    assert.match(thumb, /class="rarity-pip"/)
    assert.doesNotMatch(thumb, /class="card-text/)
    assert.doesNotMatch(thumb, /class="rarity"/)
    if (cardRules(card)) assert.match(thumb, /class="rules-pip"/)
    assert.doesNotMatch(thumb, /undefined|NaN/)

    const full = renderToStaticMarkup(h(CardFace, { card, full: true }))
    if (card.keyword) assert.ok(full.includes(keywordName(card.keyword)))
    if (card.kind === 'spell' && !trait(card) && !cardRules(card).includes('Undertow'))
      assert.ok(full.includes(cardRules(card)), card.name)
    if (cardRules(card).includes('Undertow')) assert.match(full, /Instead of freezing a creature/)
    if (trait(card)) assert.ok(cardRules(card).includes(trait(card)))
    if (card.art === 19 || card.art === 20) assert.ok(!cardRules(card).includes(card.text))
    assert.match(full, /class="card-text [^"]+">.+<\/span>/)
    assert.doesNotMatch(full, /undefined|NaN/)
  }
  const sample = featuredWorld().cards.find((c) => c.keyword)!
  const inspected = renderToStaticMarkup(
    h(
      CardContext.Provider,
      { value: { modern: true, responses: true, world: featuredWorld() } },
      h(CardInspection, { card: sample }),
    ),
  )
  assert.ok(inspected.includes(sample.name))
  assert.ok(inspected.includes(keywordName(sample.keyword!)))
  assert.doesNotMatch(inspected, /class="art-credit"|Art ·|Art:/)
})

test('The illustrated edition stays identical to its published card list', async () => {
  const { createHash } = await import('node:crypto')
  const hash = createHash('sha256').update(JSON.stringify(featuredWorld())).digest('hex')
  assert.equal(hash, '4851da8bb45dbab47596debc4c61c0a06e979f9e801500ed1d95ada90c8d4531')
})

test('An unfinished first-edition table keeps ten-card packs, twenty-card decks and automatic mana', () => {
  const seat = { id: 'original', name: 'Wren' }
  const room = createRoom('FL2WQ3', seat, true, 913)
  delete room.edition
  act(room, seat.id, { type: 'start' }, featuredWorld())
  const noop = () => {}
  const props = () => ({ v: view(room, seat.id), busy: false, act: noop, inspect: noop })
  const wrap = (element: ReturnType<typeof h>) =>
    renderToStaticMarkup(h(CardContext.Provider, { value: { modern: false } }, element))
  const draft = wrap(h(Draft, props()))
  assert.match(draft, /Pick <b>1<\/b> \/ 10/)
  assert.equal(draft.match(/aria-label="Select /g)?.length, 10)
  for (let i = 0; i < 30; i++) act(room, seat.id, { type: 'pick', index: 0 })
  const html = wrap(h(Builder, props()))
  assert.equal(html.match(/aria-label="Remove /g)?.length, 20)
  assert.equal(html.match(/aria-label="Add /g)?.length, 10)
  assert.doesNotMatch(html, /basic lands|Check mana/)
  assert.match(html, /Ready to duel/)
  assert.deepEqual(planFor(props().v).lands, [])
})

test('A locked multiplayer seat can still plan its picks while another player chooses', () => {
  const seat = { id: 'me', name: 'Ira' }
  const room = createRoom('T3LKXY', seat, true, 250)
  room.players[1].bot = false
  act(room, seat.id, { type: 'start' }, featuredWorld())
  act(room, seat.id, { type: 'pick', index: 0 })
  const noop = () => {}
  const html = renderToStaticMarkup(
    h(Draft, { v: view(room, seat.id), busy: false, act: noop, inspect: noop }),
  )
  assert.match(html, /Pick locked in/)
  assert.match(html, /Picks · 1/)
  assert.doesNotMatch(html, /aria-label="Select /)
})

test('Deck plans follow the seat and table, preserve duplicate picks and fill new slots before the bench', () => {
  const seat = { id: 'one', name: 'Lark' }
  const room = createRoom('L4PYCS', seat, true, 592)
  act(room, seat.id, { type: 'start' }, featuredWorld())
  const initial = view(room, seat.id)
  const card = initial.pack[0]
  const draft = { ...initial, pool: [card, card, card] }
  const stored = JSON.stringify({ seen: 3, indices: [0, 2] })
  assert.equal(planKey(initial), planKey(draft))
  assert.notEqual(planKey(initial), planKey({ ...draft, me: 'someone-else' }))
  assert.notEqual(planKey(initial), planKey({ ...draft, code: 'OTHERC' }))
  assert.deepEqual(planFor(draft, stored).indices, [0, 2])
  const build = {
    ...draft,
    stage: 'build' as const,
    pool: Array(45).fill(card),
    recommended: Array.from({ length: 23 }, (_, i) => i),
  }
  const { indices, lands } = planFor(build, stored)
  assert.equal(indices.length, 23)
  assert.ok(indices.includes(0) && indices.includes(2) && indices.includes(23))
  assert.ok(!indices.includes(1) && !indices.includes(24))
  assert.deepEqual(lands, Array(17).fill(card.school))
  const filter = { zone: 'All', school: 'All', cost: 0, sort: 'Cost' } as const
  const chosen = poolChoices(build.pool, indices, { ...filter, zone: 'Deck' })
  const bench = poolChoices(build.pool, indices, { ...filter, zone: 'Bench' })
  assert.deepEqual(
    chosen.map((c) => c.i),
    indices,
  )
  assert.equal(bench.length, 22)
  assert.equal(bench[0].i, 1)
  assert.equal(new Set([...chosen, ...bench].map((c) => c.i)).size, 45)
  const custom = ['Dusk', ...lands.slice(1)]
  const edited = JSON.stringify({ seen: 45, indices, lands: custom })
  assert.deepEqual(planFor(build, edited).lands, custom)
  for (const broken of [
    '???',
    'null',
    '{"seen":45,"indices":[-1]}',
    '{"seen":46,"indices":[]}',
    '{"seen":3,"indices":[3]}',
    '{"seen":45,"indices":[1,1]}',
    '{"seen":45,"indices":[],"lands":["wrong"]}',
  ]) {
    assert.deepEqual(planFor(build, broken).indices, build.recommended)
  }
})

test('Filtering and sorting keep original pick positions across schools, costs and repeated cards', () => {
  const cards = featuredWorld().cards
  const one = cards.find((c) => c.cost === 1 && c.school === 'Dawn')!
  const five = cards.find((c) => c.cost === 5 && c.school === 'Ember')!
  const high = cards.find((c) => c.cost >= 7)!
  assert.ok(one && five && high)
  const pool = [one, five, high, one]
  const f = { zone: 'All', school: 'All', cost: 0, sort: 'Cost' } as const
  assert.deepEqual(
    poolChoices(pool, [0, 1], f).map((c) => c.i),
    [0, 3, 1, 2],
  )
  assert.deepEqual(
    poolChoices(pool, [0, 1], { ...f, sort: 'Pick' }).map((c) => c.i),
    [0, 1, 2, 3],
  )
  assert.equal(poolChoices(pool, [0, 1], { ...f, sort: 'School' })[0].i, 1)
  assert.deepEqual(
    poolChoices(pool, [0, 1], { ...f, zone: 'Bench', school: 'Dawn', cost: 1 }).map((c) => c.i),
    [3],
  )
  assert.deepEqual(
    poolChoices(pool, [0, 1], { ...f, cost: 7 }).map((c) => c.i),
    [2],
  )
})

test('Mana advice calls out uncastable double symbols and weak sources without blocking a legal splash', () => {
  const card = featuredWorld().cards.find((c) => pips(c) === 2)!
  assert.ok(manaWarning([card], [card.school]).includes('need ' + ('{' + manaLetter[card.school] + '}').repeat(2)))
  assert.ok(manaWarning([card], [card.school, card.school]).includes('Low on ' + color(card.school)))
  assert.equal(manaWarning([card], Array(8).fill(card.school)), '')
})

test('Archived Wonders and Observatory printings keep their original artwork and flavor', async () => {
  const { flavor } = await import('../src/flavor')
  const paths = new Set<string>()
  const world = generateWorld(['Cities beyond giants'], [], 44)
  for (const card of world.cards) {
    if (card.school === 'Dawn' || card.school === 'Dusk') continue
    const saved = { ...card, painting: 'wonders' as const }
    const path = artPath(saved)
    assert.ok(flavor(saved, world).length > 12)
    assert.match(path, /^\/art\/wonders\/(bloom|tide|ember)-\d+\.webp$/)
    assert.equal(artPath(JSON.parse(JSON.stringify(saved))), path)
    paths.add(path)
  }
  assert.equal(paths.size, 69)
  for (const path of paths) assert.ok((await stat('public' + path)).size > 1000, path)
  assert.ok(featuredWorld().cards.every((c) => artPath(c).startsWith('/art/worlds/')))
})
