import { colorName } from './colors'
import type { BattleView } from './duel'

/** A readable alternative to the timed presentation. */
export function battleHistory(b: BattleView) {
  if (!b.events?.length) return b.log
  const names = new Map([...b.you.units, ...b.foe.units].map((u) => [u.id, u.card.name]))
  for (const e of b.events) {
    if (e.type === 'death' && e.target && e.card) names.set(e.target, e.card.name)
  }
  return b.events.map((e) => {
    if (e.type === 'shield' && e.target && names.has(e.target))
      return names.get(e.target) + '’s shield breaks and prevents ' + e.amount + ' damage.'
    if (e.text) return e.text
    const side = e.side === b.you.id ? b.you : b.foe
    const actor = side.name
    const target = e.target && e.target !== side.id ? (names.get(e.target) ?? 'Creature') : actor
    const change = e.before + ' → ' + e.after
    switch (e.type) {
      case 'postcombat':
        return actor + ' · Second main phase'
      case 'turn':
        return 'Turn ' + e.after + ' · ' + actor
      case 'mana': {
        const lands = e.indices
          ?.flatMap((i) => (side.lands[i] ? [colorName(side.lands[i].school)] : []))
          .join(', ')
        return actor + ' · Mana ' + change + (lands ? ' · ' + lands : '')
      }
      case 'draw':
        return actor + ' · Draw · Hand ' + change
      case 'attack':
        return actor + ' attacks with ' + e.card!.name + ' for ' + e.amount + '.'
      case 'damage':
      case 'heal':
        return target + (e.target === side.id ? ' · Life ' : ' · Health ') + change
      case 'grow':
        return target + ' gains +' + e.amount + '/+' + e.amount + '.'
      case 'freeze':
        return target + ' is frozen.'
      default:
        return actor + ' · ' + e.type
    }
  })
}
