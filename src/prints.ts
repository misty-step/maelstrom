import { SCHOOLS, type Card } from './world'
import editions from './editions.json'

export function printId(card: Card) {
  if (card.bell && card.illustration) return card.illustration
  const seed = parseInt(card.id.split('-')[0], 36) || 0
  const school = card.school.toLowerCase()
  if (card.art < 23 && (editions as number[]).includes(seed))
    return 'worlds/' + seed + '/' + school + '-' + card.art
  if (card.illustration) return card.illustration
  if (card.painting === 'wonders') return 'wonders/' + school + '-' + card.art
  // The first portrait is a named species in each edition. For the other slots
  // select among matching paintings while keeping the palette of the school.
  let roll = (seed ^ Math.imul(card.art + 23 * SCHOOLS.indexOf(card.school), 0x9e3779b9)) >>> 0
  roll = Math.imul(roll ^ (roll >>> 16), 0x7feb352d)
  const edition = card.art === 0 ? seed % 4 : (roll >>> 24) % 4
  return school + edition + '-' + card.art
}
