import test from 'node:test'
import assert from 'node:assert/strict'
import { generateWorld, RULES, SCHOOLS, KEYWORDS, cleanIdeas, type World } from '../src/world'
import { createWorld, designTimeout, designTokens } from '../src/generation'
import { beginDuel, duelView, fight } from '../src/duel'
import { botMove, recommend } from '../src/strategy'

test('Fresh sets preserve a dealable inventory, school curves and unique illustrations', () => {
  const rules = new Set<string>()
  const powers = new Set<string>()
  const keywords = new Set<string>()
  const effects = new Set<string>()
  for (let seed = 0; seed < 200; seed++) {
    const world = generateWorld([], [], seed)
    rules.add(world.rule)
    assert.equal(world.ruleName, RULES[world.rule].name)
    assert.equal(world.ruleText, RULES[world.rule].text)
    assert.equal(world.cards.length, 115)
    assert.equal(new Set(world.cards.map((c) => c.id)).size, 115)
    assert.equal(new Set(world.cards.map((c) => c.name)).size, 115)
    assert.equal(new Set(world.cards.map((c) => c.school + c.art)).size, 115)
    powers.add(world.cards.map((c) => [c.power, c.health, c.amount].join('-')).join('/'))
    for (const school of SCHOOLS) {
      const cards = world.cards.filter((c) => c.school === school)
      assert.deepEqual(
        ['common', 'uncommon', 'rare', 'mythic'].map((r) => cards.filter((c) => c.rarity === r).length),
        [12, 6, 4, 1],
      )
      assert.ok(cards.filter((c) => c.kind === 'creature' && c.cost <= 2).length >= 4)
      assert.ok(cards.some((c) => c.kind === 'creature' && c.cost >= 6))
      assert.ok(cards.some((c) => c.effect === 'burn' || c.effect === 'blast' || c.effect === 'frost'))
      for (const card of cards) {
        assert.ok(card.cost > 0 && card.cost <= 10 && card.text.length > 0)
        assert.ok(card.name.length <= 32 && card.name.indexOf('undefined') === -1)
        if (card.kind === 'creature') {
          assert.ok(card.art >= 0 && card.art < 16)
          assert.ok(card.power > 0 && card.health > 0 && !card.effect)
          if (card.keyword) {
            assert.equal(card.text, KEYWORDS[card.keyword])
            keywords.add(card.keyword)
          }
        } else {
          assert.ok(card.art >= 16 && card.art <= 22)
          assert.ok(card.effect && card.amount && card.amount > 0)
          assert.equal(card.power, 0)
          assert.equal(card.health, 0)
          effects.add(card.effect)
        }
      }
    }
  }
  assert.equal(powers.size, 200)
  assert.equal(rules.size, Object.keys(RULES).length)
  assert.equal(keywords.size, Object.keys(KEYWORDS).length)
  assert.equal(effects.size, 8)
})

test('Redrafting keeps the set stable. Remixes have independent IDs and a bounded family tree', () => {
  const original = generateWorld(['Fireflies', 'Moonlight'], [], 11)
  const archive = JSON.parse(JSON.stringify(original)) as World
  const replay = generateWorld(original.ideas, [], original.seed)
  assert.notEqual(replay.id, original.id)
  assert.deepEqual(replay.cards, original.cards)
  assert.deepEqual(archive.cards, JSON.parse(JSON.stringify(replay.cards)))
  const other = generateWorld(['Sea'], [], 12)
  const mixed = generateWorld(['Chimes'], [original, other, replay], 1)
  assert.deepEqual(mixed.parents, [original.id, other.id])
  assert.notEqual(mixed.name, original.name)
  assert.deepEqual(mixed.ideas, ['Chimes'])
  assert.ok(mixed.cards.some((c) => c.name.includes('Chimes')))
  assert.deepEqual(JSON.parse(JSON.stringify(original)), archive)
  assert.notDeepEqual(mixed.cards, original.cards)
  assert.ok(!JSON.stringify(mixed).includes(original.lore) || mixed.rule === original.rule)
})

test('Lobby ideas contribute to rules and shared names with or without a model', async () => {
  const frost = generateWorld(['Ice', 'Tides'], [], 1)
  assert.equal(frost.rule, 'tide')
  assert.ok(frost.cards.some((c) => c.name.startsWith('Ice ')))
  assert.ok(frost.cards.some((c) => c.name.startsWith('Tides ')))
  assert.equal(cleanIdeas(Array(10).fill('<hi>')).length, 8)
  assert.equal(cleanIdeas(['<hi>  \nthere'])[0], 'hi there')
  const eight = ['Owl', 'Hearth', 'Needle', 'Compass', 'Quartz', 'Rust', 'Wind', 'Willow']
  const company = generateWorld(eight, [], 9000)
  for (const term of eight) assert.ok(company.cards.some((c) => c.name.startsWith(term + ' ')))
  const wandering = generateWorld(['Cities growing on the backs of wandering giants'], [], 9)
  assert.match(wandering.name, /Cities.*Giants/)
  const noKey = await createWorld(['Lanterns'])
  assert.equal(noKey.cards.length, 115)
  assert.ok(noKey.name.includes('Lanterns'))
})

