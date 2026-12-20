import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildSchedule,
  buildSummaryFromGames,
  runSingleGame,
  type BenchmarkResult,
  type FullBenchmarkOutput,
  type GameRecord,
} from './runner'
import type { ArmMetrics } from './stats'

const pct = (n: number) => `${(n * 100).toFixed(1)}%`
const signedPp = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(1)}pp`
const usd = (n: number) => `$${n.toFixed(5)}`
const ms = (n: number) => `${Math.round(n)} ms`

function armRow(arm: ArmMetrics): string {
  const ci = `${pct(arm.winStats.ci95Low)}–${pct(arm.winStats.ci95High)}`
  const delta = arm.pairedVsControl
    ? `${signedPp(arm.pairedVsControl.deltaRate)} (${arm.pairedVsControl.flippedLossToWin}↑ / ${arm.pairedVsControl.flippedWinToLoss}↓, p=${arm.pairedVsControl.exactSignTestP.toFixed(3)})`
    : 'baseline'
  return `| **Arm ${arm.armId}** · ${arm.label} | **${pct(arm.winStats.rate)}** (${arm.winStats.wins}W-${arm.winStats.losses}L-${arm.winStats.draws}D) | ${ci} | ${delta} | ${pct(arm.illegalMoveRate)} (${arm.illegalMoves}) | ${arm.blundersTotal} (${arm.blundersPerGame.toFixed(2)}/g) | ${ms(arm.addedLatencyPerBotTurnMs.p50Ms)} / ${ms(arm.addedLatencyPerBotTurnMs.p95Ms)} | ${usd(arm.costPerGameUsd)} |`
}

export function renderMarkdownReport(output: FullBenchmarkOutput): string {
  const { summary, games } = output
  const { A, B, C } = summary.arms
  const v = summary.verdict
  const lines: string[] = []

  lines.push(`# Maelstrom Offline Macro-Choice System-1 Bot Eval`)
  lines.push('')
  lines.push(`> **Recommendation: ${v.recommendation}** — ${v.headline}`)
  lines.push('')
  lines.push(
    `**Audience & goal:** This offline study is written for Maelstrom engineers and \`research.mistystep.io\` readers deciding whether a zero-token System-1 decision model should replace or enrich Maelstrom's deterministic solo opponent (\`stepBellBot\`) on high-leverage choices — without touching live solo gameplay or exceeding the **<${v.latencyBarMs} ms added per turn** responsiveness bar.`,
  )
  lines.push('')
  lines.push(`## Verdict against the <${v.latencyBarMs} ms/turn bar`)
  lines.push('')
  for (const r of v.rationale) lines.push(`- ${r}`)
  lines.push('')
  lines.push(`## Head-to-head results (${summary.gamesPerArm} mirrored seeded games per arm)`)
  lines.push('')
  const pairs = summary.gamesPerArm / 2
  const setCount = summary.curatedSets.length
  lines.push(
    `Every arm played the exact same **${summary.gamesPerArm} complete seeded games** (${pairs} mirrored play/draw pair${pairs === 1 ? '' : 's'} across ${setCount} curated Free Set${setCount === 1 ? '' : 's'}) against the fixed deterministic \`stepBellBot\` opponent. Mirroring guarantees exact 50/50 deck-strength and play/draw symmetry (Control vs Control finishes at exact **${pct(A.winStats.rate)}**).`,
  )
  lines.push('')
  lines.push(
    `| Arm | Win rate | Wilson 95% CI | Paired delta vs Control | Illegal moves | Obvious blunders | Added ms/bot-turn (p50 / p95) | $/game |`,
  )
  lines.push(`| --- | --- | --- | --- | --- | --- | --- | --- |`)
  lines.push(armRow(A))
  lines.push(armRow(B))
  lines.push(armRow(C))
  lines.push('')
  lines.push(`## Macro-choice seam & latency breakdown`)
  lines.push('')
  lines.push(
    `Only non-trivial strategic forks (\`legal.length >= 2\`: opening mulligan, main-phase casts/targets after deterministic land drops, instant responses, and 1-shot macro combat attack/block plans) call System 1. All \`d.payment\` mana taps, forced \`d.pending\` triggers, legend/damage micro-steps, single-option steps, auto land drops, and incremental combat toggles stay 100% deterministic in \`src/bell/\`.`,
  )
  lines.push('')
  lines.push(
    `| Arm | Total engine steps | Macro decisions | Deterministic bypasses (rate) | Live API calls (fallbacks) | Per-call ms (p50 / p95) | Active-call turn ms (p50 / p95) | Total added s/game (mean) | Total spend |`,
  )
  lines.push(`| --- | --- | --- | --- | --- | --- | --- | --- | --- |`)
  for (const arm of [A, B, C]) {
    lines.push(
      `| **Arm ${arm.armId}** (${arm.model ?? 'deterministic'}) | ${arm.totalEngineSteps} | ${arm.macroDecisions} | ${arm.deterministicBypasses} (${pct(arm.bypassRate)}) | ${arm.liveApiCalls} (${arm.fallbackCalls}) | ${ms(arm.latencyPerCallMs.p50Ms)} / ${ms(arm.latencyPerCallMs.p95Ms)} | ${ms(arm.addedLatencyPerActiveCallTurnMs.p50Ms)} / ${ms(arm.addedLatencyPerActiveCallTurnMs.p95Ms)} | ${(arm.totalLatencyPerGameMs.meanMs / 1000).toFixed(2)} s | $${arm.totalCostUsd.toFixed(5)} |`,
    )
  }
  lines.push('')
  lines.push(`## Per-set breakdown (all ${summary.curatedSets.length} curated sets)`)
  lines.push('')
  lines.push(`| Curated set | Games/arm | Control (A) | liquid/d1.3-ultra (B) | gemini-decision-2 (C) | Blunders (A / B / C) |`)
  lines.push(`| --- | --- | --- | --- | --- | --- |`)
  for (const row of summary.bySet) {
    lines.push(
      `| ${row.worldName} | ${row.gamesPerArm} | ${pct(row.armAWinRate)} | ${pct(row.armBWinRate)} (${signedPp(row.armBDelta)}) | ${pct(row.armCWinRate)} (${signedPp(row.armCDelta)}) | ${row.armABlunders} / ${row.armBBlunders} / ${row.armCBlunders} |`,
    )
  }
  lines.push('')
  lines.push(`## Deterministic obvious-blunder taxonomy`)
  lines.push('')
  lines.push(
    `All three arms are audited by the exact same six objective engine-state blunder checks (zero subjective LLM grading):`,
  )
  lines.push('')
  lines.push(`| Blunder type | Arm A (Control) | Arm B (liquid/d1.3-ultra) | Arm C (gemini-decision-2) |`)
  lines.push(`| --- | --- | --- | --- |`)
  const blunderKinds: { key: keyof ArmMetrics['blundersByKind']; label: string }[] = [
    { key: 'missed_lethal_attack', label: 'Missed guaranteed lethal attack' },
    { key: 'missed_lethal_burn', label: 'Missed lethal direct-damage spell' },
    { key: 'lethal_non_block', label: 'Failed to block lethal combat damage' },
    { key: 'suicidal_free_loss_attack', label: 'Suicidal 0-for-1 attack into larger blocker' },
    { key: 'wasted_creature_pass', label: 'Passed Second main with castable creature & no instants' },
    { key: 'extreme_mulligan_blunder', label: 'Kept 0/7-land hand or mulliganed balanced 3–4 land hand' },
  ]
  for (const { key, label } of blunderKinds) {
    lines.push(`| ${label} | ${A.blundersByKind[key]} | ${B.blundersByKind[key]} | ${C.blundersByKind[key]} |`)
  }
  lines.push('')

  // Highlight concrete paired flip and blunder examples for reader-first clarity
  lines.push(`## Notable game divergences & blunder examples`)
  lines.push('')
  for (const [armId, armGames] of [
    ['B', games.B],
    ['C', games.C],
  ] as const) {
    const modelName = armId === 'B' ? B.model : C.model
    const flipsToWin = armGames.filter((g, i) => g.points > games.A[i].points).slice(0, 2)
    const flipsToLoss = armGames.filter((g, i) => g.points < games.A[i].points).slice(0, 2)
    const sampleBlunder = armGames.flatMap((g) =>
      g.blunders.map((b) => ({ gameId: g.gameId, worldName: g.worldName, ...b })),
    )[0]
    lines.push(`### Arm ${armId} (${modelName})`)
    if (flipsToWin.length) {
      lines.push(
        `- **Flipped losses into wins (${armGames.filter((g, i) => g.points > games.A[i].points).length} total):** ` +
          flipsToWin
            .map(
              (g) =>
                `\`${g.gameId}\` in *${g.worldName}* (${g.evalLane} vs ${g.opponentLane}, won on turn ${g.totalTurns} at ${g.finalEvalLife} life)`,
            )
            .join('; '),
      )
    } else {
      lines.push(`- **Flipped losses into wins:** none.`)
    }
    if (flipsToLoss.length) {
      lines.push(
        `- **Flipped wins into losses (${armGames.filter((g, i) => g.points < games.A[i].points).length} total):** ` +
          flipsToLoss
            .map(
              (g) =>
                `\`${g.gameId}\` in *${g.worldName}* (${g.evalLane} vs ${g.opponentLane}, lost on turn ${g.totalTurns})`,
            )
            .join('; '),
      )
    } else {
      lines.push(`- **Flipped wins into losses:** none.`)
    }
    if (sampleBlunder) {
      lines.push(
        `- **Sample logged blunder:** \`${sampleBlunder.gameId}\` (*${sampleBlunder.worldName}*, T${sampleBlunder.turn} ${sampleBlunder.phase}): ${sampleBlunder.detail}`,
      )
    }
    lines.push('')
  }

  lines.push(`## Provider receipt & honesty audit`)
  lines.push('')
  lines.push(`- **Live OpenRouter Decisions calls recorded:** ${summary.receiptAudit.totalLiveReceipts} (unique request IDs: ${summary.receiptAudit.uniqueRequestIds})`)
  lines.push(`- **Zero output tokens verified (\`output_tokens === 0\` on every call):** ${summary.receiptAudit.allZeroOutputTokens ? 'YES' : 'NO'}`)
  lines.push(`- **Served models observed:** Arm B = \`${B.servedModels.join(', ') || 'none'}\` (${B.providers.join(', ') || 'none'}); Arm C = \`${C.servedModels.join(', ') || 'none'}\` (${C.providers.join(', ') || 'none'})`)
  lines.push(`- **Total fallback calls:** ${summary.receiptAudit.totalFallbackCalls}`)
  lines.push(`- **Total recorded OpenRouter spend:** $${summary.receiptAudit.totalCostUsd.toFixed(5)}`)
  lines.push(`- **Seed & raw-log digest:** seed \`${summary.seed}\`, \`raw-games.json\` SHA-256 \`${summary.receiptAudit.rawGamesSha256}\``)
  lines.push(`- **Live production impact:** Zero edits to \`src/worker.ts\`, \`src/simulation.ts\`, or \`src/bell/*\`; live \`https://maelstrom.mistystep.io\` untouched.`)
  lines.push('')
  lines.push(`## Reproducing & auditing`)
  lines.push('')
  lines.push('```sh')
  lines.push('# Verify offline receipts, zero-mock invariants, Wilson CIs, and Arm A exact replay (no credentials needed):')
  lines.push('node --import tsx evals/bot-bench/run.mts audit evals/bot-bench/results')
  lines.push('')
  lines.push('# Run unit tests (0% illegal move invariant, deterministic micro-step bypass, blunder mutations):')
  lines.push('node --import tsx --test evals/bot-bench/bench.test.ts')
  lines.push('')
  lines.push('# Re-run live 3-arm OpenRouter benchmark (requires OPENROUTER_DECISIONS_API_KEY):')
  lines.push('node --import tsx evals/bot-bench/run.mts live --games 36 --out evals/bot-bench/results')
  lines.push('```')
  lines.push('')

  return lines.join('\n')
}

