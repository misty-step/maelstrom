import type {
  Ability,
  ActivatedAbility,
  CardDef,
  CardType,
  Color,
  Cost,
  Effect,
  KeywordAbility,
  KnownKeyword,
  ManaCost,
  ManaProduction,
  PermanentFilter,
  Rarity,
  SpellAbility,
  StaticAbility,
  SuperType,
  TargetSpec,
  TokenDef,
  TriggeredAbility,
} from './types'
import { cardText, cardTypeLine } from './render'

export function cost(generic = 0, ...pips: Color[]): ManaCost {
  return { generic, pips }
}

export function xCost(generic = 0, ...pips: Color[]): ManaCost {
  return { generic, pips, x: 1 }
}

export function kw(keyword: KnownKeyword, value?: number, color?: Color): KeywordAbility {
  return { kind: 'keyword', keyword, value, color }
}

export function spell(targets: TargetSpec[], effects: Effect[]): SpellAbility {
  return { kind: 'spell', targets, effects }
}

export function trigger(
  event: TriggeredAbility['event'],
  effects: Effect[],
  options: { condition?: TriggeredAbility['condition']; keyword?: string; optional?: boolean; oncePerTurn?: boolean } = {},
): TriggeredAbility {
  return { kind: 'triggered', event, effects, ...options }
}

export function activated(
  costSpec: Cost,
  effects: Effect[],
  options: { targets?: TargetSpec[]; timing?: 'any' | 'sorcery'; keyword?: string } = {},
): ActivatedAbility {
  return { kind: 'activated', cost: costSpec, effects, ...options }
}

export function staticAbility(
  effect: StaticAbility['effect'],
  options: { condition?: StaticAbility['condition']; keyword?: string } = {},
): StaticAbility {
  return { kind: 'static', effect, ...options }
}

export function mana(produces: ManaProduction, costSpec?: Cost): Ability {
  return { kind: 'mana', produces, cost: costSpec }
}

export function kicker(costSpec: ManaCost): Ability {
  return { kind: 'kicker', cost: costSpec }
}

export function flashback(costSpec: ManaCost): Ability {
  return { kind: 'flashback', cost: costSpec }
}

export function cycling(costSpec: ManaCost): Ability {
  return { kind: 'cycling', cost: costSpec }
}

export interface CardInput {
  id: string
  name: string
  set: string
  rarity?: Rarity
  colors?: Color[]
  identity?: Color[]
  cost?: ManaCost
  types: CardType[]
  supertypes?: SuperType[]
  subtypes?: string[]
  power?: number
  toughness?: number
  loyalty?: number
  abilities?: Ability[]
  text?: string
  flavor?: string
  art?: string
  subject?: string
  artist?: string
  collectorNumber?: number
  mechanics?: string[]
  entersTapped?: boolean
}

export function defineCard(input: CardInput): CardDef {
  const abilities = input.abilities ?? []
  const def: CardDef = {
    id: input.id,
    name: input.name,
    set: input.set,
    rarity: input.rarity ?? 'common',
    colors: input.colors ?? [],
    identity: input.identity ?? input.colors ?? [],
    cost: input.cost ?? cost(),
    types: input.types,
    supertypes: input.supertypes ?? [],
    subtypes: input.subtypes ?? [],
    power: input.power,
    toughness: input.toughness,
    loyalty: input.loyalty,
    abilities,
    text: input.text ?? cardText({ ...input, rarity: input.rarity ?? 'common', colors: input.colors ?? [], identity: input.identity ?? input.colors ?? [], cost: input.cost ?? cost(), types: input.types, supertypes: input.supertypes ?? [], subtypes: input.subtypes ?? [], abilities } as CardDef),
    flavor: input.flavor,
    art: input.art,
    subject: input.subject,
    artist: input.artist,
    collectorNumber: input.collectorNumber,
    mechanics: input.mechanics,
    entersTapped: input.entersTapped,
  }
  return def
}

export function basicLand(name: string, color: Color, subtype: string, set = 'basic', art?: string): CardDef {
  return defineCard({
    id: name.toLowerCase(),
    name,
    set,
    rarity: 'common',
    colors: [],
    identity: [color],
    types: ['land'],
    supertypes: ['basic'],
    subtypes: [subtype],
    abilities: [mana({ colors: { [color]: 1 } })],
    text: '',
    art,
  })
}

