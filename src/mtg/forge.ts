import type {
  Ability,
  ActivatedAbility,
  Archetype,
  CardDef,
  Color,
  Condition,
  Effect,
  GameState,
  KnownKeyword,
  ManaCost,
  MechanicDef,
  PermanentFilter,
  SetDef,
  SpellAbility,
  StaticAbility,
  TargetSpec,
  TokenDef,
  TriggeredAbility,
} from './types'
import { COLORS } from './types'
import { themeTerms, modifier } from './words'
import {
  BASIC_LANDS,
  artifact,
  activated,
  cost,
  creature,
  cycling,
  defineCard,
  enchantment,
  flashback,
  instant,
  kicker,
  kw,
  land,
  mana,
  sorcery,
  spell,
  staticAbility,
  token,
  trigger,
  validateCard,
} from './cards'
import { abilityText, cardText, cardTypeLine, tokenText } from './render'
import catalog from '../themeArt.json'

export interface ForgeOptions {
  id?: string
  seed?: number
  ideas?: string[]
  name?: string
  lore?: string
  motifs?: string[]
  factions?: Record<Color, string>
}

interface Rng {
  (): number
}

function makeRng(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)]
}

function shuffle<T>(rng: Rng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const DEFAULT_MOTIFS = [
  'Moon',
  'Glass',
  'Tide',
  'Ember',
  'Bloom',
  'Dusk',
  'Dawn',
  'Ash',
  'Star',
  'Root',
  'Veil',
  'Storm',
  'Iron',
  'Mist',
  'Cinder',
  'Crown',
  'Coral',
  'Lantern',
  'Mirror',
  'Thorn',
]
const ADJECTIVES = [
  'Drowned',
  'Gilded',
  'Hollow',
  'Burning',
  'Silent',
  'Woven',
  'Broken',
  'Radiant',
  'Ashen',
  'Verdant',
  'Frozen',
  'Crimson',
  'Azure',
  'Golden',
  'Shadowed',
  'Wild',
  'Sunlit',
  'Moonlit',
  'Iron',
  'Glass',
  'Storm',
  'Thorn',
  'Ivory',
  'Obsidian',
  'Silver',
  'Amber',
  'Coral',
  'Dusk',
  'Dawn',
  'Star',
]
const COLOR_ADJECTIVES: Record<Color, string[]> = {
  W: ['Sunlit', 'Radiant', 'Dawn', 'Gilded', 'Silver', 'Golden', 'Blessed', 'Ivory', 'Lantern'],
  U: ['Tide', 'Cloud', 'Mist', 'Moonlit', 'Glass', 'Azure', 'Drowned', 'Frozen', 'Starglass'],
  B: ['Dusk', 'Grave', 'Hollow', 'Ashen', 'Shadowed', 'Obsidian', 'Blood', 'Crypt', 'Night'],
  R: ['Ember', 'Cinder', 'Burning', 'Crimson', 'Storm', 'Iron', 'Ash', 'Flame', 'Spar'],
  G: ['Bloom', 'Verdant', 'Root', 'Thorn', 'Wild', 'Moss', 'Amber', 'Coral', 'Harvest'],
}
const SET_NOUNS = [
  'Observatory',
  'Convergence',
  'Reach',
  'Dominion',
  'Covenant',
  'Horizon',
  'Archive',
  'Kingdom',
  'Vale',
  'Spire',
  'Concord',
  'Expanse',
  'Threshold',
  'Refuge',
  'Cradle',
  'Crown',
  'Chorus',
  'Crossing',
  'Sanctuary',
  'Verge',
]
const FACTION_ROLES: Record<Color, string[]> = {
  W: ['Wardens', 'Concord', 'Keepers', 'Chorus', 'Order', 'Lanterns'],
  U: ['Lenses', 'Currents', 'Archivists', 'Veils', 'Navigators', 'Tides'],
  B: ['Coven', 'Gravekeepers', 'Reliquaries', 'Hollows', 'Mourners', 'Masks'],
  R: ['Raiders', 'Embers', 'Furnaces', 'Stormcalls', 'Carnivals', 'Sparks'],
  G: ['Rootbound', 'Groves', 'Wilders', 'Harvesters', 'Hearths', 'Thorns'],
}
const TERM_STOP = new Set(
  (
    'beneath above after again against along among around before behind below beside between beyond during from inside into near off onto outside over past since through toward towards under until upon within without ' +
    'librarian librarians library libraries city cities memory memories frozen trade trades trading moon moons moonlit ' +
    'people person persons someone something everyone everything world worlds story stories idea ideas'
  ).split(' '),
)
const MECHANIC_SUFFIXES = [
  'bound',
  'wake',
  'call',
  'song',
  'mark',
  'born',
  'touch',
  'veil',
  'oath',
  'rite',
  'flare',
  'gale',
  'root',
  'shade',
  'light',
  'fall',
  'storm',
  'heart',
  'crest',
  'wrought',
  'brand',
  'chime',
  'dance',
  'pact',
  'whisper',
  'bloom',
  'spark',
  'tide',
  'drift',
  'weave',
]
const KNOWN_MECHANICS = new Set(
  (
    'flying reach trample firststrike doublestrike deathtouch lifelink vigilance haste menace prowess flash ward hexproof indestructible defender protection ' +
    'cycling kicker flashback scry surveil treasure fight toxic cascade foretell disturb mutate escape delve convoke exploit bargain enlist casualty blitz dash raid riot spectacle ' +
    'undergrowth mentor adapt amass proliferate populate investigate afterlife embalm eternalize afflict ascend cohort converge detain evolve exert explore fabricate ferocious outlast provoke raid riot strive surge support bolster'
  ).split(' '),
)

function title(word: string): string {
  return word ? word[0].toUpperCase() + word.slice(1) : word
}

function uniqueName(used: Set<string>, candidates: string[], rng: Rng): string {
  for (const candidate of candidates) {
    const clean = candidate.replace(/\s+/g, ' ').trim()
    if (clean && !used.has(clean)) {
      used.add(clean)
      return clean
    }
  }
  const base = candidates[0]?.replace(/\s+/g, ' ').trim() || 'Nameless'
  for (let n = 2; n < 200; n++) {
    const candidate = base + ' ' + n
    if (!used.has(candidate)) {
      used.add(candidate)
      return candidate
    }
  }
  throw Error('The set ran out of names.')
}

function forgeIdentity(options: ForgeOptions, rng: Rng) {
  const ideas = (options.ideas ?? []).filter(Boolean).map((idea) => idea.replace(/[<>\u0000-\u001f]/g, ' ').slice(0, 160))
  const terms = themeTerms(ideas).filter((term) => !TERM_STOP.has(term.toLowerCase()))
  const motifs = [...new Set([...(options.motifs ?? []), ...terms, ...(terms.length ? [] : DEFAULT_MOTIFS)])]
    .filter((m) => /^[A-Za-z][A-Za-z' -]{1,18}$/.test(m))
    .slice(0, 14)
  while (motifs.length < 5) motifs.push(DEFAULT_MOTIFS[motifs.length % DEFAULT_MOTIFS.length])
  const adj = pick(rng, ADJECTIVES)
  const noun = pick(rng, SET_NOUNS)
  const motif = pick(rng, motifs)
  const name =
    options.name ??
    (rng() < 0.45
      ? 'The ' + adj + ' ' + noun
      : rng() < 0.5
        ? title(modifier(motif)) + ' of the ' + adj + ' ' + noun
        : 'The ' + title(modifier(motif)) + ' ' + noun)
  const lore =
    options.lore ??
    (ideas.length
      ? ideas
          .slice(0, 2)
          .map((idea) => idea.replace(/[.?!]+$/, '').trim())
          .join('. ') +
        '. By the next moon, the ' + motif.toLowerCase() + ' had begun to answer.'
      : 'A ' + adj.toLowerCase() + ' ' + noun.toLowerCase() + ' rose where the ' + motif.toLowerCase() + ' touched the world. Every faction read a different promise in its light.')
  const factions = options.factions ?? {
    W: title(modifier(pick(rng, motifs))) + ' ' + pick(rng, FACTION_ROLES.W),
    U: title(modifier(pick(rng, motifs))) + ' ' + pick(rng, FACTION_ROLES.U),
    B: title(modifier(pick(rng, motifs))) + ' ' + pick(rng, FACTION_ROLES.B),
    R: title(modifier(pick(rng, motifs))) + ' ' + pick(rng, FACTION_ROLES.R),
    G: title(modifier(pick(rng, motifs))) + ' ' + pick(rng, FACTION_ROLES.G),
  }
  return { name, lore, motifs, factions, ideas }
}

function mechanicName(motifs: string[], rng: Rng, used: Set<string>): string {
  for (let attempt = 0; attempt < 80; attempt++) {
    const root = modifier(pick(rng, motifs)).replace(/[^A-Za-z]/g, '')
    const suffix = pick(rng, MECHANIC_SUFFIXES)
    const name = title(root + suffix)
    if (!used.has(name) && !KNOWN_MECHANICS.has(name.toLowerCase())) {
      used.add(name)
      return name
    }
  }
  let n = 2
  while (used.has('Wildmark ' + n)) n++
  used.add('Wildmark ' + n)
  return 'Wildmark ' + n
}


// ---------- custom mechanics ----------

interface TriggerRecipe {
  colors: Color[]
  event: TriggeredAbility['event']
  condition?: Condition
  effects: Effect[]
  oncePerTurn?: boolean
  tags?: string[]
}

function tokenForColor(color: Color): TokenDef {
  switch (color) {
    case 'W':
      return token('Soldier', ['W'], ['creature'], ['Soldier'], 1, 1)
    case 'U':
      return token('Illusion', ['U'], ['creature'], ['Illusion'], 1, 1, ['flying'])
    case 'B':
      return token('Spirit', ['B'], ['creature'], ['Spirit'], 1, 1)
    case 'R':
      return token('Goblin', ['R'], ['creature'], ['Goblin'], 1, 1)
    case 'G':
      return token('Saproling', ['G'], ['creature'], ['Saproling'], 1, 1)
  }
}

function damageOpponent(amount: number): Effect {
  return { kind: 'damage', amount, target: { kind: 'opponent' } }
}

function damageAny(amount: number): Effect {
  return { kind: 'damage', amount, target: { kind: 'any' } }
}

function tapOpponent(): Effect {
  return { kind: 'tap', target: { kind: 'creature', filter: { controller: 'opponent' } } }
}

function pumpSelf(power = 1, toughness = 1): Effect {
  return { kind: 'pump', target: { kind: 'self' }, power, toughness, duration: 'endOfTurn' }
}

function drawEffect(amount = 1): Effect {
  return { kind: 'draw', amount }
}

function gainEffect(amount: number): Effect {
  return { kind: 'gainLife', amount }
}

function loseEffect(amount: number): Effect {
  return { kind: 'loseLife', amount }
}

const TRIGGER_RECIPES: TriggerRecipe[] = [
  { colors: ['R', 'G'], event: { event: 'attacks', subject: 'self' }, effects: [damageOpponent(1)], tags: ['war', 'raid', 'fire', 'wild'] },
  {
    colors: ['W', 'G'],
    event: { event: 'enters', subject: 'self' },
    condition: { kind: 'control', filter: { types: ['creature'], controller: 'you' }, min: 2 },
    effects: [{ kind: 'createToken', token: tokenForColor('W') }],
    tags: ['city', 'family', 'garden', 'market', 'bloom'],
  },
  { colors: ['U', 'B'], event: { event: 'dies', subject: 'self' }, effects: [drawEffect(1)], tags: ['memory', 'grave', 'death', 'library'] },
  { colors: ['U', 'R'], event: { event: 'casts', subject: 'you', filter: { noncreature: true } }, effects: [pumpSelf(1, 1)], oncePerTurn: true, tags: ['spell', 'storm', 'music', 'duel'] },
  {
    colors: ['U', 'B'],
    event: { event: 'beginStep', subject: 'you', step: 'end' },
    condition: { kind: 'graveyard', player: 'you', atLeast: 2 },
    effects: [drawEffect(1)],
    oncePerTurn: true,
    tags: ['library', 'memory', 'night', 'dream'],
  },
  { colors: ['W', 'B'], event: { event: 'dealsDamage', subject: 'self', to: 'player' }, effects: [gainEffect(2)], oncePerTurn: true, tags: ['war', 'blood', 'sun', 'dawn'] },
  { colors: ['W', 'U'], event: { event: 'draws', subject: 'you' }, effects: [gainEffect(1)], oncePerTurn: true, tags: ['sea', 'tide', 'song', 'heal'] },
  { colors: ['W', 'G'], event: { event: 'blocks', subject: 'self' }, effects: [pumpSelf(1, 1)], tags: ['wall', 'root', 'guard', 'thorn'] },
  { colors: ['G', 'W'], event: { event: 'enters', subject: 'land', filter: { types: ['land'], controller: 'you' } }, effects: [gainEffect(1)], oncePerTurn: true, tags: ['city', 'land', 'root', 'garden'] },
  { colors: ['U', 'W'], event: { event: 'enters', subject: 'self' }, effects: [tapOpponent()], tags: ['frost', 'ice', 'law', 'order'] },
  {
    colors: ['U', 'G'],
    event: { event: 'attacks', subject: 'self' },
    condition: { kind: 'control', filter: { types: ['land'], colors: ['U', 'G'], controller: 'you' }, min: 1 },
    effects: [tapOpponent()],
    tags: ['tide', 'flood', 'storm', 'wild'],
  },
  {
    colors: ['R', 'B'],
    event: { event: 'dies', subject: 'self' },
    condition: { kind: 'graveyard', player: 'you', atLeast: 2 },
    effects: [damageAny(1)],
    tags: ['grave', 'ash', 'fire', 'decay'],
  },
  { colors: ['B', 'W'], event: { event: 'enters', subject: 'self' }, effects: [{ kind: 'loseLife', amount: 1, player: 'opponent' }, gainEffect(1)], tags: ['moon', 'night', 'blood', 'oath'] },
  {
    colors: ['G', 'R'],
    event: { event: 'becomesBlocked', subject: 'self' },
    condition: { kind: 'source', powerAtLeast: 4 },
    effects: [pumpSelf(1, 1)],
    tags: ['thorn', 'beast', 'wild'],
  },
  { colors: ['W', 'G'], event: { event: 'isDealtDamage', subject: 'self' }, effects: [gainEffect(1)], oncePerTurn: true, tags: ['heal', 'root', 'dawn'] },
]

function chooseRecipe<T extends { tags?: string[] }>(recipes: T[], identity: ReturnType<typeof forgeIdentity>, rng: Rng): T {
  const text = (identity.ideas.join(' ') + ' ' + identity.motifs.join(' ')).toLowerCase()
  let best = recipes[0]
  let score = -1
  for (const recipe of recipes) {
    const fit = (recipe.tags ?? []).filter((tag) => text.includes(tag)).length
    if (fit > score || (fit === score && rng() < 0.45)) {
      best = recipe
      score = fit
    }
  }
  return best
}

function forgeTriggeredMechanic(identity: ReturnType<typeof forgeIdentity>, rng: Rng, used: Set<string>): MechanicDef {
  const recipe = chooseRecipe(TRIGGER_RECIPES, identity, rng)
  const name = mechanicName(identity.motifs, rng, used)
  const ability = trigger(recipe.event, recipe.effects, {
    keyword: name,
    condition: recipe.condition,
    oncePerTurn: recipe.oncePerTurn,
  })
  return {
    id: 'mechanic-' + name.toLowerCase(),
    name,
    kind: 'triggered',
    colors: recipe.colors,
    reminder: abilityText(ability),
    ability,
    cards: [],
  }
}

interface ActivatedRecipe {
  colors: Color[]
  mana: ManaCost
  effects: Effect[]
  tags?: string[]
}

const ACTIVATED_RECIPES: ActivatedRecipe[] = [
  { colors: ['R', 'U'], mana: cost(2), effects: [damageAny(1)], tags: ['fire', 'storm', 'lightning'] },
  { colors: ['U', 'G'], mana: cost(1, 'U'), effects: [drawEffect(1)], tags: ['library', 'memory', 'knowledge'] },
  { colors: ['W', 'G'], mana: cost(2), effects: [gainEffect(2)], tags: ['heal', 'dawn', 'garden'] },
  { colors: ['G', 'W'], mana: cost(1, 'G'), effects: [{ kind: 'pump', target: { kind: 'creature', filter: { controller: 'you' } }, power: 1, toughness: 1, duration: 'endOfTurn' }], tags: ['root', 'growth', 'wild'] },
  { colors: ['U', 'G'], mana: cost(2), effects: [{ kind: 'scry', amount: 2 }], tags: ['star', 'moon', 'sky', 'dream'] },
  { colors: ['W', 'G'], mana: cost(3), effects: [{ kind: 'createToken', token: tokenForColor('G') }], tags: ['city', 'garden', 'market'] },
  { colors: ['B', 'G'], mana: cost(1, 'B'), effects: [{ kind: 'loseLife', amount: 1, player: 'opponent' }, gainEffect(1)], tags: ['blood', 'root', 'grave'] },
  { colors: ['R', 'G'], mana: cost(1, 'R'), effects: [{ kind: 'pump', target: { kind: 'self' }, power: 1, toughness: 0, duration: 'endOfTurn' }], tags: ['fire', 'wild', 'beast'] },
]

function forgeActivatedMechanic(identity: ReturnType<typeof forgeIdentity>, rng: Rng, used: Set<string>): MechanicDef {
  const recipe = chooseRecipe(ACTIVATED_RECIPES, identity, rng)
  const name = mechanicName(identity.motifs, rng, used)
  const ability = activated({ mana: recipe.mana, tap: true }, recipe.effects, { keyword: name })
  return {
    id: 'mechanic-' + name.toLowerCase(),
    name,
    kind: 'activated',
    colors: recipe.colors,
    reminder: abilityText(ability),
    ability,
    cards: [],
  }
}

function forgeMechanics(identity: ReturnType<typeof forgeIdentity>, rng: Rng): MechanicDef[] {
  const used = new Set<string>()
  return [forgeTriggeredMechanic(identity, rng, used), forgeActivatedMechanic(identity, rng, used)]
}


// ---------- card generation ----------

type TriggerKey =
  | 'entersLife'
  | 'entersToken'
  | 'entersScry'
  | 'entersTap'
  | 'entersDrain'
  | 'attacksDamage'
  | 'attacksPump'
  | 'attacksTap'
  | 'diesDraw'
  | 'diesDrain'
  | 'diesToken'
  | 'diesDamage'
  | 'prowess'
  | 'blocksPump'
  | 'landfallLife'
  | 'dealsDamageLife'

interface CreatureTemplate {
  mana: number
  power: number
  toughness: number
  subtypes: string[]
  keyword?: KnownKeyword
  trigger?: TriggerKey
}

const CREATURE_TEMPLATES: Record<Color, CreatureTemplate[]> = {
  W: [
    { mana: 1, power: 2, toughness: 1, subtypes: ['Human', 'Soldier'], keyword: 'vigilance' },
    { mana: 2, power: 2, toughness: 2, subtypes: ['Human', 'Cleric'], keyword: 'lifelink' },
    { mana: 2, power: 1, toughness: 3, subtypes: ['Human', 'Cleric'], trigger: 'entersLife' },
    { mana: 3, power: 2, toughness: 3, subtypes: ['Griffin'], keyword: 'flying' },
    { mana: 3, power: 3, toughness: 3, subtypes: ['Human', 'Knight'], keyword: 'firstStrike' },
    { mana: 4, power: 3, toughness: 4, subtypes: ['Angel'], keyword: 'flying', trigger: 'entersLife' },
    { mana: 4, power: 4, toughness: 4, subtypes: ['Giant', 'Soldier'], keyword: 'vigilance' },
    { mana: 5, power: 4, toughness: 5, subtypes: ['Angel'], keyword: 'flying', trigger: 'entersToken' },
    { mana: 5, power: 5, toughness: 5, subtypes: ['Human', 'Knight'], keyword: 'lifelink' },
    { mana: 6, power: 6, toughness: 6, subtypes: ['Angel'], keyword: 'flying', trigger: 'attacksPump' },
  ],
  U: [
    { mana: 1, power: 1, toughness: 2, subtypes: ['Merfolk', 'Wizard'], trigger: 'prowess' },
    { mana: 2, power: 2, toughness: 1, subtypes: ['Merfolk', 'Scout'], keyword: 'flying' },
    { mana: 2, power: 1, toughness: 3, subtypes: ['Merfolk', 'Wizard'], trigger: 'entersScry' },
    { mana: 3, power: 2, toughness: 3, subtypes: ['Drake'], keyword: 'flying' },
    { mana: 3, power: 3, toughness: 2, subtypes: ['Merfolk', 'Warrior'], trigger: 'entersTap' },
    { mana: 4, power: 3, toughness: 4, subtypes: ['Sphinx'], keyword: 'flying' },
    { mana: 4, power: 2, toughness: 5, subtypes: ['Leviathan'], keyword: 'reach' },
    { mana: 5, power: 4, toughness: 5, subtypes: ['Sphinx'], keyword: 'flying', trigger: 'entersScry' },
    { mana: 5, power: 3, toughness: 5, subtypes: ['Merfolk', 'Wizard'], trigger: 'attacksTap' },
    { mana: 6, power: 5, toughness: 6, subtypes: ['Leviathan'], keyword: 'flying' },
  ],
  B: [
    { mana: 1, power: 2, toughness: 1, subtypes: ['Zombie'], keyword: 'menace' },
    { mana: 2, power: 2, toughness: 2, subtypes: ['Vampire', 'Cleric'], keyword: 'deathtouch' },
    { mana: 2, power: 3, toughness: 1, subtypes: ['Zombie'], keyword: 'deathtouch' },
    { mana: 3, power: 3, toughness: 2, subtypes: ['Vampire'], keyword: 'lifelink' },
    { mana: 3, power: 2, toughness: 4, subtypes: ['Zombie', 'Giant'], keyword: 'menace' },
    { mana: 4, power: 4, toughness: 3, subtypes: ['Demon'], keyword: 'flying' },
    { mana: 4, power: 3, toughness: 4, subtypes: ['Vampire'], trigger: 'entersDrain' },
    { mana: 5, power: 5, toughness: 4, subtypes: ['Demon'], keyword: 'deathtouch' },
    { mana: 5, power: 4, toughness: 5, subtypes: ['Zombie'], trigger: 'diesDrain' },
    { mana: 6, power: 6, toughness: 5, subtypes: ['Demon'], keyword: 'flying' },
  ],
  R: [
    { mana: 1, power: 2, toughness: 1, subtypes: ['Goblin'], keyword: 'haste' },
    { mana: 2, power: 3, toughness: 1, subtypes: ['Goblin', 'Warrior'], keyword: 'menace' },
    { mana: 2, power: 2, toughness: 2, subtypes: ['Human', 'Warrior'], keyword: 'firstStrike' },
    { mana: 3, power: 3, toughness: 2, subtypes: ['Dragon'], keyword: 'flying' },
    { mana: 3, power: 4, toughness: 2, subtypes: ['Giant'], keyword: 'trample' },
    { mana: 4, power: 4, toughness: 3, subtypes: ['Dragon'], keyword: 'flying' },
    { mana: 4, power: 3, toughness: 4, subtypes: ['Goblin', 'Warrior'], trigger: 'attacksDamage' },
    { mana: 5, power: 5, toughness: 4, subtypes: ['Dragon'], keyword: 'trample' },
    { mana: 5, power: 4, toughness: 5, subtypes: ['Dragon'], keyword: 'flying', trigger: 'attacksDamage' },
    { mana: 6, power: 6, toughness: 5, subtypes: ['Dragon'], keyword: 'flying' },
  ],
  G: [
    { mana: 1, power: 1, toughness: 2, subtypes: ['Elf', 'Scout'], keyword: 'reach' },
    { mana: 2, power: 2, toughness: 2, subtypes: ['Elf', 'Druid'], keyword: 'vigilance' },
    { mana: 2, power: 3, toughness: 2, subtypes: ['Beast'], keyword: 'trample' },
    { mana: 3, power: 3, toughness: 3, subtypes: ['Elf', 'Warrior'], keyword: 'reach' },
    { mana: 3, power: 4, toughness: 4, subtypes: ['Beast'], keyword: 'trample' },
    { mana: 4, power: 4, toughness: 5, subtypes: ['Giant'], keyword: 'reach' },
    { mana: 4, power: 5, toughness: 4, subtypes: ['Wurm'], keyword: 'trample' },
    { mana: 5, power: 5, toughness: 5, subtypes: ['Wurm'], keyword: 'trample', trigger: 'entersToken' },
    { mana: 5, power: 6, toughness: 5, subtypes: ['Giant'], trigger: 'diesToken' },
    { mana: 6, power: 6, toughness: 6, subtypes: ['Wurm'], keyword: 'trample' },
  ],
}

const EXTRA_KEYWORDS: Record<Color, KnownKeyword[]> = {
  W: ['flying', 'lifelink', 'firstStrike', 'vigilance', 'doubleStrike', 'ward', 'indestructible'],
  U: ['flying', 'reach', 'flash', 'vigilance', 'hexproof', 'ward'],
  B: ['deathtouch', 'menace', 'lifelink', 'flying', 'ward', 'hexproof'],
  R: ['haste', 'trample', 'firstStrike', 'menace', 'doubleStrike'],
  G: ['trample', 'reach', 'vigilance', 'firstStrike', 'hexproof', 'indestructible'],
}

function triggerFor(key: TriggerKey, color: Color): TriggeredAbility {
  switch (key) {
    case 'entersLife':
      return trigger({ event: 'enters', subject: 'self' }, [gainEffect(2)])
    case 'entersToken':
      return trigger({ event: 'enters', subject: 'self' }, [{ kind: 'createToken', token: tokenForColor(color) }])
    case 'entersScry':
      return trigger({ event: 'enters', subject: 'self' }, [{ kind: 'scry', amount: 2 }])
    case 'entersTap':
      return trigger({ event: 'enters', subject: 'self' }, [tapOpponent()])
    case 'entersDrain':
      return trigger({ event: 'enters', subject: 'self' }, [{ kind: 'loseLife', amount: 1, player: 'opponent' }, gainEffect(1)])
    case 'attacksDamage':
      return trigger({ event: 'attacks', subject: 'self' }, [damageOpponent(1)])
    case 'attacksPump':
      return trigger({ event: 'attacks', subject: 'self' }, [pumpSelf(1, 1)])
    case 'attacksTap':
      return trigger({ event: 'attacks', subject: 'self' }, [tapOpponent()])
    case 'diesDraw':
      return trigger({ event: 'dies', subject: 'self' }, [drawEffect(1)])
    case 'diesDrain':
      return trigger({ event: 'dies', subject: 'self' }, [{ kind: 'loseLife', amount: 1, player: 'opponent' }])
    case 'diesToken':
      return trigger({ event: 'dies', subject: 'self' }, [{ kind: 'createToken', token: tokenForColor(color) }])
    case 'diesDamage':
      return trigger({ event: 'dies', subject: 'self' }, [damageAny(1)])
    case 'prowess':
      return trigger(
        { event: 'casts', subject: 'you', filter: { noncreature: true } },
        [pumpSelf(1, 1)],
        { keyword: 'Prowess' },
      )
    case 'blocksPump':
      return trigger({ event: 'blocks', subject: 'self' }, [pumpSelf(1, 1)])
    case 'landfallLife':
      return trigger(
        { event: 'enters', subject: 'land', filter: { types: ['land'], controller: 'you' } },
        [gainEffect(1)],
      )
    case 'dealsDamageLife':
      return trigger({ event: 'dealsDamage', subject: 'self', to: 'player' }, [gainEffect(2)], { oncePerTurn: true })
  }
}

function monoCost(mana: number, color: Color, double = false): ManaCost {
  return double ? cost(Math.max(0, mana - 2), color, color) : cost(Math.max(0, mana - 1), color)
}

const CREATURE_TYPES: Record<Color, string[]> = {
  W: ['Human', 'Soldier', 'Cleric', 'Knight', 'Griffin', 'Angel', 'Giant'],
  U: ['Merfolk', 'Wizard', 'Scout', 'Drake', 'Sphinx', 'Leviathan', 'Illusion'],
  B: ['Zombie', 'Vampire', 'Cleric', 'Demon', 'Giant', 'Spirit', 'Horror'],
  R: ['Goblin', 'Warrior', 'Dragon', 'Giant', 'Imp', 'Elemental', 'Phoenix'],
  G: ['Elf', 'Druid', 'Beast', 'Giant', 'Wurm', 'Elemental', 'Treefolk'],
}

const SPELL_NOUNS = [
  'Bolt',
  'Ward',
  'Oath',
  'Song',
  'Rite',
  'Mark',
  'Veil',
  'Tide',
  'Flame',
  'Bloom',
  'Cry',
  'Call',
  'Gift',
  'Price',
  'Lesson',
  'Secret',
  'Gate',
  'Crown',
  'Blade',
  'Shield',
  'Chorus',
  'Pilgrim',
  'Harvest',
  'Lantern',
  'Compass',
  'Map',
  'Key',
  'Bell',
  'Mask',
  'Mirror',
  'Spark',
  'Storm',
  'Dawn',
  'Dusk',
]
const ARTIFACT_NOUNS = [
  'Signet',
  'Blade',
  'Shield',
  'Lantern',
  'Compass',
  'Chalice',
  'Crown',
  'Codex',
  'Lens',
  'Idol',
  'Reliquary',
  'Talisman',
  'Orb',
  'Anvil',
  'Harp',
  'Wheel',
]
const LAND_NOUNS = [
  'Vale',
  'Reach',
  'Hollow',
  'Crossing',
  'Glade',
  'Marsh',
  'Summit',
  'Shore',
  'Gate',
  'Falls',
  'Grove',
  'Waste',
  'Cairn',
  'Span',
  'Isle',
  'Expanse',
]
const ENCHANTMENT_NOUNS = [
  'Oath',
  'Ward',
  'Veil',
  'Bond',
  'Chorus',
  'Vigil',
  'Feast',
  'Wake',
  'Bloom',
  'Curse',
  'Promise',
  'Ledger',
  'Hymn',
  'Law',
]

function creatureNameCandidates(color: Color, subtypes: string[], motifs: string[], rng: Rng): string[] {
  const adj = pick(rng, COLOR_ADJECTIVES[color])
  const motif = pick(rng, motifs)
  const subtype = subtypes[subtypes.length - 1] ?? subtypes[0]
  const out = [
    adj + ' ' + subtype,
    subtype + ' of ' + motif,
    motif + ' ' + subtype,
    adj + ' ' + motif + ' ' + subtype,
    title(modifier(motif)) + ' ' + subtype,
    subtype + ' of the ' + adj + ' ' + motif,
  ]
  return out
}

function spellNameCandidates(color: Color, motifs: string[], rng: Rng): string[] {
  const adj = pick(rng, COLOR_ADJECTIVES[color])
  const motif = pick(rng, motifs)
  const noun = pick(rng, SPELL_NOUNS)
  return [
    motif + ' ' + noun,
    adj + ' ' + noun,
    noun + ' of ' + motif,
    adj + ' ' + motif + ' ' + noun,
    title(modifier(motif)) + ' ' + noun,
  ]
}


const LEGEND_TITLES = [
  'the Unbroken',
  'the Last Light',
  'the Verdant Crown',
  'the Storm’s Heir',
  'the Hollow King',
  'the Dawnbringer',
  'the Ashen Voice',
  'the Rootbound',
  'the Gilded Eye',
  'the Moon’s Hand',
]

const LAND_TYPE: Record<Color, string> = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
}

function makeCreature(
  color: Color,
  rarity: CardDef['rarity'],
  index: number,
  identity: ReturnType<typeof forgeIdentity>,
  rng: Rng,
  usedNames: Set<string>,
  set: string,
): CardDef {
  const templates = CREATURE_TEMPLATES[color]
  const bounds =
    rarity === 'common' ? [0, 5] : rarity === 'uncommon' ? [2, 7] : rarity === 'rare' ? [4, 9] : [6, 9]
  const template = templates[bounds[0] + (index % (bounds[1] - bounds[0] + 1))]
  const legendary = rarity === 'mythic'
  const baseName = uniqueName(usedNames, creatureNameCandidates(color, template.subtypes, identity.motifs, rng), rng)
  const name = legendary ? baseName + ', ' + pick(rng, LEGEND_TITLES) : baseName
  const abilities: Ability[] = []
  if (template.keyword) abilities.push(kw(template.keyword))
  if (template.trigger) abilities.push(triggerFor(template.trigger, color))
  if (rarity === 'rare' || rarity === 'mythic') {
    const extra = pick(rng, EXTRA_KEYWORDS[color])
    if (!abilities.some((a) => a.kind === 'keyword' && a.keyword === extra)) {
      abilities.push(extra === 'ward' ? kw('ward', 2) : kw(extra))
    }
  }
  return creature({
    id: set + '-' + color.toLowerCase() + '-' + rarity + '-' + index,
    name,
    set,
    rarity,
    colors: [color],
    identity: [color],
    cost: monoCost(template.mana, color, legendary && template.mana >= 5),
    subtypes: template.subtypes,
    supertypes: legendary ? ['legendary'] : [],
    power: template.power + (rarity === 'mythic' ? 1 : 0),
    toughness: template.toughness + (rarity === 'rare' ? 1 : rarity === 'mythic' ? 1 : 0),
    abilities,
    flavor: legendary ? 'The ' + pick(rng, identity.motifs).toLowerCase() + ' remembers every name it has worn.' : undefined,
  })
}

interface SpellRecipe {
  type: 'instant' | 'sorcery'
  mana: number
  targets: TargetSpec[]
  effects: Effect[]
}

function spellRecipe(color: Color, rarity: CardDef['rarity'], index: number): SpellRecipe {
  const n = rarity === 'common' ? 0 : rarity === 'uncommon' ? 1 : 2
  switch (color) {
    case 'W':
      switch (index % 6) {
        case 0:
          return { type: 'instant', mana: 1, targets: [], effects: [gainEffect(3 + n)] }
        case 1:
          return { type: 'sorcery', mana: 2, targets: [], effects: [{ kind: 'createToken', token: tokenForColor('W'), count: 2 }] }
        case 2:
          return { type: 'instant', mana: 2, targets: [{ kind: 'creature', filter: { tapped: true } }], effects: [{ kind: 'destroy', target: { kind: 'creature', filter: { tapped: true } } }] }
        case 3:
          return { type: 'instant', mana: 1, targets: [{ kind: 'creature', filter: { controller: 'you' } }], effects: [{ kind: 'pump', target: { kind: 'creature', filter: { controller: 'you' } }, power: 1, toughness: 3, duration: 'endOfTurn' }] }
        case 4:
          return { type: 'instant', mana: 1, targets: [{ kind: 'creature', filter: { controller: 'you' } }], effects: [{ kind: 'preventDamage', amount: 3 + n, target: { kind: 'creature', filter: { controller: 'you' } } }] }
        default:
          return { type: 'instant', mana: 2, targets: [{ kind: 'creature', filter: { attacking: true } }], effects: [{ kind: 'destroy', target: { kind: 'creature', filter: { attacking: true } } }] }
      }
    case 'U':
      switch (index % 6) {
        case 0:
          return { type: 'sorcery', mana: 2, targets: [], effects: [drawEffect(2)] }
        case 1:
          return { type: 'instant', mana: 2, targets: [{ kind: 'spell' }], effects: [{ kind: 'counterSpell', target: { kind: 'spell' } }] }
        case 2:
          return { type: 'instant', mana: 1, targets: [{ kind: 'creature' }], effects: [{ kind: 'returnToHand', target: { kind: 'creature' } }] }
        case 3:
          return { type: 'instant', mana: 1, targets: [], effects: [{ kind: 'scry', amount: 2 }, drawEffect(1)] }
        case 4:
          return { type: 'instant', mana: 2, targets: [{ kind: 'creature', filter: { controller: 'opponent' } }], effects: [{ kind: 'tap', target: { kind: 'creature', filter: { controller: 'opponent' } } }, drawEffect(1)] }
        default:
          return { type: 'sorcery', mana: 3, targets: [], effects: [drawEffect(3)] }
      }
    case 'B':
      switch (index % 6) {
        case 0:
          return { type: 'instant', mana: 2, targets: [{ kind: 'creature' }], effects: [{ kind: 'destroy', target: { kind: 'creature' } }] }
        case 1:
          return { type: 'sorcery', mana: 2, targets: [], effects: [drawEffect(2), loseEffect(2)] }
        case 2:
          return { type: 'sorcery', mana: 1, targets: [], effects: [{ kind: 'discard', amount: 2, player: 'opponent' }] }
        case 3:
          return { type: 'sorcery', mana: 2, targets: [], effects: [{ kind: 'loseLife', amount: 3, player: 'opponent' }, gainEffect(3)] }
        case 4:
          return { type: 'sorcery', mana: 3, targets: [{ kind: 'creature' }], effects: [{ kind: 'destroy', target: { kind: 'creature' } }, loseEffect(1)] }
        default:
          return { type: 'instant', mana: 1, targets: [], effects: [{ kind: 'surveil', amount: 2 }, drawEffect(1)] }
      }
    case 'R':
      switch (index % 6) {
        case 0:
          return { type: 'instant', mana: 1, targets: [{ kind: 'any' }], effects: [damageAny(2)] }
        case 1:
          return { type: 'sorcery', mana: 2, targets: [{ kind: 'creature' }], effects: [{ kind: 'damage', amount: 4, target: { kind: 'creature' } }] }
        case 2:
          return { type: 'instant', mana: 1, targets: [{ kind: 'creature' }], effects: [{ kind: 'pump', target: { kind: 'creature' }, power: 2, toughness: 1, duration: 'endOfTurn' }] }
        case 3:
          return { type: 'sorcery', mana: 2, targets: [{ kind: 'any' }], effects: [damageAny(2), damageOpponent(1)] }
        case 4:
          return { type: 'sorcery', mana: 3, targets: [{ kind: 'creature' }], effects: [{ kind: 'damage', amount: 5, target: { kind: 'creature' } }] }
        default:
          return { type: 'instant', mana: 1, targets: [{ kind: 'any' }], effects: [damageAny(1), drawEffect(1)] }
      }
    case 'G':
      switch (index % 6) {
        case 0:
          return { type: 'instant', mana: 1, targets: [{ kind: 'creature', filter: { controller: 'you' } }], effects: [{ kind: 'pump', target: { kind: 'creature', filter: { controller: 'you' } }, power: 3, toughness: 3, duration: 'endOfTurn' }] }
        case 1:
          return { type: 'sorcery', mana: 1, targets: [{ kind: 'creature', filter: { controller: 'you' } }, { kind: 'creature', filter: { controller: 'opponent' } }], effects: [{ kind: 'fight', target: { kind: 'creature', filter: { controller: 'you' } }, target2: { kind: 'creature', filter: { controller: 'opponent' } } }] }
        case 2:
          return { type: 'sorcery', mana: 2, targets: [], effects: [{ kind: 'createToken', token: tokenForColor('G'), count: 2 }] }
        case 3:
          return { type: 'instant', mana: 2, targets: [{ kind: 'creature', filter: { controller: 'you' } }], effects: [{ kind: 'pump', target: { kind: 'creature', filter: { controller: 'you' } }, power: 2, toughness: 2, duration: 'endOfTurn' }, { kind: 'grantKeyword', target: { kind: 'creature', filter: { controller: 'you' } }, keyword: 'trample', duration: 'endOfTurn' }] }
        case 4:
          return { type: 'sorcery', mana: 3, targets: [], effects: [{ kind: 'createToken', token: tokenForColor('G'), count: 3 }] }
        default:
          return { type: 'sorcery', mana: 1, targets: [], effects: [{ kind: 'addMana', amount: 2, color: 'G' }] }
      }
  }
}

function makeSpell(
  color: Color,
  rarity: CardDef['rarity'],
  index: number,
  identity: ReturnType<typeof forgeIdentity>,
  rng: Rng,
  usedNames: Set<string>,
  set: string,
): CardDef {
  const recipe = spellRecipe(color, rarity, index)
  const name = uniqueName(usedNames, spellNameCandidates(color, identity.motifs, rng), rng)
  const effects = [...recipe.effects]
  const targets = [...recipe.targets]
  const abilities: Ability[] = [spell(targets, effects)]
  if (rarity !== 'common' && index % 4 === 0) {
    abilities.push(kicker(cost(1, color)))
    effects.push({ kind: 'conditional', condition: { kind: 'kicked' }, then: [drawEffect(1)] })
  }
  if (recipe.type === 'instant' && rarity === 'rare' && index % 3 === 0) abilities.push(flashback(cost(2, color)))
  if (rarity === 'common' && index % 5 === 0) abilities.push(cycling(cost(1, color)))
  return defineCard({
    id: set + '-' + color.toLowerCase() + '-' + rarity + '-spell-' + index,
    name,
    set,
    rarity,
    colors: [color],
    identity: [color],
    cost: monoCost(recipe.mana, color, recipe.type === 'instant' && rarity !== 'common' && index % 3 === 0),
    types: [recipe.type],
    subtypes: [],
    abilities,
  })
}

function makeEnchantment(
  color: Color,
  rarity: CardDef['rarity'],
  index: number,
  identity: ReturnType<typeof forgeIdentity>,
  rng: Rng,
  usedNames: Set<string>,
  set: string,
): CardDef {
  const noun = pick(rng, ENCHANTMENT_NOUNS)
  const name = uniqueName(usedNames, [pick(rng, identity.motifs) + ' ' + noun, pick(rng, COLOR_ADJECTIVES[color]) + ' ' + noun, noun + ' of ' + pick(rng, identity.motifs)], rng)
  let abilities: Ability[] = []
  let mana = 2
  switch (color) {
    case 'W':
      if (index % 2 === 0) abilities = [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 0, toughness: 1 })]
      else abilities = [trigger({ event: 'enters', subject: 'creature', filter: { types: ['creature'], controller: 'you' } }, [gainEffect(1)])]
      break
    case 'U':
      if (index % 2 === 0) abilities = [trigger({ event: 'draws', subject: 'you' }, [{ kind: 'scry', amount: 1 }], { oncePerTurn: true })]
      else abilities = [trigger({ event: 'casts', subject: 'you', filter: { noncreature: true } }, [drawEffect(1)], { oncePerTurn: true })]
      break
    case 'B':
      if (index % 2 === 0) abilities = [trigger({ event: 'dies', subject: 'creature', filter: { types: ['creature'], controller: 'you' } }, [gainEffect(1)])]
      else abilities = [trigger({ event: 'dies', subject: 'creature', filter: { types: ['creature'], controller: 'opponent' } }, [{ kind: 'loseLife', amount: 1, player: 'opponent' }])]
      break
    case 'R':
      if (index % 2 === 0) abilities = [trigger({ event: 'attacks', subject: 'creature', filter: { types: ['creature'], controller: 'you' } }, [damageOpponent(1)], { oncePerTurn: true })]
      else abilities = [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 1, toughness: 0 })]
      break
    case 'G':
      if (index % 2 === 0) abilities = [trigger({ event: 'enters', subject: 'land', filter: { types: ['land'], controller: 'you' } }, [gainEffect(1)], { oncePerTurn: true })]
      else abilities = [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 0, toughness: 1 })]
      break
  }
  return enchantment({
    id: set + '-' + color.toLowerCase() + '-' + rarity + '-enchantment-' + index,
    name,
    set,
    rarity,
    colors: [color],
    identity: [color],
    cost: cost(mana, color),
    subtypes: [],
    abilities,
  })
}

