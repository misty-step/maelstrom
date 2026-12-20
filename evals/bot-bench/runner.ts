import { createHash } from 'node:crypto'
import editions from '../../src/published.json' with { type: 'json' }
import type { World } from '../../src/world'
import { draft, deal } from '../../src/simulation'
import { DraftEvidence } from '../../src/draftEvidence'
import { decision, settle } from '../../src/bell/turn'
import { best } from '../../src/bell'
import type { DecisionClient, DecisionReceipt } from './client'
import {
  buildPublicStateSummary,
  classifyDecision,
  detectObviousBlunders,
  executeMacroCandidate,
  type BlunderEvent,
  type BlunderKind,
  type BypassReason,
  type MacroCategory,
} from './seam'
import {
  computeVerdict,
  pairedCompare,
  summarizeLatency,
  wilsonCI,
  type ArmMetrics,
  type VerdictResult,
} from './stats'

export const DEFAULT_BENCH_SEED = 20261220
export const DEFAULT_GAMES_PER_SET = 6 // 6 curated sets x 6 games (3 mirrored pairs) = 36 games

export const ARM_CONFIGS = [
  { armId: 'A' as const, label: 'Control (stepBellBot)', model: null },
  { armId: 'B' as const, label: 'System 1 · liquid/d1.3-ultra', model: 'liquid/d1.3-ultra' },
  { armId: 'C' as const, label: 'System 1 · google/gemini-decision-2', model: 'google/gemini-decision-2' },
] as const

export interface ScheduledGame {
  gameIndex: number
  gameId: string
  pairId: string
  worldIndex: number
  worldId: string
  worldName: string
  draftSeed: number
  dealSeed: number
  pairIndex: number
  seatRole: 'first' | 'second'
  reverse: boolean
  evalLane: string
  opponentLane: string
}

export interface MacroDecisionRecord {
  step: number
  turn: number
  phase: string
  activeSeat: 'eval' | 'opponent'
  category: MacroCategory
  legalCount: number
  candidateCount: number
  candidates: { id: string; label: string; isHeuristicChoice: boolean }[]
  chosenId: string
  chosenLabel: string
  agreedWithHeuristic: boolean
  blunders: BlunderEvent[]
  receipt: DecisionReceipt | null
}

export interface GameRecord {
  armId: 'A' | 'B' | 'C'
  model: string | null
  gameIndex: number
  gameId: string
  pairId: string
  worldId: string
  worldName: string
  draftSeed: number
  dealSeed: number
  seatRole: 'first' | 'second'
  evalLane: string
  opponentLane: string
  outcome: 'win' | 'loss' | 'draw'
  points: number
  totalTurns: number
  evalBotTurns: number
  finalEvalLife: number
  finalOpponentLife: number
  engineStepsEval: number
  engineStepsTotal: number
  illegalMoves: number
  macroDecisions: number
  deterministicBypasses: number
  bypassCounts: Record<BypassReason, number>
  liveApiCalls: number
  fallbackCalls: number
  totalCostUsd: number
  totalInputTokens: number
  totalOutputTokens: number
  totalAddedLatencyMs: number
  botTurnLatenciesMs: number[]
  allActedTurnLatenciesMs: number[]
  blunders: (BlunderEvent & { turn: number; phase: string; category: MacroCategory; chosenLabel: string })[]
  decisions: MacroDecisionRecord[]
}

export interface SetBreakdownRow {
  worldId: string
  worldName: string
  gamesPerArm: number
  armAWinRate: number
  armBWinRate: number
  armCWinRate: number
  armBDelta: number
  armCDelta: number
  armBBlunders: number
  armCBlunders: number
  armABlunders: number
}

export interface BenchmarkResult {
  schemaVersion: 1
  generatedAt: string
  seed: number
  gamesPerArm: number
  curatedSets: { id: string; name: string; engineType: 'scripted-families' | 'bell-law' }[]
  arms: {
    A: ArmMetrics
    B: ArmMetrics
    C: ArmMetrics
  }
  bySet: SetBreakdownRow[]
  verdict: VerdictResult
  receiptAudit: {
    totalLiveReceipts: number
    uniqueRequestIds: number
    allZeroOutputTokens: boolean
    allNonEmptyRequestIds: boolean
    totalFallbackCalls: number
    totalCostUsd: number
    rawGamesSha256: string
  }
}

