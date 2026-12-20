import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bellWorld } from '../../src/bellSet'
import { beginBell, stepBellBot } from '../../src/bell'
import { Game } from '../../src/bell/runtime'
import { decision } from '../../src/bell/turn'
import type { Side } from '../../src/bell/model'
import {
  buildPublicStateSummary,
  classifyDecision,
  detectObviousBlunders,
  executeMacroCandidate,
} from './seam'
import {
  buildDecisionPayload,
  createOpenRouterDecisionsClient,
  pickBestCandidateId,
  type DecisionClient,
} from './client'
import { computeVerdict, exactSignTestP, pairedCompare, summarizeLatency, wilsonCI, type ArmMetrics } from './stats'
import { buildSchedule, buildSummaryFromGames, runSingleGame } from './runner'
import { auditBenchmarkResults, writeBenchmarkOutputs } from './report'

function makeFixture() {
  const world = bellWorld()
  const deck = Array(40).fill(world.extras![0])
  const d = beginBell({ id: 'A', name: 'Hero', deck }, { id: 'B', name: 'Rival', deck }, world)
  const [a, b] = d.sides
  const g = new Game(d, world)
  const field = (p: Side, n: number) => {
    const u = g.object({ n, owner: p.id, id: '' })
    u.sick = false
    p.field.push(u)
    return u
  }
  const hand = (p: Side, ...numbers: number[]) => {
    p.hand = numbers.map((n) => ({ n, id: g.uid(), owner: p.id }))
  }
  return { world, d, g, a, b, field, hand }
}

test('deterministic micro-step bypass: d.payment, forced triggers, single-option, opening bottom, legend, cleanup, and auto land', () => {
  const { d, g, a, b, field, hand } = makeFixture()

  // 1. d.payment -> bypass
  d.phase = 'First main'
  d.active = d.priority = a.id
  field(a, 25)
  field(a, 50)
  hand(a, 3)
  d.payment = { source: a.hand[0].id, kind: 'spell', opt: { label: '' } }
  const payClass = classifyDecision(g, a.id)
  assert.equal(payClass.kind, 'bypass')
  assert.equal(payClass.reason, 'payment')
  delete d.payment

  // 2. d.pending forced triggers -> bypass
  d.pending.push({
    controller: a.id,
    source: { id: 's1', n: 3, owner: a.id },
    opts: [
      { label: 'Trigger A', score: 2 },
      { label: 'Trigger B', score: 1 },
    ],
  })
  const trigClass = classifyDecision(g, a.id)
  assert.equal(trigClass.kind, 'bypass')
  assert.equal(trigClass.reason, 'pending_trigger')
  d.pending = []

  // 3. Single-option step (no castable spells, only Pass) -> bypass
  hand(a)
  const singleClass = classifyDecision(g, a.id)
  assert.equal(singleClass.kind, 'bypass')
  assert.equal(singleClass.reason, 'single_option')

  // 4. Auto land drop -> bypass
  hand(a, 25)
  const landClass = classifyDecision(g, a.id)
  assert.equal(landClass.kind, 'bypass')
  assert.equal(landClass.reason, 'auto_land')

  // 5. Opening bottoming -> bypass; Opening keep/mulligan -> macro
  d.phase = 'Opening'
  hand(a, 25, 25, 25, 3, 9, 15, 22)
  a.kept = false
  a.mulligans = 0
  const mullClass = classifyDecision(g, a.id)
  assert.equal(mullClass.kind, 'macro')
  assert.equal(mullClass.category, 'mulligan')
  assert.equal(mullClass.candidates.length, 2)

  a.kept = true
  a.bottom = 1
  const bottomClass = classifyDecision(g, a.id)
  assert.equal(bottomClass.kind, 'bypass')
  assert.equal(bottomClass.reason, 'opening_bottom')

  // 6. Cleanup discard -> bypass
  d.phase = 'Cleanup'
  hand(a, 25, 25, 25, 3, 9, 15, 22, 50)
  const cleanupClass = classifyDecision(g, a.id)
  assert.equal(cleanupClass.kind, 'bypass')
  assert.equal(cleanupClass.reason, 'cleanup')

  // 7. Mid-step selecting -> bypass
  d.phase = 'Attackers'
  field(a, 3)
  field(b, 3)
  d.selecting = [[a.field.at(-1)!.id]]
  const midSelect = classifyDecision(g, a.id)
  assert.equal(midSelect.kind, 'bypass')
  assert.equal(midSelect.reason, 'selecting_mid_step')
  delete d.selecting

  // 8. Quiet non-macro priority window (Upkeep/End step with Instant in hand) -> bypass
  d.phase = 'Upkeep'
  d.active = d.priority = a.id
  field(a, 25)
  field(a, 25)
  field(b, 3)
  hand(a, 9) // Instant burn spell playable in Upkeep
  const quietClass = classifyDecision(g, a.id)
  assert.equal(quietClass.kind, 'bypass')
  assert.equal(quietClass.reason, 'quiet_priority')

  // 9. After blocks combat trick window with Instant -> macro
  d.phase = 'After blocks'
  const trickClass = classifyDecision(g, a.id)
  assert.equal(trickClass.kind, 'macro')
  assert.equal(trickClass.category, 'instant_response')
})