function makeArtifact(index: number, identity: ReturnType<typeof forgeIdentity>, rng: Rng, usedNames: Set<string>, set: string): CardDef {
  const noun = pick(rng, ARTIFACT_NOUNS)
  const name = uniqueName(usedNames, [pick(rng, identity.motifs) + ' ' + noun, pick(rng, ADJECTIVES) + ' ' + noun, noun + ' of ' + pick(rng, identity.motifs)], rng)
  switch (index % 8) {
    case 0:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'common', cost: cost(2), abilities: [mana({ any: true })] })
    case 1:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'common', cost: cost(2), abilities: [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 0, toughness: 1 })] })
    case 2:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'uncommon', cost: cost(3), abilities: [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 1, toughness: 0 })] })
    case 3:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'uncommon', cost: cost(3), abilities: [trigger({ event: 'enters', subject: 'self' }, [drawEffect(1)])] })
    case 4:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'common', cost: cost(3), abilities: [activated({ tap: true }, [{ kind: 'createToken', token: tokenForColor('R') }])] })
    case 5:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'common', cost: cost(2), abilities: [activated({ tap: true }, [{ kind: 'scry', amount: 2 }])] })
    case 6:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'uncommon', cost: cost(3), abilities: [mana({ any: true })] })
    case 7:
      return artifact({ id: set + '-artifact-' + index, name, set, rarity: 'rare', cost: cost(4), abilities: [staticAbility({ kind: 'pump', filter: { types: ['creature'], controller: 'you' }, power: 1, toughness: 1 })] })
    case 8:
      return artifact({
        id: set + '-artifact-' + index,
        name,
        set,
        rarity: 'common',
        cost: cost(2),
        abilities: [activated({ tap: true, sacrifice: 'self' }, [{ kind: 'addMana', amount: 1, color: 'any' }])],
      })
    default:
      return artifact({
        id: set + '-artifact-' + index,
        name,
        set,
        rarity: 'uncommon',
        cost: cost(3),
        abilities: [trigger({ event: 'enters', subject: 'self' }, [{ kind: 'createToken', token: { name: 'Treasure', types: ['artifact'], subtypes: ['Treasure'], colors: [], power: 0, toughness: 0, abilities: [mana({ any: true })] } }])],
      })
  }
}


