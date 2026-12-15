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
export function bankHelp(world?: World | null) {
  return tokenText(
    'Bottle creates an Hour. Your Hours break together at your next first main phase for one generic Flux each until that phase ends.' +
      (world?.cards[0]?.script ? '' : ' Crack spends an Hour early, once per ability each turn.'),
    castOf(world),
  )
}
export const outcomes: Record<Invocation, string> = {
  heal: 'gain 2 life',
  hour: 'bottle 1',
  drain: 'your opponent loses 1 life',
  mill: 'put the top two cards of your deck into your discard pile',
  summon: 'create a Moth',
  study: 'draw a card, then put a card from your hand on the bottom of your deck',
  discount: 'your next spell this turn costs 1 less generic Flux',
  grow: 'put a +1/+1 counter on this creature',
  ready: 'ready this creature. It gets +1/+1 until end of turn',
}
export function outcome(id: Invocation, cast: Cast) {
  return tokenText(outcomes[id], cast)
}
export function invocationText(card: Card, world: World) {
  if (!card.invocation) return ''
  return world.ruleName + ' — Instead, ' + outcome(card.invocation, castOf(world)) + '.'
}
export function lawExample(world: World) {
  const c =
    world.design?.preview?.map((id) => world.cards.find((c) => c.id === id)).find((c) => c?.invocation) ??
    world.cards.find((c) => c.invocation)
  if (!c?.invocation) return ''
  const alternative =
    c.invocation === 'discount'
      ? 'reduce the generic cost of your next spell this turn by 1'
      : c.invocation === 'drain'
        ? 'make your opponent lose 1 life'
        : outcome(c.invocation, castOf(world)).replace(/this creature/g, c.name)
  const example = 'With ' + c.name + ' in play, you can instead ' + alternative + '.'
  const usesBank =
    world.bellLaw?.event === 'bottle' || world.bellLaw?.reward === 'hour' || c.invocation === 'hour'
  return (
    example +
    (usesBank
      ? ' Bottle 1 creates ' +
        one(castOf(world)[0]) +
        ' for 1 generic Flux next turn' +
        (world.cards[0]?.script ? '.' : ' or a Crack ability now.')
      : '')
  )
}