test('Legacy AI directions can supply worldbuilding but never raw cards, instructions or unknown rules', async () => {
  const direction = {
    name: 'Prismatic Midwinter',
    lore: 'A lantern swung in the snow. The first hundred windows froze into amethyst.',
    motifs: ['Rime', 'Lantern', 'Jade', 'Lapis', 'Ruby'],
    rule: 'untrusted',
    cards: [{ name: 'Bad data' }],
  }
  for (const response of [direction, JSON.stringify(direction)]) {
    let calls = 0
    const w = await createWorld(['Snow'], [], {
      run: async (model, input) => {
        calls++
        assert.match(model, /^@cf\//)
        assert.equal(input.max_tokens, designTokens)
        assert.match(JSON.stringify(input.messages), /Snow/)
        assert.ok(!JSON.stringify(input.messages).includes('"inspiration"'))
        return { response }
      },
    })
    assert.equal(calls, 1)
    assert.equal(w.name, direction.name)
    assert.equal(w.lore, direction.lore)
    assert.equal(w.cards.length, 115)
    assert.ok(Object.hasOwn(RULES, w.rule))
    assert.ok(w.cards.some((c) => direction.motifs.some((m) => c.name.startsWith(m + ' '))))
    assert.equal(w.design?.source, 'local')
    assert.ok(w.mechanic)
    const generated = generateWorld(w.ideas, [], w.seed)
    for (const [i, c] of w.cards.entries()) {
      const base = generated.cards[i]
      assert.notEqual(c.name, 'Bad data')
      for (const key of [
        'id',
        'school',
        'kind',
        'cost',
        'effect',
        'amount',
        'rarity',
        'health',
        'keyword',
      ] as const)
        assert.equal(c[key], base[key])
      assert.equal(c.power, base.power - Number(!!c.signature && base.cost >= 3 && base.power >= 2))
    }
  }
})

test('An unrelated generated story gives way to the players’ ideas', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const ideas = ['Moon divers', 'Lantern constellations']
  const w = await createWorld(ideas, [], {
    run: async () => ({
      response: {
        name: 'Starfall',
        lore: 'Dreamers meet, earth shatters. A crystal squid appears.',
        motifs: ['Ash', 'Brine'],
      },
    }),
  })
  assert.notEqual(w.name, 'Starfall')
  for (const idea of ideas) assert.ok(w.lore.includes(idea))
  const grounded = {
    name: 'The Drowned Bells',
    lore: 'Librarians ride silver koi through a drowned cloister. Every bell tolls underwater.',
    motifs: ['Silver', 'Tide'],
  }
  const real = await createWorld(['Librarians ride koi', 'A monastery of bells'], [], {
    run: async () => ({ response: grounded }),
  })
  assert.equal(real.lore, grounded.lore)
})

test('Provider refusal, invalid output and timeout preserve a playable private draft', async (t) => {
  t.mock.method(console, 'warn', () => {})
  for (const response of [
    null,
    'not json',
    { name: '<script>', lore: '...', motifs: [] },
    { name: 'Danger', lore: 'Visit https://example.test for details.', motifs: ['Hi', 'Bye'] },
  ]) {
    const w = await createWorld(['Cranes'], [], { run: async () => ({ response }) })
    assert.equal(w.cards.length, 115)
    assert.ok(w.name.includes('Cranes'))
  }
  const offline = await createWorld([], [], {
    run: async () => {
      throw Error('offline')
    },
  })
  assert.equal(offline.cards.length, 115)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let aborted = false
  const pending = createWorld([], [], {
    run: async (_, __, { signal }) => {
      signal.addEventListener('abort', () => {
        aborted = true
      })
      return new Promise(() => {})
    },
  })
  t.mock.timers.tick(designTimeout)
  assert.equal((await pending).cards.length, 115)
  assert.ok(aborted)
})

test('Simulated single-school matchups finish and neither seat nor any school dominates', (t) => {
  // A repeatable stress test. These decks deliberately push one school to the
  // limit and do not estimate win rates for humans or normal multi-school drafts.
  let seed = 12341
  function shuffle<T>(arr: T[]) {
    for (let i = arr.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const j = Math.floor((seed / 4294967296) * (i + 1))
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
    return arr
  }
  const games = Object.fromEntries(SCHOOLS.map((s) => [s, 0]))
  const wins = { ...games }
  let first = 0,
    count = 0,
    turns = 0
  const worlds = process.env.WILD_MAGIC_BALANCE === 'full' ? 500 : 80
  for (let i = 0; i < worlds; i++) {
    const w = generateWorld([], [], i)
    function player(school: string) {
      const pool = w.cards.filter((c) => c.school === school)
      return { name: school, id: school, deck: shuffle(recommend(pool, w.rule).map((j) => pool[j])) }
    }
    for (let a = 0; a < 5; a++)
      for (let b = a + 1; b < 5; b++) {
        const [p, q] = shuffle([player(SCHOOLS[a]), player(SCHOOLS[b])])
        const duel = beginDuel(p, q, w.rule)
        for (let step = 0; !duel.winner && step < 300; step++) {
          fight(duel, duel.priority, botMove(duelView(duel, duel.priority)))
        }
        assert.ok(duel.winner)
        games[p.id]++
        games[q.id]++
        wins[duel.winner]++
        if (duel.winner === p.id) first++
        turns += duel.turn
        count++
      }
  }
  const stats = Object.fromEntries(SCHOOLS.map((s) => [s, wins[s] / games[s]]))
  t.diagnostic(
    JSON.stringify({ duels: count, firstSeat: first / count, meanTurns: turns / count, schools: stats }),
  )
  assert.ok(first / count > 0.4 && first / count < 0.6)
  for (const s of SCHOOLS) assert.ok(stats[s] > 0.35 && stats[s] < 0.65)
})