const PAIRS: [Color, Color][] = [
  ['W', 'U'],
  ['U', 'B'],
  ['B', 'R'],
  ['R', 'G'],
  ['G', 'W'],
  ['W', 'B'],
  ['U', 'R'],
  ['B', 'G'],
  ['R', 'W'],
  ['G', 'U'],
]

const PAIR_NAMES: Record<string, string[]> = {
  WU: ['Gilded Current', 'Tide of Order', 'Lantern Concord'],
  UB: ['Drowned Secrets', 'Veiled Depths', 'Grave Current'],
  BR: ['Cinder Raid', 'Ashen Vanguard', 'Ember Coven'],
  RG: ['Wildfire', 'Root and Flame', 'Stormroot'],
  GW: ['Verdant Concord', 'Bloom and Blade', 'Thornward'],
  WB: ['Silver Covenant', 'Dusk Wardens', 'Grave Lanterns'],
  UR: ['Storm Lens', 'Cinder Current', 'Frost Spark'],
  BG: ['Rotwood', 'Grave Bloom', 'Hollow Root'],
  RW: ['Sunforged', 'Ember Order', 'Cinder Crown'],
  GU: ['Tidewood', 'Wild Current', 'Glass Root'],
}

const PAIR_THEMES: Record<string, string> = {
  WU: 'control and card draw',
  UB: 'attrition and card draw',
  BR: 'aggressive sacrifice',
  RG: 'big trampling creatures',
  GW: 'tokens and anthems',
  WB: 'lifelink and attrition',
  UR: 'prowess and burn',
  BG: 'graveyard value',
  RW: 'fast aggressive creatures',
  GU: 'tempo and card draw',
}

