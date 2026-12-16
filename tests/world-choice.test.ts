import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFile, validatePlan } from '../src/designFile'
import { openStudio, applyEdit, designTurn, evidence, exhausted } from '../src/studioAgent'
import { writeFile } from '../src/director'
import { beginBell, bellView, fightBell } from '../src/bell'
import { settle } from '../src/bell/turn'
import { Game } from '../src/bell/runtime'
import { checkLaw } from '../src/bell/law'
import { projectMaking } from '../src/procession'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

function authored() {
  const story = 'A lone singer dives below the ice and comes back with a pearl.'
  const file = {
    ...openStudio(['Songs worth diving for'], 123),
    plan: {
      ...plan,
      law: 'The Dive',
      event: 'solo',
      reward: 'hour',
      ruleOptions: [
        { event: 'solo', reward: 'hour', story },
        { event: 'pair', reward: 'summon', story: 'A duet lures prawns from the sand.' },
      ],
    },
    rows: SCHOOLS.flatMap((_, i) =>
      rows(i).map((r, j) => {
        if (j > 2) return r
        const fields = r.split('|')
        fields[4] += ';offer:' + ['grow', 'study', 'ready'][j]
        return fields.join('|')
      }),
    ),
  }
  return file
}

test('A new world requires genuinely different executable proposals, a matching cause and reward and no replay of a recent law', async () => {
  const file = authored()
  assert.throws(() => validatePlan(plan, true), /ruleOptions/)
  const { ruleOptions: options } = file.plan
  assert.throws(
    () => validatePlan({ ...file.plan, ruleOptions: [options[0], options[0]] }),
    /different trigger/,
  )
  assert.throws(() =>
    validatePlan({ ...file.plan, ruleOptions: [options[0], { ...options[1], event: 'muster' }] }),
  )
  assert.throws(() => validatePlan({ ...file.plan, event: 'pair' }), /same pitch/)
  assert.throws(() =>
    validatePlan({
      ...file.plan,
      ruleOptions: [options[0], { ...options[1], story: 'A land of Phyrexia.' }],
    }),
  )
  const prior = compileFile(file).world!
  const s = openStudio(['A market on slow-moving ice'])
  await assert.rejects(
    designTurn(s, async () => file.plan, [prior]),
    /recent/,
  )
  assert.equal(s.plan, undefined)
  await designTurn(s, async () => ({ ...file.plan, event: 'pair', reward: 'summon' }), [prior])
  assert.equal(s.plan!.event, 'pair')
  const next = compileFile({ ...file, plan: { ...file.plan, event: 'pair', reward: 'summon' } }).world!
  assert.match(next.ruleText, /Tiny Prawn, a 1\/1 token with Flying/)
  assert.match(JSON.stringify(writeFile(file.plan, 2)), /offer:KEY/)
  applyEdit(file, {
    tool: 'revise',
    event: 'pair',
    reward: 'summon',
    note: 'Choose duet',
    story: 'A duet draws a hungry prawn.',
    lore: 'The reef rewards harmony.',
  })
  assert.equal(file.plan.decision, 'A duet draws a hungry prawn.')
  assert.equal(compileFile(file).world!.design!.ruleStory, file.plan.decision)
})

test('Writers assign the actual choices at common. Validate them before play, keep them through edits and give the table the same rule', () => {
  const file = authored()
  const { world: w, issues } = compileFile(file)
  assert.ok(w, JSON.stringify(issues))
  assert.equal(w.design!.ruleStory, file.plan.ruleOptions[0].story)
  assert.ok(w.ruleText.includes('a Deep Pearl'))
  assert.equal(w.cards.filter((c) => c.invocation).length, 15)
  assert.deepEqual(
    w.cards.slice(0, 3).map((c) => c.invocation),
    ['grow', 'study', 'ready'],
  )
  assert.match(w.cards[0].text, /counter on this creature instead of bottling/)
  assert.equal(
    projectMaking({ step: 0, designer: file }).pages.find((p) => p.id === 'rule')!.text,
    w.ruleText,
  )
  assert.equal(
    projectMaking({ step: 0, designer: file }).pages.find((p) => p.id === 'rule-story')!.text,
    w.design!.ruleStory,
  )
  for (const bad of ['study', 'hour', 'unknown', 'constructor', '']) {
    const draft = structuredClone(file)
    draft.rows[0] = draft.rows[0].replace(';offer:grow', bad ? ';offer:' + bad : '')
    assert.ok(compileFile(draft).issues.some((i) => i.slot === 1))
  }
  const before = JSON.stringify(file)
  assert.throws(() => applyEdit(file, { tool: 'revise', note: 'try a new rule', event: 'hit' }), /story/)
  assert.equal(JSON.stringify(file), before)
  applyEdit(file, {
    tool: 'revise',
    note: 'rework the cause',
    event: 'hit',
    story: 'Pierce the ice and win a pearl.',
    lore: 'The dancers strike the ice in unison.',
  })
  const next = compileFile(file).world!
  assert.equal(next.design!.ruleStory, 'Pierce the ice and win a pearl.')
  assert.deepEqual(
    next.cards.map((c) => c.invocation),
    w.cards.map((c) => c.invocation),
  )
})