export interface FullBenchmarkOutput {
  summary: BenchmarkResult
  games: {
    A: GameRecord[]
    B: GameRecord[]
    C: GameRecord[]
  }
}

export function curatedWorlds(): World[] {
  return editions as unknown as World[]
}

export interface PreparedMatch {
  meta: ScheduledGame
  world: World
  seatA: ReturnType<typeof draft>[number]
  seatB: ReturnType<typeof draft>[number]
}

/** Build a deterministic, play/draw-mirrored schedule across Maelstrom's 6 curated sets. */
export function buildSchedule(
  totalGames = 36,
  baseSeed = DEFAULT_BENCH_SEED,
): PreparedMatch[] {
  const worlds = curatedWorlds()
  if (totalGames < 2 || totalGames % 2 !== 0) {
    throw new Error('totalGames must be an even integer >= 2 to preserve mirrored play/draw pairs.')
  }
  const pairsNeeded = totalGames / 2
  const draftCache = new Map<string, ReturnType<typeof draft>>()
  const matches: PreparedMatch[] = []

  for (let p = 0; p < pairsNeeded; p++) {
    const worldIndex = p % worlds.length
    const roundInWorld = Math.floor(p / worlds.length)
    const world = worlds[worldIndex]
    const podIndex = Math.floor(roundInWorld / 4)
    const pairInPod = roundInWorld % 4
    const draftSeed = baseSeed + worldIndex * 997 + podIndex * 7919
    const cacheKey = `${world.id}:${draftSeed}`
    let seats = draftCache.get(cacheKey)
    if (!seats) {
      seats = draft(world, draftSeed, new DraftEvidence(world))
      draftCache.set(cacheKey, seats)
    }
    const seatA = seats[pairInPod * 2]
    const seatB = seats[pairInPod * 2 + 1]
    const dealSeed = baseSeed + 10_000 + p * 131
    const pairId = `pair-${String(p + 1).padStart(2, '0')}-${world.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

    for (const reverse of [false, true]) {
      const gameIndex = matches.length
      const seatRole: 'first' | 'second' = reverse ? 'second' : 'first'
      const evalSeat = reverse ? seatB : seatA
      const oppSeat = reverse ? seatA : seatB
      matches.push({
        meta: {
          gameIndex,
          gameId: `g${String(gameIndex + 1).padStart(2, '0')}-${seatRole}`,
          pairId,
          worldIndex,
          worldId: world.id,
          worldName: world.name,
          draftSeed,
          dealSeed,
          pairIndex: p,
          seatRole,
          reverse,
          evalLane: evalSeat.lane,
          opponentLane: oppSeat.lane,
        },
        world,
        seatA,
        seatB,
      })
    }
  }
  return matches
}

function emptyBypassCounts(): Record<BypassReason, number> {
  return {
    single_option: 0,
    payment: 0,
    pending_trigger: 0,
    choice_resolution: 0,
    legend_rule: 0,
    assign_damage: 0,
    cleanup: 0,
    opening_bottom: 0,
    auto_land: 0,
    selecting_mid_step: 0,
    quiet_priority: 0,
  }
}

function emptyBlunderCounts(): Record<BlunderKind, number> {
  return {
    missed_lethal_attack: 0,
    missed_lethal_burn: 0,
    lethal_non_block: 0,
    suicidal_free_loss_attack: 0,
    wasted_creature_pass: 0,
    extreme_mulligan_blunder: 0,
  }
}

export async function runSingleGame(
  prepared: PreparedMatch,
  armId: 'A' | 'B' | 'C',
  model: string | null,
  client: DecisionClient | null,
): Promise<GameRecord> {
  const { meta, world, seatA, seatB } = prepared
  // In both sub-games of a pair, seatA goes first when reverse=false and seatB goes first when reverse=true.
  // Actually: in deal(world, seatA, seatB, dealSeed, false), seatA is d.sides[0] (plays first) and seatB is d.sides[1].
  // When reverse=true, keep the EXACT SAME starting decks/hands/order (seatA first, seatB second),
  // and flip WHICH seat the evaluated bot controls! That guarantees Arm A (Control) is 50.0% by exact symmetry!
  const g = deal(world, seatA, seatB, meta.dealSeed, false)
  const evalSeatId = meta.reverse ? seatB.id : seatA.id
  const oppSeatId = meta.reverse ? seatA.id : seatB.id

  const bypassCounts = emptyBypassCounts()
  const decisions: MacroDecisionRecord[] = []
  const blunders: GameRecord['blunders'] = []
  const botTurnLatencyMap = new Map<number, number>()
  const allActedTurnLatencyMap = new Map<number, number>()

  let engineStepsTotal = 0
  let engineStepsEval = 0
  let illegalMoves = 0
  let macroDecisions = 0
  let deterministicBypasses = 0
  let liveApiCalls = 0
  let fallbackCalls = 0
  let totalCostUsd = 0
  let totalInputTokens = 0
  let totalOutputTokens = 0
  let totalAddedLatencyMs = 0

  while (!g.d.winner) {
    if (engineStepsTotal > 2500 || g.d.turn > 120) {
      g.d.winner = 'draw'
      break
    }

    if (g.d.turn > 0 && g.d.active === evalSeatId && !botTurnLatencyMap.has(g.d.turn)) {
      botTurnLatencyMap.set(g.d.turn, 0)
    }

    // Opponent always runs deterministic stepBellBot (best())
    if (g.d.priority !== evalSeatId) {
      const moves = decision(g)
      moves[best(moves)].go()
      settle(g)
      engineStepsTotal++
      continue
    }

    const currentTurn = g.d.turn
    const currentPhase = g.d.phase
    const isBotActive = g.d.active === evalSeatId
    if (!allActedTurnLatencyMap.has(currentTurn)) {
      allActedTurnLatencyMap.set(currentTurn, 0)
    }

    const classified = classifyDecision(g, evalSeatId)

    if (classified.kind === 'bypass') {
      deterministicBypasses++
      bypassCounts[classified.reason]++
      const moves = decision(g)
      const mv = moves[classified.moveIndex]
      if (!mv) {
        illegalMoves++
        throw new Error(`Bypass selected invalid index ${classified.moveIndex}`)
      }
      mv.go()
      settle(g)
      engineStepsEval++
      engineStepsTotal++
      continue
    }

    // Macro decision point
    macroDecisions++
    let chosenCandidate = classified.candidates[classified.heuristicIndex]
    let receipt: DecisionReceipt | null = null

    if (model !== null) {
      if (!client) throw new Error(`DecisionClient required for System-1 arm ${armId} (${model})`)
      const stateText = buildPublicStateSummary(g, evalSeatId, world, classified.category, classified.candidates)
      receipt = await client.decide({
        model,
        category: classified.category,
        stateText,
        candidates: classified.candidates,
      })
      const found = classified.candidates.find((c) => c.id === receipt!.chosenId)
      if (!found) {
        illegalMoves++
        throw new Error(`System-1 returned non-enumerated candidate ID: ${receipt.chosenId}`)
      }
      chosenCandidate = found

      if (receipt.fallbackReason) {
        fallbackCalls++
      } else {
        liveApiCalls++
      }
      totalCostUsd += receipt.costUsd
      totalInputTokens += receipt.inputTokens
      totalOutputTokens += receipt.outputTokens
      totalAddedLatencyMs += receipt.latencyMs
      allActedTurnLatencyMap.set(currentTurn, (allActedTurnLatencyMap.get(currentTurn) ?? 0) + receipt.latencyMs)
      if (isBotActive && currentTurn > 0) {
        botTurnLatencyMap.set(currentTurn, (botTurnLatencyMap.get(currentTurn) ?? 0) + receipt.latencyMs)
      }
    }

    const detected = detectObviousBlunders(g, evalSeatId, classified.category, chosenCandidate, classified.candidates)
    for (const b of detected) {
      blunders.push({
        ...b,
        turn: currentTurn,
        phase: currentPhase,
        category: classified.category,
        chosenLabel: chosenCandidate.label,
      })
    }

    decisions.push({
      step: engineStepsTotal,
      turn: currentTurn,
      phase: currentPhase,
      activeSeat: isBotActive ? 'eval' : 'opponent',
      category: classified.category,
      legalCount: classified.legalCount,
      candidateCount: classified.candidates.length,
      candidates: classified.candidates.map((c) => ({
        id: c.id,
        label: c.label,
        isHeuristicChoice: c.isHeuristicChoice,
      })),
      chosenId: chosenCandidate.id,
      chosenLabel: chosenCandidate.label,
      agreedWithHeuristic: chosenCandidate.isHeuristicChoice,
      blunders: detected,
      receipt,
    })

    const { engineSteps } = executeMacroCandidate(g, chosenCandidate)
    engineStepsEval += engineSteps
    engineStepsTotal += engineSteps
  }

  const outcome: 'win' | 'loss' | 'draw' =
    g.d.winner === 'draw' ? 'draw' : g.d.winner === evalSeatId ? 'win' : 'loss'
  const points = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0

  return {
    armId,
    model,
    gameIndex: meta.gameIndex,
    gameId: meta.gameId,
    pairId: meta.pairId,
    worldId: meta.worldId,
    worldName: meta.worldName,
    draftSeed: meta.draftSeed,
    dealSeed: meta.dealSeed,
    seatRole: meta.seatRole,
    evalLane: meta.evalLane,
    opponentLane: meta.opponentLane,
    outcome,
    points,
    totalTurns: g.d.turn,
    evalBotTurns: botTurnLatencyMap.size,
    finalEvalLife: g.side(evalSeatId).life,
    finalOpponentLife: g.side(oppSeatId).life,
    engineStepsEval,
    engineStepsTotal,
    illegalMoves,
    macroDecisions,
    deterministicBypasses,
    bypassCounts,
    liveApiCalls,
    fallbackCalls,
    totalCostUsd: Math.round(totalCostUsd * 1e9) / 1e9,
    totalInputTokens,
    totalOutputTokens,
    totalAddedLatencyMs: Math.round(totalAddedLatencyMs * 100) / 100,
    botTurnLatenciesMs: [...botTurnLatencyMap.values()].map((v) => Math.round(v * 100) / 100),
    allActedTurnLatenciesMs: [...allActedTurnLatencyMap.values()].map((v) => Math.round(v * 100) / 100),
    blunders,
    decisions,
  }
}

export function serializeRawGames(games: { A: GameRecord[]; B: GameRecord[]; C: GameRecord[] }): string {
  return JSON.stringify(games, null, 2) + '\n'
}

export function sha256Hex(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

export function aggregateArmMetrics(
  armId: 'A' | 'B' | 'C',
  label: string,
  model: string | null,
  records: GameRecord[],
  controlRecords: GameRecord[] | null,
): ArmMetrics {
  const wins = records.filter((r) => r.outcome === 'win').length
  const losses = records.filter((r) => r.outcome === 'loss').length
  const draws = records.filter((r) => r.outcome === 'draw').length
  const winStats = wilsonCI(wins, losses, draws)

  const illegalMoves = records.reduce((s, r) => s + r.illegalMoves, 0)
  const totalEngineSteps = records.reduce((s, r) => s + r.engineStepsEval, 0)
  const macroDecisions = records.reduce((s, r) => s + r.macroDecisions, 0)
  const deterministicBypasses = records.reduce((s, r) => s + r.deterministicBypasses, 0)
  const collapsedCombatToggleSteps = totalEngineSteps - macroDecisions - deterministicBypasses
  const totalDecisionPoints = macroDecisions + deterministicBypasses
  const liveApiCalls = records.reduce((s, r) => s + r.liveApiCalls, 0)
  const fallbackCalls = records.reduce((s, r) => s + r.fallbackCalls, 0)
  const totalCostUsd = Math.round(records.reduce((s, r) => s + r.totalCostUsd, 0) * 1e9) / 1e9
  const totalInputTokens = records.reduce((s, r) => s + r.totalInputTokens, 0)
  const totalOutputTokens = records.reduce((s, r) => s + r.totalOutputTokens, 0)

  const blundersByKind = emptyBlunderCounts()
  let blundersTotal = 0
  const servedModels = new Set<string>()
  const providers = new Set<string>()
  const callLatencies: number[] = []
  const botTurnLatencies: number[] = []
  const botTurnWithCallsLatencies: number[] = []
  const allCallTurnLatencies: number[] = []
  const gameLatencies: number[] = []

  for (const r of records) {
    for (const b of r.blunders) {
      blundersByKind[b.kind]++
      blundersTotal++
    }
    botTurnLatencies.push(...r.botTurnLatenciesMs)
    botTurnWithCallsLatencies.push(...r.botTurnLatenciesMs.filter((v) => v > 0))
    allCallTurnLatencies.push(...r.allActedTurnLatenciesMs.filter((v) => v > 0))
    gameLatencies.push(r.totalAddedLatencyMs)
    for (const d of r.decisions) {
      if (d.receipt && !d.receipt.fallbackReason) {
        servedModels.add(d.receipt.servedModel)
        providers.add(d.receipt.provider)
        callLatencies.push(d.receipt.latencyMs)
      }
    }
  }

  const avgGameTurns =
    records.length ? Math.round((records.reduce((s, r) => s + r.totalTurns, 0) / records.length) * 100) / 100 : 0

  return {
    armId,
    label,
    model,
    servedModels: [...servedModels].sort(),
    providers: [...providers].sort(),
    winStats,
    illegalMoves,
    illegalMoveRate: totalEngineSteps ? Math.round((illegalMoves / totalEngineSteps) * 10000) / 10000 : 0,
    totalEngineSteps,
    macroDecisions,
    collapsedCombatToggleSteps,
    deterministicBypasses,
    decisionBypassRate: totalDecisionPoints
      ? Math.round((deterministicBypasses / totalDecisionPoints) * 10000) / 10000
      : 0,
    engineStepAvoidanceRate: totalEngineSteps
      ? Math.round(((totalEngineSteps - macroDecisions) / totalEngineSteps) * 10000) / 10000
      : 0,
    liveApiCalls,
    fallbackCalls,
    fallbackRate:
      liveApiCalls + fallbackCalls
        ? Math.round((fallbackCalls / (liveApiCalls + fallbackCalls)) * 10000) / 10000
        : 0,
    blundersTotal,
    blundersPerGame: records.length ? Math.round((blundersTotal / records.length) * 100) / 100 : 0,
    blundersByKind,
    addedLatencyPerBotTurnMs: summarizeLatency(botTurnLatencies),
    addedLatencyPerBotTurnWithCallsMs: summarizeLatency(botTurnWithCallsLatencies),
    addedLatencyPerAllCallTurnsMs: summarizeLatency(allCallTurnLatencies),
    latencyPerCallMs: summarizeLatency(callLatencies),
    totalLatencyPerGameMs: summarizeLatency(gameLatencies),
    totalCostUsd,
    costPerGameUsd: records.length ? Math.round((totalCostUsd / records.length) * 1e7) / 1e7 : 0,
    totalInputTokens,
    totalOutputTokens,
    avgGameTurns,
    pairedVsControl:
      controlRecords !== null
        ? pairedCompare(
            records.map((r) => r.points),
            controlRecords.map((r) => r.points),
          )
        : null,
  }
}

export function buildSummaryFromGames(
  games: { A: GameRecord[]; B: GameRecord[]; C: GameRecord[] },
  seed: number,
  generatedAt = new Date().toISOString(),
): BenchmarkResult {
  const worlds = curatedWorlds()
  const armA = aggregateArmMetrics('A', ARM_CONFIGS[0].label, null, games.A, null)
  const armB = aggregateArmMetrics('B', ARM_CONFIGS[1].label, ARM_CONFIGS[1].model, games.B, games.A)
  const armC = aggregateArmMetrics('C', ARM_CONFIGS[2].label, ARM_CONFIGS[2].model, games.C, games.A)

  const worldIds = [...new Set(games.A.map((g) => g.worldId))]
  const bySet: SetBreakdownRow[] = worldIds.map((worldId) => {
    const gA = games.A.filter((g) => g.worldId === worldId)
    const gB = games.B.filter((g) => g.worldId === worldId)
    const gC = games.C.filter((g) => g.worldId === worldId)
    const rate = (arr: GameRecord[]) =>
      arr.length ? Math.round((arr.reduce((s, r) => s + r.points, 0) / arr.length) * 10000) / 10000 : 0
    const rA = rate(gA)
    const rB = rate(gB)
    const rC = rate(gC)
    return {
      worldId,
      worldName: gA[0]?.worldName ?? worldId,
      gamesPerArm: gA.length,
      armAWinRate: rA,
      armBWinRate: rB,
      armCWinRate: rC,
      armBDelta: Math.round((rB - rA) * 10000) / 10000,
      armCDelta: Math.round((rC - rA) * 10000) / 10000,
      armABlunders: gA.reduce((s, r) => s + r.blunders.length, 0),
      armBBlunders: gB.reduce((s, r) => s + r.blunders.length, 0),
      armCBlunders: gC.reduce((s, r) => s + r.blunders.length, 0),
    }
  })

  const liveReceipts = [...games.B, ...games.C]
    .flatMap((g) => g.decisions)
    .map((d) => d.receipt)
    .filter((r): r is DecisionReceipt => r !== null && r.fallbackReason === null)

  const uniqueRequestIds = new Set(liveReceipts.map((r) => r.requestId).filter(Boolean)).size
  const allZeroOutputTokens = liveReceipts.every((r) => r.outputTokens === 0)
  const allNonEmptyRequestIds = liveReceipts.every((r) => r.requestId.trim().length > 0)
  const totalFallbackCalls = armB.fallbackCalls + armC.fallbackCalls
  const totalCostUsd = Math.round((armB.totalCostUsd + armC.totalCostUsd) * 1e9) / 1e9
  const rawGamesSha256 = sha256Hex(serializeRawGames(games))

  const verdict = computeVerdict(armA, armB, armC)

  return {
    schemaVersion: 1,
    generatedAt,
    seed,
    gamesPerArm: games.A.length,
    curatedSets: worlds
      .filter((w) => worldIds.includes(w.id))
      .map((w) => ({
        id: w.id,
        name: w.name,
        engineType: w.bellLaw ? ('bell-law' as const) : ('scripted-families' as const),
      })),
    arms: { A: armA, B: armB, C: armC },
    bySet,
    verdict,
    receiptAudit: {
      totalLiveReceipts: liveReceipts.length,
      uniqueRequestIds,
      allZeroOutputTokens,
      allNonEmptyRequestIds,
      totalFallbackCalls,
      totalCostUsd,
      rawGamesSha256,
    },
  }
}

export async function runBenchmark(options: {
  totalGames?: number
  seed?: number
  client: DecisionClient
  onProgress?: (msg: string) => void
}): Promise<FullBenchmarkOutput> {
  const totalGames = options.totalGames ?? 36
  const seed = options.seed ?? DEFAULT_BENCH_SEED
  const schedule = buildSchedule(totalGames, seed)

  options.onProgress?.(`Running Arm A (Control stepBellBot) across ${totalGames} seeded games...`)
  const gamesA: GameRecord[] = []
  for (const match of schedule) {
    gamesA.push(await runSingleGame(match, 'A', null, null))
  }
  options.onProgress?.(
    `Arm A complete: ${gamesA.filter((g) => g.outcome === 'win').length}W-${gamesA.filter((g) => g.outcome === 'loss').length}L-${gamesA.filter((g) => g.outcome === 'draw').length}D`,
  )

  // Run Arm B (Liquid) and Arm C (Google) concurrently across providers,
  // while keeping each individual arm strictly sequential (concurrency=1 per arm)
  // so per-call and per-turn latencies experience zero self-contention.
  const runSystem1Arm = async (armId: 'B' | 'C', model: string) => {
    const list: GameRecord[] = []
    for (let i = 0; i < schedule.length; i++) {
      const rec = await runSingleGame(schedule[i], armId, model, options.client)
      list.push(rec)
      if ((i + 1) % 6 === 0 || i === schedule.length - 1) {
        const w = list.filter((g) => g.outcome === 'win').length
        const l = list.filter((g) => g.outcome === 'loss').length
        const d = list.filter((g) => g.outcome === 'draw').length
        const cost = list.reduce((s, g) => s + g.totalCostUsd, 0)
        options.onProgress?.(
          `Arm ${armId} (${model}) ${i + 1}/${schedule.length}: ${w}W-${l}L-${d}D · ${list.reduce((s, g) => s + g.liveApiCalls, 0)} live calls · $${cost.toFixed(4)}`,
        )
      }
    }
    return list
  }

  const [gamesB, gamesC] = await Promise.all([
    runSystem1Arm('B', ARM_CONFIGS[1].model),
    runSystem1Arm('C', ARM_CONFIGS[2].model),
  ])

  const games = { A: gamesA, B: gamesB, C: gamesC }
  const summary = buildSummaryFromGames(games, seed)
  return { summary, games }
}
