import assert from 'node:assert/strict'
import test from 'node:test'
import { bellWorld } from '../src/bellSet'
import { beginBell, bellView, fightBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { settle } from '../src/bell/turn'
import { castOf, lawExample } from '../src/bell/words'
import { commissionWorld, sheetCards, sheetPrompt } from '../src/gamemaster'
import { composition, sceneRegistry } from '../src/gamemasterScenes'
import { proofTiles, samples } from '../src/proofArt'
import { SCHOOLS, type World } from '../src/world'
import catalog from '../src/themeArt.json'

const train = ['A midnight train', 'Hunted by fox gods', 'The last sun']
const proposal = {
  law: 'Full Steam',
  event: 'raid',
  reward: 'discount',
  scout: 'Haste',
  tokens: ['Sun Coal', 'Ember Cub', 'Brass Jack'],
  alternatives: ['grow', 'study', 'bank', 'drain', 'summon'],
}
const author = { run: async () => ({ response: structuredClone(proposal) }) }
function game(w: World) {
  const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(w.extras![0]) })
  const d = beginBell(seat('A'), seat('B'), w)
  const [p, q] = d.sides
  d.phase = 'First main'
  d.turn = 4
  p.kept = q.kept = true
  const g = new Game(d, w)
  const add = (n: number) => {
    const u = g.object({ id: '', owner: p.id, n })
    p.field.push(u)
    return u
  }
  return { g, d, p, q, add }
}

test('The promo recipe does not prescribe a recurring cast, backdrop, or a 1/1 flier to the writer', async () => {
  const prompts: string[] = []
  const w = await commissionWorld(
    train,
    {
      run: async (_, r) => {
        prompts.push(JSON.stringify(r))
        return author.run()
      },
    },
    931,
  )
  assert.deepEqual(castOf(w), proposal.tokens)
  assert.doesNotMatch(prompts.join(' '), /\b(?:hours?|moths?|porters?)\b/i)
  assert.match(w.ruleText, /next spell/)
  assert.ok(w.cards.some((c) => c.text.includes('Ember Cubs')))
  assert.match(w.extras![5].text, /all your Sun Coals/)
  assert.ok(w.cards.some((c) => c.text.includes('a Brass Jack')))
  for (const school of SCHOOLS) {
    const chosen = w.cards.filter((c) => c.school === school && c.invocation)
    assert.equal(chosen.length, 3)
    assert.equal(new Set(chosen.map((c) => c.invocation)).size, 3)
    assert.ok(chosen.some((c) => c.rarity === 'common'))
    assert.ok(chosen.every((c) => c.text.startsWith('Full Steam') && c.invocation !== 'discount'))
  }
  for (let i = 0; i < 5; i++) {
    const set = sheetCards(w, i)
    assert.equal(new Set(set.map((c) => composition(c.bell!, w.seed))).size, 24)
    assert.doesNotMatch(sheetPrompt(w, i), /monumental subject filling|moths?|porters?/i)
  }
  const { p, g, d } = game(w)
  const cub = g.token(p, 127)
  assert.ok(g.has(cub, 'Haste'))
  assert.ok(!g.has(cub, 'Flying'))
  const face = bellView(d, p.id, w).me.field[0]
  assert.deepEqual(face.traits, ['Haste'])
  assert.equal(face.sick, false)
  const bell = bellWorld(),
    old = game(bell)
  assert.ok(old.g.has(old.g.token(old.p, 127), 'Flying'))
  assert.deepEqual(castOf(bell), ['Hour', 'Moth', 'Porter'])
})

test('Recent tables cool down event, token names, bodies and library paintings even after an identical proposal', async () => {
  const history: World[] = []
  for (let i = 0; i < 3; i++) {
    const w = await commissionWorld(train, author, 931, history)
    for (const prev of history) {
      assert.notEqual(w.bellLaw!.event, prev.bellLaw!.event)
      assert.notEqual(w.design!.style, prev.design!.style)
      assert.ok(castOf(w).every((n) => !castOf(prev).includes(n)))
      assert.notEqual(w.extras![6].keyword, prev.extras![6].keyword)
      assert.notEqual(w.extras![7].text, prev.extras![7].text)
      const prior = new Set(prev.cards.map((c) => c.illustration))
      assert.ok(w.cards.filter((c) => prior.has(c.illustration)).length < 3)
    }
    history.unshift(w)
  }
})

