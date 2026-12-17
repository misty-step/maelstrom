import { color } from '../colors'
import { cardType } from '../edition'
import type { School } from '../world'
import type { Board, Face } from './model'

export const land = (f: Face) => cardType(f.card) === 'Land'
export const prism = (f: Face) => f.card.bell === 62 && !f.card.script
export const source = (f: Face) => land(f) || prism(f)
export const available = (b: Board) => b.field.filter((f) => source(f) && !f.tapped)

// Explain a price using the visible board. Game.plans decides actual payment.
export function shortfall(f: Face, b: Board) {
  const pool = available(b)
  const missing: School[] = []
  for (const s of f.card.symbols ?? []) {
    let i = pool.findIndex((u) => land(u) && u.card.school === s)
    if (i === -1) i = pool.findIndex(prism)
    if (i < 0) missing.push(s)
    else pool.splice(i, 1)
  }
  return { missing, generic: Math.max(0, f.cost - (f.card.symbols?.length ?? 0) - b.mana - pool.length) }
}

export function manaHint({ missing, generic }: ReturnType<typeof shortfall>) {
  const needs = [...new Set(missing)].map(
    (s) => missing.filter((k) => k === s).length + ' ' + color(s) + ' mana',
  )
  if (generic) needs.push(generic + ' more mana of any kind')
  return needs.length ? 'Need ' + needs.join(' and ') : undefined
}
