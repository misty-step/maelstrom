import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { defects, plan } from '../evals/gm-rome-bench/design'
import { draft, play } from '../evals/gm-rome-bench/draft'
import { bellWorld } from '../src/bellSet'
import {
  clearLiveCoachUnavailable,
  coachLiveDraft,
  isLiveCoachUnavailable,
} from '../src/draftCoachLive'
import { getRomeSpotlightContext, runRomeCoachingAudit } from '../src/romeCoachingProof'
import {
  auditDraftAdvice,
  buildDecisionRequestBody,
  buildDraftCoachingContext,
  buildDraftCoachingPrompt,
  canonicalCard,
  canonicalMechanics,
  canonicalTokens,
  evaluateDecisionTruthTable,
  formatManaCost,
  MANA_RULE,
  manaCode,
  validateDraftBeat,
  verifyDraftAdviceWithDecisionModel,
  type DraftTurnInput,
} from '../src/draftCoaching'
import type { World } from '../src/world'

type Observation = {
  file: { plan: unknown; rows: string[]; seed: number; ideas: string[] }
  history: {
    turn: number
    offered: number[]
    pick: number
    wildcard?: string
    story: string
    advice: string
    callback: number | null
    card: string
  }[]
}

function loadRomeArm(arm: 'A' | 'B' | 'C') {
  const obs: Observation = JSON.parse(
    readFileSync(`evals/gm-rome-bench/observations/${arm}-set.json`, 'utf8'),
  )
  const { world, issues } = defects(plan(obs.file.plan), obs.file.rows)
  assert.deepEqual(issues, [])
  assert.ok(world)
  return { world, history: obs.history }
}

function turnInputAt(world: World, history: Observation['history'], turn: number): DraftTurnInput {
  const byBell = new Map(world.cards.map((c) => [c.bell!, c]))
  const current = history.find((h) => h.turn === turn)!
  assert.ok(current, `Missing turn ${turn}`)
  return {
    turn: current.turn,
    picked: byBell.get(current.pick)!,
    drafted: history
      .filter((h) => h.turn < turn)
      .map((h) => ({ turn: h.turn, card: byBell.get(h.pick)! })),
    pack: current.offered.map((bell) => byBell.get(bell)!),
    history: history.filter((h) => h.turn < turn),
    wildcard: current.wildcard,
  }
}

