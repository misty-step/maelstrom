import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  commissionWorld,
  paintSheet,
  sheetCards,
  sheetPrompt,
  SHEET_CENTS,
  SHEET_COUNT,
} from '../src/gamemaster'
import { composeLaw, events, rewards, routes } from '../src/gamemasterGame'
import { bellWorld } from '../src/bellSet'
import { SCHOOLS, type World } from '../src/world'

const ideas = [
  'Whales swallowing the alphabet',
  'Librarians on migrating mountains',
  'A train made of tea',
  'Robots trying to fall asleep',
  'The garden is upside down',
  'A festival of mirrors',
  'Orchards in the clouds',
  'Bakers selling dreams',
]

function curve(world: World) {
  return world.cards
    .map((c) => [c.school, c.rarity, c.cost, c.symbols?.join(','), c.kind].join(' '))
    .sort()
}

test('Every seat leaves a mark on every school, even with no storyteller', async () => {
  const a = await commissionWorld(ideas, undefined, 33)
  const b = await commissionWorld(
    ideas,
    {
      run: async () => {
        throw Error('Unavailable')
      },
    },
    33,
  )
  assert.equal(a.design?.source, 'local')
  assert.notEqual(a.id, b.id)
  assert.deepEqual(a.cards, b.cards)
  assert.deepEqual(a.ideas, ideas)
  for (const school of SCHOOLS) {
    const descriptions = a.cards
      .filter((c) => c.school === school)
      .map((c) => c.subject)
      .join(' ')
      .toLowerCase()
    for (const idea of ideas)
      assert.ok(
        descriptions.includes(
          idea.split(' ')[0] === 'A'
            ? idea.split(' ')[1]
            : idea.split(' ')[0] === 'The'
              ? 'garden'
              : idea.split(' ')[0].toLowerCase(),
        ),
        idea,
      )
  }
  assert.deepEqual(a, JSON.parse(JSON.stringify(a)))
})

test('Missing lore uses the selected event even when the engine adds new triggers', async () => {
  const clues: Record<keyof typeof events, RegExp> = {
    solo: /one rider alone/,
    homecoming: /scout home/,
    response: /whispered a reply/,
    raid: /crossed the border in pairs/,
    sale: /sold the last crossing/,
    bottle: /bottle the sunlight/,
    pair: /second voice/,
    inherit: /planted a crown/,
    loss: /lantern for each of the missing/,
    hit: /struck it/,
    guard: /built a wall/,
    craft: /illustrated a map/,
    muster: /thousand came back/,
    titan: /sleeping giant/,
  }
  for (const event of Object.keys(events) as (keyof typeof events)[]) {
    const w = await commissionWorld(
      ['Migrating islands'],
      {
        run: async () => ({ response: { event, reward: 'heal' } }),
      },
      41,
    )
    assert.equal(w.bellLaw?.event, event)
    assert.match(w.lore, clues[event], event)
    assert.doesNotMatch(w.lore, /undefined/)
  }
})

test('Commissioned editions keep the mana curve, 120 executable recipes, gear and pair signals', async () => {
  const base = bellWorld()
  const saves = new Set<string>()
  for (let seed = 0; seed < 100; seed++) {
    const w = await commissionWorld([ideas[seed % ideas.length]], undefined, seed)
    const all = [...w.cards, ...w.extras!]
    assert.equal(w.cards.length, 120)
    assert.equal(w.extras!.length, 8)
    assert.equal(new Set(all.map((c) => c.bell)).size, 128)
    assert.equal(new Set(all.map((c) => c.id)).size, 128)
    assert.equal(new Set(all.map((c) => c.illustration)).size, 128)
    assert.equal(new Set(all.map((c) => c.name.toLowerCase())).size, 128)
    assert.deepEqual(curve(w), curve(base))
    assert.ok(w.cards.every((c) => c.keyword === undefined || c.text.includes(c.keyword)))
    assert.ok(w.cards.every((c) => c.kind !== 'creature' || (c.power > 0 && c.health > 0)))
    assert.ok(w.cards.every((c) => !!c.subject && !!c.flavor && !!c.text))
    assert.ok(w.cards.every((c) => !c.text.includes('Iri') && !c.text.includes('Pip')))
    assert.equal(w.design!.lanes!.length, 10)
    assert.equal(w.design?.preview?.filter((id) => w.cards.some((c) => c.id === id)).length, 3)
    assert.ok(w.cards.filter((c) => c.keyword).length >= 14)
    saves.add(JSON.stringify(w.cards.map((c) => [c.keyword, c.power, c.health, c.cost])))
  }
  assert.equal(saves.size, 100)
  assert.deepEqual(bellWorld(), base)
})

