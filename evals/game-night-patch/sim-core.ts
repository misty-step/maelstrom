import { resolve } from 'node:path'
import { autoLands, basic, cardType } from '../../src/edition.ts'
import { act, createRoom, joinRoom } from '../../src/engine.ts'
import { SCHOOLS, type Card, type School, type World } from '../../src/world.ts'
import type { Mechanic, Timing, Condition, Reward } from '../../src/mechanic.ts'
import type { BattleView, CombatAction } from '../../src/duel.ts'

export interface EngineModule {
  generateWorld: typeof import('../../src/world.ts').generateWorld
  designSet: typeof import('../../src/designSet.ts').designSet
  beginDuel: typeof import('../../src/duel.ts').beginDuel
  duelView: typeof import('../../src/duel.ts').duelView
  fight: typeof import('../../src/duel.ts').fight
  canCast: typeof import('../../src/duel.ts').canCast
  canAttack: typeof import('../../src/duel.ts').canAttack
  canBlock: typeof import('../../src/duel.ts').canBlock
  responding: typeof import('../../src/duel.ts').responding
  targets: typeof import('../../src/duel.ts').targets
  draftChoice: typeof import('../../src/strategy.ts').draftChoice
  recommend: typeof import('../../src/strategy.ts').recommend
  botMove: typeof import('../../src/strategy.ts').botMove
}

export async function loadEngine(dir: string): Promise<EngineModule> {
  const [w, ds, d, s] = await Promise.all([
    import(resolve(dir, 'world.ts')),
    import(resolve(dir, 'designSet.ts')),
    import(resolve(dir, 'duel.ts')),
    import(resolve(dir, 'strategy.ts')),
  ])
  return {
    generateWorld: w.generateWorld,
    designSet: ds.designSet,
    beginDuel: d.beginDuel,
    duelView: d.duelView,
    fight: d.fight,
    canCast: d.canCast,
    canAttack: d.canAttack,
    canBlock: d.canBlock,
    responding: d.responding,
    targets: d.targets,
    draftChoice: s.draftChoice,
    recommend: s.recommend,
    botMove: s.botMove,
  }
}