test('Canonical Draft Night context grounds pickedCard, draftedPool, otherCardsInPack, mechanics, tokens and non-hybrid mana', () => {
  const armA = loadRomeArm('A')
  const aTurn10 = turnInputAt(armA.world, armA.history, 10)
  const ctxA10 = buildDraftCoachingContext(armA.world, aTurn10)

  assert.equal(ctxA10.pickedCard.name, 'Bread Line')
  assert.match(ctxA10.pickedCard.rules, /Create 2 Augural Sparrow tokens/)
  assert.equal(ctxA10.draftedPool.length, 9)
  const demagogue = ctxA10.draftedPool.find((c) => c.name === 'Demagogue')
  assert.ok(demagogue, 'Demagogue drafted on Turn 9 must appear in Turn 10 draftedPool')
  assert.equal(demagogue.turnDrafted, 9)
  assert.match(demagogue.rules, /when a creature token enters under your control/i)
  assert.equal(demagogue.manaCode, '2GG')
  assert.ok(!demagogue.manaCost.includes('/'), 'Mana cost must never use slash notation')
  assert.equal(ctxA10.world.tokens.length, 2)
  assert.ok(ctxA10.world.tokens.some((t) => t.name === 'Augural Sparrow' && t.kind === 'creature'))
  assert.ok(ctxA10.world.tokens.some((t) => t.name === 'Citizen' && t.kind === 'creature'))
  const acclaim = ctxA10.world.mechanics?.find((m) => m.name === 'Acclaim')
  assert.ok(acclaim)
  assert.match(acclaim.printedRule, /when a creature token enters under your control/)
  assert.ok(!/citizen/i.test(acclaim.printedRule))

  const armB = loadRomeArm('B')
  const bTurn2 = turnInputAt(armB.world, armB.history, 2)
  const ctxB2 = buildDraftCoachingContext(armB.world, bTurn2)
  assert.equal(ctxB2.pickedCard.name, 'Wellside Midwife')
  const goHome = ctxB2.draftedPool.find((c) => c.name === 'Go Home')
  assert.ok(goHome, 'Go Home drafted on Turn 1 must appear in Turn 2 draftedPool')
  assert.equal(goHome.turnDrafted, 1)
  assert.match(goHome.rules, /Return target creature an opponent controls to its owner’s hand/)

  const armC = loadRomeArm('C')
  const cTurn12 = turnInputAt(armC.world, armC.history, 12)
  const ctxC12 = buildDraftCoachingContext(armC.world, cTurn12)
  assert.equal(ctxC12.pickedCard.name, 'Tithe Warden')
  assert.equal(ctxC12.pickedCard.manaCode, '2BW')
  assert.match(ctxC12.pickedCard.manaCost, /1 Black \(Dusk\) \+ 1 White \(Dawn\)/)
  assert.match(ctxC12.pickedCard.manaCost, /not hybrid/i)
  assert.ok(!ctxC12.pickedCard.manaCost.includes('/'))
  assert.deepEqual(ctxC12.pickedCard.seenOnPriorTurns, [4])

  // Also works on non-family Bell editions (The Thirteenth Bell).
  const bell = bellWorld()
  const bellCard = bell.cards[0]
  const canonical = canonicalCard(bellCard, bell)
  assert.ok(canonical.rules.length > 0)
  assert.ok(!canonical.manaCost.includes('/'))
  assert.equal(canonicalMechanics(bell).length, 0)
  assert.ok(canonicalTokens(bell).length >= 1)
  const prompt = buildDraftCoachingPrompt(bell, {
    turn: 1,
    picked: bellCard,
    drafted: [],
    pack: bell.cards.slice(0, 15),
    history: [],
  })
  assert.ok(prompt.includes(MANA_RULE))
  assert.ok(prompt.includes(bellCard.name))
})

test('manaCode and formatManaCost never emit hybrid slashes across all 360 compiled Rome cards', () => {
  for (const arm of ['A', 'B', 'C'] as const) {
    const { world } = loadRomeArm(arm)
    for (const card of world.cards) {
      const code = manaCode(card)
      const label = formatManaCost(card)
      assert.ok(!code.includes('/'), `${arm}:${card.name} manaCode had slash: ${code}`)
      assert.ok(!label.includes('/'), `${arm}:${card.name} manaCost had slash: ${label}`)
    }
  }
})

test('Deterministic card-rule auditor catches all 7 known Rome coaching defects with zero false positives across all 45 historical picks', () => {
  const expected: Record<string, { turn: number; code: string }[]> = {
    A: [
      { turn: 8, code: 'missed-pack-color' },
      { turn: 9, code: 'invented-token-restriction' },
      { turn: 10, code: 'invented-token-restriction' },
      { turn: 11, code: 'wrong-card-stats' },
    ],
    B: [
      { turn: 2, code: 'wrong-target-controller' },
      { turn: 4, code: 'unowned-drafted-card' },
    ],
    C: [{ turn: 12, code: 'hybrid-mana' }],
  }

  for (const arm of ['A', 'B', 'C'] as const) {
    const { world, history } = loadRomeArm(arm)
    const found: { turn: number; code: string }[] = []
    for (const beat of history) {
      const input = turnInputAt(world, history, beat.turn)
      const violations = auditDraftAdvice(world, input, beat)
      for (const v of violations) found.push({ turn: beat.turn, code: v.code })
    }
    assert.deepEqual(found, expected[arm], `Unexpected audit findings on Arm ${arm}`)
  }
})

