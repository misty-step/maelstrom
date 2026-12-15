// The card and game vocabulary. This is the single source of truth for what a
// Wild Magic card can be and what the engine can execute. Cards are data; the
// engine never evaluates printed prose.

export type Color = 'W' | 'U' | 'B' | 'R' | 'G'
export const COLORS: readonly Color[] = ['W', 'U', 'B', 'R', 'G']
export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic'
export type CardType =
  | 'creature'
  | 'instant'
  | 'sorcery'
  | 'enchantment'
  | 'artifact'
  | 'land'
  | 'planeswalker'
export type SuperType = 'basic' | 'legendary'
export type Zone = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack'
export type PlayerId = string

/** A cost such as {2}{G}{G}, {1}{W}{U}, {C}{C}, or {X}{R}. */
export interface ManaCost {
  generic: number
  pips: Color[]
  colorless?: number
  x?: number
}

export type ManaPool = Record<Color | 'C', number>

/** A basic land's mana ability or a more flexible permanent's ability. */
export interface ManaProduction {
  /** One point of each listed color, e.g. { G: 1 }. */
  colors?: Partial<Record<Color, number>>
  /** One point of colorless mana. */
  colorless?: number
  /** One mana of any of these colors, chosen when the ability resolves. */
  anyOf?: Color[]
  /** Any color at all, chosen when the ability resolves. */
  any?: boolean
}

export interface CardDef {
  id: string
  name: string
  set: string
  rarity: Rarity
  /** The card's colors. Gold cards have two or more. Lands and artifacts are usually colorless. */
  colors: Color[]
  /** Color identity for deck building, art, and color-pie checks. */
  identity: Color[]
  cost: ManaCost
  types: CardType[]
  supertypes: SuperType[]
  subtypes: string[]
  power?: number
  toughness?: number
  loyalty?: number
  abilities: Ability[]
  /** Rendered at creation and checked against the abilities. */
  text: string
  flavor?: string
  art?: string
  subject?: string
  artist?: string
  collectorNumber?: number
  /** Set mechanic ids this card participates in. */
  mechanics?: string[]
  /** A land that enters the battlefield tapped. */
  entersTapped?: boolean
}

export type KnownKeyword =
  | 'flying'
  | 'reach'
  | 'trample'
  | 'firstStrike'
  | 'doubleStrike'
  | 'deathtouch'
  | 'lifelink'
  | 'vigilance'
  | 'haste'
  | 'menace'
  | 'prowess'
  | 'flash'
  | 'ward'
  | 'hexproof'
  | 'indestructible'
  | 'defender'
  | 'protection'

export interface KeywordAbility {
  kind: 'keyword'
  keyword: KnownKeyword
  /** Ward amount or a similar numeric parameter. */
  value?: number
  /** Protection from a color. */
  color?: Color
  cost?: ManaCost
  text?: string
}

export interface TriggeredAbility {
  kind: 'triggered'
  /** A custom mechanic name or a known keyword such as prowess. */
  keyword?: string
  event: TriggerEvent
  condition?: Condition
  effects: Effect[]
  /** True for "you may" triggers. */
  optional?: boolean
  /** True when the ability can trigger only once each turn. */
  oncePerTurn?: boolean
  text?: string
}

export interface ActivatedAbility {
  kind: 'activated'
  keyword?: string
  cost: Cost
  targets?: TargetSpec[]
  effects: Effect[]
  /** Sorcery-speed abilities can only be activated during a main phase with an empty stack. */
  timing?: 'any' | 'sorcery'
  text?: string
}

export interface StaticAbility {
  kind: 'static'
  keyword?: string
  condition?: Condition
  effect: ContinuousEffect
  text?: string
}

export interface ManaAbility {
  kind: 'mana'
  produces: ManaProduction
  cost?: Cost
  text?: string
}

/** An instant or sorcery's own effect. */
export interface SpellAbility {
  kind: 'spell'
  targets?: TargetSpec[]
  effects: Effect[]
  text?: string
}

export interface KickerAbility {
  kind: 'kicker'
  cost: ManaCost
  text?: string
}

