import { beginDuel, type Duel } from '../../src/duel'
import { generateWorld, type Card } from '../../src/world'
import { conditions, rewards, timings, type Mechanic } from '../../src/mechanic'
import { designSet } from '../../src/designSet'
import { autoLands, landCard } from '../../src/edition'

export const recipes = timings.flatMap((timing) =>
  conditions.flatMap((condition) =>
    rewards.map((reward) => ({ timing, condition, reward, name: 'Meridian' })),
  ),
)
export function rng(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function duel(m: Mechanic, a: Card[] = [], b: Card[] = []) {
  return beginDuel(
    { id: 'a', name: 'North', deck: a },
    { id: 'b', name: 'South', deck: b },
    'mist',
    2,
    true,
    true,
    m,
  )
}

export function deal(recipe: number, rep: number) {
  const seed = Math.imul(recipe * 4 + rep + 19, 0x9e3779b1) >>> 0
  const next = rng(seed)
  function shuffle<T>(xs: T[]) {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[xs[i], xs[j]] = [xs[j], xs[i]]
    }
    return xs
  }
  const base = generateWorld([], [], seed)
  const mechanic = recipes[recipe]
  const set = designSet(base, ['Copper', 'Sky'], [], {
    name: base.name,
    lore: base.lore,
    motifs: ['Copper', 'Sky'],
    mechanic,
  })
  function deck() {
    const colors = shuffle([...new Set(set.cards.map((c) => c.school))]).slice(0, 2)
    const pool = set.cards.filter((c) => colors.includes(c.school))
    const cards = shuffle(pool.filter((c) => c.kind === 'creature'))
      .slice(0, 15)
      .concat(shuffle(pool.filter((c) => c.kind === 'spell')).slice(0, 8))
    return shuffle(cards.concat(autoLands(cards).map((s) => landCard(s, seed))))
  }
  return duel(mechanic, deck(), deck())
}

// Cards and queued spell records are immutable. Never share mutable zones between branches.
export function fork(g: Duel, maskFor?: string): Duel {
  const side = (s: Duel['sides'][number]) => ({
    ...s,
    counts: { ...s.counts },
    spent: s.spent.slice(),
    lands: s.lands.slice(),
    units: s.units.map((u) => ({ ...u })),
    grave: s.grave.slice(),
    permanents: s.permanents.slice(),
    hand: maskFor && s.id !== maskFor ? s.hand.map(() => unknownCard) : s.hand.slice(),
    deck: maskFor ? s.deck.map(() => unknownCard) : s.deck.slice(),
  })
  return {
    ...g,
    events: [],
    log: [],
    stack: g.stack?.slice(),
    attackers: g.attackers.slice(),
    sides: [side(g.sides[0]), side(g.sides[1])],
  }
}
const unknownCard = { ...landCard('Dawn', 0), name: 'Unknown', cost: 1000, art: 17 }