function pairKey(a: Color, b: Color): string {
  return a + b
}

function buildArchetypes(identity: ReturnType<typeof forgeIdentity>, mechanics: MechanicDef[], rng: Rng): Archetype[] {
  const used = new Set<string>()
  return PAIRS.map(([a, b]) => {
    const key = pairKey(a, b)
    const fit = mechanics.find((m) => m.colors.every((c) => c === a || c === b))
    const name = uniqueName(used, PAIR_NAMES[key], rng)
    return {
      colors: [a, b],
      name,
      theme: fit ? fit.name + ' · ' + PAIR_THEMES[key] : PAIR_THEMES[key],
    }
  })
}

function makeDualLand(
  pair: [Color, Color],
  archetype: Archetype,
  rng: Rng,
  usedNames: Set<string>,
  set: string,
): CardDef {
  const [a, b] = pair
  const noun = pick(rng, LAND_NOUNS)
  const name = uniqueName(usedNames, [
    archetype.name + ' ' + noun,
    title(modifier(pick(rng, [archetype.name.split(' ')[0], noun]))) + ' ' + noun,
    pick(rng, ADJECTIVES) + ' ' + noun,
  ], rng)
  return land(name, [LAND_TYPE[a], LAND_TYPE[b]], { anyOf: [a, b] }, {
    set,
    identity: [a, b],
    rarity: 'common',
    entersTapped: true,
  })
}

