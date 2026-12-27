import test from 'node:test'
import assert from 'node:assert/strict'
import { applyScript } from '../src/bell/script'
import { compileCondition } from '../src/condition'
import { familyKey } from '../src/families'
import { cardRuleSegments } from '../src/rules'
import { readEdition } from '../src/originality'
import { Game } from '../src/bell/runtime'
import { beginBell } from '../src/bell'
import { compileFile, validatePlan } from '../src/designFile'
import { applyEdit, designTurn, openSet, type StudioState } from '../src/studioAgent'
import { readCall } from '../src/studioTools'
import { inventSet, review, writeFile, type Action } from '../src/director'
import { quality } from '../src/quality'
import { SCHOOLS } from '../src/world'
import { paintedBriefs, pricedRows, printBriefs, rows, plan } from './designer-fixture'

const { event, reward, ...rest } = plan
const pitch = {
  ...rest,
  illustrators: printBriefs,
  hook: 'How much can a lone singer carry?',
  tokens: plan.tokens.slice(1),
  tokenScenes: plan.tokenScenes.slice(1),
  families: [
    {
      name: 'Refrain',
      when: 'enter',
      condition: 'always',
      story: 'Each voice carries another across the water.',
    },
    {
      name: 'Cadence',
      when: 'attack',
      condition: 'always',
      story: 'The drums beat as the march begins.',
    },
  ],
}
function file() {
  return {
    ...openSet(['Radio choirs under moving ice'], 1404, 1),
    plan: { ...structuredClone(pitch), event: 'cards', reward: 'cards' },
    rows: SCHOOLS.flatMap((_, i) =>
      pricedRows(i).map((row, k) => {
        const fields = row.split('|')
        const ability = ['m1:heal', 'm1:drain', 'Haste;m2:heal', 'Haste;m2:drain'][k % 4]
        fields[4] = fields[3] === '-' ? ability + ';' + fields[4] : ability
        return fields.join('|')
      }),
    ),
  }
}
test('Fresh design, writing and review have no inherited store, creature offer quota or sample world', async () => {
  const s = openSet(['Tunnels that age in reverse'], 11)
  const prior = compileFile(file()).world!
  await designTurn(
    s,
    async (_, data, m, i, allowed) => {
      assert.deepEqual(allowed, ['design_edition'])
      assert.doesNotMatch(
        JSON.stringify(data),
        /Refrain|Radio choirs|Broken Chords|Deep Pearl|bottle|offer:/i,
      )
      assert.match(JSON.stringify(data), /attack.always/)
      assert.match(JSON.stringify(data), /condition expression/)
      return {
        ...pitch,
        illustrators: paintedBriefs,
        families: [{ ...pitch.families[0], condition: 'powers + grave >= lands' }],
      }
    },
    [prior],
  )
  const p = s.plan!
  const prompts = [
    inventSet(s.ideas, s.seed, true, s.artVersion, s.editionVersion),
    writeFile(p, 0, [], 'subject', true),
    review(p, [], {}, [], 0, true, s.editionVersion),
  ] as const
  assert.ok('vocabulary' in prompts[2])
  assert.deepEqual(prompts[0].vocabulary, prompts[2].vocabulary)
  assert.match(
    JSON.stringify(prompts[1]),
    /different powers among your creatures plus your discard pile size/,
  )
  assert.match(JSON.stringify(prompts[1]), /2R, 1RR and RRR/)
  assert.match(JSON.stringify(prompts[2]), /2R, 1RR and RRR/)
  assert.doesNotMatch(JSON.stringify(prompts), /bottle|offer:|design_world|hour token/i)
  const { world, issues } = compileFile(file())
  assert.deepEqual(issues, [])
  assert.equal(world?.extras?.length, 5)
  assert.equal(world?.bellLaw, undefined)
  assert.equal(
    world?.cards.some((c) => c.invocation),
    false,
  )
  assert.equal(new Set(world?.design?.preview).size, 3)
  assert.match(world!.cards[0].text, /Refrain — Once per turn, when this enters, gain 1 life/)
})
test('Mechanic names and syntax cannot smuggle code, an absent resource, or a one-card theme', () => {
  const f = file()
  const one = (when: string) => ({ ...f.plan, families: [{ ...pitch.families[0], when }] })
  for (const timing of ['constructor', '__proto__', 'custom', 'toString'])
    assert.throws(() => validatePlan(one(timing)))
  assert.throws(
    () =>
      validatePlan({ ...f.plan, families: [pitch.families[0], { ...pitch.families[0], name: 'Other' }] }),
    /distinct/,
  )
  f.rows[0] = f.rows[0].replace('m1:heal', 'm3:draw')
  f.rows[1] = f.rows[1].replace('m1:drain', 'enter:bottle')
  f.rows[2] = f.rows[2].replace('Crab|2/1|Haste;', 'Artifact|-|')
  assert.deepEqual(
    compileFile(f).issues.map((i) => i.slot),
    [1, 2, 3],
  )
  const thin = file()
  thin.rows = thin.rows.map((r, i) => (i === 0 ? r : r.replace('m1:', 'enter:')))
  assert.match(compileFile(thin).issues[0].problem, /two commons/)
  assert.throws(() =>
    readCall(
      ['refine'],
      [
        {
          function: {
            name: 'refine',
            arguments: JSON.stringify({ note: 'ok', event: 'solo', lanes: plan.lanes }),
          },
        },
      ],
    ),
  )
})
test('Two copies, one condition and a simultaneous loss obey the printed trigger once per source per turn', () => {
  const f = file()
  f.plan.families[0] = { ...f.plan.families[0], when: 'loss', condition: 'behind' }
  const w = compileFile(f).world!
  const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(w.extras![0]) })
  const g = new Game(beginBell(seat('a'), seat('b'), w), w)
  const [p, q] = g.d.sides
  const a = g.token(p, 1),
    b = g.token(p, 1)
  g.remove([g.token(p, 3)], 'die')
  assert.equal(g.d.pending.length, 0)
  p.life = q.life - 1
  g.remove([g.token(q, 3)], 'die')
  assert.equal(g.d.pending.length, 0)
  g.remove([g.token(p, 3), g.token(p, 4)], 'die')
  g.remove([g.token(p, 3)], 'die')
  assert.deepEqual(
    g.d.pending.map((x) => x.source.id),
    [a.id, b.id],
  )
  assert.match(w.cards[0].text, /if you have less life than your opponent/)
  assert.throws(() => applyScript(w.cards[0], 'm1:draw;m1:drain', w))
})
test('Renaming or reordering the mechanics cannot fool the cross-set comparison', () => {
  const f = file(),
    w = compileFile(f).world!
  f.plan.families.reverse().forEach((v, i) => (v.name = 'Voice ' + i))
  f.rows = f.rows.map((r) => r.replace(/m([12]):/, (_, d) => (d === '1' ? 'm2:' : 'm1:')))
  const match = () => quality(compileFile(f).world!, [w]).overlap[1]
  assert.equal(match().sameLaw, true)
  assert.equal(match().scriptPatterns, 120)
  f.plan.families[0].condition = 'behind'
  assert.equal(match().sameLaw, false)
  assert.equal(match().scriptPatterns, 60)
})
test('A saved experiment can revise whole mechanics, compare like seeds, undo, and publish only after a retest', async () => {
  let s: StudioState = file()
  const original = structuredClone(s.plan)
  const edit: Action = {
    tool: 'refine',
    note: 'Make the singer care about a close race.',
    lanes: plan.lanes,
    families: [{ ...pitch.families[0], condition: 'behind' }, pitch.families[1]],
  }
  assert.throws(() => applyEdit(s, { ...edit, families: [], changes: [[1, s.rows[1]]] }))
  assert.deepEqual(s.plan, original)
  assert.match(s.rows[0], /^Shrimp 1\|/)
  const turn = async (a: Action) => {
    const w = await designTurn(
      s,
      async (_, data: any, m, i, allowed) => {
        assert.ok(allowed?.includes(a.tool))
        assert.equal(data.feedback.simulation.openingPack.length, 15)
        assert.equal(data.feedback.simulation.colorsWithoutMirrors.length, 5)
        if (a.tool === 'restore') {
          assert.equal(data.feedback.beforeRevision.seed, data.feedback.simulation.seed)
          assert.ok(data.feedback.beforeRevision.mechanisms[0].slots > 1)
          assert.equal(data.feedback.beforeRevision.colorsWithoutMirrors.length, 5)
        }
        return a
      },
      [],
      undefined,
      32,
    )
    s = JSON.parse(JSON.stringify(s))
    return w
  }
  await turn(edit)
  assert.equal(s.plan!.families![0].condition, 'behind')
  await turn({ tool: 'restore', note: 'Keep the original timing.' })
  assert.deepEqual(s.plan, original)
  assert.equal(s.revised, false)
  await turn({ ...edit, families: undefined, changes: [[1, s.rows[0].replace('Shrimp 1', 'Old Aria')]] })
  await turn({ tool: 'playtest', note: 'Check new pools.' })
  assert.notEqual(s.testSeed, s.seed)
  const tested = await turn({ tool: 'publish', note: 'Both mechanics fired across many cards.' })
  assert.equal(tested?.cards[0].name, 'Old Aria')
  assert.equal(s.previous, undefined)
})

