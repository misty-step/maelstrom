import type { CardDef, Color, ManaCost, ManaPool, GameState, PlayerId } from './types'
import { COLORS } from './types'

export const emptyPool = (): ManaPool => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 })

export function addMana(pool: ManaPool, color: Color | 'C', amount = 1) {
  pool[color] += amount
}

export function poolSize(pool: ManaPool) {
  return COLORS.reduce((n, c) => n + pool[c], 0) + pool.C
}

export function manaValue(cost: ManaCost): number {
  return cost.generic + cost.pips.length + (cost.colorless ?? 0)
}

export function costText(cost: ManaCost): string {
  const parts: string[] = []
  if (cost.generic) parts.push('{' + cost.generic + '}')
  for (let i = 0; i < (cost.x ?? 0); i++) parts.push('{X}')
  for (const pip of cost.pips) parts.push('{' + pip + '}')
  for (let i = 0; i < (cost.colorless ?? 0); i++) parts.push('{C}')
  return parts.join('') || '{0}'
}

export function costLabel(cost: ManaCost): string {
  return costText(cost)
}

export function freeCost(): ManaCost {
  return { generic: 0, pips: [] }
}

export function manaAbilities(card: CardDef) {
  return card.abilities.filter((a): a is Extract<typeof a, { kind: 'mana' }> => a.kind === 'mana')
}

export function isLand(card: CardDef) {
  return card.types.includes('land')
}

export function landColors(card: CardDef): Color[] {
  const out = new Set<Color>()
  for (const a of manaAbilities(card)) {
    for (const c of a.produces.anyOf ?? []) out.add(c)
    if (a.produces.any) for (const c of COLORS) out.add(c)
    for (const c of Object.keys(a.produces.colors ?? {}) as Color[]) out.add(c)
  }
  if (!out.size) for (const c of card.identity) out.add(c)
  return [...out]
}

/** One unit of mana a source can produce. A land may offer several units or a
 * choice between colors. Mana in the pool is already a concrete unit. */
export interface ManaUnit {
  land?: string
  colors: (Color | 'C')[]
  /** Fixed units from a source that makes several mana together. */
  group?: string
}

function abilityUnits(land: string, ability: Extract<CardDef['abilities'][number], { kind: 'mana' }>): ManaUnit[] {
  const units: ManaUnit[] = []
  for (const [color, count] of Object.entries(ability.produces.colors ?? {}))
    for (let i = 0; i < (count ?? 0); i++) units.push({ land, colors: [color as Color], group: land })
  for (let i = 0; i < (ability.produces.colorless ?? 0); i++) units.push({ land, colors: ['C'], group: land })
  if (ability.produces.anyOf?.length) units.push({ land, colors: [...ability.produces.anyOf], group: land })
  if (ability.produces.any) units.push({ land, colors: [...COLORS], group: land })
  return units
}

function canTapForMana(land: { def: CardDef; sick?: boolean }): boolean {
  if (!land.def.types.includes('creature')) return true
  if (!land.sick) return true
  return land.def.abilities.some((ability) => ability.kind === 'keyword' && ability.keyword === 'haste')
}

export function sourceUnits(state: GameState, player: PlayerId): ManaUnit[] {
  const units: ManaUnit[] = []
  for (const [color, count] of Object.entries(state.players[player].mana))
    for (let i = 0; i < count; i++) units.push({ colors: [color as Color | 'C'] })
  for (const land of state.battlefield) {
    if (land.controller !== player || land.tapped || !canTapForMana(land)) continue
    const ability = manaAbilities(land.def)[0]
    if (ability) units.push(...abilityUnits(land.iid, ability))
  }
  return units
}

/** Match a cost against pool and untapped lands. Returns the lands to tap and
 * the mana left in the pool, or null when the cost cannot be paid. */
export function autoPay(
  state: GameState,
  player: PlayerId,
  cost: ManaCost,
): { lands: string[]; pool: ManaPool } | null {
  const units = sourceUnits(state, player)
  const used = new Set<number>()
  const usedLands = new Set<string>()
  const left = { ...state.players[player].mana }

  function take(color: Color | 'C' | null): boolean {
    let best = -1
    for (let i = 0; i < units.length; i++) {
      if (used.has(i)) continue
      const unit = units[i]
      if (color !== null && !unit.colors.includes(color)) continue
      if (best < 0) best = i
      else {
        const a = units[best]
        // Use pool mana before land mana, and the least flexible source first
        // so a flexible land can still carry a later pip.
        const poolA = a.land ? 1 : 0
        const poolB = unit.land ? 1 : 0
        if (unit.colors.length < a.colors.length || (unit.colors.length === a.colors.length && poolB < poolA)) best = i
      }
    }
    if (best < 0) return false
    used.add(best)
    if (units[best].land) usedLands.add(units[best].land!)
    return true
  }

  for (const pip of cost.pips) if (!take(pip)) return null
  for (let i = 0; i < (cost.colorless ?? 0); i++) if (!take('C')) return null
  for (let i = 0; i < cost.generic; i++) if (!take(null)) return null

  for (const i of used) {
    const unit = units[i]
    if (!unit.land) left[unit.colors[0]]--
  }
  return { lands: [...usedLands], pool: left }
}

export function canPay(state: GameState, player: PlayerId, cost: ManaCost): boolean {
  return autoPay(state, player, cost) !== null
}

export function commitPayment(
  state: GameState,
  player: PlayerId,
  payment: { lands: string[]; pool: ManaPool },
) {
  for (const iid of payment.lands) {
    const land = state.battlefield.find((p) => p.iid === iid)
    if (land) land.tapped = true
  }
  state.players[player].mana = { ...payment.pool }
}

/** Tap one land for mana. A mana ability does not use the stack. */
export function tapLand(state: GameState, player: PlayerId, iid: string, color?: Color | 'C'): boolean {
  const land = state.battlefield.find((p) => p.iid === iid && p.controller === player)
  if (!land || land.tapped || !canTapForMana(land)) return false
  const ability = manaAbilities(land.def)[0]
  if (!ability) return false
  let made: Color | 'C'
  if (color) {
    if (!abilityUnits(iid, ability).some((u) => u.colors.includes(color))) return false
    made = color
  } else {
    made = abilityUnits(iid, ability)[0]?.colors[0] ?? 'C'
  }
  land.tapped = true
  state.players[player].mana[made] += 1
  return true
}

export function emptyMana(state: GameState, player: PlayerId) {
  state.players[player].mana = emptyPool()
}