function makeSignpost(
  archetype: Archetype,
  identity: ReturnType<typeof forgeIdentity>,
  rng: Rng,
  usedNames: Set<string>,
  set: string,
): CardDef {
  const [a, b] = archetype.colors
  const name = uniqueName(usedNames, [archetype.name, archetype.name + ' Adept', archetype.name + ' Herald'], rng)
  const keyword = pick(rng, EXTRA_KEYWORDS[a])
  const keywordAbility = keyword === 'ward' ? kw('ward', 2) : kw(keyword)
  const triggerKey = pick(rng, [
    'entersLife',
    'attacksDamage',
    'entersScry',
    'entersToken',
    'entersDrain',
    'attacksPump',
  ] as TriggerKey[])
  const triggerAbility = triggerFor(triggerKey, b)
  const strong = rng() < 0.5
  return creature({
    id: set + '-signpost-' + a.toLowerCase() + b.toLowerCase(),
    name,
    set,
    rarity: 'uncommon',
    colors: [a, b],
    identity: [a, b],
    cost: cost(2, a, b),
    subtypes: [pick(rng, CREATURE_TYPES[a]), pick(rng, CREATURE_TYPES[b])],
    power: strong ? 3 : 2,
    toughness: strong ? 2 : 3,
    abilities: [keywordAbility, triggerAbility],
    flavor: archetype.theme,
  })
}

