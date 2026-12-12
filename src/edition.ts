import { SCHOOLS, type School, type Card, type World } from './world'

export type CardType = 'Creature' | 'Instant' | 'Sorcery' | 'Artifact' | 'Enchantment' | 'Land'
export function cardType(c: Card): CardType {
  if (c.kind === 'creature') return 'Creature'
  if (c.art === 23) return 'Land'
  if (c.art === 19) return 'Artifact'
  if (c.art === 20) return 'Enchantment'
  if (c.art === 22 || c.effect === 'blast' || c.effect === 'rally' || c.effect === 'draw')
    return 'Sorcery'
  return 'Instant'
}
export function legendary(c: Card) {
  return c.rarity === 'mythic' || c.art === 22
}
export function pips(c: Card) {
  if (c.art === 23) return 0
  return Math.min(
    c.cost,
    c.rarity === 'mythic' || c.rarity === 'rare' || (c.rarity === 'uncommon' && c.cost >= 4) ? 2 : 1,
  )
}
const regions: Record<School, string> = {
  Ember: 'Cinder Caldera',
  Tide: 'Sunken Spire',
  Bloom: 'Rootwild Canopy',
  Dusk: 'Veiled Crossing',
  Dawn: 'Gilded Heights',
}
export function landCard(school: School, seed: number): Card {
  return {
    id: seed.toString(36) + '-land-' + school,
    art: 23,
    school,
    kind: 'spell',
    rarity: 'common',
    name: regions[school],
    cost: 0,
    power: 0,
    health: 0,
    text: 'Provides 1 ' + school + ' mana each turn.',
  }
}
export function autoLands(cards: Card[]): School[] {
  const weights = SCHOOLS.map((s) =>
    cards.filter((c) => c.school === s).reduce((sum, c) => sum + pips(c) * (c.cost <= 2 ? 1.25 : 1), 0),
  )
  const counts = SCHOOLS.map((s) => Math.max(0, ...cards.filter((c) => c.school === s).map(pips)))
  while (counts.reduce((a, b) => a + b, 0) < 17) {
    const ranks = weights.map((w, i) => w / (counts[i] + 0.5))
    counts[ranks.indexOf(Math.max(...ranks))]++
  }
  return SCHOOLS.flatMap((s, i) => Array<School>(counts[i]).fill(s))
}
export function trait(c: Card): string {
  switch (c.art) {
    case 13:
      return 'When this enters, gain 1 life for each creature you control.'
    case 14:
      return 'When this dies, draw two cards.'
    case 15:
      return 'When this enters, give your other creatures +1/+1.'
    case 19:
      return 'When this enters, draw a card. Your first creature each turn gets +1/+1.'
    case 20:
      return 'Deal 1 damage to your opponent when this enters and whenever you cast another noncreature spell on your turn.'
    case 22:
      return 'Then draw a card for each other ' + c.school + ' card you played this turn.'
    default:
      return ''
  }
}

// The reveal is a tour of the full public set, independent of pack order and private choices.
export function showcase(world: World): Card[] {
  const rank = (a: Card, b: Card) => a.school.localeCompare(b.school) || a.art - b.art
  const choices = [...world.cards].sort(rank)
  const find = (art: number, school: School) => choices.find((c) => c.art === art && c.school === school)
  const legend =
    choices.find((c) => c.rarity === 'mythic' && c.name.includes(',')) ??
    choices.find((c) => c.rarity === 'mythic')!
  const left = find(legend.school === 'Tide' ? 20 : 19, legend.school === 'Tide' ? 'Dusk' : 'Tide')!
  const right =
    choices.find(
      (c) =>
        c.art === 2 &&
        c.school !== legend.school &&
        c.school !== left.school &&
        c.keyword !== legend.keyword,
    ) ??
    choices.find(
      (c) =>
        c.art === 9 &&
        c.school !== legend.school &&
        c.school !== left.school &&
        c.keyword !== legend.keyword,
    )!
  return [left, legend, right]
}