export interface FlashbackAbility {
  kind: 'flashback'
  cost: ManaCost
  text?: string
}

export interface CyclingAbility {
  kind: 'cycling'
  cost: ManaCost
  text?: string
}

/** A cost or restriction that is handled by the casting system itself. */
export type SpecialAbility = KickerAbility | FlashbackAbility | CyclingAbility

export type Ability =
  | KeywordAbility
  | TriggeredAbility
  | ActivatedAbility
  | StaticAbility
  | ManaAbility
  | SpellAbility
  | SpecialAbility

export interface PermanentFilter {
  types?: CardType[]
  subtypes?: string[]
  colors?: Color[]
  controller?: 'you' | 'opponent' | 'any'
  tapped?: boolean
  untapped?: boolean
  attacking?: boolean
  blocking?: boolean
  powerAtLeast?: number
  powerAtMost?: number
  toughnessAtLeast?: number
  toughnessAtMost?: number
  keyword?: string
  another?: boolean
  legendary?: boolean
  nonToken?: boolean
}

export interface SpellFilter {
  types?: CardType[]
  colors?: Color[]
  controller?: 'you' | 'opponent' | 'any'
  manaValueAtMost?: number
  manaValueAtLeast?: number
  noncreature?: boolean
}

export interface TriggerEvent {
  event:
    | 'enters'
    | 'dies'
    | 'leaves'
    | 'attacks'
    | 'blocks'
    | 'becomesBlocked'
    | 'dealsDamage'
    | 'isDealtDamage'
    | 'casts'
    | 'draws'
    | 'discards'
    | 'sacrifices'
    | 'gainsLife'
    | 'losesLife'
    | 'beginStep'
    | 'endStep'
  /** self = the source permanent; you / opponent = the source's controller. */
  subject: 'self' | 'you' | 'opponent' | 'creature' | 'permanent' | 'spell' | 'land'
  filter?: PermanentFilter | SpellFilter
  /** For damage events: what the damage was dealt to. */
  to?: 'player' | 'creature' | 'any'
  /** For step events. */
  step?: Step
  combatOnly?: boolean
}

export type Condition =
  | { kind: 'always' }
  | { kind: 'control'; filter: PermanentFilter; min?: number; max?: number }
  | { kind: 'opponentControls'; filter: PermanentFilter; min?: number; max?: number }
  | { kind: 'life'; player: 'you' | 'opponent'; atLeast?: number; atMost?: number }
  | { kind: 'hand'; player: 'you' | 'opponent'; atLeast?: number; atMost?: number }
  | { kind: 'graveyard'; player: 'you' | 'opponent'; atLeast?: number; atMost?: number }
  | { kind: 'lands'; player: 'you' | 'opponent'; atLeast?: number; atMost?: number }
  | { kind: 'source'; filter?: PermanentFilter; keyword?: string; powerAtLeast?: number; toughnessAtLeast?: number }
  | { kind: 'spell'; filter?: SpellFilter }
  | { kind: 'kicked' }
  | { kind: 'attacking' }
  | { kind: 'blocking' }
  | { kind: 'blocked' }
  | { kind: 'unblocked' }
  | { kind: 'not'; condition: Condition }
  | { kind: 'and'; conditions: Condition[] }
  | { kind: 'or'; conditions: Condition[] }

export type Duration = 'permanent' | 'endOfTurn' | 'endOfCombat'

export interface TargetSpec {
  kind: 'any' | 'creature' | 'permanent' | 'player' | 'opponent' | 'spell' | 'self'
  filter?: PermanentFilter | SpellFilter
  count?: number
  upTo?: boolean
  another?: boolean
}

export interface Cost {
  mana?: ManaCost
  tap?: boolean
  sacrifice?: PermanentFilter | 'self'
  discard?: CardFilter
  payLife?: number
  exileGraveyard?: CardFilter
}

export interface CardFilter {
  types?: CardType[]
  colors?: Color[]
  controller?: 'you' | 'opponent' | 'any'
}

export interface TokenDef {
  name: string
  types: CardType[]
  subtypes: string[]
  colors: Color[]
  power: number
  toughness: number
  keywords?: KnownKeyword[]
  abilities?: Ability[]
}