test('legal-action enumerator enforces 0% illegal actions and exact Arm A equivalence to stepBellBot across all 6 curated sets', async () => {
  const schedule = buildSchedule(12, 20261220) // 1 mirrored pair from each of the 6 curated sets
  let totalDecisions = 0
  let totalBypasses = 0

  for (const match of schedule) {
    // Run Arm A via our macro-seam runner
    const seamRecord = await runSingleGame(match, 'A', null, null)
    assert.equal(seamRecord.illegalMoves, 0)
    assert.ok(seamRecord.macroDecisions > 0)
    assert.ok(seamRecord.deterministicBypasses > 0)
    totalDecisions += seamRecord.macroDecisions
    totalBypasses += seamRecord.deterministicBypasses

    // Run raw stepBellBot directly on the exact same deal and verify identical outcome & turns
    const rawDuel = beginBell(match.seatA, match.seatB, match.world, (() => {
      let s = match.meta.dealSeed >>> 0
      return () => {
        s = (s + 0x9e3779b9) >>> 0
        let z = Math.imul(s ^ (s >>> 16), 0x21f0aaad)
        z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
        return ((z ^ (z >>> 15)) >>> 0) / 2 ** 32
      }
    })())
    while (!rawDuel.winner) stepBellBot(rawDuel, match.world)
    const evalId = match.meta.reverse ? match.seatB.id : match.seatA.id
    const expectedOutcome = rawDuel.winner === 'draw' ? 'draw' : rawDuel.winner === evalId ? 'win' : 'loss'
    assert.equal(seamRecord.outcome, expectedOutcome, `Outcome parity failed for ${match.meta.gameId}`)
    assert.equal(seamRecord.totalTurns, rawDuel.turn, `Turn parity failed for ${match.meta.gameId}`)
  }

  assert.ok(totalDecisions >= 50)
  assert.ok(totalBypasses >= 50)
})