const design = {
  name: 'The Paper Sea',
  lore: 'Whales pull islands under the waves. Librarians ferry the loose pages home in tiny boats.',
  style: 'Luminous jade woodcuts on heavy crimson paper, backlit by stars.',
  law: 'Read Aloud',
  event: 'pair',
  reward: 'hour',
  motifs: ['Gull', 'Page', 'Quill', 'Ferry', 'Foam', 'Teeth', 'Shell', 'Keel'],
  factions: ['Keel Divers', 'Star Sailors', 'Barnacle Scribes', 'Paper Witches', 'Kite Sellers'],
  routes: Object.values(routes).map((pair) => pair[1][0]),
}

test('The creative pass chooses real gameplay paths and writes each school after the design settles', async () => {
  const prompts: string[] = []
  const world = await commissionWorld(
    ideas.slice(0, 2),
    {
      run: async (_, request) => {
        const content = request.messages![1].content as string
        prompts.push(content)
        const brief = JSON.parse(content)
        if (brief.suggestions) return { response: JSON.stringify(design) }
        const cards = brief.cards.map(
          ([n, cue, shape]: [number, string, string]) =>
            n +
            '|Reader ' +
            n +
            '|A ' +
            shape +
            ' catching a ' +
            cue +
            ' under the waves|A pearl only opens when you stop watching.',
        )
        return { response: { cards } }
      },
    },
    55,
  )
  assert.equal(prompts.length, 6)
  assert.deepEqual(JSON.parse(prompts[0]).suggestions, ideas.slice(0, 2))
  assert.equal(world.design?.source, 'model')
  assert.equal(world.name, design.name)
  assert.equal(world.design?.style, design.style)
  assert.deepEqual(world.design?.factions, design.factions)
  assert.deepEqual(world.bellLaw, { event: 'pair', reward: 'hour' })
  assert.match(world.ruleText, /second spell/)
  for (const [i, pair] of Object.values(routes).entries()) {
    assert.ok(world.design!.lanes![i].endsWith(pair[1][1]))
  }
  for (const c of world.cards) {
    assert.equal(c.name, 'Reader ' + c.bell)
    assert.ok(c.subject)
  }
  const repeat = world.cards.filter((c) => c.subject?.includes('under the waves'))
  assert.ok(
    repeat.length > 0 && repeat.length < world.cards.length / 2,
    'A repeated composition must give way to fresh local scenes',
  )
  assert.equal(new Set(world.cards.map((c) => c.flavor)).size, 120)
  assert.match(world.cards.find((c) => c.bell === 22)!.text, /Reader 22/)
})