test('Grounded rewrites of Demagogue, Go Home, and Tithe Warden pass validation while contradictions trigger exact printed-rule retry feedback', async () => {
  const armA = loadRomeArm('A')
  const a10 = turnInputAt(armA.world, armA.history, 10)
  assert.doesNotThrow(() =>
    validateDraftBeat(armA.world, a10, {
      turn: 10,
      story: 'The augurs retract their reading as loaves fly into eager hands and two sparrows burst above the forum.',
      advice:
        "Bread Line fills your 3-drop slot with two 1/1 flying Augural Sparrows that trigger Turn 9 Demagogue's Acclaim (which checks for any creature token) once you control three creatures. Lean red-green Marching Legion.",
      callback: 9,
    }),
  )

  // Combat buff math (e.g. +2/+2 counters growing a 6/6 Oxen to 8/8) is valid and must not false-positive.
  const a14 = turnInputAt(armA.world, armA.history, 14)
  assert.doesNotThrow(() =>
    validateDraftBeat(armA.world, a14, {
      turn: 14,
      story: 'The cohort rallies under the banner.',
      advice:
        'Muster (G instant): put 2 +1/+1 counters on target creature you control. Mob becomes 6/5 menace, Oxen becomes 8/8 trample.',
      callback: 10,
    }),
  )

  const armB = loadRomeArm('B')
  const b2 = turnInputAt(armB.world, armB.history, 2)
  assert.doesNotThrow(() =>
    validateDraftBeat(armB.world, b2, {
      turn: 2,
      story: 'At the well, the midwife delivers twins while the centurion waits with an empty bucket.',
      advice:
        "Wellside Midwife adds a 1/2 body and 2 life for one green mana, leaving Neria behind. Turn 1's Go Home only bounces an opponent's creature—not your Midwife—so use it to clear blockers while pivoting toward Tide-Bloom.",
      callback: 1,
    }),
  )

  const armC = loadRomeArm('C')
  const c12 = turnInputAt(armC.world, armC.history, 12)
  assert.doesNotThrow(() =>
    validateDraftBeat(armC.world, c12, {
      turn: 12,
      story: 'A Tithe Warden sweeps through the arena colonnade, a breathless Courier trailing her ledgers.',
      advice:
        'Wheeling Tithe Warden from Turn 4 rewards Dusk-Dawn Patrician Debts with Lifesteal, a 1/1 Haste Courier, and Vendetta drain. Note it requires 2 generic plus both black and white (2BW, not hybrid), and crowds your 4-drops.',
      callback: 4,
    }),
  )

  // Verify play() catches a card-rule contradiction on turn 2 and feeds printed rule text back on retry.
  const checks: { step: string; attempt: number; error?: string }[] = []
  let retryPrompt = ''
  const picks = draft(armB.world)
  assert.equal(picks[0].pick, 29) // Go Home
  assert.equal(picks[1].pick, 51) // Wellside Midwife
  const played = await play(
    armB.world,
    async (key, prompt) => {
      const turn = Number(key.slice(4).split('-')[0])
      if (key === 'turn2-0') {
        assert.ok(prompt.includes('Return target creature an opponent controls'))
        return JSON.stringify({
          turn: 2,
          story: 'Water flows past the well.',
          advice: "Turn one's Go Home can replay the Midwife for another heal.",
          callback: 1,
        })
      }
      if (key === 'turn2-1') {
        retryPrompt = prompt
        return JSON.stringify({
          turn: 2,
          story: 'Water flows past the well.',
          advice:
            "Wellside Midwife heals 2 life on entry; Turn 1's Go Home clears an opponent's blocker to push damage.",
          callback: 1,
        })
      }
      return JSON.stringify({
        turn,
        story: 'The forum gathers.',
        advice: 'Solid pick for your curve.',
        callback: turn === 1 ? null : turn - 1,
      })
    },
    checks,
  )
  assert.equal(played.length, 15)
  assert.match(retryPrompt, /Card-rule grounding contradiction/)
  assert.match(retryPrompt, /Return target creature an opponent controls/)
  assert.equal(checks.filter((c) => c.error).length, 1)
})