test('Scene writers get the story without the lead palette, while saved chapter calls replay unchanged', async () => {
  for (const legacy of [true, false]) {
    const s = file()
    const plan = s.plan
    if (legacy) {
      s.format = 'cards'
      delete s.sceneDirection
      Reflect.deleteProperty(plan, 'illustrators')
    }
    const before = structuredClone(plan)
    s.rows = []
    await designTurn(
      s,
      async (_stage, data, _max, _images, _allowed, instructions) => {
        const request = JSON.parse(JSON.stringify(data))
        if (legacy) {
          assert.equal(instructions, undefined)
          const { session, ...chapter } = request
          assert.deepEqual(chapter, JSON.parse(JSON.stringify(writeFile(plan, 0))))
          assert.equal(request.set.style, plan.style)
        } else {
          assert.match(instructions!, /Leave medium, light and palette/)
          assert.doesNotMatch(instructions!, /Describe art through medium/)
          assert.equal(request.set.lore, plan.lore)
          assert.deepEqual(request.set.tokens, plan.tokens)
          assert.deepEqual(request.set.motifs, plan.motifs)
          for (const key of ['style', 'process', 'spot', 'tokenScenes', 'illustrators'])
            assert.ok(!(key in request.set))
          assert.match(request.return, /Leave medium, light and palette/)
        }
        return { rows: legacy ? rows(0) : pricedRows(0), note: 'First color complete.' }
      },
      [],
    )
    assert.equal(s.rows.length, 24)
    assert.deepEqual(s.plan, before)
  }
})