export const BASIC_LANDS: Record<Color, CardDef> = {
  W: basicLand('Plains', 'W', 'Plains'),
  U: basicLand('Island', 'U', 'Island'),
  B: basicLand('Swamp', 'B', 'Swamp'),
  R: basicLand('Mountain', 'R', 'Mountain'),
  G: basicLand('Forest', 'G', 'Forest'),
}

export function creature(
  input: Omit<CardInput, 'types'> & { types?: CardType[] },
): CardDef {
  return defineCard({ ...input, types: input.types ?? ['creature'] })
}

export function instant(input: Omit<CardInput, 'types'> & { types?: CardType[] }): CardDef {
  return defineCard({ ...input, types: input.types ?? ['instant'] })
}

export function sorcery(input: Omit<CardInput, 'types'> & { types?: CardType[] }): CardDef {
  return defineCard({ ...input, types: input.types ?? ['sorcery'] })
}

export function artifact(input: Omit<CardInput, 'types'> & { types?: CardType[] }): CardDef {
  return defineCard({ ...input, types: input.types ?? ['artifact'] })
}

export function enchantment(input: Omit<CardInput, 'types'> & { types?: CardType[] }): CardDef {
  return defineCard({ ...input, types: input.types ?? ['enchantment'] })
}

export function land(
  name: string,
  subtypes: string[],
  produces: ManaProduction,
  options: Partial<CardInput> = {},
): CardDef {
  return defineCard({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    set: options.set ?? 'basic',
    rarity: options.rarity ?? 'common',
    colors: [],
    identity: options.identity ?? [],
    types: ['land'],
    supertypes: options.supertypes ?? [],
    subtypes,
    abilities: [mana(produces), ...(options.abilities ?? [])],
    text: options.text,
    flavor: options.flavor,
    art: options.art,
    entersTapped: options.entersTapped,
    mechanics: options.mechanics,
  })
}

export function validateCard(card: CardDef): string[] {
  const issues: string[] = []
  if (!card.name) issues.push('Card needs a name.')
  if (!card.types.length) issues.push(card.name + ' needs a card type.')
  if (card.cost.generic < 0 || (card.cost.colorless ?? 0) < 0 || (card.cost.x ?? 0) < 0)
    issues.push(card.name + ' has a negative mana cost.')
  if (card.types.includes('creature')) {
    if (card.power == null || card.toughness == null) issues.push(card.name + ' needs power and toughness.')
    if (!card.subtypes.length) issues.push(card.name + ' needs a creature type.')
  }
  if (card.types.includes('land') && !card.subtypes.length) issues.push(card.name + ' needs a land type.')
  if (card.types.includes('instant') || card.types.includes('sorcery')) {
    const spells = card.abilities.filter((a) => a.kind === 'spell')
    if (!spells.length) issues.push(card.name + ' needs a spell effect.')
  }
  for (const ability of card.abilities) {
    if (ability.kind === 'triggered' && !ability.effects.length) issues.push(card.name + ' has an empty triggered ability.')
    if (ability.kind === 'activated' && !ability.effects.length) issues.push(card.name + ' has an empty activated ability.')
    if (ability.kind === 'spell' && !ability.effects.length) issues.push(card.name + ' has an empty spell ability.')
    if (ability.kind === 'mana' && card.types.includes('creature') && !card.types.includes('artifact'))
      issues.push(card.name + ' has a mana ability but is not a land or artifact.')
  }
  const pips = new Set(card.cost.pips)
  for (const pip of pips) if (!card.colors.includes(pip)) issues.push(card.name + ' has a ' + pip + ' pip but is not ' + pip + ' colored.')
  for (const color of card.colors) if (!pips.has(color) && !card.types.includes('land') && !card.types.includes('artifact'))
    issues.push(card.name + ' is ' + color + ' colored but has no ' + color + ' pip.')
  for (const ability of card.abilities) {
    if (ability.kind === 'keyword' && ability.keyword === 'ward' && ability.value == null)
      issues.push(card.name + ' has ward without a cost.')
    if (ability.kind === 'flashback' && !card.types.some((t) => t === 'instant' || t === 'sorcery'))
      issues.push(card.name + ' has flashback but is not an instant or sorcery.')
  }
  return issues
}

export function token(name: string, colors: Color[], types: CardType[], subtypes: string[], power: number, toughness: number, keywords: KnownKeyword[] = []): TokenDef {
  return { name, colors, types, subtypes, power, toughness, keywords }
}