test('System 1 decision truth table and API client handle PASS, FAIL, ESCALATE, and fail-closed errors', async () => {
  assert.equal(
    evaluateDecisionTruthTable({
      triggers_and_tokens: 0.92,
      targeting_and_timing: 0.95,
      costs_and_stats: 0.88,
      pool_and_pack: 0.91,
    }).verdict,
    'PASS',
  )
  assert.equal(
    evaluateDecisionTruthTable({
      triggers_and_tokens: 0.95,
      targeting_and_timing: 0.03,
      costs_and_stats: 0.88,
      pool_and_pack: 0.91,
    }).verdict,
    'FAIL',
  )
  assert.equal(
    evaluateDecisionTruthTable({
      triggers_and_tokens: 0.95,
      targeting_and_timing: 0.55,
      costs_and_stats: 0.88,
      pool_and_pack: 0.91,
    }).verdict,
    'ESCALATE',
  )
  assert.equal(
    evaluateDecisionTruthTable({
      triggers_and_tokens: 0.95,
      targeting_and_timing: undefined,
      costs_and_stats: 0.88,
      pool_and_pack: 0.91,
    }).verdict,
    'ESCALATE',
  )

  const armA = loadRomeArm('A')
  const a10 = turnInputAt(armA.world, armA.history, 10)
  const reqBody = buildDecisionRequestBody(armA.world, a10, armA.history[9])
  // Flavor story about citizens must never leak into the System 1 canonical rules evidence.
  assert.ok(!reqBody.state[0].content.includes('When a new citizen joins a packed forum'))
  assert.ok(reqBody.state[0].content.includes('when a creature token enters under your control'))

  // Mock live response: FAIL on A-T10.
  const failRes = await verifyDraftAdviceWithDecisionModel(armA.world, a10, armA.history[9], {
    apiKey: 'test-key',
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          id: 'req-1',
          model: 'liquid/d1.3-ultra-20261130',
          usage: { output_tokens: 0 },
          answers: {
            triggers_and_tokens: { type: 'noul', noul: 0.01 },
            targeting_and_timing: { type: 'noul', noul: 0.96 },
            costs_and_stats: { type: 'noul', noul: 0.91 },
            pool_and_pack: { type: 'noul', noul: 0.89 },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
  })
  assert.equal(failRes.verdict, 'FAIL')
  assert.equal(failRes.outputTokens, 0)
  assert.equal(failRes.servedModel, 'liquid/d1.3-ultra-20261130')

  // Fail closed on HTTP error and missing API key.
  const errRes = await verifyDraftAdviceWithDecisionModel(armA.world, a10, armA.history[9], {
    apiKey: 'test-key',
    fetchImpl: async () => new Response('upstream error', { status: 503 }),
  })
  assert.equal(errRes.verdict, 'ESCALATE')
  assert.equal(errRes.error, 'http_503')

  const noKey = await verifyDraftAdviceWithDecisionModel(armA.world, a10, armA.history[9], {
    apiKey: '',
  })
  assert.equal(noKey.verdict, 'ESCALATE')
  assert.equal(noKey.error, 'missing_api_key')
})

test('runRomeCoachingAudit compiles all 3 Ancient Rome sets and proves 7 baseline -> 0 grounded contradictions across 45 picks', () => {
  const report = runRomeCoachingAudit()
  assert.equal(report.totalPicks, 45)
  assert.equal(report.totalBaselineViolations, 7)
  assert.equal(report.totalGroundedViolations, 0)
  assert.equal(report.zeroContradictions, true)
  assert.equal(report.sets.length, 3)
  assert.deepEqual(
    report.spotlights.map((s) => s.id),
    ['demagogue', 'go-home', 'tithe-warden'],
  )
  for (const s of report.spotlights) {
    assert.ok(s.before.violations.length >= 1, `${s.id} should show caught baseline violation`)
    assert.equal(s.after.violations.length, 0, `${s.id} should show 0 grounded violations`)
    assert.ok(s.cards.length >= 1)
    assert.ok(s.cards.every((c) => !c.manaCost.includes('/')))
  }
})

test('coachLiveDraft fails honestly without an API key and retries once on a card-rule contradiction', async () => {
  const spot = getRomeSpotlightContext('go-home')!
  assert.ok(spot)
  await assert.rejects(
    coachLiveDraft(spot.world, spot.input, { mode: 'evaluate' }),
    /offline/i,
  )

  let calls = 0
  const reply = await coachLiveDraft(spot.world, spot.input, {
    apiKey: 'test-key',
    mode: 'evaluate',
    question: 'Can Go Home bounce my own Midwife?',
    fetchImpl: async (_url, init) => {
      calls++
      const body = JSON.parse(String(init?.body))
      if (calls === 1) {
        assert.match(body.messages[1].content, /Return target creature an opponent controls/)
        return new Response(
          JSON.stringify({
            model: 'google/gemini-4-neon',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    recommendedCard: 'Wellside Midwife',
                    story: 'The midwife fills a bucket at the well.',
                    advice: "Turn 1's Go Home can replay your Midwife for another 2 life.",
                    callback: 1,
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      assert.match(body.messages[3].content, /only targets an opponent's creature/i)
      return new Response(
        JSON.stringify({
          model: 'google/gemini-4-neon',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  recommendedCard: 'Wellside Midwife',
                  story: 'The midwife fills a bucket at the well.',
                  advice:
                    "No—Go Home only targets a creature an opponent controls, so it can't bounce your Wellside Midwife. Use Go Home to clear blockers instead.",
                  callback: 1,
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    },
  })
  assert.equal(calls, 2)
  assert.equal(reply.retried, true)
  assert.equal(reply.violations.length, 0)
  assert.match(reply.advice, /only targets a creature an opponent controls/i)
  assert.ok(reply.referencedCards.some((c) => c.name === 'Go Home'))
})

test('canonicalCard uses exact printed card types (Ritual and Reaction, never Sorcery or Instant)', () => {
  const spot = getRomeSpotlightContext('go-home')!
  const goHome = spot.world.cards.find((c) => c.name === 'Go Home')!
  const ritualCard = spot.world.cards.find((c) => c.subtype === 'Sorcery')!
  assert.equal(canonicalCard(goHome, spot.world).type, 'Reaction')
  assert.equal(canonicalCard(ritualCard, spot.world).type, 'Ritual')
  for (const card of spot.world.cards) {
    const t = canonicalCard(card, spot.world).type
    assert.ok(!/\b(?:Sorcery|Instant)\b/.test(t), `${card.name} leaked internal type ${t}`)
  }
})

test('auditDraftAdvice catches omitted solo-attack trigger on Neria, Mistress of Signs and passes complete trigger text', () => {
  const spot = getRomeSpotlightContext('go-home')!
  const truncated = auditDraftAdvice(spot.world, spot.input, {
    turn: spot.input.turn,
    advice:
      "No—Go Home only targets an opponent's creature. Neria, Mistress of Signs (3 generic + 2 Blue, 3/4 flyer) stays in Blue with Go Home and draws 2 cards on Acclaim with any creature token.",
  })
  assert.ok(
    truncated.some((v) => v.code === 'incomplete-trigger' && v.card === 'Neria, Mistress of Signs'),
    `Expected incomplete-trigger violation for Neria, got: ${JSON.stringify(truncated)}`,
  )

  const accurate = auditDraftAdvice(spot.world, spot.input, {
    turn: spot.input.turn,
    advice:
      "No—Go Home only targets an opponent's creature. Neria, Mistress of Signs stays in Blue with Go Home and draws 2 cards when you attack with exactly one creature while controlling any creature token.",
  })
  assert.deepEqual(accurate, [])
})

test('coachLiveDraft marks live coaching temporarily unavailable (503) when upstream quota returns 403', async () => {
  clearLiveCoachUnavailable()
  assert.equal(isLiveCoachUnavailable(), false)
  const spot = getRomeSpotlightContext('tithe-warden')!
  await assert.rejects(
    coachLiveDraft(spot.world, spot.input, {
      apiKey: 'exhausted-key',
      mode: 'evaluate',
      fetchImpl: async () => new Response('{"error":"limit exceeded"}', { status: 403 }),
    }),
    (err: unknown) => {
      assert.equal((err as { status?: number }).status, 503)
      assert.match(String((err as Error).message), /quota/i)
      return true
    },
  )
  assert.equal(isLiveCoachUnavailable(), true)
  clearLiveCoachUnavailable()
})
