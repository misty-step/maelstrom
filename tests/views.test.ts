import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stat } from 'node:fs/promises'
import { Lobby, Draft, Builder, Result } from '../src/Table'
import { CardFace, artPath, coverArt } from '../src/ui'
import { createRoom, act, view } from '../src/engine'
import { generateWorld } from '../src/world'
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
  for (let pick = 0; pick < 30; pick++) {
    const html = renderToStaticMarkup(h(Draft, props()))
    const pack = props().v.pack
    assert.equal(html.match(/aria-label="Select /g)?.length, pack.length)
    for (const c of pack) assert.ok(html.includes(artPath(c)))
    assert.equal(html.includes('disabled=""'), pack.length !== 1)
    act(room, seat.id, { type: 'pick', index: 0 })
  }
  const builder = renderToStaticMarkup(h(Builder, props()))
  assert.equal(builder.match(/aria-label="Remove /g)?.length, 20)
  assert.equal(builder.match(/aria-label="Add /g)?.length, 10)
  assert.match(builder, /Ready to duel/)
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
  }
  assert.ok(paths.size >= 460)
  await Promise.all(
    [...paths].map(async (path) => assert.ok((await stat('public' + path)).size > 1000, path)),
  )
  for (const card of featuredWorld().cards) {
    const html = renderToStaticMarkup(h(CardFace, { card }))
    assert.ok(html.includes(artPath(card)))
    assert.ok(html.includes(card.keyword || card.text))
    assert.doesNotMatch(html, /undefined|NaN/)
  }
})

test('The illustrated edition stays identical to its published card list', async () => {
  const { createHash } = await import('node:crypto')
  const hash = createHash('sha256').update(JSON.stringify(featuredWorld())).digest('hex')
  assert.equal(hash, '4851da8bb45dbab47596debc4c61c0a06e979f9e801500ed1d95ada90c8d4531')
})
