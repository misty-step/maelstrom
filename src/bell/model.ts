import type { Card } from '../world'

/** Stable card-instance references. Changing zones produces a new identity. */
export interface Ref {
  id: string
  n: number
  owner: string
  until?: number
}

export interface Unit extends Ref {
  tapped: boolean
  sick: boolean
  counters: number
  damage: number
  dp: number
  dh: number
  traits: string[]
  used: string[]
  attack: boolean
  blocked: boolean
  blockedThisTurn: boolean
  blocks: string[]
  noBlock: boolean
  freeze: boolean
  shield: number
  keep?: Ref
  venom?: boolean
}

export interface Side {
  id: string
  name: string
  life: number
  hand: Ref[]
  library: Ref[]
  grave: Ref[]
  exile: Ref[]
  field: Unit[]
  spells: number
  creatures: number
  sacrificed: boolean
  died: boolean
  leftGrave: boolean
  gained: boolean
  spent: boolean
  jarUntil: number[]
  nextReduction: number
  mana: number
  land: boolean
  failed?: boolean
  mulligans: number
  bottom: number
  kept: boolean
  law: boolean
}

export interface Spend {
  taps: string[]
  hours: number
}

// Only committed, public actions. Never put a hand/library instance, a pending
// choice or the contents of a draw in the shared history.
export type Beat =
  | { kind: 'turn' | 'draw'; seat: string }
  | { kind: 'bank'; seat: string; amount: number }
  | { kind: 'enter'; seat: string; n: number; id: string }
  | { kind: 'leave'; seat: string; n: number; id: string; how: 'die' | 'return' | 'sacrifice' | 'exile' }
  | {
      kind: 'cast' | 'ability' | 'trigger' | 'cancel'
      stackId?: string
      source?: string // Only a permanent on the battlefield, never a card in hand.
      seat: string
      n: number
      targets: string[]
      payment?: Spend
      balance?: { ready: number; total: number }
    }
  | { kind: 'resolve'; stackId: string; seat: string; n: number; targets: string[] }
  | { kind: 'attack'; ids: string[] }
  | { kind: 'block'; pairs: string[][] }
  | { kind: 'hit' | 'heal' | 'guard' | 'boost'; id: string; source?: string; amount: number }
export type Moment = Beat & { seq: number }
export interface Option {
  payment?: Spend
  label: string
  mode?: string
  targets?: string[]
  sac?: string[]
  discard?: string
  exile?: string
  tap?: boolean
  cost?: number
  score?: number
  data?: string[]
}

export interface Item extends Option {
  id: string
  controller: string
  source: Ref
  kind: 'spell' | 'ability' | 'trigger' | 'choice'
  second: boolean
  hour: boolean
  copy?: boolean
}

export interface Event {
  kind:
    | 'enter'
    | 'block'
    | 'attack'
    | 'damage'
    | 'die'
    | 'sacrifice'
    | 'return'
    | 'bottle'
    | 'counter'
    | 'cast'
    | 'upkeep'
    | 'combat'
    | 'end'
  p: Side
  units: Unit[]
  spell?: Item
  before?: Unit[]
}

export interface Group {
  // Scripted targets become legal at stack placement, after the current
  // resolution and any simultaneous deaths have finished.
  scriptIndex?: number
  controller: string
  source: Ref
  opts: Option[]
  spell?: Item
}

export type Phase =
  | 'Opening'
  | 'Upkeep'
  | 'Draw'
  | 'First main'
  | 'Start of combat'
  | 'Attackers'
  | 'After attacks'
  | 'Blockers'
  | 'After blocks'
  | 'First strike'
  | 'Damage'
  | 'Second main'
  | 'End step'
  | 'Cleanup'
export interface BellDuel {
  sides: [Side, Side]
  active: string
  priority: string
  phase: Phase
  turn: number
  stack: Item[]
  winner: string | null
  seq: number
  moments?: Moment[]
  entropy: number
  log: string[]
  pending: Group[]
  choice?: { player: string; item: Item; opts: Option[] }
  delayed: Ref[][]
  selecting?: string[][]
  passed: boolean
  assigns?: Record<string, string[]>
  strike?: string[]
  assigning?: string
  legend?: string
  payment?: { source: string; kind: 'spell' | 'ability'; opt: Option }
  resume?: string
}

export type BellAction = { type: 'bell'; index: number; quiet?: boolean } | { type: 'concede' }
export interface Face {
  id: string
  card: Card
  /** Present only in your hand when you cannot play or cast the card. */
  unplayable?: string
  power: number
  health: number
  damage: number
  counters: number
  traits: string[]
  tapped: boolean
  sick: boolean
  attack: boolean
  blocks: string[]
  blocked: boolean
  freeze: boolean
  noBlock: boolean
  shield: number
  holding: boolean
  temporary: string[]
  cost: number
  used: string[]
}
export interface Board {
  id: string
  name: string
  life: number
  hand: number
  library: number
  grave: Face[]
  exile: Face[]
  field: Face[]
  land: boolean
  lawUsed?: boolean
  reduction: number
  mana: number
  spells: number
}
export interface Play {
  kind:
    'play' | 'cast' | 'activate' | 'attack' | 'block' | 'assign' | 'pass' | 'choice' | 'keep' | 'mulligan'
  label: string
  source?: string
  targets?: string[]
  score: number
  index: number
  payment?: Spend
  card?: Card
}
export interface BellView {
  // Request-local animation frames. Only the enclosing view is actionable.
  frames?: BellView[]
  canPassQuiet?: true
  winner: string | null
  priority: string
  active: string
  phase: Phase
  turn: number
  me: Board
  foe: Board
  hand: Face[]
  legal: Play[]
  moments: Moment[]
  incoming: Record<string, number>
  stack: { id: string; targets: string[]; card: Card; label: string; controller: string }[]
  log: string[]
  prompt: string
  projection: string[]
}

export type Move = Omit<Play, 'index'> & { go: () => void }
