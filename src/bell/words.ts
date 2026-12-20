import type { Card, Invocation, World } from '../world'

export type Cast = [resource: string, small: string, large: string]
export const original: Cast = ['Hour', 'Moth', 'Porter']
export function castOf(world?: World | null): Cast {
  const token = (i: number) => world?.extras?.find((c) => c.bell === 126 + i)?.name ?? original[i]
  return [token(0), token(1), token(2)]
}

function plural(noun: string) {
  if (/[^aeiou]y$/i.test(noun)) return noun.slice(0, -1) + 'ies'
  if (/(ch|sh|s|x|z)$/i.test(noun)) return noun + 'es'
  return noun + 's'
}
export const one = (s: string) => (/^(?:[aeiou]|hour)/i.test(s) ? 'an ' : 'a ') + s

// Only translate authored literals, never model prose, names or player inputs.
export function tokenText(text: string, cast: Cast) {
  return text.replace(/\b(a |an )?(Hour|Moth|Porter)(s?)\b/g, (_, article, noun, many) => {
    const name = cast[original.indexOf(noun)]
    return article ? one(name) : many ? plural(name) : name
  })
}
// Use the same wording in the live design preview and the finished rule.
export function castRule(text: string, cast: Cast, scout?: string) {
  let rule = tokenText(text, cast).replace('your small creature token', () => one(cast[1]))
  if (scout) {
    rule = rule.replace(/you bottle 1\.$/, () => 'you bottle 1 (' + one(cast[0]) + ').')
    if (text.endsWith('create your small creature token.'))
      rule = rule.slice(0, -1) + ', a 1/1 token with ' + scout + '.'
  }
  return rule
}

export function ruleLabel(world: World) {
  return world.design?.families?.length ? 'Set mechanics' : 'World rule'
}

export function bankHelp(world?: World | null) {
  if (world?.design?.families?.length && !world.extras?.some((c) => c.bell === 126)) return ''
  return tokenText(
    'Bottle 1 creates an Hour. At the start of your next first main phase, all your Hours break. Each gives 1 colorless mana for that phase only.' +
      (world?.cards[0]?.script ? '' : ' Crack spends an Hour early, once per ability each turn.'),
    castOf(world),
  )
}
export function discountText(n: number) {
  return 'your next spell this turn costs ' + n + ' less mana (colored costs stay the same)'
}
export const outcomes: Record<Invocation, string> = {
  heal: 'gain 2 life',
  hour: 'bottle 1',
  drain: 'your opponent loses 1 life',
  mill: 'put the top two cards of your deck into your discard pile',
  summon: 'create a Moth',
  study: 'draw a card, then put a card from your hand on the bottom of your deck',
  discount: discountText(1),
  grow: 'put a +1/+1 counter on this creature',
  ready: 'ready this creature. It gets +1/+1 until end of turn',
}
export function outcome(id: Invocation, cast: Cast) {
  return tokenText(outcomes[id], cast)
}
// The rule triggers once. A creature in play offers a choice of reward,
// independently of which card caused the trigger.
export function alternateReward(card: Card, world: World) {
  if (!card.invocation) return ''
  switch (card.invocation) {
    case 'discount':
      return 'pay 1 less mana for your next spell this turn (colored costs stay the same)'
    case 'drain':
      return 'make your opponent lose 1 life'
    case 'ready':
      return 'ready this creature and give it +1/+1 until end of turn'
    default:
      return outcome(card.invocation, castOf(world))
  }
}
function defaultReward(world: World) {
  switch (world.bellLaw?.reward) {
    case 'discount':
      return 'the discount'
    case 'hour':
      return 'bottling'
    case 'heal':
      return 'gaining life'
    case 'summon':
      return 'creating ' + one(castOf(world)[1])
    case 'drain':
      return 'making your opponent lose life'
    case 'study':
      return 'drawing and putting a card back'
    case 'mill':
      return 'milling two cards'
    default:
      return 'the usual reward'
  }
}
export function invocationBody(card: Card, world: World) {
  if (!card.invocation) return ''
  return 'You may ' + alternateReward(card, world) + ' instead of ' + defaultReward(world) + '.'
}
export function invocationText(card: Card, world: World) {
  if (!card.invocation) return ''
  return world.ruleName + ' — ' + invocationBody(card, world)
}
export function lawExampleCard(world: World) {
  return (
    world.design?.preview?.map((id) => world.cards.find((c) => c.id === id)).find((c) => c?.invocation) ??
    world.cards.find((c) => c.invocation)
  )
}
export function lawExample(world: World) {
  const c = lawExampleCard(world)
  if (!c?.invocation) return ''
  const example =
    'If you control ' +
    c.name +
    ', you may ' +
    alternateReward(c, world).replace('this creature', 'it') +
    ' instead of ' +
    defaultReward(world) +
    '.'
  const usesBank =
    world.bellLaw?.event === 'bottle' || world.bellLaw?.reward === 'hour' || c.invocation === 'hour'
  return example + (usesBank ? ' ' + bankHelp(world) : '')
}