function applyMechanics(
  cards: CardDef[],
  mechanics: MechanicDef[],
  rng: Rng,
) {
  for (const mechanic of mechanics) {
    const available = cards.filter(
      (card) =>
        card.colors.some((color) => mechanic.colors.includes(color)) &&
        !(card.mechanics ?? []).includes(mechanic.id) &&
        !(card.mechanics?.length),
    )
    const preferred =
      mechanic.kind === 'triggered'
        ? available.filter((card) => card.types.includes('creature'))
        : available.filter((card) => card.types.includes('creature') || card.types.includes('artifact'))
    const pool = preferred.length >= 3 ? preferred : available
    const count = mechanic.kind === 'triggered' ? Math.min(6, Math.max(3, Math.round(pool.length / 3))) : Math.min(4, Math.max(2, Math.round(pool.length / 4)))
    const chosen: CardDef[] = []
    const perColor = Math.max(1, Math.floor(count / mechanic.colors.length))
    for (const color of mechanic.colors) {
      const group = shuffle(rng, pool.filter((card) => card.colors.includes(color) && !chosen.includes(card)))
      chosen.push(...group.slice(0, perColor))
    }
    for (const card of shuffle(rng, pool)) {
      if (chosen.length >= count) break
      if (!chosen.includes(card)) chosen.push(card)
    }
    for (const card of chosen) {
      card.abilities.push(mechanic.ability)
      card.mechanics = [...(card.mechanics ?? []), mechanic.id]
      card.text = cardText(card)
      mechanic.cards.push(card.id)
    }
  }
}