export type Effect =
  | { kind: 'damage'; amount: number; target?: TargetSpec; source?: 'self' | 'controller' | 'spell' }
  | { kind: 'draw'; amount: number; player?: 'you' | 'opponent' }
  | { kind: 'discard'; amount: number; player?: 'you' | 'opponent'; random?: boolean }
  | { kind: 'mill'; amount: number; player?: 'you' | 'opponent' }
  | { kind: 'gainLife'; amount: number; player?: 'you' | 'opponent' }
  | { kind: 'loseLife'; amount: number; player?: 'you' | 'opponent' }
  | { kind: 'pump'; target: TargetSpec; power: number; toughness: number; duration?: Duration }
  | { kind: 'grantKeyword'; target: TargetSpec; keyword: string; duration?: Duration }
  | { kind: 'createToken'; token: TokenDef; count?: number }
  | { kind: 'putCounter'; target: TargetSpec; counter: string; amount: number }
  | { kind: 'removeCounter'; target: TargetSpec; counter: string; amount: number }
  | { kind: 'destroy'; target: TargetSpec }
  | { kind: 'exile'; target: TargetSpec }
  | { kind: 'sacrifice'; target: TargetSpec }
  | { kind: 'returnToHand'; target: TargetSpec }
  | { kind: 'tap'; target: TargetSpec }
  | { kind: 'untap'; target: TargetSpec }
  | { kind: 'addMana'; amount: number; color?: Color | 'C' | 'any'; player?: 'you' | 'opponent' }
  | { kind: 'scry'; amount: number }
  | { kind: 'surveil'; amount: number }
  | { kind: 'fight'; target: TargetSpec; target2: TargetSpec }
  | { kind: 'counterSpell'; target: TargetSpec; condition?: Condition }
  | { kind: 'preventDamage'; amount: number; target?: TargetSpec; duration?: Duration }
  | { kind: 'sequence'; effects: Effect[] }
  | { kind: 'conditional'; condition: Condition; then: Effect[]; else?: Effect[] }

export type ContinuousEffect =
  | { kind: 'pump'; filter: PermanentFilter; power: number; toughness: number; duration?: Duration }
  | { kind: 'grantKeyword'; filter: PermanentFilter; keyword: string; duration?: Duration }
  | { kind: 'loseKeyword'; filter: PermanentFilter; keyword: string; duration?: Duration }
  | { kind: 'cantBlock'; filter: PermanentFilter; duration?: Duration }
  | { kind: 'cantAttack'; filter: PermanentFilter; duration?: Duration }
  | { kind: 'cantBeBlocked'; filter: PermanentFilter; duration?: Duration }
  | { kind: 'costModifier'; filter: SpellFilter; delta: number; duration?: Duration }

export interface CardInstance {
  iid: string
  def: CardDef
  owner: PlayerId
  controller: PlayerId
  zone: Zone
  tapped: boolean
  damage: number
  counters: Record<string, number>
  attachedTo?: string
  isToken?: boolean
  /** A creature that has not been under its controller's control since its last untap. */
  sick?: boolean
  /** Remaining damage prevention from a shield-like effect. */
  prevent?: number
  /** Set while the card is a spell on the stack. */
  kicked?: boolean
  x?: number
  /** Set for cards cast through flashback. */
  flashback?: boolean
  /** Ability indices already triggered this turn. */
  usedTriggers?: number[]
}

export interface TargetRef {
  kind: 'player' | 'permanent' | 'spell'
  id: string
}

export interface StackObject {
  id: string
  kind: 'spell' | 'ability'
  controller: PlayerId
  card?: CardInstance
  /** The card instance that owns a triggered or activated ability, even after it leaves play. */
  sourceCard?: CardInstance
  source?: string
  ability?: Ability
  targets: TargetRef[]
  modes?: number[]
  x?: number
  kicked?: boolean
  text?: string
}

export interface ActiveEffect {
  id: string
  effect: ContinuousEffect
  controller: PlayerId
  source?: string
  expires?: 'endOfTurn' | 'endOfCombat'
}