export function splitmix32(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = Math.imul(s ^ (s >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296
  }
}

export function shuffleCards<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Clean deterministic novice player: plays lands, casts first castable non-reaction card on main,
// attacks with all ready creatures, blocks greedily first-available without trade math.
export function noviceMove(eng: EngineModule, battle: BattleView): CombatAction {
  if (eng.responding(battle)) return { type: 'pass' }
  if (battle.phase === 'block') {
    const blocks: Record<string, string> = {}
    const used = new Set<string>()
    for (const attId of battle.attackers) {
      const attacker = battle.foe.units.find((u) => u.id === attId)
      if (!attacker) continue
      const blocker = battle.you.units.find((u) => !used.has(u.id) && eng.canBlock(u, attacker))
      if (blocker) {
        blocks[attId] = blocker.id
        used.add(blocker.id)
      }
    }
    return { type: 'block', blocks }
  }
  // Main phase: play land first, else cast first castable card with first target
  for (let i = 0; i < battle.hand.length; i++) {
    if (cardType(battle.hand[i]) === 'Land' && eng.canCast(battle, i)) {
      return { type: 'cast', index: i }
    }
  }
  for (let i = 0; i < battle.hand.length; i++) {
    const c = battle.hand[i]
    if (cardType(c) !== 'Land' && eng.canCast(battle, i)) {
      const t = eng.targets(battle, i)
      if (t.length > 0) return { type: 'cast', index: i, target: t[0] }
      return { type: 'cast', index: i }
    }
  }
  if (battle.afterCombat) return { type: 'attack', attackers: [] }
  const ready = battle.you.units.filter(eng.canAttack).map((u) => u.id)
  return { type: 'attack', attackers: ready }
}

export interface DraftSeat {
  id: string
  name: string
  deck: Card[]
  picks: Card[]
  schools: School[]
  sigCount: number
  artKeys: string[] // unique `${school}:${art}` in deck
  sigArtKeys: string[]
}

export function draftPod(
  eng: EngineModule,
  worldSeed: number,
  draftSeed: number,
  mechanic: Mechanic,
): { world: World; seats: DraftSeat[] } {
  const base = eng.generateWorld([], [], worldSeed)
  const world = eng.designSet(base, ['Copper', 'Sun', 'Tide'], [], {
    name: base.name,
    lore: base.lore,
    motifs: ['Copper', 'Sun', 'Tide'],
    mechanic,
  })
  const byId = new Map(world.cards.map((c) => [c.id, c]))
  const room = createRoom('SIM', { id: '0', name: 'Seat 0' }, false, draftSeed)
  for (let i = 1; i < 8; i++) joinRoom(room, { id: String(i), name: 'Seat ' + i })
  act(room, '0', { type: 'start' }, world)
  const pools: Card[][] = room.players.map(() => [])
  for (let pick = 0; pick < 45; pick++) {
    for (let i = 0; i < room.players.length; i++) {
      const seat = room.players[i]
      const pack = seat.pack.map((id) => byId.get(id)!)
      const idx = eng.draftChoice(pack, pools[i], world.rule, 2, world.mechanic)
      act(room, seat.id, { type: 'pick', index: idx })
      pools[i].push(pack[idx])
    }
  }
  const seats: DraftSeat[] = pools.map((pool, i) => {
    const picks = eng.recommend(pool, world.rule, 23, world.mechanic).map((j) => pool[j])
    const sources = autoLands(picks)
    const landCounts = SCHOOLS.map((s) => ({ s, n: sources.filter((l) => l === s).length }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
    const primarySchools = landCounts.slice(0, 2).map((x) => x.s)
    const deck = picks.concat(sources.map((s) => basic(world, s)))
    const artSet = new Set<string>()
    const sigArtSet = new Set<string>()
    let sigCount = 0
    for (const c of picks) {
      const key = `${c.school}:${c.art}`
      artSet.add(key)
      if (c.signature) {
        sigCount++
        sigArtSet.add(key)
      }
    }
    return {
      id: String(i),
      name: 'Seat ' + i,
      deck,
      picks,
      schools: primarySchools,
      sigCount,
      artKeys: Array.from(artSet),
      sigArtKeys: Array.from(sigArtSet),
    }
  })
  return { world, seats }
}

export interface DuelOutcome {
  winner: 0 | 1 | -1 // 0 = first seat, 1 = second seat, -1 = timeout/draw
  turns: number
  triggerCount: number
  triggerLethal: boolean
  comeback6: boolean
  minDeficitWinner: number
}

export function playSingleDuel(
  eng: EngineModule,
  world: World,
  seatA: DraftSeat,
  seatB: DraftSeat,
  shuffleSeed: number,
  botA: 'strong' | 'novice' = 'strong',
  botB: 'strong' | 'novice' = 'strong',
): DuelOutcome {
  const rng = splitmix32(shuffleSeed)
  const deckA = shuffleCards(seatA.deck, rng)
  const deckB = shuffleCards(seatB.deck, rng)
  const duel = eng.beginDuel(
    { id: '0', name: seatA.name, deck: deckA },
    { id: '1', name: seatB.name, deck: deckB },
    world.rule,
    2,
    true,
    true,
    world.mechanic,
  )

  let maxDeficit0 = 0
  let maxDeficit1 = 0
  let triggerCount = 0
  let lastSeenSeq = 0
  const mPrefix = world.mechanic ? world.mechanic.name + ' ·' : ''

  let steps = 0
  const maxSteps = 500
  while (!duel.winner && steps < maxSteps) {
    steps++
    const p = duel.priority
    const view = eng.duelView(duel, p)
    const mode = p === '0' ? botA : botB
    const move = mode === 'strong' ? eng.botMove(view) : noviceMove(eng, view)
    eng.fight(duel, p, move)

    const diff0 = duel.sides[1].life - duel.sides[0].life
    if (diff0 > maxDeficit0) maxDeficit0 = diff0
    if (-diff0 > maxDeficit1) maxDeficit1 = -diff0

    for (const ev of duel.events) {
      if (ev.seq <= lastSeenSeq) continue
      lastSeenSeq = ev.seq
      if (ev.type === 'trigger' && mPrefix && ev.text?.startsWith(mPrefix)) {
        triggerCount++
      }
    }
  }

  if (!duel.winner) {
    return {
      winner: -1,
      turns: duel.turn,
      triggerCount,
      triggerLethal: false,
      comeback6: false,
      minDeficitWinner: 0,
    }
  }

  const winner: 0 | 1 = duel.winner === '0' ? 0 : 1
  const loserId = winner === 0 ? '1' : '0'
  // Check if lethal damage was dealt directly by a mechanic trigger
  let triggerLethal = false
  const evs = duel.events
  for (let i = evs.length - 1; i >= 1; i--) {
    const e = evs[i]
    if (e.type === 'damage' && e.target === loserId && (e.after ?? 1) <= 0) {
      const prev = evs[i - 1]
      if (prev && prev.type === 'trigger' && mPrefix && prev.text?.startsWith(mPrefix)) {
        triggerLethal = true
      }
      break
    }
  }

  const winDeficit = winner === 0 ? maxDeficit0 : maxDeficit1
  return {
    winner,
    turns: duel.turn,
    triggerCount,
    triggerLethal,
    comeback6: winDeficit >= 6,
    minDeficitWinner: winDeficit,
  }
}

export const PILOT_MECHANICS: { timing: Timing; condition: Condition; reward: Reward }[] = [
  // Top Pareto champions
  { timing: 'land', condition: 'behind', reward: 'draw' },
  { timing: 'attack', condition: 'behind', reward: 'draw' },
  { timing: 'enter', condition: 'company', reward: 'drain' },
  { timing: 'answer', condition: 'diverse', reward: 'draw' },
  // Worst spark trigger-lethals
  { timing: 'attack', condition: 'company', reward: 'spark' },
  { timing: 'block', condition: 'company', reward: 'spark' },
  { timing: 'fall', condition: 'always', reward: 'spark' },
  { timing: 'attack', condition: 'rich', reward: 'spark' },
  // Slow timings (signature tax trap audit)
  { timing: 'second', condition: 'always', reward: 'draw' },
  { timing: 'second', condition: 'company', reward: 'mend' },
  { timing: 'answer', condition: 'always', reward: 'mend' },
  { timing: 'spell', condition: 'always', reward: 'draw' },
  { timing: 'spell', condition: 'grave', reward: 'drain' },
  // Other fast timings for full 8-timing coverage
  { timing: 'land', condition: 'always', reward: 'mend' },
  { timing: 'enter', condition: 'always', reward: 'draw' },
  { timing: 'block', condition: 'rich', reward: 'draw' },
]
