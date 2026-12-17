import { draftChoice } from './strategy'
import { SCHOOLS, type Card, type World } from './world'

// A hit is a committed trigger with a legal mode and target. Casting an issuer,
// missing a condition or offering three targets must not inflate this count.
export type FamilyHit = { family: number; slot: number; controller: string }

type Trial = {
  baseline: FamilyHit[]
  replay: (variant: World) => FamilyHit[]
}

function familyStats(name: string, family: number, cards: Card[]) {
  const bySlot = new Map<number, { slot: number; common: boolean; triggers: number; games: number }>()
  for (const card of cards) {
    if (card.script?.rules.some((r) => r.family === family))
      bySlot.set(card.bell!, {
        slot: card.bell!,
        common: card.rarity === 'common',
        triggers: 0,
        games: 0,
      })
  }
  return { name, bySlot, packs: 0, games: 0, triggers: 0, pairs: new Set<string>() }
}

function breadth() {
  return { games: 0, slots: new Set<number>() }
}

function observe(target: ReturnType<typeof breadth>, hits: FamilyHit[], family: number) {
  let fired = false
  for (const h of hits) {
    if (h.family !== family) continue
    fired = true
    target.slots.add(h.slot)
  }
  target.games += Number(fired)
}

const poolColors = (cards: Card[]) =>
  SCHOOLS.map((s, i) => 'ETBDA'[i] + cards.filter((c) => c.school === s).length).join(' ')

export class DraftEvidence {
  private readonly stats
  private readonly trials: Trial[] = []
  private openingPack?: { slot: number; name: string }[]
  private packs = 0
  private tested = 0
  private changed = 0
  private example?: { pack: number; picks: { slot: number; poolColors: string }[] }

  constructor(private readonly world: World) {
    this.stats = (world.design?.families ?? []).map(({ name }, i) => familyStats(name, i, world.cards))
  }

  // Only original openings count. A pack passed around the table is still one pack.
  opening(pack: Card[], pool: Card[], neighbor: Card[], picked: number, edition?: number) {
    // Show the editor one actual deal without drawing more cards or changing the simulation.
    if (this.stats.length && !this.openingPack)
      this.openingPack = pack.map((c) => ({ slot: c.bell!, name: c.name }))
    this.packs++
    for (const f of this.stats) {
      if (pack.some((c) => f.bySlot.has(c.bell!))) f.packs++
    }
    if (!pool.length) return
    // Same cards in the same order, offered to the adjacent seat's pool at
    // exactly the same pick. Neither choice affects the actual passing order.
    const rival = neighbor.slice(0, pool.length)
    const other = draftChoice(pack, rival, this.world.rule, edition, this.world.mechanic)
    this.tested++
    if (pack[picked].bell === pack[other].bell) return
    this.changed++
    this.example ??= {
      pack: 1 + pool.length / 15,
      picks: [
        { slot: pack[picked].bell!, poolColors: poolColors(pool) },
        { slot: pack[other].bell!, poolColors: poolColors(rival) },
      ],
    }
  }

  played(
    hits: FamilyHit[],
    a: { id: string; lane: string },
    b: { id: string; lane: string },
    replay: Trial['replay'],
  ) {
    if (!this.stats.length) return
    if (this.trials.length < 32) this.trials.push({ baseline: hits, replay })
    for (const [i, f] of this.stats.entries()) {
      const seen = new Set<number>()
      for (const hit of hits) {
        if (i !== hit.family) continue
        const row = f.bySlot.get(hit.slot)
        if (!row) continue
        row.triggers++
        f.triggers++
        if (!seen.has(hit.slot)) row.games++
        seen.add(hit.slot)
        const pair = hit.controller === a.id ? a.lane : b.lane
        if (pair.length === 2) f.pairs.add(pair)
      }
      if (seen.size) f.games++
    }
  }

  report() {
    const ranks = this.stats.map((f) =>
      Array.from(f.bySlot.values()).sort((a, b) => b.triggers - a.triggers || a.slot - b.slot),
    )
    const leaders = ranks.map((rows) => (rows[0]?.triggers ? rows[0].slot : null))
    // One joint stress test keeps the Worker budget bounded regardless of the
    // number of mechanics. Only remove the leader's matching family ability.
    // Preserving an empty script keeps the legacy slot resolver disabled.
    const variant: World = {
      ...this.world,
      cards: this.world.cards.map((card) => {
        if (!card.script || !leaders.includes(card.bell!)) return card
        const rules = card.script.rules.filter(
          (r) => r.family === undefined || leaders[r.family] !== card.bell,
        )
        return { ...card, script: { ...card.script, rules } }
      }),
    }
    const paired = this.stats.map(() => ({ before: breadth(), after: breadth(), exposed: 0 }))
    let completed = 0
    let failure: string | undefined
    const trials = leaders.some((slot) => slot !== null) ? this.trials : []
    for (const { baseline, replay } of trials) {
      let after: FamilyHit[]
      try {
        after = replay(variant)
      } catch (e) {
        failure ??= e instanceof Error ? e.message : 'Replay failed'
        continue
      }
      completed++
      paired.forEach((p, i) => {
        observe(p.before, baseline, i)
        observe(p.after, after, i)
        if (baseline.some((h) => h.family === i && h.slot === leaders[i])) p.exposed++
      })
    }
    const families = this.stats.map((f, i) => {
      const rows = ranks[i]
      const active = rows.filter((s) => s.triggers)
      const pair = paired[i]
      return {
        name: f.name,
        printed: rows.length,
        commons: rows.filter((s) => s.common).length,
        packs: f.packs,
        triggers: f.triggers,
        games: f.games,
        slots: active.length,
        commonSlots: active.filter((s) => s.common).length,
        pairs: [...f.pairs].sort(),
        busiestSlot: leaders[i],
        busiestShare: f.triggers ? Math.round((1000 * active[0].triggers) / f.triggers) / 1000 : null,
        bySlot: rows,
        withoutBusiest: {
          attempted: trials.length,
          completed,
          failed: trials.length - completed,
          baselineGames: pair.before.games,
          baselineSlots: pair.before.slots.size,
          baselineLeaderGames: pair.exposed,
          games: pair.after.games,
          slots: pair.after.slots.size,
        },
      }
    })
    return {
      families,
      packs: this.packs,
      ...(this.openingPack && { openingPack: this.openingPack }),
      pickTension: { tested: this.tested, changed: this.changed, example: this.example },
      ...(failure && { replayError: failure }),
    }
  }
}