// ---------- art ----------

interface Painting {
  id: string
  tags: string
  school: string
  kind: string
  subject: string
}

const SCHOOL_FOR_COLOR: Record<Color, string> = {
  W: 'Dawn',
  U: 'Tide',
  B: 'Dusk',
  R: 'Ember',
  G: 'Bloom',
}
const BASIC_ART: Record<Color, string> = {
  W: 'dawn0-23',
  U: 'tide0-23',
  B: 'dusk0-23',
  R: 'ember0-23',
  G: 'bloom0-23',
}
const LAND_WORDS = new Set(
  'land landscape forest mountain island swamp plains city valley river sea sky temple ruin stone grass tree water coast road path gate tower castle garden desert snow ice cave cliff shore'.split(' '),
)

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]{3,}/g) ?? []).map((w) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'))
}

function assignArt(
  cards: CardDef[],
  identity: ReturnType<typeof forgeIdentity>,
  rng: Rng,
) {
  const paintings = catalog as Painting[]
  const used = new Set<string>()
  const focus = new Set(identity.motifs.flatMap(words))
  const score = (painting: Painting) => {
    let value = 0
    for (const word of new Set(words(painting.tags))) {
      if (focus.has(word)) value += 8
      if (LAND_WORDS.has(word)) value += 1
    }
    return value
  }
  for (const card of cards) {
    if (card.art) {
      used.add(card.art)
      continue
    }
    if (card.supertypes.includes('basic') && card.types.includes('land')) {
      card.art = BASIC_ART[card.identity[0] ?? 'W']
      card.subject = card.name
      card.artist = 'Wild Magic Studio'
      continue
    }
    const kinds = card.types.includes('creature')
      ? card.supertypes.includes('legendary')
        ? ['legend', 'creature']
        : ['creature']
      : card.types.includes('artifact')
        ? ['artifact', 'legend']
        : card.types.includes('land')
          ? ['creature', 'spell']
          : ['spell']
    const color = card.colors[0]
    const school = color ? SCHOOL_FOR_COLOR[color] : undefined
    let candidates = paintings.filter(
      (painting) =>
        kinds.includes(painting.kind) &&
        (!school || painting.school === school) &&
        !used.has(painting.id),
    )
    if (!candidates.length) candidates = paintings.filter((painting) => !used.has(painting.id))
    if (!candidates.length) candidates = paintings
    const best = candidates
      .map((painting) => ({ painting, fit: score(painting) + (painting.school === school ? 10 : 0) + rng() * 3 }))
      .sort((a, b) => b.fit - a.fit)[0].painting
    used.add(best.id)
    card.art = best.id
    card.subject = best.subject
    card.artist = 'Wild Magic Studio'
  }
}

