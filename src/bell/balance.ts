import type { Card } from '../world'

/** Launch balance is applied only when commissioning a new manifest.
 * Existing matches and archived editions keep their printed numbers. */
export function tuneBell(cards: Card[]) {
  for (const c of cards) {
    switch (c.bell) {
      case 2:
        c.health = 2
        break
      case 23:
        c.health = 3
        break
      case 26:
        c.health = 2
        break
      case 27:
        c.power = 2
        break
      case 29:
        c.cost = 2
        break
      case 30:
        c.power = 3
        break
      case 31:
        c.power = 3
        break
      case 32:
        c.health = 3
        break
      case 106:
        c.health = 2
        break
      case 107:
        c.health = 3
        break
    }
  }
}
