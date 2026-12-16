import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { DraftLens, Coronation } from '../src/DraftNight'
import { manaCurve, manaDemand, cardLinks } from '../src/draftAnalysis'
import { bellWorld } from '../src/bellSet'
import { applyScript } from '../src/bell/script'
import { artPath } from '../src/ui'
import { featuredWorld } from '../src/featured'
import { createRoom, act, view } from '../src/engine'

const world = bellWorld()
const bell = (n: number) => world.cards.find((c) => c.bell === n)!

test('Mana curve counts physical picks and previews a choice without altering confirmed totals', () => {
  const picks = [bell(1), bell(1), bell(9), bell(72)]
  const bins = manaCurve(picks, bell(1))
  assert.deepEqual(bins[0], { cost: '1', creatures: 2, spells: 1, added: true })
  assert.deepEqual(bins.at(-1), { cost: '7+', creatures: 1, spells: 0, added: false })
  assert.equal(bins.filter((b) => b.added).length, 1)
  assert.equal(picks.length, 4)
  const demand = manaDemand([bell(22)], bell(23))
  assert.deepEqual(demand[0], { school: 'Ember', symbols: 2, added: 1 })
  assert.deepEqual(demand[1], { school: 'Tide', symbols: 0, added: 1 })
})

test('Only real partners from my picks count. Duplicate prints and lane tags are insufficient', () => {
  const pup = bell(1),
    runner = bell(3)
  const links = cardLinks([pup, pup, runner], true)
  assert.equal(links.length, 1)
  assert.match(links[0].reason, /Crack/)
  assert.deepEqual(cardLinks([runner], true, pup), links)
  assert.deepEqual(cardLinks([pup, runner], true, bell(6)), [])
  assert.deepEqual(cardLinks([runner], true), [])
  const draft = render(h(DraftLens, { cards: [pup], candidate: runner, modern: true, draft: true }))
  assert.match(draft, /With Coal-Tongue Pup/)
  assert.match(draft, /1 synergy/)
  assert.match(draft, /plus this pick/)
})

test('Scripted designs supersede their original slot, including modal effects and both trigger directions', () => {
  const first = { ...bell(1) },
    second = { ...bell(3) }
  applyScript(first, 'enter:heal2/draw+summon', world)
  applyScript(second, 'ally:draw', world)
  const links = cardLinks([second], true, first)
  assert.equal(links.length, 1)
  assert.equal(links[0].first, first)
  assert.match(links[0].reason, /token entering/)
  applyScript(first, 'enter:heal2', world)
  assert.deepEqual(cardLinks([first, second], true), [])
  applyScript(second, 'attack:rescue', world)
  assert.match(cardLinks([first], true, second)[0].reason, /cast it again/)
})

test('A first-edition spell has no second-edition artifact trigger', () => {
  const cards = featuredWorld().cards
  const artifact = cards.find((c) => c.art === 19)!
  const body = cards.find((c) => c.kind === 'creature' && !c.keyword)!
  assert.match(cardLinks([artifact, body], true)[0].reason, /artifact/)
  assert.deepEqual(cardLinks([artifact, body], false), [])
})

test('The tournament celebrates the same champion for nonwinners and excludes byes from wins', () => {
  const room = createRoom('M3P7RE', { id: 'host', name: 'Nix' }, true, 751)
  act(room, 'host', { type: 'start' }, world)
  const v = view(room, 'host')
  v.stage = 'complete'
  v.champion = v.players[1].id
  v.bracket = [
    { round: 1, a: v.champion, b: null, winner: v.champion },
    { round: 2, a: v.champion, b: v.me, winner: v.champion },
  ]
  v.winningDeck = [bell(1).id, bell(5).id, bell(9).id]
  const html = render(h(Coronation, { v }))
  for (const card of [bell(1), bell(5), bell(9)]) assert.ok(html.includes(artPath(card)))
  assert.match(html, /Defeat/)
  assert.ok(html.includes(v.players[1].name))
  assert.ok(render(h(Coronation, { v: { ...v, winningDeck: undefined } })).includes(artPath(bell(22))))
  assert.match(html, /Champion of The Thirteenth Bell/)
  assert.match(html, /1 duel won/)
  assert.match(render(h(Coronation, { v: { ...v, me: v.champion } })), /Victory/)
})
