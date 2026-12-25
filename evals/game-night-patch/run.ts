import { resolve } from 'node:path'
import { rmSync, writeFileSync } from 'node:fs'
import { SCHOOLS, type School } from '../../src/world.ts'
import { timings, conditions, rewards, type Timing, type Condition, type Reward } from '../../src/mechanic.ts'
import { materializePatchedEngine, type PatchSpec } from './patcher.ts'
import { BASELINE, CANDIDATE_PATCH } from './patch-spec.ts'
import type { MechJob } from './worker.ts'

const SRC_DIR = resolve(import.meta.dir, '../../src')
const TMP_ROOT = resolve(import.meta.dir, '.tmp-sweep')

// Build exact 48-mechanic stratified matrix: all 8 timings x 6 conditions,
// balanced 12 mechanics per reward, pinning headline Pareto & Spark cells!
const PINNED: Record<string, Reward> = {
  'land:behind': 'draw',
  'attack:behind': 'draw',
  'enter:company': 'drain',
  'answer:diverse': 'draw',
  'attack:company': 'spark',
  'block:company': 'spark',
  'fall:always': 'spark',
  'attack:rich': 'spark',
  'attack:diverse': 'spark',
  'block:always': 'spark',
  'fall:company': 'spark',
  'land:always': 'mend',
  'attack:always': 'mend',
  'block:rich': 'draw',
  'answer:always': 'mend',
  'enter:always': 'draw',
  'second:always': 'draw',
  'second:company': 'mend',
  'second:behind': 'drain',
  'second:rich': 'spark',
  'second:diverse': 'draw',
  'second:grave': 'drain',
  'spell:always': 'draw',
  'spell:grave': 'drain',
  'spell:company': 'mend',
  'spell:behind': 'draw',
  'spell:diverse': 'spark',
  'spell:rich': 'drain',
}

function buildMatrix(): { timing: Timing; condition: Condition; reward: Reward }[] {
  const counts: Record<Reward, number> = { draw: 0, mend: 0, spark: 0, drain: 0 }
  const out: { timing: Timing; condition: Condition; reward: Reward }[] = []
  for (const t of timings) {
    for (const c of conditions) {
      const k = `${t}:${c}`
      if (PINNED[k]) {
        counts[PINNED[k]]++
        out.push({ timing: t, condition: c, reward: PINNED[k] })
      } else {
        out.push({ timing: t, condition: c, reward: 'draw' }) // placeholder
      }
    }
  }
  // Fill remaining cells to hit exact 12 per reward
  for (const item of out) {
    const k = `${item.timing}:${item.condition}`
    if (PINNED[k]) continue
    const best = rewards.slice().sort((a, b) => counts[a] - counts[b])[0]
    item.reward = best
    counts[best]++
  }
  console.log('Stratified 48-mechanic reward balance:', counts)
  return out
}

function clusterRateSE(pods: { w: number; g: number }[]): { rate: number; se: number; ci95: number; games: number; wins: number; pods: number } {
  const valid = pods.filter((p) => p.g > 0)
  const games = valid.reduce((a, p) => a + p.g, 0)
  const wins = valid.reduce((a, p) => a + p.w, 0)
  if (games === 0) return { rate: 0, se: 0, ci95: 0, games: 0, wins: 0, pods: 0 }
  const rate = wins / games
  const n = valid.length
  if (n < 2) return { rate, se: 0, ci95: 0, games, wins, pods: n }
  const residual = valid.reduce((sum, p) => sum + (p.w - p.g * rate) ** 2, 0)
  const se = Math.sqrt((n * residual) / (n - 1)) / games
  return { rate, se, ci95: 1.96 * se, games, wins, pods: n }
}

function sigDeltaCluster(pods: { sw: number; sg: number; nw: number; ng: number }[]) {
  const valid = pods.filter((p) => p.sg > 0 && p.ng > 0)
  const sg = valid.reduce((a, p) => a + p.sg, 0)
  const sw = valid.reduce((a, p) => a + p.sw, 0)
  const ng = valid.reduce((a, p) => a + p.ng, 0)
  const nw = valid.reduce((a, p) => a + p.nw, 0)
  if (!sg || !ng) return { delta: 0, se: 0, ci95: 0, sigRate: 0, nonRate: 0, sg, ng }
  const sigRate = sw / sg
  const nonRate = nw / ng
  const delta = sigRate - nonRate
  const n = valid.length
  const diffs = valid.map((p) => p.sw / p.sg - p.nw / p.ng)
  const meanD = diffs.reduce((a, b) => a + b, 0) / n
  const varD = diffs.reduce((a, d) => a + (d - meanD) ** 2, 0) / Math.max(1, n - 1)
  const se = Math.sqrt(varD / n)
  return { delta, se, ci95: 1.96 * se, sigRate, nonRate, sg, ng }
}