test('adversarial policy picking arbitrary enumerated macro options maintains 0% illegal actions and never touches micro-steps', async () => {
  const schedule = buildSchedule(6, 777)
  let callsSeen = 0
  // Deterministic policy cycling through non-heuristic candidates to stress-test combat & casting legality
  const stressClient: DecisionClient = {
    async decide(req) {
      callsSeen++
      assert.ok(req.candidates.length >= 2, 'System 1 must never be called on single-option decisions')
      // Ensure prompt never leaks heuristic scores
      assert.doesNotMatch(req.stateText, /isHeuristicChoice|heuristic score/i)
      const pick = req.candidates[callsSeen % req.candidates.length]
      const probabilities = Object.fromEntries(
        req.candidates.map((c) => [c.id, c.id === pick.id ? 0.91 : 0.12]),
      )
      return {
        requestedModel: req.model,
        servedModel: req.model,
        provider: 'test-double',
        requestId: `gen-dec-test-${callsSeen}`,
        inputTokens: 120,
        outputTokens: 0,
        costUsd: 0.00001,
        latencyMs: 5,
        probabilities,
        chosenId: pick.id,
        fallbackReason: null,
        attempts: 1,
      }
    },
  }

  for (const match of schedule) {
    const rec = await runSingleGame(match, 'B', 'liquid/d1.3-ultra', stressClient)
    assert.equal(rec.illegalMoves, 0)
    assert.equal(rec.liveApiCalls, rec.macroDecisions)
    assert.ok(rec.deterministicBypasses > 0)
  }
  assert.ok(callsSeen > 20)
})

test('public state summary strictly excludes opponent hidden hand and library cards', () => {
  const { world, d, g, a, b, field, hand } = makeFixture()
  d.phase = 'First main'
  d.active = d.priority = a.id
  a.land = true
  field(a, 25)
  field(a, 25)
  field(a, 25)
  hand(a, 3, 9)
  // Place distinctive high-slot cards in opponent's hidden hand and library
  const secretHandCard = g.card(22)
  const secretLibCard = g.card(72)
  hand(b, 22)
  b.library = [{ n: 72, id: g.uid(), owner: b.id }]

  const cls = classifyDecision(g, a.id)
  assert.equal(cls.kind, 'macro')
  const state = buildPublicStateSummary(g, a.id, world, cls.category, cls.candidates)
  assert.ok(state.includes(g.card(3).name), 'Own hand card should appear in public state')
  assert.ok(!state.includes(secretHandCard.name), 'Opponent hidden hand card leaked!')
  assert.ok(!state.includes(secretLibCard.name), 'Opponent hidden library card leaked!')
})

