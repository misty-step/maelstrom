import type { BlunderKind } from './seam'

export interface WilsonInterval {
  wins: number
  losses: number
  draws: number
  games: number
  points: number
  rate: number
  ci95Low: number
  ci95High: number
}

export interface LatencySummary {
  n: number
  meanMs: number
  p50Ms: number
  p95Ms: number
  maxMs: number
}

export interface PairedComparison {
  games: number
  armPoints: number
  controlPoints: number
  deltaRate: number
  flippedLossToWin: number
  flippedWinToLoss: number
  unchanged: number
  exactSignTestP: number
  bootstrapCi95Low: number
  bootstrapCi95High: number
}

export interface ArmMetrics {
  armId: 'A' | 'B' | 'C'
  label: string
  model: string | null
  servedModels: string[]
  providers: string[]
  winStats: WilsonInterval
  illegalMoves: number
  illegalMoveRate: number
  totalEngineSteps: number
  macroDecisions: number
  collapsedCombatToggleSteps: number
  deterministicBypasses: number
  decisionBypassRate: number
  engineStepAvoidanceRate: number
  liveApiCalls: number
  fallbackCalls: number
  fallbackRate: number
  blundersTotal: number
  blundersPerGame: number
  blundersByKind: Record<BlunderKind, number>
  addedLatencyPerBotTurnMs: LatencySummary
  addedLatencyPerBotTurnWithCallsMs: LatencySummary
  addedLatencyPerAllCallTurnsMs: LatencySummary
  latencyPerCallMs: LatencySummary
  totalLatencyPerGameMs: LatencySummary
  totalCostUsd: number
  costPerGameUsd: number
  totalInputTokens: number
  totalOutputTokens: number
  avgGameTurns: number
  pairedVsControl: PairedComparison | null
}

export interface VerdictResult {
  recommendation: 'SHIP' | 'HOLD' | 'KILL'
  recommendedArm: 'B' | 'C' | null
  latencyBarMs: number
  criteria: {
    armId: 'B' | 'C'
    model: string
    zeroIllegalMoves: boolean
    lowFallbackRate: boolean
    beatsControlWinRate: boolean
    ciExcludesFifty: boolean
    blundersNotWorse: boolean
    meetsP50LatencyBar: boolean
    meetsP95LatencyBar: boolean
    costWithinBudget: boolean
    armVerdict: 'SHIP' | 'HOLD' | 'KILL'
    reason: string
  }[]
  headline: string
  rationale: string[]
}

const round = (n: number, digits = 4) => {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

/** Exact Wilson score 95% confidence interval for proportion p = points / games. */
export function wilsonCI(wins: number, losses: number, draws: number): WilsonInterval {
  const games = wins + losses + draws
  const points = wins + 0.5 * draws
  if (games <= 0) {
    return { wins, losses, draws, games: 0, points: 0, rate: 0, ci95Low: 0, ci95High: 0 }
  }
  const z = 1.959963984540054
  const z2 = z * z
  const p = points / games
  const denom = 1 + z2 / games
  const center = (p + z2 / (2 * games)) / denom
  const half = (z * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games))) / denom
  return {
    wins,
    losses,
    draws,
    games,
    points,
    rate: round(p, 4),
    ci95Low: round(Math.max(0, center - half), 4),
    ci95High: round(Math.min(1, center + half), 4),
  }
}

/** Nearest-rank percentile summary over numeric latency samples. */
export function summarizeLatency(values: number[]): LatencySummary {
  if (!values.length) return { n: 0, meanMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * q) - 1))]
  const mean = sorted.reduce((s, v) => s + v, 0) / sorted.length
  return {
    n: sorted.length,
    meanMs: round(mean, 2),
    p50Ms: round(at(0.5), 2),
    p95Ms: round(at(0.95), 2),
    maxMs: round(sorted[sorted.length - 1], 2),
  }
}

function logFactorial(n: number): number {
  let sum = 0
  for (let i = 2; i <= n; i++) sum += Math.log(i)
  return sum
}

/** Exact two-sided binomial sign test p-value on discordant pairs (k wins out of m = w + l). */
export function exactSignTestP(flippedWin: number, flippedLoss: number): number {
  const m = flippedWin + flippedLoss
  if (m === 0) return 1
  const k = Math.min(flippedWin, flippedLoss)
  let tail = 0
  const logM = logFactorial(m)
  const logHalfM = m * Math.log(0.5)
  for (let i = 0; i <= k; i++) {
    tail += Math.exp(logM - logFactorial(i) - logFactorial(m - i) + logHalfM)
  }
  return round(Math.min(1, 2 * tail), 4)
}

function splitMix32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x9e3779b9) >>> 0
    let z = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return ((z ^ (z >>> 15)) >>> 0) / 2 ** 32
  }
}

