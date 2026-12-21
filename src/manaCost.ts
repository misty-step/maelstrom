import { colors } from './colors'
import type { School } from './world'

// Price letters are the ones printed in illustrated proofs. Lane IDs use
// a different alphabet (in particular B in a lane means Bloom, not black).
export const manaLetter: Record<School, string> = {
  Ember: 'R',
  Tide: 'U',
  Bloom: 'G',
  Dusk: 'B',
  Dawn: 'W',
}
const schoolByLetter = new Map(
  Object.entries(manaLetter).map(([school, letter]) => [letter, school as School]),
)

export function authoredPrice(text: string, school: School, pair?: School[]) {
  const match = /^([1-8]?)([RUGBW]*)$/.exec(text)
  if (!match || !text)
    throw Error('Write a mana cost like 3, 2R, 1RR or RRR. Use R red, U blue, G green, B black, W white.')
  const symbols = [...match[2]].map((letter) => schoolByLetter.get(letter)!)
  const cost = Number(match[1]) + symbols.length
  if (cost > 8) throw Error('Total mana must be 1–8 including colored symbols')
  if (pair) {
    if (pair.some((s) => !symbols.includes(s)) || symbols.some((s) => !pair.includes(s)))
      throw Error(
        'Signpost must require both ' +
          pair.map((s) => manaLetter[s]).join(' and ') +
          ' and no other colors',
      )
  } else if (symbols.some((s) => s !== school)) {
    throw Error('Use only ' + manaLetter[school] + ' or generic mana in this slot')
  }
  return { cost, symbols }
}

// Keep symbols ordered (including duplicates). This notation also travels in
// accessible names and game hints, where HTML is not available.
export function manaNotation(generic: number, symbols: School[]) {
  return (
    (generic > 0 || !symbols.length ? '{' + generic + '}' : '') +
    symbols.map((s) => '{' + manaLetter[s] + '}').join('')
  )
}

const lettersByColor = new Map(
  Object.entries(manaLetter).map(([s, letter]) => [colors[s as School], letter]),
)

// Translate only mechanical phrases from archived and compiled editions.
// In particular, "exhaust target creature" is an effect, not a tap cost.
export function ruleNotation(text: string) {
  return text
    .replace(/Pay (\d+) mana and exhaust this(?= → |$)/g, '{$1}, {T}')
    .replace(/Pay (\d+) and sacrifice/g, '{$1}, sacrifice')
    .replace(/pays (\d+)(?=\.)/g, 'pays {$1}')
    .replace(/Exhaust(?= → | and void | · |$)/g, '{T}')
    .replace(
      /Add one (red|blue|green|black|white) mana/g,
      (_, color: string) => 'Add {' + lettersByColor.get(color) + '}',
    )
    .replace(/(costs?|pay) (\d+) less mana/gi, '$1 {$2} less')
    .replace(/ → /g, ': ')
}