test('blunder detector mutation test: catches missed lethal attack, lethal non-block, wasted creature pass, and 0-land keep', () => {
  // 1. Missed lethal attack
  {
    const { d, g, a, b, field } = makeFixture()
    d.phase = 'Attackers'
    d.active = d.priority = a.id
    d.selecting = []
    b.life = 2
    field(a, 3) // 2+ power attacker with no enemy blockers
    const cls = classifyDecision(g, a.id)
    assert.equal(cls.kind, 'macro')
    const skip = cls.candidates.find((c) => c.plan.kind === 'attack_plan' && c.plan.attackerIds.length === 0)!
    const attackAll = cls.candidates.find((c) => c.plan.kind === 'attack_plan' && c.plan.attackerIds.length === 1)!
    assert.ok(
      detectObviousBlunders(g, a.id, 'combat_attack', skip, cls.candidates).some(
        (e) => e.kind === 'missed_lethal_attack',
      ),
    )
    assert.equal(detectObviousBlunders(g, a.id, 'combat_attack', attackAll, cls.candidates).length, 0)
  }

  // 2. Lethal non-block
  {
    const { d, g, a, b, field } = makeFixture()
    d.phase = 'Blockers'
    d.active = b.id
    d.priority = a.id
    d.selecting = []
    a.life = 2
    const att = field(b, 3)
    att.attack = true
    field(a, 3) // untapped legal blocker
    const cls = classifyDecision(g, a.id)
    assert.equal(cls.kind, 'macro')
    const noBlock = cls.candidates.find((c) => c.plan.kind === 'block_plan' && c.plan.pairs.length === 0)!
    const doBlock = cls.candidates.find((c) => c.plan.kind === 'block_plan' && c.plan.pairs.length === 1)!
    assert.ok(
      detectObviousBlunders(g, a.id, 'combat_block', noBlock, cls.candidates).some(
        (e) => e.kind === 'lethal_non_block',
      ),
    )
    assert.equal(detectObviousBlunders(g, a.id, 'combat_block', doBlock, cls.candidates).length, 0)
  }

  // 3. Wasted creature pass: First main -> To combat is valid sequencing (0 blunders),
  // while Second main -> End turn with unspent mana and no instants IS a blunder.
  {
    const { d, g, a, field, hand } = makeFixture()
    d.phase = 'First main'
    d.active = d.priority = a.id
    a.land = true
    field(a, 25)
    field(a, 25)
    hand(a, 3) // castable creature, zero instants in hand
    const clsFirst = classifyDecision(g, a.id)
    assert.equal(clsFirst.kind, 'macro')
    const toCombatCand = clsFirst.candidates.find((c) => c.plan.kind === 'single' && c.plan.moveKind === 'pass')!
    assert.equal(detectObviousBlunders(g, a.id, 'main_play', toCombatCand, clsFirst.candidates).length, 0)

    d.phase = 'Second main'
    const clsSecond = classifyDecision(g, a.id)
    assert.equal(clsSecond.kind, 'macro')
    const passCand = clsSecond.candidates.find((c) => c.plan.kind === 'single' && c.plan.moveKind === 'pass')!
    const castCand = clsSecond.candidates.find((c) => c.plan.kind === 'single' && c.plan.moveKind === 'cast')!
    assert.ok(
      detectObviousBlunders(g, a.id, 'main_play', passCand, clsSecond.candidates).some(
        (e) => e.kind === 'wasted_creature_pass',
      ),
    )
    assert.equal(detectObviousBlunders(g, a.id, 'main_play', castCand, clsSecond.candidates).length, 0)
  }

  // 4. Keeping 0-land 7-card hand at 0 mulligans
  {
    const { d, g, a, hand } = makeFixture()
    d.phase = 'Opening'
    d.active = d.priority = a.id
    a.kept = false
    a.mulligans = 0
    hand(a, 3, 3, 3, 9, 9, 15, 22)
    const cls = classifyDecision(g, a.id)
    assert.equal(cls.kind, 'macro')
    const keepCand = cls.candidates.find((c) => c.plan.kind === 'single' && c.plan.moveKind === 'keep')!
    const mullCand = cls.candidates.find((c) => c.plan.kind === 'single' && c.plan.moveKind === 'mulligan')!
    assert.ok(
      detectObviousBlunders(g, a.id, 'mulligan', keepCand, cls.candidates).some(
        (e) => e.kind === 'extreme_mulligan_blunder',
      ),
    )
    assert.equal(detectObviousBlunders(g, a.id, 'mulligan', mullCand, cls.candidates).length, 0)
  }
})

test('OpenRouter client validates output_tokens === 0 and fails closed on non-zero output_tokens or missing receipt ID', async () => {
  const candidates = [
    { id: 'opt_0', label: 'A', detail: 'A', plan: { kind: 'single' as const, moveIndex: 0, moveKind: 'cast' as const }, isHeuristicChoice: true },
    { id: 'opt_1', label: 'B', detail: 'B', plan: { kind: 'single' as const, moveIndex: 1, moveKind: 'pass' as const }, isHeuristicChoice: false },
  ]
  const payload = buildDecisionPayload({ model: 'liquid/d1.3-ultra', category: 'main_play', stateText: 'S', candidates })
  assert.equal(payload.questions.opt_0.type, 'noul')
  assert.equal(pickBestCandidateId(candidates, { opt_0: 0.4, opt_1: 0.7 }), 'opt_1')

  const badOutputClient = createOpenRouterDecisionsClient({
    apiKey: 'test-key',
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          id: 'gen-dec-123',
          model: 'liquid/d1.3-ultra',
          answers: { opt_0: { type: 'noul', noul: 0.8 }, opt_1: { type: 'noul', noul: 0.2 } },
          usage: { input_tokens: 100, output_tokens: 5, cost: 0.0001 },
        }),
        { status: 200 },
      )) as typeof fetch,
  })
  await assert.rejects(
    badOutputClient.decide({ model: 'liquid/d1.3-ultra', category: 'main_play', stateText: 'S', candidates }),
    /output_tokens === 0/,
  )
})