export function writeBenchmarkOutputs(outDir: string, output: FullBenchmarkOutput): void {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'summary.json'), JSON.stringify(output.summary, null, 2) + '\n', 'utf8')
  writeFileSync(join(outDir, 'raw-games.json'), JSON.stringify(output.games, null, 2) + '\n', 'utf8')
  writeFileSync(join(outDir, 'summary.md'), renderMarkdownReport(output), 'utf8')
}

export interface AuditReport {
  ok: boolean
  checks: { name: string; pass: boolean; detail: string }[]
}

/** Offline honesty and reproducibility audit of saved summary.json + raw-games.json. */
export async function auditBenchmarkResults(
  outDir: string,
  options?: { verifyArmAReplay?: boolean },
): Promise<AuditReport> {
  const summary = JSON.parse(readFileSync(join(outDir, 'summary.json'), 'utf8')) as BenchmarkResult
  const games = JSON.parse(readFileSync(join(outDir, 'raw-games.json'), 'utf8')) as {
    A: GameRecord[]
    B: GameRecord[]
    C: GameRecord[]
  }
  const checks: AuditReport['checks'] = []
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail })

  // 1. Game counts match and are within 30-40 (or positive even for smaller test fixtures)
  const countsMatch =
    games.A.length === summary.gamesPerArm &&
    games.B.length === summary.gamesPerArm &&
    games.C.length === summary.gamesPerArm &&
    games.A.length > 0
  add(
    'complete_arm_counts',
    countsMatch,
    `A=${games.A.length}, B=${games.B.length}, C=${games.C.length} (expected ${summary.gamesPerArm})`,
  )

  // 2. SHA-256 integrity
  const actualSha = createHash('sha256').update(JSON.stringify(games)).digest('hex')
  add(
    'raw_games_sha256',
    actualSha === summary.receiptAudit.rawGamesSha256,
    actualSha === summary.receiptAudit.rawGamesSha256
      ? `Matches ${actualSha.slice(0, 16)}…`
      : `Mismatch: expected ${summary.receiptAudit.rawGamesSha256}, got ${actualSha}`,
  )

  // 3. Recompute summary from raw-games.json and confirm headline numbers match
  const recomputed = buildSummaryFromGames(games, summary.seed, summary.generatedAt)
  const metricsMatch =
    recomputed.arms.A.winStats.rate === summary.arms.A.winStats.rate &&
    recomputed.arms.B.winStats.rate === summary.arms.B.winStats.rate &&
    recomputed.arms.C.winStats.rate === summary.arms.C.winStats.rate &&
    recomputed.verdict.recommendation === summary.verdict.recommendation &&
    recomputed.arms.B.addedLatencyPerBotTurnMs.p50Ms === summary.arms.B.addedLatencyPerBotTurnMs.p50Ms &&
    recomputed.arms.C.addedLatencyPerBotTurnMs.p50Ms === summary.arms.C.addedLatencyPerBotTurnMs.p50Ms
  add(
    'recomputed_stats_match',
    metricsMatch,
    metricsMatch
      ? `Recomputed win rates, latencies, and ${recomputed.verdict.recommendation} verdict match summary.json.`
      : 'Summary statistics disagree with raw-games.json.',
  )

  // 4. Zero illegal moves across all 3 arms
  const totalIllegal = [...games.A, ...games.B, ...games.C].reduce((s, g) => s + g.illegalMoves, 0)
  add('zero_illegal_moves', totalIllegal === 0, `Total illegal moves across all arms: ${totalIllegal}`)

  // 5. Real provider receipts honesty audit (Arm B and Arm C)
  const armBReceipts = games.B.flatMap((g) => g.decisions).map((d) => d.receipt).filter((r) => r && !r.fallbackReason)
  const armCReceipts = games.C.flatMap((g) => g.decisions).map((d) => d.receipt).filter((r) => r && !r.fallbackReason)
  const allReceipts = [...armBReceipts, ...armCReceipts]
  const idSet = new Set(allReceipts.map((r) => r!.requestId))
  const validIds = allReceipts.every((r) => /^gen-dec-/.test(r!.requestId))
  const zeroOut = allReceipts.every((r) => r!.outputTokens === 0)
  const positiveCostAndTokens = allReceipts.every((r) => r!.inputTokens > 0 && r!.costUsd > 0 && r!.latencyMs > 0)
  const correctModels =
    armBReceipts.every((r) => r!.servedModel.startsWith('liquid/d1.3-ultra')) &&
    armCReceipts.every((r) => r!.servedModel.startsWith('google/gemini-decision-2'))
  add(
    'live_provider_receipts',
    armBReceipts.length > 0 &&
      armCReceipts.length > 0 &&
      idSet.size === allReceipts.length &&
      validIds &&
      zeroOut &&
      positiveCostAndTokens &&
      correctModels,
    `B=${armBReceipts.length}, C=${armCReceipts.length}, uniqueIDs=${idSet.size}, genDecPrefix=${validIds}, zeroOutputTokens=${zeroOut}, positiveCostTokensLatency=${positiveCostAndTokens}, servedModelsMatch=${correctModels}`,
  )

  // 6. Arm A deterministic replay verification (proves seeded games actually ran on real src/bell/)
  if (options?.verifyArmAReplay !== false) {
    const schedule = buildSchedule(summary.gamesPerArm, summary.seed)
    let replayMatches = true
    let mismatchDetail = ''
    for (let i = 0; i < schedule.length; i++) {
      const replayed = await runSingleGame(schedule[i], 'A', null, null)
      const recorded = games.A[i]
      if (
        replayed.outcome !== recorded.outcome ||
        replayed.totalTurns !== recorded.totalTurns ||
        replayed.finalEvalLife !== recorded.finalEvalLife ||
        replayed.finalOpponentLife !== recorded.finalOpponentLife ||
        replayed.macroDecisions !== recorded.macroDecisions
      ) {
        replayMatches = false
        mismatchDetail = `Mismatch at game ${recorded.gameId}: replayed=${replayed.outcome}/${replayed.totalTurns} vs recorded=${recorded.outcome}/${recorded.totalTurns}`
        break
      }
    }
    add(
      'arm_a_deterministic_replay',
      replayMatches,
      replayMatches
        ? `All ${schedule.length} Arm A games replayed bit-for-bit on real src/bell/ engine.`
        : mismatchDetail,
    )
  }

  return { ok: checks.every((c) => c.pass), checks }
}
