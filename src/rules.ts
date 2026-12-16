import { color } from './colors'
import { cardType, hasUndertow, pips, trait } from './edition'
import { signatureText } from './mechanic'
import type { Card, Keyword } from './world'

// Internal names and printed text belong to the saved set. Translate them at
// the table so old games, new games and archived cards use the same vocabulary.
const keywords: Record<Keyword, [name: string, reminder: string]> = {
  Haste: ['Haste', 'This creature can attack the turn it enters the battlefield.'],
  Flying: ['Flying', 'Only creatures with Flying or Reach can block this creature.'],
  Guard: ['Reach', 'This creature can block creatures with Flying.'],
  Lifesteal: ['Lifelink', 'Whenever this creature deals damage, you gain that much life.'],
  Venom: ['Deathtouch', 'Any damage this creature deals to another creature is lethal.'],
  Trample: ['Trample', 'Excess damage from this attacking creature goes to the defending player.'],
  Shield: ['Shield', 'Prevent all damage from the next hit to this creature, then remove its Shield.'],
  Vigilance: ['Vigilance', 'Attacking doesn’t exhaust this creature. It can still block.'],
}

export function keywordName(k: Keyword) {
  return keywords[k][0]
}
export function keywordText(k: Keyword) {
  return keywords[k][1]
}

// The number is generic. It can be paid with colored or colorless mana.
export function costLabel(c: Card, cost = c.cost) {
  if (cardType(c) === 'Land') return 'Land · free'
  if (c.bell && c.bell > 125) return 'Token'
  if (!cost) return '0 mana'
  const required = c.symbols ?? Array.from({ length: pips(c) }, () => c.school)
  const counts = new Map<typeof c.school, number>()
  for (const s of required) counts.set(s, (counts.get(s) ?? 0) + 1)
  const parts = Array.from(counts, ([s, n]) => n + ' ' + color(s))
  const generic = cost - required.length
  if (generic > 0) parts.push(parts.length ? generic + ' of any kind' : 'any kind')
  return cost + ' mana · ' + parts.join(' + ')
}

function shortEffect(c: Card) {
  const n = c.amount
  switch (c.effect) {
    case 'blast':
      return 'Deal ' + n + ' to each enemy creature.'
    case 'burn':
      return 'Deal ' + n + ' damage.'
    case 'rally':
      return 'Your creatures get +' + n + '/+' + n + '.'
    case 'heal':
      return 'Gain ' + n + ' life.'
    default:
      return c.text
  }
}

export function printed(c: Card, modern = true, responses = true): string {
  if (c.bell) return c.text
  if (modern && cardType(c) === 'Land') return 'Provides 1 ' + color(c.school) + ' mana each turn.'
  if (c.kind === 'creature') {
    const ability = c.keyword ? keywordName(c.keyword) : ''
    if (modern && c.signature && c.signatureName)
      return [ability, signatureText(c.signature, c.signatureName, true)].filter(Boolean).join(' · ')
    return [ability, modern && trait(c, true)].filter(Boolean).join(' · ')
  }
  if (!modern) return c.text
  if (responses && hasUndertow(c)) return c.text + ' Or use Undertow.'
  if (c.art === 22) return shortEffect(c) + ' ' + trait(c, true)
  return trait(c, true) || c.text
}

function spellRules(c: Card) {
  const n = c.amount
  // Permanent slots retain a legacy spell effect for first-edition games.
  // It is never resolved on a second-edition artifact or enchantment.
  const type = cardType(c)
  if (type === 'Artifact' || type === 'Enchantment') return ''
  switch (c.effect) {
    case 'burn':
      return 'Deal ' + n + ' damage to your opponent or target creature they control.'
    case 'grow':
      return 'Target creature you control gets +' + n + '/+' + n + ' permanently.'
    case 'rally':
      return 'Each creature you control gets +' + n + '/+' + n + ' permanently.'
    case 'frost':
      return (
        'Freeze target opposing creature for ' +
        n +
        ' of its controller’s turns, counting this turn if it’s theirs.'
      )
    case 'siphon':
      return 'Deal ' + n + ' damage to your opponent. You gain ' + n + ' life.'
    case 'heal':
      return 'You gain ' + n + ' life.'
    default:
      return c.text
  }
}

export function cardRules(c: Card, modern = true, responses = true): string {
  if (c.bell) return c.text
  if (modern && cardType(c) === 'Land') return 'Provides 1 ' + color(c.school) + ' mana each turn.'
  const ability = c.keyword ? keywordName(c.keyword) + ' · ' + keywordText(c.keyword) : ''
  const base = c.kind === 'creature' ? ability : modern ? spellRules(c) : c.text
  const option =
    modern && responses && hasUndertow(c)
      ? 'Undertow · Instead of freezing a creature, you may counter the opposing spell next to resolve if its cost is no greater than the number of blue lands you control.'
      : ''
  const special = modern && c.signature && c.signatureName && signatureText(c.signature, c.signatureName)
  return [base, option, special, modern && trait(c)].filter(Boolean).join(' ')
}