test('A new file owns every colored requirement, including repeated symbols and fully generic prices', () => {
  const f = file()
  const change = (j: number, price: string) => {
    const fields = f.rows[j].split('|')
    fields[1] = price
    f.rows[j] = fields.join('|')
  }
  const costs = ['3', '2R', '1RR', 'RRR', '8', 'RRRRRRRR']
  costs.forEach((s, j) => change(j, s))
  change(22, '1RRU')
  change(23, 'RGG')
  change(72, 'BB')
  const { world: w, issues } = compileFile(f)
  assert.deepEqual(issues, [])
  assert.deepEqual(
    w!.cards.slice(0, 4).map((c) => [c.cost, c.symbols]),
    [
      [3, []],
      [3, ['Ember']],
      [3, ['Ember', 'Ember']],
      [3, ['Ember', 'Ember', 'Ember']],
    ],
  )
  assert.deepEqual(w!.cards[22].symbols, ['Ember', 'Ember', 'Tide'])
  assert.equal(w!.cards[22].cost, 4)
  assert.deepEqual(w!.cards[23].symbols, ['Ember', 'Bloom', 'Bloom'])
  assert.deepEqual(w!.cards[72].symbols, ['Dusk', 'Dusk'])
  assert.equal(w!.cards[5].symbols!.length, 8)
  const bad = [
    '',
    '0',
    '00',
    '0R',
    '01R',
    'R2',
    '1 R',
    '2r',
    'B',
    '1RU',
    '1E',
    '+1',
    '2.0',
    '8R',
    'RRRRRRRRR',
    '1e0',
  ]
  bad.forEach((s, j) => change(j, s))
  change(22, 'RR')
  change(23, 'RGB')
  change(46, '4')
  const broken = compileFile(f)
  assert.equal(broken.world, undefined)
  assert.deepEqual(
    broken.issues.map((x) => x.slot),
    [...bad.map((_, i) => i + 1), 23, 24, 48],
  )
})