export function pairedCompare(
  armPoints: number[],
  controlPoints: number[],
  seed = 20261220,
  resamples = 4000,
): PairedComparison {
  if (armPoints.length !== controlPoints.length) {
    throw new Error('Paired comparison requires identical game counts.')
  }
  const n = armPoints.length
  const deltas = armPoints.map((p, i) => p - controlPoints[i])
  const flippedLossToWin = deltas.filter((d) => d > 0).length
  const flippedWinToLoss = deltas.filter((d) => d < 0).length
  const unchanged = n - flippedLossToWin - flippedWinToLoss
  const totalArm = armPoints.reduce((s, v) => s + v, 0)
  const totalCtrl = controlPoints.reduce((s, v) => s + v, 0)
  const deltaRate = n ? (totalArm - totalCtrl) / n : 0

  const rng = splitMix32(seed)
  const boot: number[] = []
  for (let b = 0; b < resamples; b++) {
    let sum = 0
    for (let i = 0; i < n; i++) sum += deltas[Math.floor(rng() * n)]
    boot.push(n ? sum / n : 0)
  }
  boot.sort((a, b) => a - b)
  return {
    games: n,
    armPoints: totalArm,
    controlPoints: totalCtrl,
    deltaRate: round(deltaRate, 4),
    flippedLossToWin,
    flippedWinToLoss,
    unchanged,
    exactSignTestP: exactSignTestP(flippedLossToWin, flippedWinToLoss),
    bootstrapCi95Low: round(boot[Math.floor(resamples * 0.025)] ?? 0, 4),
    bootstrapCi95High: round(boot[Math.floor(resamples * 0.975)] ?? 0, 4),
  }
}

export const LATENCY_BAR_MS = 400
export const MAX_COST_PER_GAME_USD = 0.05