test('Fallback art matches the token noun and never inherits Bell tokens on unrelated player ideas', async () => {
  for (const [i, idea] of [
    'Skeleton bakers in a desert',
    'The deep sea',
    'A musical garden',
    'Caravan of glass',
    'Mushroom royalty',
    'Mechanical islands',
    'Racing glaciers',
    'Pirate circus',
  ].entries()) {
    const w = await commissionWorld(
      [idea],
      {
        run: async () => ({
          response: {
            tokens: ['Hour', 'Moth', 'Porter'],
            tokenScenes: [
              'Hour falls through a new opening in the clock',
              'Moth dives towards an open window in the rafters',
              'Porter stands on the bow of a sinking ship',
            ],
          },
        }),
      },
      i,
    )
    for (const c of [...w.cards, ...w.extras!]) {
      assert.doesNotMatch(
        [c.name, c.text, c.subject, c.subtype].join(' '),
        /\b(?:moths?|hours?|porters?)\b/i,
      )
      if (c.bell! < 126) continue
      const painting = catalog.find((a) => a.id === c.illustration)!
      const noun = c.name.toLowerCase().split(' ').at(-1)!
      assert.ok(
        (painting.subject.toLowerCase() + ' ' + painting.tags).split(' ').includes(noun),
        c.name + ' → ' + painting.subject,
      )
    }
  }
})

test('The action and the set piece both matter across chapter boundaries', () => {
  const fresh = sceneRegistry()
  assert.ok(fresh('A lion in front of a crimson locomotive'))
  assert.ok(!fresh('Rabbit before the crimson locomotive'))
  assert.ok(!fresh('A LION, in front of a crimson locomotive.'))
  assert.ok(fresh('Hare crossing an expanse of broken ice'))
  assert.ok(fresh('An eclipse cuts across a lion in profile'))
})
test('Visual proofs catch a central actor swap, including after a sheet lease resumes', () => {
  const rgb = new Uint8Array(60 * 40 * 3)
  const fill = (slot: number, base: number, center: number) => {
    for (let y = 0; y < 10; y++)
      for (let x = 0; x < 10; x++) {
        const start = ((Math.floor(slot / 6) * 10 + y) * 60 + (slot % 6) * 10 + x) * 3
        rgb.fill(x > 2 && x < 7 && y > 2 && y < 7 ? center : base, start, start + 3)
      }
  }
  fill(0, 30, 130)
  fill(1, 31, 50)
  fill(2, 160, 220)
  const history: string[] = []
  assert.deepEqual(proofTiles(history, samples(rgb), 3), [true, false, true])
  const resumed = JSON.parse(JSON.stringify(history))
  assert.deepEqual(proofTiles(resumed, samples(rgb), 3), [false, false, false])
  assert.equal(resumed.length, 2)
  assert.deepEqual(samples(new Uint8Array(5)), [])
})