test('Paid numeric chapters keep old cost semantics across resumes and edits', () => {
  const f = file()
  f.format = 'cards'
  Reflect.deleteProperty(f.plan, 'illustrators')
  f.rows = f.rows.map((r) => r.replace(/\|[1RUGBW]+\|/, '|3|'))
  f.rows[1] = f.rows[1].replace('|3|', '|5|')
  for (const s of [f, JSON.parse(JSON.stringify(f))]) {
    const { world: w, issues } = compileFile(s)
    assert.deepEqual(issues, [])
    assert.deepEqual(w!.cards[0].symbols, ['Ember'])
    assert.deepEqual(w!.cards[1].symbols, ['Ember', 'Ember'])
    assert.deepEqual(w!.cards[22].symbols, ['Ember', 'Tide'])
    assert.equal(w!.cards[22].cost, 3)
    assert.equal(w!.design!.independentArt, undefined)
  }
})

test('New art direction must be complete, original and distinct before commissioning', () => {
  const f = file()
  for (const bad of [
    undefined,
    [],
    printBriefs.slice(0, 5),
    Array(6).fill('Collage.'),
    [...printBriefs.slice(1), 'in the style of a painter'],
    [...printBriefs.slice(1), '  '],
  ]) {
    assert.throws(
      () => compileFile({ ...f, plan: { ...f.plan, illustrators: bad } }),
      /illustration brief/,
    )
  }
})

test('Each chapter writes for the hand that paints each of its 24 rows. Earlier leases keep the old request.', async () => {
  const { sheetCards, sheetPrompt } = await import('../src/gamemasterArt')
  for (const seed of [0, 11, 1404, 0xffffffff]) {
    const f = { ...file(), seed }
    const w = compileFile(f).world!
    assert.equal(w.design?.artVersion, 3)
    const instruction = inventSet(f.ideas, seed, true, f.artVersion).contract.illustrators!
    assert.match(instruction, /Classic fantasy and science fiction trading card/)
    assert.match(instruction, /No textile/)
    assert.match(instruction, /charcoal/)
    const prior = compileFile({ ...f, artVersion: 2 }).world!
    assert.doesNotMatch(sheetPrompt(prior, 0), /Classic fantasy/)
    assert.match(sheetPrompt(prior, 0), /sole author/)
    for (let sheet = 0; sheet < 6; sheet++) {
      const text = sheetPrompt(w, sheet)
      assert.match(text, /Classic fantasy and science fiction trading card/)
      assert.match(text, /No textile/)
      assert.ok(text.includes(printBriefs[sheet]))
    }
    for (const [i] of SCHOOLS.entries()) {
      const chapter = writeFile(f.plan, i, [], 'subject', true, seed, f.artVersion)
      assert.match(chapter.artTask!, /classic fantasy/)
      assert.match(chapter.artTask!, /unexpected witness/)
      const assignments = chapter.artAssignments!
      assert.equal(assignments.length, 5)
      for (const [j, assignment] of assignments.entries()) {
        assert.equal(assignment.hand, printBriefs[j])
        assert.deepEqual(
          assignment.rows,
          sheetCards(w, j)
            .filter((c) => Math.floor((c.bell! - 1) / 25) === i)
            .map((c) => c.bell! - 25 * i),
        )
      }
    }
    const prompt = sheetPrompt(w, 0)
    assert.ok(prompt.includes(sheetCards(w, 0)[0].subject!))
    assert.ok(!prompt.includes(w.name))
    const direction = 'A single mitten reaching out from under the avalanche'
    w.cards[0].subject = 'Three reckless couriers advancing through a snowstorm'
    const n = w.cards[0].bell!
    assert.throws(() => sheetPrompt(w, 5, [n]), /Missing repaint/)
    const reshoot = sheetPrompt(w, 5, [n], { [n]: direction })
    assert.ok(reshoot.includes(direction))
    assert.ok(!reshoot.includes(w.cards[0].subject!))
    delete f.artVersion
    const old = compileFile(f).world!
    assert.ok(sheetPrompt(old, 0).includes('Illustrate ' + old.name))
    assert.equal(writeFile(f.plan, 0, [], 'subject', true).artAssignments, undefined)
  }
})