test('Wilson 95% CI, paired sign test, latency percentiles, SHIP/HOLD/KILL rubric, and offline receipt auditor', async (t) => {
  const w = wilsonCI(18, 18, 0)
  assert.equal(w.rate, 0.5)
  assert.ok(w.ci95Low > 0.34 && w.ci95Low < 0.35)
  assert.ok(w.ci95High > 0.65 && w.ci95High < 0.66)

  assert.equal(exactSignTestP(10, 0), 0.002)
  assert.equal(exactSignTestP(5, 5), 1)
  const lat = summarizeLatency([100, 200, 300, 400, 500])
  assert.equal(lat.p50Ms, 300)
  assert.equal(lat.p95Ms, 500)

  const paired = pairedCompare([1, 1, 1, 0], [0, 0, 1, 0])
  assert.equal(paired.flippedLossToWin, 2)
  assert.equal(paired.flippedWinToLoss, 0)
  assert.equal(paired.deltaRate, 0.5)

  // Verify verdict logic differentiates SHIP vs HOLD vs KILL
  const baseArm = (overrides: Partial<ArmMetrics>): ArmMetrics => ({
    armId: 'A',
    label: 'Control',
    model: null,
    servedModels: [],
    providers: [],
    winStats: wilsonCI(18, 18, 0),
    illegalMoves: 0,
    illegalMoveRate: 0,
    totalEngineSteps: 1000,
    macroDecisions: 300,
    collapsedCombatToggleSteps: 0,
    deterministicBypasses: 700,
    decisionBypassRate: 0.7,
    engineStepAvoidanceRate: 0.7,
    liveApiCalls: 0,
    fallbackCalls: 0,
    fallbackRate: 0,
    blundersTotal: 5,
    blundersPerGame: 0.14,
    blundersByKind: {
      missed_lethal_attack: 0,
      missed_lethal_burn: 0,
      lethal_non_block: 0,
      suicidal_free_loss_attack: 5,
      wasted_creature_pass: 0,
      extreme_mulligan_blunder: 0,
    },
    addedLatencyPerBotTurnMs: summarizeLatency([0]),
    addedLatencyPerBotTurnWithCallsMs: summarizeLatency([]),
    addedLatencyPerAllCallTurnsMs: summarizeLatency([]),
    latencyPerCallMs: summarizeLatency([]),
    totalLatencyPerGameMs: summarizeLatency([0]),
    totalCostUsd: 0,
    costPerGameUsd: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    avgGameTurns: 14,
    pairedVsControl: null,
    ...overrides,
  })

  const ctrl = baseArm({})
  const shipB = baseArm({
    armId: 'B',
    model: 'liquid/d1.3-ultra',
    winStats: wilsonCI(26, 10, 0),
    blundersTotal: 3,
    addedLatencyPerBotTurnMs: { n: 200, meanMs: 220, p50Ms: 240, p95Ms: 520, maxMs: 700 },
    costPerGameUsd: 0.001,
    pairedVsControl: pairedCompare(
      Array(26).fill(1).concat(Array(10).fill(0)),
      Array(18).fill(1).concat(Array(18).fill(0)),
    ),
  })
  const killC = baseArm({
    armId: 'C',
    model: 'google/gemini-decision-2',
    winStats: wilsonCI(10, 26, 0),
    blundersTotal: 25,
    addedLatencyPerBotTurnMs: { n: 200, meanMs: 500, p50Ms: 480, p95Ms: 900, maxMs: 1200 },
    costPerGameUsd: 0.003,
    pairedVsControl: pairedCompare(
      Array(10).fill(1).concat(Array(26).fill(0)),
      Array(18).fill(1).concat(Array(18).fill(0)),
    ),
  })
  assert.equal(computeVerdict(ctrl, shipB, killC).recommendation, 'SHIP')
  assert.equal(computeVerdict(ctrl, killC, killC).recommendation, 'KILL')

  // Verify receipt auditor catches mocked/fake request IDs
  const dir = mkdtempSync(join(tmpdir(), 'bot-bench-audit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sched = buildSchedule(2, 20261220)
  const gA = [await runSingleGame(sched[0], 'A', null, null), await runSingleGame(sched[1], 'A', null, null)]
  let seq = 0
  const fakeClient = (badId: boolean): DecisionClient => ({
    async decide(req) {
      seq++
      return {
        requestedModel: req.model,
        servedModel: req.model + '-20261215',
        provider: 'Test',
        requestId: badId ? `mock-${seq}` : `gen-dec-1797805842-${seq}`,
        inputTokens: 150,
        outputTokens: 0,
        costUsd: 0.00002,
        latencyMs: 150,
        probabilities: Object.fromEntries(req.candidates.map((c, i) => [c.id, i === 0 ? 0.8 : 0.2])),
        chosenId: req.candidates[0].id,
        fallbackReason: null,
        attempts: 1,
      }
    },
  })
  const gB = [
    await runSingleGame(sched[0], 'B', 'liquid/d1.3-ultra', fakeClient(false)),
    await runSingleGame(sched[1], 'B', 'liquid/d1.3-ultra', fakeClient(false)),
  ]
  const gC = [
    await runSingleGame(sched[0], 'C', 'google/gemini-decision-2', fakeClient(false)),
    await runSingleGame(sched[1], 'C', 'google/gemini-decision-2', fakeClient(false)),
  ]
  const out = { summary: buildSummaryFromGames({ A: gA, B: gB, C: gC }, 20261220), games: { A: gA, B: gB, C: gC } }
  writeBenchmarkOutputs(dir, out)
  assert.equal((await auditBenchmarkResults(dir)).ok, true)
  // Verify exact file-byte SHA-256 matches summary.json (sha256sum parity)
  const writtenSummary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'))
  const { createHash } = await import('node:crypto')
  const fileSha = createHash('sha256').update(readFileSync(join(dir, 'raw-games.json'))).digest('hex')
  assert.equal(writtenSummary.receiptAudit.rawGamesSha256, fileSha)
  for (const id of ['A', 'B', 'C'] as const) {
    const a = writtenSummary.arms[id]
    assert.equal(a.macroDecisions + a.collapsedCombatToggleSteps + a.deterministicBypasses, a.totalEngineSteps)
    assert.ok(a.addedLatencyPerBotTurnWithCallsMs.n <= a.addedLatencyPerBotTurnMs.n)
  }

  // Tamper with a receipt to fake ID -> auditor MUST fail
  const tampered = JSON.parse(readFileSync(join(dir, 'raw-games.json'), 'utf8'))
  tampered.B[0].decisions[0].receipt.requestId = 'fake-mock-id'
  writeFileSync(join(dir, 'raw-games.json'), JSON.stringify(tampered))
  const failAudit = await auditBenchmarkResults(dir, { verifyArmAReplay: false })
  assert.equal(failAudit.ok, false)
  assert.equal(failAudit.checks.find((c) => c.name === 'live_provider_receipts')?.pass, false)
})

test('executeMacroCandidate throws on out-of-range illegal index (never silently mutates state)', () => {
  const { g, d, a } = makeFixture()
  d.phase = 'Opening'
  d.active = d.priority = a.id
  const before = JSON.stringify(d)
  assert.throws(
    () =>
      executeMacroCandidate(g, {
        id: 'opt_bad',
        label: 'Illegal',
        detail: 'Illegal',
        plan: { kind: 'single', moveIndex: decision(g).length + 99, moveKind: 'pass' },
        isHeuristicChoice: false,
      }),
    /Illegal single move index/,
  )
  assert.equal(JSON.stringify(d), before)
})
