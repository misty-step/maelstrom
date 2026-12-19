/**
 * Reproducible Draft Night card-rule grounding evaluation over the three compiled
 * Ancient Rome sets (Arm A: Ides of the Republic / Demagogue, Arm B: Rome Divided / Go Home,
 * Arm C: The Sundered Laurel / Tithe Warden).
 *
 * Modes:
 *   audit [DIR]     Offline deterministic check over v0.1.0 baseline (or a live output DIR).
 *   decision [DIR]  Calibrated System 1 (liquid/d1.3-ultra, output_tokens=0) check via OPENROUTER_DECISIONS_API_KEY.
 *   live DIR [A B C] Run the fixed grounded Draft Night coaching pipeline live for all 15 picks per arm,
 *                   verify deterministic + optional System 1 grounding, and write DIR/coaching-report.json & .md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  auditDraftAdvice,
  DEFAULT_DECISION_MODEL,
  verifyDraftAdviceWithDecisionModel,
  type DecisionAuditResult,
  type DraftTurnInput,
  type RuleViolation,
} from '../../src/draftCoaching'
import type { World } from '../../src/world'
import { client, type Arm, type Usage } from './cli'
import { defects, plan, type Check } from './design'
import { play } from './draft'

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

const armNames: Record<Arm, string> = {
  A: 'Opus 5.5 (Ides of the Republic)',
  B: 'GPT-6.3 Astra (Rome Divided)',
  C: 'Gemini 4 Neon (The Sundered Laurel)',
}

function loadObservation(arm: Arm) {
  const obs: Observation = JSON.parse(
    readFileSync(resolve('evals/gm-rome-bench/observations', `${arm}-set.json`), 'utf8'),
  )
  const { world, issues } = defects(plan(obs.file.plan), obs.file.rows)
  if (!world || issues.length) throw Error(`Failed to compile Rome arm ${arm}`)
  return { world, history: obs.history }
}

function turnInputs(world: World, history: Observation['history']): DraftTurnInput[] {
  const byBell = new Map(world.cards.map((c) => [c.bell!, c]))
  return history.map((h) => ({
    turn: h.turn,
    picked: byBell.get(h.pick)!,
    drafted: history
      .filter((p) => p.turn < h.turn)
      .map((p) => ({ turn: p.turn, card: byBell.get(p.pick)! })),
    pack: h.offered.map((b) => byBell.get(b)!),
    history: history.filter((p) => p.turn < h.turn),
    wildcard: h.wildcard,
  }))
}

type TurnAudit = {
  turn: number
  card: string
  pick: number
  callback: number | null
  wildcard: boolean
  advice: string
  story: string
  violations: RuleViolation[]
  decision?: DecisionAuditResult
}

type ArmSummary = {
  arm: Arm
  label: string
  world: string
  turns: number
  deterministicViolations: number
  decisionFails: number
  decisionEscalations: number
  retries?: number
  medianMs?: number | null
  p95Ms?: number | null
  details: TurnAudit[]
}

async function auditArm(
  arm: Arm,
  world: World,
  history: Observation['history'],
  decisionApiKey?: string,
  decisionModel = DEFAULT_DECISION_MODEL,
  meta?: { checks?: Check[]; calls?: Usage[] },
): Promise<ArmSummary> {
  const inputs = turnInputs(world, history)
  const details: TurnAudit[] = []
  for (let i = 0; i < history.length; i++) {
    const h = history[i]
    const input = inputs[i]
    const violations = auditDraftAdvice(world, input, h)
    const decision = decisionApiKey
      ? await verifyDraftAdviceWithDecisionModel(world, input, h, {
          apiKey: decisionApiKey,
          model: decisionModel,
        })
      : undefined
    details.push({
      turn: h.turn,
      card: h.card,
      pick: h.pick,
      callback: h.callback,
      wildcard: !!h.wildcard,
      advice: h.advice,
      story: h.story,
      violations,
      decision,
    })
  }
  const times = (meta?.calls ?? []).map((c) => c.ms).sort((a, b) => a - b)
  const pct = (q: number) => (times.length ? times[Math.ceil(times.length * q) - 1] : null)
  return {
    arm,
    label: armNames[arm],
    world: world.name,
    turns: history.length,
    deterministicViolations: details.reduce((n, d) => n + d.violations.length, 0),
    decisionFails: details.filter((d) => d.decision?.verdict === 'FAIL').length,
    decisionEscalations: details.filter((d) => d.decision?.verdict === 'ESCALATE').length,
    ...(meta?.checks ? { retries: meta.checks.filter((c) => c.error).length } : {}),
    ...(meta?.calls ? { medianMs: pct(0.5), p95Ms: pct(0.95) } : {}),
    details,
  }
}

function formatMarkdown(title: string, summaries: ArmSummary[]) {
  const lines = [
    `# ${title}`,
    '',
    '| Arm | Set | Turns | Rule violations | System 1 FAIL / ESCALATE | Retries | Median / p95 turn |',
    '|---|---|---:|---:|---|---:|---|',
  ]
  for (const s of summaries) {
    const s1 = s.details.some((d) => d.decision)
      ? `${s.decisionFails} / ${s.decisionEscalations}`
      : 'not run'
    const lat =
      s.medianMs != null && s.p95Ms != null
        ? `${(s.medianMs / 1000).toFixed(1)} s / ${(s.p95Ms / 1000).toFixed(1)} s`
        : '—'
    lines.push(
      `| ${s.arm} · ${s.label.split(' (')[0]} | ${s.world} | ${s.turns} | ${s.deterministicViolations} | ${s1} | ${s.retries ?? '—'} | ${lat} |`,
    )
  }
  const spotlights: { arm: Arm; turn: number; note: string }[] = [
    { arm: 'A', turn: 9, note: 'Demagogue (Acclaim creature-token trigger)' },
    { arm: 'A', turn: 10, note: 'Bread Line (Augural Sparrows + Demagogue, wildcard)' },
    { arm: 'B', turn: 2, note: 'Wellside Midwife (Turn 1 Go Home opponent-only targeting)' },
    { arm: 'C', turn: 12, note: 'Tithe Warden (2BW required multicolor, not hybrid)' },
  ]
  lines.push('', '## Spotlight picks (known v0.1.0 failure cases)', '')
  for (const spot of spotlights) {
    const s = summaries.find((x) => x.arm === spot.arm)
    const d = s?.details.find((x) => x.turn === spot.turn)
    if (!d) continue
    const s1Tag = d.decision ? ` · System 1: ${d.decision.verdict}` : ''
    lines.push(
      `- **Arm ${spot.arm} Turn ${spot.turn} (${d.card}) — ${spot.note}** · Violations: ${d.violations.length}${s1Tag}`,
      `  - Advice: ${d.advice}`,
    )
    for (const v of d.violations) lines.push(`  - Violation [${v.code}]: ${v.message}`)
  }
  return lines.join('\n') + '\n'
}

const [mode, dirArg, ...rest]: string[] = process.argv.slice(2)
if (!['audit', 'decision', 'live'].includes(mode)) {
  throw Error('Usage: coaching-eval.mts audit|decision|live [DIRECTORY] [A B C]')
}
const allArms: Arm[] = ['A', 'B', 'C']
const chosen = rest.filter((x: string): x is Arm => allArms.includes(x as Arm))
const arms: Arm[] = chosen.length ? chosen : allArms
const dir = dirArg ? resolve(dirArg) : null

if (mode === 'audit' || mode === 'decision') {
  const apiKey =
    mode === 'decision' ? process.env.OPENROUTER_DECISIONS_API_KEY || process.env.OPENROUTER_API_KEY : undefined
  if (mode === 'decision' && !apiKey) throw Error('OPENROUTER_DECISIONS_API_KEY is required for decision mode')
  const summaries: ArmSummary[] = []
  for (const arm of arms) {
    const base = loadObservation(arm)
    const history =
      dir && existsSync(join(dir, `${arm}-grounded.json`))
        ? (JSON.parse(readFileSync(join(dir, `${arm}-grounded.json`), 'utf8')).history as Observation['history'])
        : base.history
    summaries.push(await auditArm(arm, base.world, history, apiKey))
  }
  const md = formatMarkdown(
    dir ? 'Grounded Draft Night coaching audit' : 'Baseline v0.1.0 Draft Night coaching audit',
    summaries,
  )
  console.log(md)
  if (dir) {
    writeFileSync(join(dir, 'audit-summary.json'), JSON.stringify(summaries, null, 2))
    writeFileSync(join(dir, 'audit-summary.md'), md)
  }
} else {
  if (!dir) throw Error('live mode requires an output DIRECTORY')
  process.umask(0o077)
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700, recursive: true })
  const apiKey = process.env.OPENROUTER_DECISIONS_API_KEY || process.env.OPENROUTER_API_KEY
  const summaries = await Promise.all(
    arms.map(async (arm) => {
      const { world } = loadObservation(arm)
      const { call, calls } = client(dir, true)
      const checks: Check[] = []
      const ask = (key: string, prompt: string) => call(arm, `${arm}-grounded-${key}`, prompt)
      const history = await play(world, ask, checks)
      writeFileSync(
        join(dir, `${arm}-grounded.json`),
        JSON.stringify({ arm, world: world.name, history, checks, calls }, null, 2),
      )
      return auditArm(arm, world, history, apiKey, DEFAULT_DECISION_MODEL, { checks, calls })
    }),
  )
  const md = formatMarkdown('Grounded Draft Night coaching live verification (Ancient Rome)', summaries)
  writeFileSync(join(dir, 'coaching-report.json'), JSON.stringify(summaries, null, 2))
  writeFileSync(join(dir, 'coaching-report.md'), md)
  console.log(md)
  if (summaries.some((s) => s.deterministicViolations > 0)) {
    process.exitCode = 1
  }
}
