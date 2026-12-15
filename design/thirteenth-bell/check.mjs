import { readPreview } from './preview.mjs'
import { readFileSync as read } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import {
  schools,
  pairs,
  guilds,
  parseSheets,
  table,
  buildDeck,
  mana,
  deal,
  random,
  fits,
  choose,
} from './draft.mjs'
const cards = parseSheets(
  [...Object.values(schools), 'tokens'].map((s) => read(s.toLowerCase() + '.txt', 'utf8')),
)
const preview = readPreview(read('crossing.txt', 'utf8'))
assert.equal(preview.length, 12)
assert.equal(new Set([...cards, ...preview].map((c) => c.name)).size, 140)
const hash = (data) => createHash('sha256').update(data).digest('hex')
assert.equal(new Set(cards.map((c) => c.name)).size, 128)
assert.equal(
  new Set([...cards, ...preview].map((c) => hash(read('art/' + String(c.id).padStart(3, 0) + '.webp'))))
    .size,
  140,
)
assert.equal(new Set(cards.filter((c) => c.mv).map((c) => [c.cost, c.stats, c.text].join('|'))).size, 120)
for (const [r, count] of Object.entries({
  Common: 60,
  Uncommon: 40,
  Rare: 15,
  Mythic: 5,
  Basic: 5,
  Token: 3,
}))
  assert.equal(cards.filter((c) => c.rarity === r).length, count)
for (const k of pairs)
  for (const n of guilds[k].slice(2, 5))
    assert.ok(cards.find((c) => c.name === n)?.lanes.includes(k), n + ' ' + k)
const opening = table(cards, 450)
for (const name of [
  'The Ticking Tax',
  'Coal-Tongue Pup',
  'Tomb-Roof Gargoyle',
  'Moth Undertaker',
  'Hollow Auctioneer',
  'Debt Collector',
  'The Buyback',
  'Stoke the Kiln',
]) {
  const i = opening.pack.findIndex((c) => c.name === name)
  assert.notEqual(i, -1, name)
  opening.pick(i)
}
for (const name of ['Doomsday Appraiser', 'Kiln Runner'])
  assert.ok(opening.pack.some((c) => c.name === name))
const rnd = random(1376)
let mythics = 0
for (let i = 0; i < 10000; i++) {
  const pack = deal(cards, rnd)
  if (pack[0].rarity === 'Mythic') mythics++
  assert.equal(pack.length, 15)
  assert.equal(new Set(pack).size, 15)
  assert.equal(pack.filter((c) => c.rarity === 'Common').length, 11)
  assert.equal(pack.filter((c) => c.rarity === 'Uncommon').length, 3)
  assert.ok(['Rare', 'Mythic'].includes(pack[0].rarity))
  for (const k of Object.keys(schools)) {
    const n = pack.filter((c) => c.rarity === 'Common' && c.colors === k).length
    assert.ok(n >= 1 && n <= 4)
  }
}
console.log(
  'Distinct designs 120, unique art 140 including 12 preview cards. Packs 10000, mythics',
  mythics,
)
const lanes = Object.fromEntries(
  pairs.map((k) => [
    k,
    {
      seats: 0,
      two: 0,
      connect: 0,
      common: cards.filter((c) => c.rarity === 'Common' && c.lanes.includes(k)).length,
    },
  ]),
)
let clean = 0,
  early = 0,
  creature = 0,
  deck = 0
const runs = Number(process.argv[2]) || 250
for (let i = 0; i < runs; i++) {
  const room = table(cards, i + 500)
  for (let pick = 0; pick < 45; pick++) {
    assert.equal(room.pack.length, 15 - (pick % 15))
    room.pick(choose(room.pack, room.pools[0], rnd))
  }
  assert.throws(() => room.pick(0))
  for (const pool of room.pools) {
    assert.equal(pool.length, 45)
    const { lane, main } = buildDeck(pool)
    const cast = main.map((n) => pool[n])
    assert.equal(new Set(main).size, 23)
    assert.equal(
      Object.values(mana(cast)).reduce((a, b) => a + b),
      17,
    )
    const row = lanes[lane]
    const two = Number(cast.every((c) => fits(c, lane)))
    row.seats++
    row.two += two
    row.connect += cast.filter((c) => c.lanes.includes(lane)).length
    deck++
    clean += two
    early += Number(cast.filter((c) => c.creature && c.mv <= 2).length >= 4)
    creature += Number(cast.filter((c) => c.creature).length >= 13)
  }
}
console.log({ runs, deck, clean, early, creature })
for (const [k, d] of Object.entries(lanes))
  console.log(k, d.common, d.seats, d.two, (d.connect / d.seats).toFixed(1))
