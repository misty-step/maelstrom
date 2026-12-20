import type { Card, World } from './world'
import { castOf, tokenText } from './bell/words'
import { cardType, legendary } from './edition'
import { keywordName, keywordText } from './rules'

// A script lists a creature's own abilities. Printed text also includes
// abilities that it grants, plus rules from editions predating scripts.
const abilities: Record<string, string> = {
  Flying: keywordText('Flying'),
  Reach: keywordText('Guard'),
  Guard: keywordText('Guard'),
  Haste: keywordText('Haste'),
  Ambush: 'You can cast this whenever you can play a reaction, even on your opponent’s turn.',
  Menace: 'This attacker can only be blocked by two or more creatures together.',
  Trample:
    'After assigning lethal damage to every blocker, this attacker deals any excess to the defending player.',
  Vigilance: keywordText('Vigilance'),
  Venom: keywordText('Venom'),
  Deathtouch: keywordText('Venom'),
  Lifesteal: keywordText('Lifesteal'),
  Lifelink: keywordText('Lifesteal'),
  Shield:
    'Prevents all damage this creature would take at one time, then breaks. It doesn’t refresh next turn.',
  'First strike': 'Deals combat damage before creatures without first strike.',
  'Double strike': 'Deals combat damage before ordinary creatures and again with them if it survives.',
  Bequeath: 'When this dies, put that many +1/+1 counters on another creature you control.',
}
export type Reminder = { name: string; body: string }
export function reminders(card: Card, world?: World | null, extra: string[] = []): Reminder[] {
  const result: Reminder[] = []
  const seen = new Set<string>()
  const add = (name: string, body: string) => {
    if (seen.has(name)) return
    seen.add(name)
    result.push({ name, body })
  }
  const keys = new Set([...(card.script?.keywords ?? []), ...extra])
  // A law such as “Shield Exchange” or a token named “Flying Fish” is not an ability.
  let text =
    card.invocation && world && card.text.startsWith(world.ruleName + ' — ')
      ? card.text.slice(world.ruleName.length)
      : card.text
  for (const { family } of card.script?.rules ?? []) {
    if (family === undefined) continue
    const mechanic = world?.design?.families?.[family]
    if (!mechanic) continue
    // Strip the mechanic title before scanning so a set mechanic name never masquerades as a keyword.
    // Never emit set-theme lore/story prose as a mechanic rule reminder.
    text = text.replace(mechanic.name + ' — ', '')
  }
  if (!card.bell && card.keyword) {
    add(keywordName(card.keyword), keywordText(card.keyword))
  }
  for (const [name, body] of Object.entries(abilities)) {
    if (keys.has(name) || (card.bell && !card.script && new RegExp('\\b' + name + '\\b', 'i').test(text)))
      add(name, body)
  }
  if (!card.bell) return result
  if (legendary(card) && ['Creature', 'Artifact', 'Enchantment', 'Land'].includes(cardType(card)))
    add(
      'Legendary',
      'If you control two copies, choose one to keep. The other goes to your discard pile.',
    )
  const [resource, small, large] = castOf(world)
  const scriptEffects = card.script?.rules.flatMap((r) => r.modes.flat().map((e) => e.effect)) ?? []
  const invokesBank =
    card.invocation &&
    (world?.bellLaw?.event === 'bottle' ||
      world?.bellLaw?.reward === 'hour' ||
      card.invocation === 'hour')
  if (
    card.bell !== 126 &&
    (!world?.design?.families?.length || world.extras?.some((t) => t.bell === 126)) &&
    (invokesBank ||
      scriptEffects.includes('bottle') ||
      /\bbottl(?:e|es|ed|ing)\b/i.test(text) ||
      text.includes(resource))
  ) {
    add(
      'Bottle',
      tokenText(
        'Create that many Hours. At the start of your next first main phase, all your Hours break. Each gives 1 colorless mana for that phase only.',
        castOf(world),
      ),
    )
  }
  if (/\bcrack\b/i.test(text))
    add(
      'Crack',
      tokenText(
        'Spend an Hour early to use this ability. Each Crack ability can be used once per turn.',
        castOf(world),
      ),
    )
  if (/\bmana value\b/i.test(text))
    add(
      'Mana value',
      'The total mana printed in the cost, counting each colored symbol as 1. Discounts don’t change it.',
    )
  if (/\bpermanents?\b/i.test(text))
    add('Permanent', 'A creature, land, artifact or enchantment in play, including tokens.')
  if (/\b(?:ready|readies)\b/i.test(text) || card.invocation === 'ready')
    add('Ready', 'Turn an exhausted card upright so it can be used again.')
  if (/\bmill(?:s|ing)?\b/i.test(text))
    add('Mill', 'Move cards from the top of the named player’s deck to their discard pile.')
  if (/\bsacrific(?:e|es|ed|ing)\b/i.test(text))
    add(
      'Sacrifice',
      'Put a permanent you control into your discard pile. A creature sacrificed this way dies.',
    )
  if (/\b(?:void|banish(?:ed)?)\b/i.test(text))
    add(
      'Void',
      'A separate zone from the discard pile. Cards there are out of play unless an effect says otherwise.',
    )
  if (/\bcounter (?:target|a |an )/i.test(text))
    add('Counter a spell', 'Stop the spell before it resolves. Its cost stays paid.')
  if (/\+1\/\+1 counters?\b/i.test(text) || card.invocation === 'grow' || scriptEffects.includes('grow'))
    add('+1/+1 counter', 'Adds 1 power and 1 health while the counter stays on the creature.')
  if (/\bexhaust(?:s|ed)?\b/i.test(text))
    add('Exhaust', 'An exhausted card can’t attack, block or pay another exhaust cost until it readies.')
  if (/\bupkeep\b/i.test(text))
    add('Upkeep', 'The part of your turn after your cards ready and before you draw.')
  for (const [i, name] of [small, large].entries()) {
    const scriptedToken = i === 0 ? scriptEffects.includes('summon') : scriptEffects.includes('beast')
    if (
      !scriptedToken &&
      !text.includes(name) &&
      !(
        i === 0 &&
        (card.invocation === 'summon' || (card.invocation && world?.bellLaw?.reward === 'summon'))
      )
    )
      continue
    const token = world?.extras?.find((t) => t.bell === 127 + i)
    if (!token || card === token) continue
    const key = token.keyword ?? (token.bell === 127 ? 'Flying' : '')
    add(
      name,
      token.power +
        '/' +
        token.health +
        ' creature token.' +
        (key && abilities[key] ? ' ' + key + ' · ' + abilities[key] : ''),
    )
  }
  return result
}
