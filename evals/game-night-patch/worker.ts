import { resolve } from 'node:path'
import { SCHOOLS, type School } from '../../src/world.ts'
import type { Mechanic, Timing, Condition, Reward } from '../../src/mechanic.ts'
import { draftPod, loadEngine, playSingleDuel } from './sim-core.ts'

export interface MechJob {
  index: number
  timing: Timing
  condition: Condition
  reward: Reward
  pods: number
  skillPods: number
}

const PAIRINGS: [number, number][] = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
]

declare var self: Worker

self.onmessage = async (event: MessageEvent<{ variantDir: string; jobs: MechJob[] }>) => {
  const { variantDir, jobs } = event.data
  const eng = await loadEngine(variantDir)

  const results = []

  for (const job of jobs) {
    const mech: Mechanic = {
      name: 'Copper Chorus',
      timing: job.timing,
      condition: job.condition,
      reward: job.reward,
    }

    // Per-pod accumulators for exact pod-clustered SE
    const podFirst: { w: number; g: number }[] = []
    const podCb6: { w: number; g: number }[] = []
    const podTrigLethal: { w: number; g: number }[] = []
    const podSchools: Record<School, { w: number; g: number }[]> = {
      Ember: [], Tide: [], Bloom: [], Dusk: [], Dawn: [],
    }
    const podSigTaxed: { sw: number; sg: number; nw: number; ng: number }[] = []
    const podSigAll: { sw: number; sg: number; nw: number; ng: number }[] = []

    const cardStats = new Map<string, { school: School; art: number; w: number; g: number; sw: number; sg: number }>()
    let totalDuels = 0
    let totalTurns = 0
    let totalTriggers = 0
    let triggerGames = 0
    let firstWins = 0
    let cb6Wins = 0
    let trigLethals = 0

    for (let pod = 0; pod < job.pods; pod++) {
      const worldSeed = 800001 + job.index * 1009 + pod * 31
      const draftSeed = 950001 + job.index * 1013 + pod * 37
      const { world, seats } = draftPod(eng, worldSeed, draftSeed, mech)

      let pfW = 0, pfG = 0
      let pcbW = 0, ptlW = 0
      const psW: Record<School, number> = { Ember: 0, Tide: 0, Bloom: 0, Dusk: 0, Dawn: 0 }
      const psG: Record<School, number> = { Ember: 0, Tide: 0, Bloom: 0, Dusk: 0, Dawn: 0 }
      let stSW = 0, stSG = 0, stNW = 0, stNG = 0
      let saSW = 0, saSG = 0, saNW = 0, saNG = 0

      for (let pIdx = 0; pIdx < PAIRINGS.length; pIdx++) {
        const [aIdx, bIdx] = PAIRINGS[pIdx]
        const sA = seats[aIdx]
        const sB = seats[bIdx]
        for (const rev of [0, 1]) {
          const first = rev === 0 ? sA : sB
          const second = rev === 0 ? sB : sA
          const shufSeed = 1500001 + job.index * 10007 + pod * 131 + pIdx * 17 + rev
          const res = playSingleDuel(eng, world, first, second, shufSeed)
          if (res.winner === -1) continue

          totalDuels++
          totalTurns += res.turns
          totalTriggers += res.triggerCount
          if (res.triggerCount > 0) triggerGames++

          pfG++
          if (res.winner === 0) { firstWins++; pfW++ }
          if (res.comeback6) { cb6Wins++; pcbW++ }
          if (res.triggerLethal) { trigLethals++; ptlW++ }

          for (const sch of SCHOOLS) {
            const has0 = first.schools.includes(sch)
            const has1 = second.schools.includes(sch)
            if (has0 !== has1) {
              psG[sch]++
              if ((has0 && res.winner === 0) || (has1 && res.winner === 1)) psW[sch]++
            }
          }

          const sides: [typeof first, boolean][] = [[first, res.winner === 0], [second, res.winner === 1]]
          for (const [seat, won] of sides) {
            const seenSlot = new Set<string>()
            for (const c of seat.picks) {
              const key = `${c.school}:${c.art}`
              if (!seenSlot.has(key)) {
                seenSlot.add(key)
                let cs = cardStats.get(key)
                if (!cs) {
                  cs = { school: c.school, art: c.art, w: 0, g: 0, sw: 0, sg: 0 }
                  cardStats.set(key, cs)
                }
                cs.g++
                if (won) cs.w++
                if (c.signature) {
                  cs.sg++
                  if (won) cs.sw++
                }
              }
              // Causal signature comparison on cost>=3 signature-eligible creature slots (3,4,6,7,9,10,12)
              if (c.kind === 'creature') {
                if (c.signature) {
                  saSG++; if (won) saSW++
                } else {
                  saNG++; if (won) saNW++
                }
                if (c.cost >= 3 && (c.art === 3 || c.art === 4 || c.art === 6 || c.art === 7 || c.art === 9 || c.art === 10 || c.art === 12)) {
                  if (c.signature) {
                    stSG++; if (won) stSW++
                  } else {
                    stNG++; if (won) stNW++
                  }
                }
              }
            }
          }
        }
      }

      podFirst.push({ w: pfW, g: pfG })
      podCb6.push({ w: pcbW, g: pfG })
      podTrigLethal.push({ w: ptlW, g: pfG })
      for (const sch of SCHOOLS) {
        if (psG[sch] > 0) podSchools[sch].push({ w: psW[sch], g: psG[sch] })
      }
      podSigTaxed.push({ sw: stSW, sg: stSG, nw: stNW, ng: stNG })
      podSigAll.push({ sw: saSW, sg: saSG, nw: saNW, ng: saNG })
    }

    // Skill separation: Strong vs Novice (reversed seats, independent pods)
    const podSkill: { w: number; g: number }[] = []
    let skillWins = 0, skillGames = 0
    for (let pod = 0; pod < job.skillPods; pod++) {
      const worldSeed = 880001 + job.index * 1009 + pod * 41
      const draftSeed = 990001 + job.index * 1013 + pod * 43
      const { world, seats } = draftPod(eng, worldSeed, draftSeed, mech)
      let pskW = 0, pskG = 0
      for (let pIdx = 0; pIdx < PAIRINGS.length; pIdx++) {
        const [aIdx, bIdx] = PAIRINGS[pIdx]
        const sA = seats[aIdx]
        const sB = seats[bIdx]
        // Strong as Seat 0 (first), Novice as Seat 1 (second)
        const r1 = playSingleDuel(eng, world, sA, sB, 2500001 + job.index * 10007 + pod * 131 + pIdx * 17, 'strong', 'novice')
        if (r1.winner !== -1) {
          skillGames++; pskG++
          if (r1.winner === 0) { skillWins++; pskW++ }
        }
        // Novice as Seat 0 (first), Strong as Seat 1 (second)
        const r2 = playSingleDuel(eng, world, sB, sA, 2500001 + job.index * 10007 + pod * 131 + pIdx * 17 + 1, 'novice', 'strong')
        if (r2.winner !== -1) {
          skillGames++; pskG++
          if (r2.winner === 1) { skillWins++; pskW++ }
        }
      }
      podSkill.push({ w: pskW, g: pskG })
    }

    results.push({
      index: job.index,
      timing: job.timing,
      condition: job.condition,
      reward: job.reward,
      label: `${job.timing} / ${job.condition} → ${job.reward}`,
      totalDuels,
      totalTurns,
      totalTriggers,
      triggerGames,
      firstWins,
      cb6Wins,
      trigLethals,
      skillWins,
      skillGames,
      podFirst,
      podCb6,
      podTrigLethal,
      podSchools,
      podSigTaxed,
      podSigAll,
      podSkill,
      cardStats: Array.from(cardStats.values()),
    })
  }

  self.postMessage({ results })
}
