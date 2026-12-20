import { color } from './colors'
import { SCHOOLS, type School, type Card, type World } from './world'

export type CardType = 'Creature' | 'Reaction' | 'Ritual' | 'Artifact' | 'Enchantment' | 'Land'
export function cardType(c: Card): CardType {
  if (c.kind === 'creature') return 'Creature'
  if (c.bell) {
    if (/\bland\b/i.test(c.subtype ?? '')) return 'Land'
    if (/\bartifact\b/i.test(c.subtype ?? '')) return 'Artifact'
    if (/\benchantment\b/i.test(c.subtype ?? '')) return 'Enchantment'
    return c.subtype === 'Sorcery' ? 'Ritual' : 'Reaction'
  }
  if (c.art === 23) return 'Land'
  if (c.art === 19) return 'Artifact'
  if (c.art === 20) return 'Enchantment'
  if (c.art === 22 || c.effect === 'blast' || c.effect === 'rally' || c.effect === 'draw') return 'Ritual'
  return 'Reaction'
}
export function hasUndertow(c: Card) {
  return (
    c.school === 'Tide' && c.rarity === 'common' && c.effect === 'frost' && cardType(c) === 'Reaction'
  )
}

export function legendary(c: Card) {
  if (c.bell) return !!c.subtype?.startsWith('Legendary')
  return c.rarity === 'mythic' || c.art === 22
}
export function pips(c: Card) {
  if (c.symbols) return c.symbols.length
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
    text: 'Provides 1 ' + color(school) + ' mana each turn.',
  }
}
// A single school's minimum support, shared with the deck builder's warning.
export function symbolsOf(c: Card, school: School) {
  return c.symbols?.filter((s) => s === school).length ?? (c.school === school ? pips(c) : 0)
}
export function basic(world: World, school: School) {
  return (
    world.extras?.find((c) => c.school === school && cardType(c) === 'Land') ??
    landCard(school, world.seed)
  )
}
export function minimumSources(cards: Card[], school?: School) {
  if (!cards.length) return 0
  const most = Math.max(...cards.map((c) => (school ? symbolsOf(c, school) : pips(c))))
  if (most >= 2) return Math.max(6, most)
  return cards.some((c) => c.cost <= 2) ? 4 : 3
}

export function autoLands(cards: Card[]): School[] {
  const groups = SCHOOLS.map((s) => cards.filter((c) => symbolsOf(c, s) > 0))
  const weights = groups.map((group, i) =>
    group.reduce((sum, c) => sum + symbolsOf(c, SCHOOLS[i]) * (c.cost <= 2 ? 1.25 : 1), 0),
  )
  const floors = groups.map((group, i) => minimumSources(group, SCHOOLS[i]))
  const required = groups.map((group, i) => Math.max(0, ...group.map((c) => symbolsOf(c, SCHOOLS[i]))))
  // Allocate exactly 17, even for an impossible five-color pool. Cover the
  // printed costs first, then support floors, then relative demand. A shortage
  // remains visible to manaWarning and to the designer's simulation.
  const counts = SCHOOLS.map(() => 0)
  for (let land = 0; land < 17; land++) {
    const unmet = [required, floors].find((target) => counts.some((n, i) => n < target[i]))
    const ranks = (unmet ?? weights).map((w, i) => (unmet && counts[i] >= w ? -1 : w / (counts[i] + 0.5)))
    counts[ranks.indexOf(Math.max(...ranks))]++
  }
  return SCHOOLS.flatMap((s, i) => Array<School>(counts[i]).fill(s))
}
// The same ability supplies a compact face and the complete inspection text.
export function trait(c: Card, brief = false): string {
  switch (c.art) {
    case 13:
      return brief
        ? 'On entry, gain 1 life per creature you control'
        : 'When this creature enters, you gain 1 life for each creature you control, including this one.'
    case 14:
      return brief ? 'On death, draw two' : 'When this creature dies, draw two cards.'
    case 15:
      return brief
        ? 'On entry, your other creatures get +1/+1'
        : 'When this creature enters, each other creature you control gets +1/+1 permanently.'
    case 19:
      return brief
        ? 'On entry, draw a card. The first creature you cast each turn gets +1/+1 permanently.'
        : 'When this artifact enters, draw a card. If it’s in play when you cast your first creature each turn, that creature gets +1/+1 permanently.'
    case 20:
      return brief
        ? 'On entry and whenever you cast a noncreature spell on your turn, deal 1 to your opponent.'
        : 'When this enchantment enters, it deals 1 damage to your opponent. It does so again whenever you cast another noncreature spell on your turn.'
    case 22:
      return brief
        ? 'Draw one per prior ' + color(c.school) + ' card.'
        : 'Then draw a card for each ' +
            color(c.school) +
            ' card you played earlier this turn, including lands.'
    default:
      return ''
  }
}

// The reveal is a tour of the full public set, independent of pack order and private choices.
export function showcase(world: World): Card[] {
  if (world.design?.preview) {
    const picks = world.design.preview.flatMap((id) => world.cards.filter((c) => c.id === id))
    if (picks.length === 3) return picks
  }
  if (world.bell) return [world.cards[8], world.cards[21], world.cards[47]]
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