test('An attack offers the usual reward or a creature ability once, across a serialized multiplayer choice', async () => {
  const w = await commissionWorld(train, author, 85)
  const { p, q, g, d, add } = game(w)
  const c = w.cards.find((c) => c.invocation === 'grow')!
  const grow = add(c.bell!),
    u = add(127)
  g.emit({ kind: 'attack', p, units: [u] })
  assert.ok(!p.law)
  const attackers = [u, add(128)]
  g.emit({ kind: 'attack', p, units: attackers })
  g.emit({ kind: 'attack', p, units: attackers })
  settle(g)
  const saved = JSON.parse(JSON.stringify(d))
  const mine = bellView(saved, p.id, w)
  assert.ok(mine.me.lawUsed && !mine.foe.lawUsed)
  assert.equal(mine.legal.filter((m) => m.label.includes('Full Steam')).length, 2)
  assert.deepEqual(bellView(saved, q.id, w).legal, [])
  const choice = mine.legal.find((m) => m.label.includes('+1/+1 counter'))!
  assert.equal(choice.card?.id, c.id)
  assert.equal(choice.source, u.id)
  fightBell(saved, p.id, { type: 'bell', index: choice.index }, w)
  assert.equal(new Game(saved, w).unit(grow.id)!.counters, 1)
  assert.equal(saved.sides[0].nextReduction, 0)
})
test('A removed reward recipient cannot redirect its bonus to a replacement with the same name', async () => {
  const w = await commissionWorld(train, author, 85)
  const { p, g, d, add } = game(w)
  const grow = add(w.cards.find((c) => c.invocation === 'grow')!.bell!)
  g.emit({ kind: 'attack', p, units: [grow, add(127)] })
  const group = d.pending.find((s) => s.opts[0].mode === 'world-law')!
  g.queue(
    group,
    group.opts.find((o) => o.data?.[0] === 'grow')!,
  )
  g.remove([grow], 'exile')
  const replacement = add(grow.n)
  g.finish(d.stack.pop()!)
  assert.equal(replacement.counters, 0)
  assert.equal(p.nextReduction, 0)
  assert.equal(p.law, true)
})
test('Study keeps the bottom choice private and retains it through reconnect', async () => {
  const w = await commissionWorld(
    train,
    { run: async () => ({ response: { ...proposal, event: 'muster', reward: 'study' } }) },
    85,
  )
  const { p, q, g, d } = game(w)
  p.hand[3].n = 10
  g.token(p, 126)
  assert.ok(!p.law)
  g.token(p, 127)
  settle(g)
  const saved = JSON.parse(JSON.stringify(d))
  const me = bellView(saved, p.id, w)
  const them = bellView(saved, q.id, w)
  assert.match(me.prompt, /Bottom one/)
  assert.equal(me.legal.length, 8)
  assert.equal(them.legal.length, 0)
  const id = me.hand[3].id
  assert.ok(!JSON.stringify(them).includes('"' + id + '"'))
  fightBell(saved, p.id, { type: 'bell', index: me.legal.find((m) => m.source === id)!.index }, w)
  assert.equal(saved.sides[0].library.at(-1).n, 10)
  assert.ok(!new Game(saved, w).find(id), 'A zone change retires the original hand reference')
  assert.equal(saved.sides[0].hand.length, 7)
})
test('Blocking, a big arrival and a noncreature cast award only the correct side and respect the trigger condition', async () => {
  for (const event of ['guard', 'titan', 'craft']) {
    const w = await commissionWorld(
      train,
      { run: async () => ({ response: { ...proposal, event, reward: 'bank' } }) },
      90,
    )
    const { p, q, d, g, add } = game(w)
    assert.match(lawExample(w), /colorless mana/)
    const u = add(127)
    const spell = {
      kind: 'spell' as const,
      controller: p.id,
      id: 'cast',
      label: 'Cast',
      source: { id: 's', n: 1, owner: p.id },
      second: false,
      hour: false,
    }
    g.emit({ p, kind: 'cast', spell, units: [] })
    g.emit({ p, kind: 'enter', units: [u] })
    assert.equal(p.law, false)
    if (event === 'guard') g.emit({ p, kind: 'block', units: [u] })
    if (event === 'titan') {
      u.counters = 3
      g.emit({ p, kind: 'enter', units: [u] })
    }
    if (event === 'craft')
      g.emit({ p, kind: 'cast', spell: { ...spell, source: { ...spell.source, n: 9 } }, units: [] })
    assert.ok(p.law && !q.law)
    const group = d.pending.find((g) => g.opts[0].mode === 'world-law')!
    g.queue(group, group.opts[0])
    g.finish(d.stack.pop()!)
    assert.equal(p.field.filter((c) => c.n === 126).length, 1)
    assert.ok(!d.pending.some((g) => g.opts[0].mode === 'world-law'))
  }
})
test('Every preview names a playable alternative and leaves complete sentences for the two third-person effects', async () => {
  const w = await commissionWorld(train, author, 931)
  const c = w.cards.find((c) => c.id === w.design!.preview![0])!
  w.bellLaw!.reward = 'heal'
  c.invocation = 'discount'
  assert.match(
    lawExample(w),
    /may pay 1 less mana for your next spell this turn .*instead of gaining life/,
  )
  c.invocation = 'drain'
  assert.match(lawExample(w), /may make your opponent lose 1 life instead of gaining life/)
})