test('New sets distribute their legends across color chapters and require all four through revision', async () => {
  const f = file()
  const s = { ...f, rows: [] as string[] }
  const highlights: string[] = []
  for (const [i] of SCHOOLS.entries()) {
    await designTurn(
      s,
      async (_, request: any) => {
        highlights.push(request.highlight)
        return { rows: f.rows.slice(i * 24, i * 24 + 24) }
      },
      [],
    )
  }
  const { world, issues } = compileFile(s)
  assert.deepEqual(issues, [])
  const types = ['Artifact', 'Land', 'Enchantment', 'Creature']
  for (const [i, type] of types.entries()) {
    assert.ok(highlights.some((h) => h.includes('Legendary ' + type)))
    const j = i * 24 + 20
    const card = world!.cards[j]
    assert.equal(card.rarity, 'rare')
    if (type !== 'Creature') {
      assert.equal(card.subtype, 'Legendary ' + type)
      assert.equal(card.kind, 'spell')
      assert.deepEqual([card.power, card.health], [0, 0])
      assert.ok(card.script!.rules.length)
      assert.equal(card.cost, [3, 0, 3][i])
      assert.deepEqual(card.symbols, i === 2 ? ['Bloom', 'Bloom'] : [])
      if (type === 'Land') assert.match(card.text, /^Exhaust → Add one blue mana.*exhaust this/)
    }
    const changed = file()
    changed.rows[j] = rows(i)[20]
    assert.match(compileFile(changed).issues[0].problem, new RegExp('Legendary ' + type))
    delete changed.requireLegends
    assert.deepEqual(compileFile(changed).issues, [])
  }
})

test('Legendary noncreatures reject creature stats, illegal costs and invalid abilities', () => {
  for (const [i, field, invalid] of [
    [0, 3, '1/1'],
    [2, 3, '0/1'],
    [1, 3, '1/2'],
    [1, 1, 'U'],
    [0, 1, '0'],
    [2, 1, 'R'],
    [1, 4, ''],
    [0, 4, 'attack:heal'],
    [2, 4, 'Flying'],
  ] as const) {
    const f = file()
    const j = i * 24 + 20
    const parts = f.rows[j].split('|')
    parts[field] = invalid
    f.rows[j] = parts.join('|')
    assert.deepEqual(
      compileFile(f).issues.map((v) => v.slot),
      [i * 25 + 21],
    )
  }
})

function newFile() {
  const f = file()
  f.editionVersion = 2
  f.plan.illustrators = paintedBriefs
  f.plan.families[0].condition = 'powers + grave > foe.creatures'
  f.plan.families[1].condition = 'hand < lands | tapped >= 3'
  return f
}

test('A saved composition checks current totals from the printed perspective and fires once per source', () => {
  const { world, issues } = compileFile(newFile())
  assert.deepEqual(issues, [])
  const w = readEdition(JSON.stringify(world))
  const trigger =
    'Once per turn, when this enters, if the number of different powers among your creatures plus your discard pile size is greater than your opponent’s creature count'
  const card = w.cards[0]
  assert.equal(card.text, 'Refrain — ' + trigger + ', gain 1 life.')
  assert.deepEqual(cardRuleSegments(card, w)[0], {
    kind: 'family',
    name: 'Refrain',
    trigger,
    effect: 'gain 1 life.',
  })
  const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(w.extras![0]) })
  const g = new Game(beginBell(seat('a'), seat('b'), w), w)
  const [p, q] = g.d.sides
  g.token(q, 3)
  g.token(p, 3)
  g.token(p, 1)
  assert.equal(g.d.pending.length, 0, 'two equal powers count only once')
  g.mill(p, 1)
  const both = compileCondition('grave > 0 & life <= foe.life')!
  assert.ok(both.matches(g, p))
  p.life++
  assert.equal(both.matches(g, p), false)
  assert.equal(both.matches(g, q), false)
  const source = g.token(p, 1)
  g.emit({ kind: 'enter', p, units: [source] })
  assert.deepEqual(
    g.d.pending.map((t) => t.source.id),
    [source.id],
  )
  const alternate = compileCondition(w.design!.families![1].condition)!
  assert.equal(alternate.matches(g, p), false)
  p.field.forEach((u) => {
    u.tapped = true
  })
  assert.equal(alternate.matches(g, p), true)
  assert.equal(alternate.matches(g, q), false)
})

