import type { Card } from './world'

// These values are the complete vocabulary a set designer can compose.
// Never evaluate story text, accept amounts or install arbitrary event handlers.
export const timings = ['land', 'enter', 'spell', 'attack', 'block', 'fall', 'answer', 'second'] as const
export const conditions = ['always', 'company', 'diverse', 'behind', 'rich', 'grave'] as const
export const rewards = ['draw', 'mend', 'spark', 'drain'] as const
export const signatures = ['grow', 'ward', 'spark', 'mend'] as const
export type Timing = (typeof timings)[number]
export type Condition = (typeof conditions)[number]
export type Reward = (typeof rewards)[number]
export type Signature = (typeof signatures)[number]
export interface Mechanic {
  name: string
  timing: Timing
  condition: Condition
  reward: Reward
}

function allowed<T extends string>(choices: readonly T[], value: unknown): value is T {
  return choices.some((choice) => choice === value)
}

export function parseMechanic(value: unknown): Mechanic | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { name, timing, condition, reward } = value as Record<string, unknown>
  if (
    typeof name !== 'string' ||
    !/^\p{L}[\p{L}\p{M} ’'-]{0,26}[\p{L}\p{M}]$/u.test(name.trim()) ||
    !allowed(timings, timing) ||
    !allowed(conditions, condition) ||
    !allowed(rewards, reward)
  )
    return
  return { name: name.trim().replace(/ +/g, ' '), timing, condition, reward }
}

const when: Record<Timing, string> = {
  land: 'you play a land',
  enter: 'a creature enters under your control',
  spell: 'you cast a noncreature spell',
  attack: 'you attack with one or more creatures',
  block: 'you block with one or more creatures',
  fall: 'a creature you control dies',
  answer: 'you cast a reaction while another spell is pending',
  second: 'you cast your second nonland card of the turn',
}
const ifTrue: Record<Condition, string> = {
  always: '',
  company: 'you control at least two creatures',
  diverse: 'you control lands of at least two colors',
  behind: 'your life is no higher than your opponent’s',
  rich: 'you control at least four lands',
  grave: 'you have at least two cards in your discard pile',
}
const benefit: Record<Reward, string> = {
  draw: 'draw a card',
  mend: 'gain 3 life',
  spark: 'deal 2 damage to your opponent',
  drain: 'deal 1 damage to your opponent and gain 1 life',
}

export function mechanicText(m: Mechanic) {
  const condition = ifTrue[m.condition]
  return (
    'Once each turn, when ' +
    when[m.timing] +
    (condition ? ' and ' + condition : '') +
    ', ' +
    benefit[m.reward] +
    '.'
  )
}

const tactics: Record<Timing, string> = {
  land: 'Play a creature with this ability before your land if you can.',
  enter: 'Draft cheap creatures. A new creature can earn its own bonus.',
  spell: 'Pair creatures with this ability with inexpensive spells and artifacts.',
  attack: 'Draft creatures with Flying or Haste to start attacks early.',
  block: 'Draft creatures with Reach and keep a blocker ready.',
  fall: 'Trade small creatures in combat while keeping your bonus creatures alive.',
  answer: 'Draft reactions and leave mana available to answer a spell.',
  second: 'Draft one-cost cards so you can cast two cards in a turn.',
}
export function draftHint(m: Mechanic) {
  return tactics[m.timing]
}

const bonus: Record<Signature, [brief: string, full: string]> = {
  grow: ['+1/+1', 'this creature gets +1/+1 permanently'],
  ward: ['Shield', 'this creature gains Shield'],
  spark: ['Deal 1', 'this creature deals 1 damage to your opponent'],
  mend: ['Gain 2 life', 'you gain 2 life'],
}

export function signatureText(signature: Signature, name: string, brief = false) {
  return brief
    ? name + ' · ' + bonus[signature][0]
    : 'When you trigger ' + name + ', ' + bonus[signature][1] + '.'
}

type Board = {
  life: number
  units: readonly unknown[]
  lands: readonly Pick<Card, 'school'>[]
  grave: readonly unknown[]
  mechanicUsed?: boolean
}

// Sample the condition at the triggering event. In particular, a fallen
// creature counts toward the graveyard and no longer counts toward company.
export function readyFor(m: Mechanic, side: Board, foe: Pick<Board, 'life'>) {
  if (side.mechanicUsed) return false
  switch (m.condition) {
    case 'always':
      return true
    case 'company':
      return side.units.length >= 2
    case 'diverse':
      return side.lands.some((land) => land.school !== side.lands[0].school)
    case 'behind':
      return side.life <= foe.life
    case 'rich':
      return side.lands.length >= 4
    case 'grave':
      return side.grave.length >= 2
  }
}
