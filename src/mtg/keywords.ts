import type { CardDef, KnownKeyword } from './types'

export const KEYWORDS: Record<KnownKeyword, { name: string; reminder: string }> = {
  flying: {
    name: 'Flying',
    reminder: 'This creature can’t be blocked except by creatures with flying or reach.',
  },
  reach: { name: 'Reach', reminder: 'This creature can block creatures with flying.' },
  trample: {
    name: 'Trample',
    reminder: 'Excess damage from this creature can be dealt to the player it’s attacking.',
  },
  firstStrike: {
    name: 'First strike',
    reminder: 'This creature deals combat damage before creatures without first strike.',
  },
  doubleStrike: {
    name: 'Double strike',
    reminder: 'This creature deals both first-strike and regular combat damage.',
  },
  deathtouch: {
    name: 'Deathtouch',
    reminder: 'Any amount of damage this creature deals to a creature is enough to destroy it.',
  },
  lifelink: {
    name: 'Lifelink',
    reminder: 'Damage dealt by this creature also causes you to gain that much life.',
  },
  vigilance: {
    name: 'Vigilance',
    reminder: 'Attacking doesn’t cause this creature to tap.',
  },
  haste: {
    name: 'Haste',
    reminder: 'This creature can attack and use tap abilities as soon as it comes under your control.',
  },
  menace: {
    name: 'Menace',
    reminder: 'This creature can’t be blocked except by two or more creatures.',
  },
  prowess: {
    name: 'Prowess',
    reminder: 'Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.',
  },
  flash: {
    name: 'Flash',
    reminder: 'You may cast this spell any time you could cast an instant.',
  },
  ward: {
    name: 'Ward',
    reminder: 'Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {N}.',
  },
  hexproof: {
    name: 'Hexproof',
    reminder: 'This creature can’t be the target of spells or abilities your opponents control.',
  },
  indestructible: {
    name: 'Indestructible',
    reminder: 'This creature can’t be destroyed by damage or effects that say “destroy.”',
  },
  defender: { name: 'Defender', reminder: 'This creature can’t attack.' },
  protection: {
    name: 'Protection',
    reminder: 'This creature can’t be blocked, targeted, or damaged by the named color.',
  },
}

export const EVERGREEN: KnownKeyword[] = [
  'flying',
  'reach',
  'trample',
  'firstStrike',
  'doubleStrike',
  'deathtouch',
  'lifelink',
  'vigilance',
  'haste',
  'menace',
  'prowess',
  'flash',
  'ward',
  'hexproof',
  'indestructible',
  'defender',
]

export function keywordName(keyword: string): string {
  return KEYWORDS[keyword as KnownKeyword]?.name ?? keyword
}

export function keywordReminder(keyword: string, value?: number): string {
  const entry = KEYWORDS[keyword as KnownKeyword]
  if (!entry) return ''
  if (keyword === 'ward' && value != null) return entry.reminder.replace('{N}', '{' + value + '}')
  return entry.reminder
}

export function printedKeywords(card: CardDef): string[] {
  return card.abilities.filter((a) => a.kind === 'keyword').map((a) => a.keyword)
}