test('Only bounded public comparisons can become new conditions, including during revisions', () => {
  const f = newFile()
  const original = structuredClone(f.plan)
  for (const condition of [
    'always',
    'behind',
    'life<life',
    '1=1',
    'hand==3',
    'foe.hand.name=2',
    'constructor=3',
    'powers>20+100',
    'life=3|lands=1&grave>2',
    'life + = hand',
    'power=NaN',
    'life>0;draw',
    'marked+marked+marked+marked>2',
    'hand'.repeat(26),
  ]) {
    const families = [{ ...f.plan.families[0], condition }]
    assert.throws(() => applyEdit(f, { tool: 'refine', note: 'test', families }), /valid comparisons/)
    assert.deepEqual(f.plan, original)
  }
  const { world } = compileFile(f)
  assert.ok(world)
  const first = f.plan.families[0]
  const key = familyKey(first)
  first.name = 'Different name'
  first.condition = 'foe.creatures<grave+powers'
  assert.equal(familyKey(first), key)
  assert.match(compileFile(f, [world]).issues[0].problem, /repeats a recent trigger/)
  first.condition = 'foe.creatures=grave+powers'
  assert.notEqual(familyKey(first), key)
  f.plan.families[1].condition = 'hand < lands & tapped >= 3'
  assert.deepEqual(compileFile(f, [world]).issues, [])
  f.rows = f.rows.map((r) => r.replace('Haste;', ''))
  assert.match(compileFile(f).issues[0].problem, /evergreen/)
})

test('Older jobs retain paid prompts and media. Fresh plans reject craft directions before illustration', async () => {
  const legacy = openSet(['Radio choirs'], 7, 1)
  await designTurn(
    legacy,
    async (_, input: any) => {
      const { session, printProcesses, ...request } = input
      assert.deepEqual(request, inventSet(legacy.ideas, 7, true, 3))
      assert.equal(typeof request.vocabulary.condition, 'object')
      return pitch
    },
    [],
  )
  assert.deepEqual(legacy.plan!.illustrators, printBriefs)
  const f = newFile()
  for (const medium of [
    'Wool appliqué',
    'Appliqué',
    'Quilting',
    'Felt collage',
    'Tapestry',
    'Silk embroidery',
  ]) {
    f.plan.illustrators = [...paintedBriefs.slice(0, 5), medium + '. A moon over the shore.']
    assert.throws(() => compileFile(f), /textile or craft/)
  }
  f.plan.illustrators = [
    ...paintedBriefs.slice(0, 5),
    'Transparent oils. In a crowd, look for the child in the wool coat.',
  ]
  assert.deepEqual(compileFile(f).issues, [])
})

test('New plans reject craft media and directions even after a painted medium label', async () => {
  for (const brief of [
    'Macramé. Build the image with knotted cords.',
    'Cross-stitch. Sew the scene onto a mesh grid.',
    'Oil. Render every figure in cut paper.',
    'Gouache. Use a cross‑stitch treatment for the sky.',
    'Watercolor. Give the whole scene a craft treatment.',
    'Quilt. Piece together the shapes of the hills.',
    'Tempera. Build the hills from quilted shapes.',
    'Oils. Render the landscape as a quilt.',
  ]) {
    const s = openSet(['A river in winter'], 7)
    const p = newFile().plan
    p.illustrators = [...paintedBriefs.slice(0, 5), brief]
    await assert.rejects(
      designTurn(s, async () => p, []),
      /textile or craft/,
      brief,
    )
    assert.equal(s.plan, undefined)
  }
})

test('A painted scene may depict a quilt without using quilting as its medium', () => {
  const f = newFile()
  f.plan.illustrators = [...paintedBriefs.slice(0, 5), 'Gouache. A child sleeps under a quilt.']
  assert.deepEqual(compileFile(f).issues, [])
})
