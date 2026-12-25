import { resolve } from 'node:path'
import { rmSync } from 'node:fs'
import { SCHOOLS, type School } from '../../src/world.ts'
import type { Mechanic, Timing } from '../../src/mechanic.ts'
import { BASELINE, materializePatchedEngine, type PatchSpec } from './patcher.ts'
import { draftPod, loadEngine, PILOT_MECHANICS, playSingleDuel } from './sim-core.ts'

const SRC_DIR = resolve(import.meta.dir, '../../src')
const TMP_ROOT = resolve(import.meta.dir, '.tmp-pilot')

const CANDIDATES: PatchSpec[] = [
  BASELINE,
  {
    ...BASELINE,
    id: 'patchA',
    name: 'Patch A (Dawn Blast + Dawn <=3 HP+1 + Slow Exempt + Spark Floor)',
    dawnBlastRitual: true,
    dawnHealthMaxCost: 3,
    exemptSlowTimingTax: true,
    nonLethalSpark: true,
  },
  {
    ...BASELINE,
    id: 'patchB',
    name: 'Patch B (Patch A + Bloom==2 + Art13/14 Trim)',
    dawnBlastRitual: true,
    dawnHealthMaxCost: 3,
    bloomHealthExact2: true,
    rareOutlierStatTrim: true,
    exemptSlowTimingTax: true,
    nonLethalSpark: true,
  },
  {
    ...BASELINE,
    id: 'patchC',
    name: 'Patch C (Shield=1 + Dawn Blast + Dawn<=2 HP+1 + Bloom==2 + Art13/14 Trim + Slow Exempt + Spark Floor)',
    dawnBlastRitual: true,
    dawnHealthMaxCost: 2,
    shieldGiftCost: 1,
    bloomHealthExact2: true,
    rareOutlierStatTrim: true,
    exemptSlowTimingTax: true,
    nonLethalSpark: true,
  },
]

const PAIRINGS: [number, number][] = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
]