// ---------- forge ----------

export function forgeSet(options: ForgeOptions = {}): SetDef {
  const seed = options.seed ?? 0x5eed1a9
  const rng = makeRng(seed)
  const identity = forgeIdentity(options, rng)
  const mechanics = forgeMechanics(identity, rng)
  const archetypes = buildArchetypes(identity, mechanics, rng)
  const setId = options.id ?? 'world-' + seed.toString(36)
  const usedNames = new Set<string>()
  const cards: CardDef[] = []

  for (const color of COLORS) {
    for (let i = 0; i < 10; i++) cards.push(makeCreature(color, 'common', i, identity, rng, usedNames, setId))
    for (let i = 0; i < 9; i++) cards.push(makeSpell(color, 'common', i, identity, rng, usedNames, setId))
    for (let i = 0; i < 3; i++) cards.push(makeCreature(color, 'uncommon', i + 6, identity, rng, usedNames, setId))
    for (let i = 0; i < 2; i++) cards.push(makeSpell(color, 'uncommon', i + 5, identity, rng, usedNames, setId))
    cards.push(makeEnchantment(color, 'uncommon', 0, identity, rng, usedNames, setId))
    for (let i = 0; i < 2; i++) cards.push(makeCreature(color, 'rare', i + 8, identity, rng, usedNames, setId))
    cards.push(makeSpell(color, 'rare', 7, identity, rng, usedNames, setId))
    cards.push(makeEnchantment(color, 'rare', 1, identity, rng, usedNames, setId))
    cards.push(makeCreature(color, 'mythic', 9, identity, rng, usedNames, setId))
  }

  for (const archetype of archetypes) {
    const signpost = makeSignpost(archetype, identity, rng, usedNames, setId)
    archetype.signpost = signpost.id
    cards.push(signpost)
  }
  for (let i = 0; i < 10; i++) cards.push(makeArtifact(i, identity, rng, usedNames, setId))
  for (const archetype of archetypes) cards.push(makeDualLand(archetype.colors, archetype, rng, usedNames, setId))

  applyMechanics(cards, mechanics, rng)
  assignArt(cards, identity, rng)

  cards.forEach((card, index) => {
    card.collectorNumber = index + 1
    const issues = validateCard(card)
    if (issues.length) throw Error(issues.join(' '))
  })
  if (cards.length < 100) throw Error('The forge produced too few cards: ' + cards.length)
  for (const mechanic of mechanics)
    if (!mechanic.cards.length) throw Error('A set mechanic has no cards: ' + mechanic.name)

  return {
    id: setId,
    name: identity.name,
    lore: identity.lore,
    seed,
    colors: [...COLORS],
    factions: identity.factions,
    archetypes,
    mechanics,
    cards,
    basicLands: BASIC_LANDS,
    design: { source: 'local', motifs: identity.motifs },
  }
}
