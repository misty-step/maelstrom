import { fight } from '../../src/duel'
import { deal } from './game'
export function crowded() {
  const g = deal(96, 0)
  for (const s of g.sides) {
    const basic = s.hand.concat(s.deck).find((c) => c.kind === 'creature')!
    s.units = Array.from({ length: 6 }, (_, i) => ({
      id: s.id + i,
      card: { ...basic, keyword: undefined, signature: undefined, art: 0, power: 2, health: 2 },
      attack: 2,
      health: 2,
      maxHealth: 2,
      frozen: 0,
      ward: false,
      sick: false,
      tapped: false,
    }))
  }
  fight(g, 'a', { type: 'attack', attackers: g.sides[0].units.map((u) => u.id) })
  return g
}