async function evalCandidate(spec: PatchSpec, podsPerMech: number) {
  const dir = resolve(TMP_ROOT, spec.id)
  materializePatchedEngine(SRC_DIR, dir, spec)
  const eng = await loadEngine(dir)

  const schoolW: Record<School, number> = { Ember: 0, Tide: 0, Bloom: 0, Dusk: 0, Dawn: 0 }
  const schoolG: Record<School, number> = { Ember: 0, Tide: 0, Bloom: 0, Dusk: 0, Dawn: 0 }

  // Signature win delta: games with sig cards vs non-sig cards per timing group
  let slowSigW = 0, slowSigG = 0, slowNoW = 0, slowNoG = 0
  let fastSigW = 0, fastSigG = 0, fastNoW = 0, fastNoG = 0
  const SLOW = new Set<Timing>(['second', 'answer', 'spell'])

  let totalDuels = 0, firstWins = 0, cb6 = 0
  let sparkDuels = 0, sparkTrigLethal = 0
  let art13W = 0, art13G = 0, art14W = 0, art14G = 0
  let dawn15W = 0, dawn15G = 0

  const t0 = performance.now()
  for (let mIdx = 0; mIdx < PILOT_MECHANICS.length; mIdx++) {
    const mDef = PILOT_MECHANICS[mIdx]
    const mech: Mechanic = { name: 'Copper Chorus', ...mDef }
    const isSlow = SLOW.has(mDef.timing)
    const isSpark = mDef.reward === 'spark'

    for (let pod = 0; pod < podsPerMech; pod++) {
      const worldSeed = 700001 + mIdx * 997 + pod * 31
      const draftSeed = 900001 + mIdx * 1009 + pod * 37
      const { world, seats } = draftPod(eng, worldSeed, draftSeed, mech)

      for (let pIdx = 0; pIdx < PAIRINGS.length; pIdx++) {
        const [aIdx, bIdx] = PAIRINGS[pIdx]
        const sA = seats[aIdx]
        const sB = seats[bIdx]
        for (const rev of [0, 1]) {
          const first = rev === 0 ? sA : sB
          const second = rev === 0 ? sB : sA
          const shufSeed = 1234567 + mIdx * 10007 + pod * 131 + pIdx * 13 + rev
          const res = playSingleDuel(eng, world, first, second, shufSeed)
          if (res.winner === -1) continue
          totalDuels++
          if (res.winner === 0) firstWins++
          if (res.comeback6) cb6++
          if (isSpark) {
            sparkDuels++
            if (res.triggerLethal) sparkTrigLethal++
          }

          const sides: [typeof first, boolean][] = [[first, res.winner === 0], [second, res.winner === 1]]
          // School non-mirror win rate
          for (const sch of SCHOOLS) {
            const has0 = first.schools.includes(sch)
            const has1 = second.schools.includes(sch)
            if (has0 !== has1) {
              schoolG[sch]++
              if ((has0 && res.winner === 0) || (has1 && res.winner === 1)) schoolW[sch]++
            }
          }
          // Signature card win rate delta (per card inclusion in deck, matching Wave 1 card-slot metric)
          for (const [seat, won] of sides) {
            for (const c of seat.picks) {
              if (c.kind === 'creature') {
                if (isSlow) {
                  if (c.signature) { slowSigG++; if (won) slowSigW++ }
                  else { slowNoG++; if (won) slowNoW++ }
                } else {
                  if (c.signature) { fastSigG++; if (won) fastSigW++ }
                  else { fastNoG++; if (won) fastNoW++ }
                }
              }
              if (c.art === 13) { art13G++; if (won) art13W++ }
              if (c.art === 14) { art14G++; if (won) art14W++ }
              if (c.school === 'Dawn' && c.art === 15) { dawn15G++; if (won) dawn15W++ }
            }
          }
        }
      }
    }
  }
  const sec = (performance.now() - t0) / 1000
  const rates = SCHOOLS.map((s) => ({ s, r: schoolW[s] / Math.max(1, schoolG[s]), g: schoolG[s] }))
  const spread = Math.max(...rates.map((x) => x.r)) - Math.min(...rates.map((x) => x.r))
  const slowDelta = (slowSigW / slowSigG) - (slowNoW / slowNoG)
  const fastDelta = (fastSigW / fastSigG) - (fastNoW / fastNoG)

  console.log(`\n=== ${spec.name} (${totalDuels} duels in ${sec.toFixed(2)}s = ${Math.round(totalDuels/sec)} dps) ===`)
  console.log('Schools:', rates.map((x) => `${x.s} ${(x.r * 100).toFixed(2)}%`).join(' | '), `|| Spread: ${(spread * 100).toFixed(2)}%`)
  console.log(`1st Seat: ${(firstWins / totalDuels * 100).toFixed(2)}% | CB>=6: ${(cb6 / totalDuels * 100).toFixed(2)}% | Spark Trig-Lethal: ${(sparkTrigLethal / sparkDuels * 100).toFixed(2)}% (${sparkTrigLethal}/${sparkDuels})`)
  console.log(`Slow Sig Delta: ${(slowDelta * 100 >= 0 ? '+' : '')}${(slowDelta * 100).toFixed(2)}% | Fast Sig Delta: ${(fastDelta * 100 >= 0 ? '+' : '')}${(fastDelta * 100).toFixed(2)}%`)
  console.log(`Outliers: art=13 ${(art13W/art13G*100).toFixed(2)}% | art=14 ${(art14W/art14G*100).toFixed(2)}% | Dawn Mythic art=15 ${(dawn15W/Math.max(1,dawn15G)*100).toFixed(2)}%`)
}

try {
  for (const spec of CANDIDATES) {
    await evalCandidate(spec, 8)
  }
} finally {
  rmSync(TMP_ROOT, { recursive: true, force: true })
}