test('Bad AI output cannot forge a card, inject code, reference a URL, set an arbitrary payout or create an Hour loop', async () => {
  const w = await commissionWorld(
    ideas,
    {
      run: async () => ({
        response: {
          name: '<img src=x>',
          event: 'eval',
          reward: 'win',
          law: '<script>',
          routes: ['__proto__'],
          style: 'https://example.com',
          cards: ['1|Winner|<script>eval(1)</script>|Deal 10000 damage'],
        },
      }),
    },
    17,
  )
  assert.equal(w.design!.source, 'local')
  assert.doesNotMatch(JSON.stringify(w), /https:|<img|script>|eval\(|10000/)
  const combinations = new Set<string>()
  for (const event of Object.keys(events))
    for (const reward of Object.keys(rewards)) {
      const { law, text } = composeLaw('', 19, { event, reward })
      assert.ok(text.length > 30)
      assert.ok(!((event === 'sale' || event === 'bottle') && law.reward === 'hour'))
      combinations.add(JSON.stringify(law))
    }
  assert.equal(combinations.size, 95)
})

test('The six bounded Nano Banana sheets cover exactly 128 unique subjects and accept no returned URLs', async (t) => {
  const world = await commissionWorld(ideas, undefined, 14)
  const cards = Array.from({ length: SHEET_COUNT }, (_, i) => sheetCards(world, i)).flat()
  assert.equal(cards.length, 128)
  assert.equal(new Set(cards.map((c) => c.bell)).size, 128)
  assert.equal(SHEET_COUNT * SHEET_CENTS, 84)
  assert.throws(() => sheetCards(world, 6))
  for (let i = 0; i < 6; i++) {
    const prompt = sheetPrompt(world, i)
    for (const c of sheetCards(world, i)) assert.ok(prompt.includes(c.name + ' — ' + c.subject))
    assert.ok(prompt.includes(world.design!.style!))
    assert.ok(ideas.every((phrase) => !prompt.includes(phrase)))
  }
  const requests: Request[] = []
  let data = 'data:image/png;base64,QUJDRA=='
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    requests.push(new Request(url, options))
    return Response.json({ choices: [{ message: { images: [{ image_url: { url: data } }] } }] })
  })
  await assert.rejects(paintSheet(world, 0, ''))
  const result = await paintSheet(world, 2, 'unit-test-token')
  assert.equal(result.mime, 'image/png')
  assert.equal(new TextDecoder().decode(result.bytes), 'ABCD')
  assert.equal(requests[0].redirect, 'manual')
  assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/chat/completions')
  const request = (await requests[0].json()) as { model: string; image_config: unknown }
  assert.equal(request.model, 'google/gemini-nano-banana-3')
  assert.deepEqual(request.image_config, { aspect_ratio: '3:2', image_size: '4K' })
  data = 'https://example.com/other-image.jpg'
  await assert.rejects(paintSheet(world, 5, 'unit-test-token'))
  assert.equal(requests.length, 2)
})

test('A writer that always chooses the first strategy still receives different legal draft plans', async () => {
  const menus = new Set<string>()
  const outcomes = new Set<string>()
  for (const seed of [101, 102, 103, 104]) {
    const schools = new Set<string>()
    const expected: string[] = []
    const w = await commissionWorld(
      ideas.slice(0, 2),
      {
        run: async (_, query) => {
          const input = JSON.parse(String(query.messages![1].content))
          const schema = (query as any).response_format.json_schema
          if (input.suggestions && input.pairs) {
            const allowed = schema.properties.strategies
            assert.deepEqual(allowed.required, Object.keys(routes))
            const selected = Object.fromEntries(
              Object.entries(routes).map(([code, options]) => {
                assert.deepEqual(
                  new Set(allowed.properties[code].enum),
                  new Set(options.map((o) => o[0])),
                )
                assert.equal(allowed.properties[code].enum[0], input.pairs[code][0][0])
                expected.push(code + ' · ' + input.pairs[code][0][1])
                return [code, input.pairs[code][0][0]]
              }),
            )
            menus.add(JSON.stringify(selected))
            return { response: { ...design, strategies: selected } }
          }
          schools.add(input.school)
          assert.equal(input.cards.length, 25)
          return { response: { cards: [] } }
        },
      },
      seed,
    )
    assert.equal(schools.size, 5)
    assert.deepEqual(w.design?.lanes, expected)
    outcomes.add(JSON.stringify(w.design?.lanes))
  }
  assert.equal(menus.size, 4)
  assert.equal(outcomes.size, 4)
})