async function runVariant(spec: PatchSpec, matrix: { timing: Timing; condition: Condition; reward: Reward }[], podsPerMech: number, skillPods: number) {
  const dir = resolve(TMP_ROOT, spec.id)
  materializePatchedEngine(SRC_DIR, dir, spec)

  const numWorkers = 4
  const buckets: MechJob[][] = Array.from({ length: numWorkers }, () => [])
  matrix.forEach((m, index) => {
    buckets[index % numWorkers].push({ index, ...m, pods: podsPerMech, skillPods })
  })

  const t0 = performance.now()
  const workerPromises = buckets.map((jobs) => {
    return new Promise<any[]>((res, rej) => {
      const w = new Worker(new URL('./worker.ts', import.meta.url).href)
      w.onmessage = (e) => {
        w.terminate()
        res(e.data.results)
      }
      w.onerror = (err) => {
        w.terminate()
        rej(err)
      }
      w.postMessage({ variantDir: dir, jobs })
    })
  })

  const parts = await Promise.all(workerPromises)
  const mechResults = parts.flat().sort((a, b) => a.index - b.index)
  const elapsedSec = (performance.now() - t0) / 1000

  // Aggregate global & per-school & per-timing & per-card stats
  const allFirstPods = mechResults.flatMap((m) => m.podFirst)
  const allCb6Pods = mechResults.flatMap((m) => m.podCb6)
  const allTlPods = mechResults.flatMap((m) => m.podTrigLethal)
  const allSkillPods = mechResults.flatMap((m) => m.podSkill)
  const sparkTlPods = mechResults.filter((m) => m.reward === 'spark').flatMap((m) => m.podTrigLethal)

  const schools: Record<string, any> = {}
  for (const sch of SCHOOLS) {
    const pods = mechResults.flatMap((m) => m.podSchools[sch])
    schools[sch] = clusterRateSE(pods)
  }
  const schoolRates = SCHOOLS.map((s) => schools[s].rate)
  const schoolSpread = Math.max(...schoolRates) - Math.min(...schoolRates)

  const byTiming: Record<string, any> = {}
  for (const t of timings) {
    const ms = mechResults.filter((m) => m.timing === t)
    const first = clusterRateSE(ms.flatMap((m) => m.podFirst))
    const skill = clusterRateSE(ms.flatMap((m) => m.podSkill))
    const cb6 = clusterRateSE(ms.flatMap((m) => m.podCb6))
    const tl = clusterRateSE(ms.flatMap((m) => m.podTrigLethal))
    const sigTaxed = sigDeltaCluster(ms.flatMap((m) => m.podSigTaxed))
    const sigAll = sigDeltaCluster(ms.flatMap((m) => m.podSigAll))
    const duels = ms.reduce((a, m) => a + m.totalDuels, 0)
    const trigs = ms.reduce((a, m) => a + m.totalTriggers, 0)
    const turns = ms.reduce((a, m) => a + m.totalTurns, 0)
    byTiming[t] = {
      duels,
      first,
      skill,
      cb6,
      tl,
      sigTaxed,
      sigAll,
      trigsPerGame: trigs / Math.max(1, duels),
      meanTurns: turns / Math.max(1, duels),
    }
  }

  // Card-slot aggregation across all 115 (school x art) slots
  const cardMap = new Map<string, { school: School; art: number; w: number; g: number; sw: number; sg: number }>()
  for (const m of mechResults) {
    for (const cs of m.cardStats) {
      const k = `${cs.school}:${cs.art}`
      const cur = cardMap.get(k) ?? { school: cs.school, art: cs.art, w: 0, g: 0, sw: 0, sg: 0 }
      cur.w += cs.w; cur.g += cs.g; cur.sw += cs.sw; cur.sg += cs.sg
      cardMap.set(k, cur)
    }
  }
  const cards = Array.from(cardMap.values())
    .map((c) => ({ ...c, wr: c.w / Math.max(1, c.g), sigWr: c.sg > 0 ? c.sw / c.sg : null }))
    .sort((a, b) => b.wr - a.wr)

  const mechanicsSummary = mechResults.map((m) => ({
    index: m.index,
    label: m.label,
    timing: m.timing,
    condition: m.condition,
    reward: m.reward,
    duels: m.totalDuels,
    meanTurns: m.totalTurns / Math.max(1, m.totalDuels),
    trigsPerGame: m.totalTriggers / Math.max(1, m.totalDuels),
    first: clusterRateSE(m.podFirst),
    skill: clusterRateSE(m.podSkill),
    cb6: clusterRateSE(m.podCb6),
    tl: clusterRateSE(m.podTrigLethal),
    sigTaxed: sigDeltaCluster(m.podSigTaxed),
    schools: Object.fromEntries(SCHOOLS.map((s) => [s, clusterRateSE(m.podSchools[s]).rate])),
  }))

  const totalEqual = mechResults.reduce((a, m) => a + m.totalDuels, 0)
  const totalSkill = mechResults.reduce((a, m) => a + m.skillGames, 0)

  return {
    spec,
    elapsedSec,
    totalEqualDuels: totalEqual,
    totalSkillDuels: totalSkill,
    totalDuels: totalEqual + totalSkill,
    dps: Math.round((totalEqual + totalSkill) / elapsedSec),
    podsPerMech,
    totalPods: matrix.length * podsPerMech,
    global: {
      firstSeat: clusterRateSE(allFirstPods),
      skillSeparation: clusterRateSE(allSkillPods),
      comeback6: clusterRateSE(allCb6Pods),
      triggerLethalAll: clusterRateSE(allTlPods),
      triggerLethalSpark: clusterRateSE(sparkTlPods),
      schoolSpread,
      slowTimingSigTaxed: sigDeltaCluster(
        mechResults.filter((m) => m.timing === 'second' || m.timing === 'answer' || m.timing === 'spell').flatMap((m) => m.podSigTaxed),
      ),
      fastTimingSigTaxed: sigDeltaCluster(
        mechResults.filter((m) => m.timing !== 'second' && m.timing !== 'answer' && m.timing !== 'spell').flatMap((m) => m.podSigTaxed),
      ),
    },
    schools,
    byTiming,
    cards,
    mechanics: mechanicsSummary,
  }
}

