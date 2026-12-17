import test from 'node:test'
import assert from 'node:assert/strict'
import { applyScript } from '../src/bell/script'
import { Game } from '../src/bell/runtime'
import { beginBell } from '../src/bell'
import { compileFile, validatePlan } from '../src/designFile'
import { applyEdit, designTurn, openSet, type StudioState } from '../src/studioAgent'
import { readCall } from '../src/studioTools'
import { inventSet, review, writeFile, type Action } from '../src/director'
import { quality } from '../src/quality'
import { SCHOOLS } from '../src/world'
import { rows, plan } from './designer-fixture'

const { event, reward, ...rest } = plan
const pitch = {
  ...rest,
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
    ...openSet(['Radio choirs under moving ice'], 1404),
    plan: { ...structuredClone(pitch), event: 'cards', reward: 'cards' },
    rows: SCHOOLS.flatMap((_, i) =>
      rows(i).map((row, k) => {
        const fields = row.split('|')
        fields[4] = ['m1:heal', 'm1:drain', 'Haste;m2:heal', 'Haste;m2:drain'][k % 4]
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
      assert.deepEqual(allowed, ['design_set'])
      assert.doesNotMatch(
        JSON.stringify(data),
        /Refrain|Radio choirs|Broken Chords|Deep Pearl|bottle|offer:/i,
      )
      assert.match(JSON.stringify(data), /attack.always/)
      return pitch
    },
    [prior],
  )
  const p = s.plan!
  const prompts = [inventSet(s.ideas, s.seed), writeFile(p, 0), review(p, [], {}, [], 0)]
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
        if (a.tool === 'restore') {
          assert.equal(data.feedback.beforeRevision.seed, data.feedback.simulation.seed)
          assert.ok(data.feedback.beforeRevision.mechanisms[0].slots > 1)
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
    const before = structuredClone(plan)
    if (legacy) delete s.sceneDirection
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
          for (const key of ['style', 'process', 'spot', 'tokenScenes']) assert.ok(!(key in request.set))
          assert.match(request.return, /Leave medium, light and palette/)
        }
        return { rows: rows(0), note: 'First color complete.' }
      },
      [],
    )
    assert.equal(s.rows.length, 24)
    assert.deepEqual(s.plan, before)
  }
})