test('New triggers distinguish one attacker, a returned nontoken and a cast during the opposing turn, including multiplayer reload', () => {
  const world = compileFile(authored()).world!
  for (const event of ['solo', 'homecoming', 'response'] as const) {
    world.bellLaw = { event, reward: 'hour' }
    const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
    const d = beginBell(seat('A'), seat('B'), world)
    const [p, q] = d.sides
    d.phase = 'First main'
    d.turn = 3
    d.active = d.priority = p.id
    p.kept = q.kept = true
    const g = new Game(d, world)
    const unit = (n: number) => g.object({ id: '', n, owner: p.id })
    const issuer = unit(1),
      attacker = unit(4),
      token = unit(127)
    p.field.push(issuer, attacker, token)
    const invalid =
      event === 'solo'
        ? { kind: 'attack' as const, units: [issuer, attacker] }
        : event === 'homecoming'
          ? { kind: 'return' as const, units: [token] }
          : { kind: 'cast' as const, units: [attacker] }
    checkLaw(g, { ...invalid, p })
    assert.ok(!p.law)
    if (event === 'response') d.active = q.id
    checkLaw(g, { ...invalid, p, units: [attacker] })
    checkLaw(g, { ...invalid, p, units: [attacker] })
    assert.ok(p.law)
    assert.equal(d.pending.length, 1)
    settle(g)
    const saved = structuredClone(d)
    const choices = bellView(saved, p.id, world).legal
    assert.deepEqual(bellView(saved, q.id, world).legal, [])
    const grow = choices.find((c) => c.card?.id === world.cards[0].id)!
    assert.ok(grow)
    fightBell(saved, p.id, { type: 'bell', index: grow.index }, world)
    assert.equal(new Game(saved, world).unit(issuer.id)!.counters, 1)
  }
})

test('A playable rule without a real choice fails publication even if it triggers', () => {
  const file = authored()
  const ok = evidence(file, [], 32, 993)
  assert.ok(ok.feedback.simulation!.law.variedGames)
  assert.ok(ok.ok)
  const recent = evidence(file, [ok.world!], 16, 993)
  assert.equal(recent.ok, false)
  assert.match(recent.feedback.issues[0].problem, /recent set/)
  // All creatures cost eight except cheap attackers. The cheap attackers
  // kill the rival before the offers can come online.
  file.rows = file.rows.map((r, i) => {
    const parts = r.split('|')
    if (i % 24 < 3) parts[1] = '8'
    else if (i % 24 < 22) {
      parts[1] = '1'
      parts[3] = '12/2'
      parts[4] = 'Haste;Flying'
    }
    return parts.join('|')
  })
  file.plan.event = 'hit'
  file.plan.ruleOptions[0].event = 'hit'
  const failed = evidence(file, [], 16, 881)
  assert.ok(failed.feedback.simulation!.law.games)
  assert.equal(failed.feedback.simulation!.law.variedGames, 0)
  assert.equal(failed.ok, false)
})

test('World selection rejects irreparable duplicated strategies, lands, tokens and token scenes before writing', () => {
  const p = authored().plan
  for (const patch of [
    { tokens: [p.regions[0].toUpperCase(), ...p.tokens.slice(1)] },
    { tokenScenes: [p.tokenScenes[1] + '!', ...p.tokenScenes.slice(1)] },
    { lanes: ['ET · Follow the current.', 'EB — Follow the current', ...p.lanes.slice(2)] },
  ])
    assert.throws(() => validatePlan({ ...p, ...patch }, true), /distinct/)
})

test('The final edit always gets tested before an explicit approval or rejection, never automatic release', async () => {
  for (const tool of ['publish', 'decline'] as const) {
    const s = { ...authored(), round: 5, turn: 11, revised: true }
    assert.equal(exhausted(s), false)
    const world = await designTurn(
      s,
      async (_stage, _data, _max, _images, allowed) => {
        assert.deepEqual(allowed, ['publish', 'decline'])
        assert.equal(s.tests?.duels, 64)
        return { tool, note: 'Reviewed playtest results.' }
      },
      [],
      undefined,
      64,
    )
    assert.equal(!!world, tool === 'publish')
    assert.equal(exhausted(s), true)
  }
  const invalid = { ...authored(), round: 5, revised: true }
  invalid.rows[1] = 'invalid'
  const world = await designTurn(
    invalid,
    async () => assert.fail('Never send broken work for approval'),
    [],
  )
  assert.equal(world, undefined)
  assert.equal(exhausted(invalid), true)
})