test('Setting a custom rule never replaces the default option, even with multiple eligible creatures', async () => {
  const w = await commissionWorld(train, author, 931)
  const { p, g, add, d } = game(w)
  const a = add(w.cards.find((c) => c.invocation === 'ready')!.bell!)
  const b = add(w.cards.find((c) => c.invocation === 'grow')!.bell!)
  g.emit({ kind: 'attack', p, units: [a, b] })
  const group = d.pending.find((s) => s.opts[0].mode === 'world-law')!
  assert.equal(group.opts.length, 3)
  assert.deepEqual(group.opts[0].data, ['discount'])
  g.queue(group, group.opts[0])
  g.finish(d.stack.pop()!)
  assert.equal(p.nextReduction, 1)
  assert.equal(b.counters, 0)
  assert.equal(p.law, true)
})
test('The writer can use a concrete noun from each player without reciting their exact first words', async () => {
  const ideas = [
    'Octopuses blow glass under a sea of abandoned instruments',
    'Runaway shadows holding their own election',
  ]
  const result = await commissionWorld(
    ideas,
    {
      run: async (_, query) => {
        const brief = JSON.parse(query.messages![1].content as string)
        if (brief.suggestions)
          return {
            response: {
              name: 'Ballot of the Deep',
              lore: 'An octopus is counting votes in the shipwreck. Someone has already voted twice in this election.',
              tokens: ['Ballot Pearl', 'Ink Minnow', 'Reef Bailiff'],
              tokenScenes: [
                'Ballot Pearl glows',
                'Ink Minnow darts forward',
                'Reef Bailiff hauls a whale from a flooded courthouse',
              ],
            },
          }
        return {
          response: {
            cards: [
              '1|The Octopus Run|A glowing creature jumps high|Magic and wonder',
              '2|Tide Instant|A shadow slips out through a cracked crystal window|Nothing here lives beyond the first sunrise.',
              '3|Tide Collector|Octopus offers an ink ballot to the lighthouse keeper|Her ninth signature made the whole reef gasp.',
            ],
          },
        }
      },
    },
    19,
  )
  assert.equal(result.name, 'Ballot of the Deep')
  assert.match(result.lore, /shipwreck/)
  const cards = [...result.cards, ...result.extras!]
  assert.doesNotMatch(
    cards.flatMap((c) => [c.name, c.subject, c.flavor]).join(' | '),
    /octopuse\b|Tide Instant|A glowing creature|Magic and wonder|Ink Minnow Ink Minnow|Reef Bailiff Reef Bailiff/i,
  )
  assert.match(cards.find((c) => c.bell === 1)!.subject!, /octopus/i)
  assert.match(cards.find((c) => c.bell === 3)!.subject!, /ink ballot/)
  assert.match(cards.find((c) => c.bell === 128)!.subject!, /whale/)
  const disconnected = await commissionWorld(
    ideas,
    {
      run: async () => ({
        response: {
          name: 'Desert Music',
          lore: 'A dune swallows the final glass violin. An octopus swims alone.',
        },
      }),
    },
    19,
  )
  assert.notEqual(disconnected.name, 'Desert Music')
})

test('Fallback chapters vary the writing across schools even when the model supplies generic job titles', async () => {
  const w = await commissionWorld(
    ['Glass octopuses', 'Runaway shadows'],
    { run: async () => ({ response: { factions: ['Archer', 'Bard', 'Smith', 'Hunter', 'Scholar'] } }) },
    931,
  )
  assert.ok(w.design!.factions!.every((group) => group.includes(' ')))
  const cards = [...w.cards, ...w.extras!]
  assert.equal(new Set(cards.map((c) => c.flavor)).size, 128)
  const patterns = cards.map((c) => c.flavor!.replaceAll(/\b[A-Z][a-z]+\b/g, '*'))
  assert.ok(new Set(patterns).size >= 122)
  assert.doesNotMatch(patterns.join(' '), /[@#%]/)
})