/** Pre-committed SHIP / HOLD / KILL decision rubric evaluated strictly from measured arm metrics. */
export function computeVerdict(armA: ArmMetrics, armB: ArmMetrics, armC: ArmMetrics): VerdictResult {
  const candidates: ArmMetrics[] = [armB, armC]
  const criteria = candidates.map((arm) => {
    const zeroIllegalMoves = arm.illegalMoves === 0 && arm.illegalMoveRate === 0
    const lowFallbackRate = arm.fallbackRate < 0.05
    const delta = arm.pairedVsControl?.deltaRate ?? arm.winStats.rate - armA.winStats.rate
    const beatsControlWinRate = arm.winStats.rate > armA.winStats.rate && delta >= 0.08
    const ciExcludesFifty = arm.winStats.ci95Low > 0.5 || (arm.pairedVsControl?.bootstrapCi95Low ?? -1) > 0
    const blundersNotWorse = arm.blundersTotal <= armA.blundersTotal
    const meetsP50LatencyBar = arm.addedLatencyPerBotTurnMs.p50Ms < LATENCY_BAR_MS
    const meetsP95LatencyBar = arm.addedLatencyPerBotTurnMs.p95Ms < LATENCY_BAR_MS
    const costWithinBudget = arm.costPerGameUsd <= MAX_COST_PER_GAME_USD

    let armVerdict: 'SHIP' | 'HOLD' | 'KILL'
    let reason: string

    if (!zeroIllegalMoves) {
      armVerdict = 'KILL'
      reason = `Violated 0% illegal move invariant (${arm.illegalMoves} illegal moves).`
    } else if (!lowFallbackRate) {
      armVerdict = 'KILL'
      reason = `Provider fallback rate too high (${(arm.fallbackRate * 100).toFixed(1)}%).`
    } else if (
      beatsControlWinRate &&
      ciExcludesFifty &&
      blundersNotWorse &&
      meetsP50LatencyBar &&
      arm.addedLatencyPerBotTurnMs.p95Ms < LATENCY_BAR_MS * 2 &&
      costWithinBudget
    ) {
      armVerdict = 'SHIP'
      reason = `Beats control by +${(delta * 100).toFixed(1)}pp with statistical separation, <= control blunders, p50 ${arm.addedLatencyPerBotTurnMs.p50Ms}ms (<${LATENCY_BAR_MS}ms bar), and $${arm.costPerGameUsd.toFixed(4)}/game.`
    } else if (
      arm.winStats.rate >= armA.winStats.rate - 0.06 &&
      arm.blundersTotal <= Math.max(armA.blundersTotal + 6, Math.ceil(armA.blundersTotal * 1.6)) &&
      costWithinBudget
    ) {
      armVerdict = 'HOLD'
      const gaps: string[] = []
      if (!meetsP50LatencyBar) {
        gaps.push(`p50 added latency ${arm.addedLatencyPerBotTurnMs.p50Ms}ms exceeds ${LATENCY_BAR_MS}ms bar`)
      } else if (!meetsP95LatencyBar) {
        gaps.push(`p95 tail latency ${arm.addedLatencyPerBotTurnMs.p95Ms}ms exceeds ${LATENCY_BAR_MS}ms bar`)
      }
      if (!beatsControlWinRate || !ciExcludesFifty) {
        gaps.push(
          `win rate ${(arm.winStats.rate * 100).toFixed(1)}% (95% CI ${(arm.winStats.ci95Low * 100).toFixed(1)}–${(arm.winStats.ci95High * 100).toFixed(1)}%) does not decisively beat Control (${(armA.winStats.rate * 100).toFixed(1)}%)`,
        )
      }
      if (!blundersNotWorse) {
        gaps.push(`more obvious blunders than Control (${arm.blundersTotal} vs ${armA.blundersTotal})`)
      }
      reason = `Competitive or promising signal, but blocked from live wiring: ${gaps.join('; ')}.`
    } else {
      armVerdict = 'KILL'
      const reasons: string[] = []
      if (arm.winStats.rate < armA.winStats.rate - 0.06) {
        reasons.push(
          `underperformed Control (${(arm.winStats.rate * 100).toFixed(1)}% vs ${(armA.winStats.rate * 100).toFixed(1)}%, delta ${(delta * 100).toFixed(1)}pp)`,
        )
      }
      if (arm.blundersTotal > Math.max(armA.blundersTotal + 6, Math.ceil(armA.blundersTotal * 1.6))) {
        reasons.push(`excessive obvious blunders (${arm.blundersTotal} vs Control ${armA.blundersTotal})`)
      }
      if (!meetsP50LatencyBar) {
        reasons.push(`p50 ${arm.addedLatencyPerBotTurnMs.p50Ms}ms/turn exceeded ${LATENCY_BAR_MS}ms bar`)
      }
      if (!costWithinBudget) {
        reasons.push(`cost $${arm.costPerGameUsd.toFixed(4)}/game exceeded $${MAX_COST_PER_GAME_USD} cap`)
      }
      reason = reasons.join('; ') + '.'
    }

    return {
      armId: arm.armId as 'B' | 'C',
      model: arm.model!,
      zeroIllegalMoves,
      lowFallbackRate,
      beatsControlWinRate,
      ciExcludesFifty,
      blundersNotWorse,
      meetsP50LatencyBar,
      meetsP95LatencyBar,
      costWithinBudget,
      armVerdict,
      reason,
    }
  })

  const ships = criteria.filter((c) => c.armVerdict === 'SHIP')
  const holds = criteria.filter((c) => c.armVerdict === 'HOLD')

  let recommendation: 'SHIP' | 'HOLD' | 'KILL'
  let recommendedArm: 'B' | 'C' | null = null
  if (ships.length) {
    recommendation = 'SHIP'
    const bestShip = ships.sort((x, y) => {
      const ax = x.armId === 'B' ? armB : armC
      const ay = y.armId === 'B' ? armB : armC
      return ay.winStats.rate - ax.winStats.rate || ax.addedLatencyPerBotTurnMs.p50Ms - ay.addedLatencyPerBotTurnMs.p50Ms
    })[0]
    recommendedArm = bestShip.armId
  } else if (holds.length) {
    recommendation = 'HOLD'
    const bestHold = holds.sort((x, y) => {
      const ax = x.armId === 'B' ? armB : armC
      const ay = y.armId === 'B' ? armB : armC
      return ay.winStats.rate - ax.winStats.rate || ax.addedLatencyPerBotTurnMs.p50Ms - ay.addedLatencyPerBotTurnMs.p50Ms
    })[0]
    recommendedArm = bestHold.armId
  } else {
    recommendation = 'KILL'
    recommendedArm = null
  }

  const headline =
    recommendation === 'SHIP'
      ? `Arm ${recommendedArm} (${recommendedArm === 'B' ? armB.model : armC.model}) outperforms deterministic stepBellBot within the <${LATENCY_BAR_MS}ms/turn budget`
      : recommendation === 'HOLD'
        ? `Keep deterministic stepBellBot live; Arm ${recommendedArm} (${recommendedArm === 'B' ? armB.model : armC.model}) shows partial parity but needs tighter macro gating or stronger gameplay edge before live wiring`
        : `Keep deterministic stepBellBot live; neither System-1 model beats the heuristic cleanly within the <${LATENCY_BAR_MS}ms/turn bar`

  const rationale = criteria.map((c) => `Arm ${c.armId} (${c.model}) -> ${c.armVerdict}: ${c.reason}`)

  return {
    recommendation,
    recommendedArm,
    latencyBarMs: LATENCY_BAR_MS,
    criteria,
    headline,
    rationale,
  }
}