const matrix = buildMatrix()
try {
  console.log('Running Try 2: 30,720 paired duels (15,360 Baseline vs 15,360 Game-Night Patch v1) across 4 workers...')
  const baseline = await runVariant(BASELINE, matrix, 16, 4)
  console.log(`Baseline finished: ${baseline.totalDuels} duels in ${baseline.elapsedSec.toFixed(2)}s (${baseline.dps} dps)`)
  const patched = await runVariant(CANDIDATE_PATCH, matrix, 16, 4)
  console.log(`Patched  finished: ${patched.totalDuels} duels in ${patched.elapsedSec.toFixed(2)}s (${patched.dps} dps)`)

  const payload = {
    generatedAt: new Date().toISOString(),
    methodology: {
      mechanics: 48,
      equalPodsPerMechanic: 16,
      equalDuelsPerPod: 16,
      skillPodsPerMechanic: 4,
      skillDuelsPerPod: 16,
      pairedEqualDuelsPerVariant: baseline.totalEqualDuels,
      pairedSkillDuelsPerVariant: baseline.totalSkillDuels,
      totalDuelsBothVariants: baseline.totalDuels + patched.totalDuels,
      seMethod: 'Independent draft-pod cluster SE (95% CI = ±1.96 * draftSE)',
    },
    baseline,
    patched,
  }

  writeFileSync(resolve(import.meta.dir, 'results.json'), JSON.stringify(payload, null, 2))

  const pct = (v: number, d = 2) => (v * 100).toFixed(d) + '%'
  const spct = (v: number, d = 2) => (v >= 0 ? '+' : '') + (v * 100).toFixed(d) + '%'

  console.log('\n================ PAIRED BEFORE VS AFTER SUMMARY ================')
  console.log(`Total Paired Duels: ${payload.methodology.totalDuelsBothVariants.toLocaleString()} (${baseline.totalEqualDuels.toLocaleString()} equal + ${baseline.totalSkillDuels.toLocaleString()} skill per variant)`)
  console.log('\n--- SCHOOL BALANCE (Non-Mirror Win Rate ± 95% CI) ---')
  for (const s of SCHOOLS) {
    const b = baseline.schools[s]
    const p = patched.schools[s]
    console.log(
      `${s.padEnd(6)} | Before: ${pct(b.rate)} ± ${pct(b.ci95)} (n=${b.games}) | After: ${pct(p.rate)} ± ${pct(p.ci95)} (n=${p.games}) | Δ ${spct(p.rate - b.rate)}`,
    )
  }
  console.log(`Spread | Before: ${pct(baseline.global.schoolSpread)} | After: ${pct(patched.global.schoolSpread)} | Δ ${spct(patched.global.schoolSpread - baseline.global.schoolSpread)}`)

  console.log('\n--- SLOW TIMING SIGNATURE TAX (cost>=3 causal slots, ± 95% CI) ---')
  for (const t of ['second', 'answer', 'spell', 'attack', 'block', 'land', 'enter', 'fall']) {
    const b = baseline.byTiming[t].sigTaxed
    const p = patched.byTiming[t].sigTaxed
    console.log(
      `${t.padEnd(7)} | Before: ${spct(b.delta)} ± ${pct(b.ci95)} | After: ${spct(p.delta)} ± ${pct(p.ci95)} | Δ ${spct(p.delta - b.delta)}`,
    )
  }
  console.log(
    `SLOW ALL| Before: ${spct(baseline.global.slowTimingSigTaxed.delta)} ± ${pct(baseline.global.slowTimingSigTaxed.ci95)} | After: ${spct(patched.global.slowTimingSigTaxed.delta)} ± ${pct(patched.global.slowTimingSigTaxed.ci95)}`,
  )

  console.log('\n--- SPARK TRIGGER-LETHALS & GLOBAL HEALTH ---')
  console.log(`Spark Trig-Lethal | Before: ${pct(baseline.global.triggerLethalSpark.rate)} ± ${pct(baseline.global.triggerLethalSpark.ci95)} | After: ${pct(patched.global.triggerLethalSpark.rate)} ± ${pct(patched.global.triggerLethalSpark.ci95)}`)
  console.log(`First-Seat Parity | Before: ${pct(baseline.global.firstSeat.rate)} ± ${pct(baseline.global.firstSeat.ci95)} | After: ${pct(patched.global.firstSeat.rate)} ± ${pct(patched.global.firstSeat.ci95)}`)
  console.log(`Skill Separation  | Before: ${pct(baseline.global.skillSeparation.rate)} ± ${pct(baseline.global.skillSeparation.ci95)} | After: ${pct(patched.global.skillSeparation.rate)} ± ${pct(patched.global.skillSeparation.ci95)}`)
  console.log(`Comebacks (>=6)   | Before: ${pct(baseline.global.comeback6.rate)} ± ${pct(baseline.global.comeback6.ci95)} | After: ${pct(patched.global.comeback6.rate)} ± ${pct(patched.global.comeback6.ci95)}`)

  console.log('\n--- HEADLINE MECHANICS ---')
  const showLabels = [
    'land / behind → draw',
    'attack / behind → draw',
    'enter / company → drain',
    'attack / company → spark',
    'block / company → spark',
    'fall / always → spark',
  ]
  for (const lbl of showLabels) {
    const b = baseline.mechanics.find((x: any) => x.label === lbl)!
    const p = patched.mechanics.find((x: any) => x.label === lbl)!
    console.log(
      `${lbl.padEnd(26)} | 1st: ${pct(b.first.rate,1)}→${pct(p.first.rate,1)} | Skill: ${pct(b.skill.rate,1)}→${pct(p.skill.rate,1)} | CB6: ${pct(b.cb6.rate,1)}→${pct(p.cb6.rate,1)} | TrigLethal: ${pct(b.tl.rate,1)}→${pct(p.tl.rate,1)}`,
    )
  }

  console.log('\n--- TOP 5 & BOTTOM 5 CARD SLOTS (BEFORE vs AFTER) ---')
  console.log('Before Top 5:', baseline.cards.slice(0, 5).map((c: any) => `${c.school}:${c.art}=${pct(c.wr,1)}`).join(', '))
  console.log('After  Top 5:', patched.cards.slice(0, 5).map((c: any) => `${c.school}:${c.art}=${pct(c.wr,1)}`).join(', '))
  console.log('Before Bot 5:', baseline.cards.slice(-5).reverse().map((c: any) => `${c.school}:${c.art}=${pct(c.wr,1)}`).join(', '))
  console.log('After  Bot 5:', patched.cards.slice(-5).reverse().map((c: any) => `${c.school}:${c.art}=${pct(c.wr,1)}`).join(', '))
} finally {
  rmSync(TMP_ROOT, { recursive: true, force: true })
}