export interface CombatState {
  attackers: string[]
  /** attacker iid -> ordered blocker iids */
  blockers: Record<string, string[]>
  /** attacker iid -> blocker iids in the order the attacker will assign damage */
  order: Record<string, string[]>
  damageStep: number
  firstStrikeDone: boolean
}

export type Step =
  | 'untap'
  | 'upkeep'
  | 'draw'
  | 'main1'
  | 'beginCombat'
  | 'declareAttackers'
  | 'declareBlockers'
  | 'combatDamage'
  | 'endCombat'
  | 'main2'
  | 'end'
  | 'cleanup'

export type PendingDecision =
  | { kind: 'attackers'; player: PlayerId }
  | { kind: 'blockers'; player: PlayerId }
  | { kind: 'discard'; player: PlayerId; count: number }
  | { kind: 'choice'; player: PlayerId; prompt: string; options: string[] }

export interface PlayerState {
  id: PlayerId
  name: string
  life: number
  library: CardInstance[]
  hand: CardInstance[]
  graveyard: CardInstance[]
  exile: CardInstance[]
  mana: ManaPool
  landsPlayed: number
  maxLands: number
  /** Remaining damage prevention on this player. */
  prevent: number
  lifeGainedThisTurn: number
  spellsCastThisTurn: number
  noncreatureSpellsCastThisTurn: number
  drawsThisTurn: number
}

export interface LogEntry {
  seq: number
  turn: number
  text: string
  player?: PlayerId
  card?: string
}

export interface GameState {
  id: string
  seed: number
  rng: number
  turn: number
  active: PlayerId
  priority: PlayerId
  step: Step
  players: Record<PlayerId, PlayerState>
  battlefield: CardInstance[]
  stack: StackObject[]
  effects: ActiveEffect[]
  combat?: CombatState
  passes: number
  winner: PlayerId | null
  log: LogEntry[]
  nextId: number
  pending?: PendingDecision
  started: boolean
}

export interface GameConfig {
  id: string
  seed: number
  players: { id: string; name: string; deck: CardDef[] }[]
}

export interface Archetype {
  colors: [Color, Color]
  name: string
  theme: string
  signpost?: string
}

export interface MechanicDef {
  id: string
  name: string
  kind: 'triggered' | 'activated' | 'static'
  colors: Color[]
  reminder: string
  ability: Ability
  cards: string[]
}

export interface SetDef {
  id: string
  name: string
  lore: string
  seed: number
  colors: Color[]
  factions: Record<Color, string>
  archetypes: Archetype[]
  mechanics: MechanicDef[]
  cards: CardDef[]
  basicLands: Record<Color, CardDef>
  design?: { source: 'local' | 'model'; motifs: string[] }
}

// Public views. A view never includes hidden card faces.
export interface CardView extends CardDef {
  iid?: string
  controller?: string
  tapped?: boolean
  damage?: number
  counters?: Record<string, number>
  powerNow?: number
  toughnessNow?: number
  keywords?: string[]
  attacking?: boolean
  blocking?: boolean
  isToken?: boolean
  attachedTo?: string
}

export interface PlayerView {
  id: string
  name: string
  life: number
  hand: CardView[]
  library: number
  graveyard: CardView[]
  exile: CardView[]
  mana: ManaPool
  landsPlayed: number
}

export interface StackView {
  id: string
  kind: 'spell' | 'ability'
  controller: string
  card?: CardView
  text: string
  targets: { kind: string; id: string; name: string }[]
}

export interface LegalView {
  lands: string[]
  casts: { card: string; kicked: boolean; flashback: boolean }[]
  abilities: { permanent: string; ability: number }[]
  cycles: string[]
  attacks: string[]
  blocks: { blocker: string; attacker: string }[]
}

export interface GameView {
  id: string
  turn: number
  active: string
  priority: string
  step: Step
  you: PlayerView
  opponent: PlayerView
  battlefield: CardView[]
  stack: StackView[]
  combat?: { attackers: string[]; blockers: Record<string, string[]> }
  winner: string | null
  log: LogEntry[]
  pending?: PendingDecision
  landsPlayed: number
  legal: LegalView
}
