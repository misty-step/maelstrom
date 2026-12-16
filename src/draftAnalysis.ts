import { cardType, symbolsOf } from './edition'
import { familyText, validFamily, type Family } from './families'
import { SCHOOLS, type Card } from './world'

/** Count physical copies. The candidate stays distinct until the server confirms a pick. */
export function manaCurve(cards: Card[], candidate?: Card) {
  const bins = Array.from({ length: 7 }, (_, i) => ({
    cost: i === 6 ? '7+' : String(i + 1),
    creatures: 0,
    spells: 0,
    added: false,
  }))
  const bin = (card: Card) => bins[Math.max(1, Math.min(7, card.cost)) - 1]
  for (const c of cards) bin(c)[c.kind === 'creature' ? 'creatures' : 'spells']++
  if (candidate) bin(candidate).added = true
  return bins
}

export function manaDemand(cards: Card[], candidate?: Card) {
  return SCHOOLS.map((school) => ({
    school,
    symbols: cards.reduce((sum, card) => sum + symbolsOf(card, school), 0),
    added: candidate ? symbolsOf(candidate, school) : 0,
  }))
}

// Authored cards use fixed rules slots in bell/effects.ts. New editions can
// replace any of those slots with a script, in which case only that script
// supplies its abilities. Never infer a trigger from lore or a shared color.
function traits(c: Card, modern: boolean, families?: readonly Family[]) {
  const slot = (...ids: number[]) => !!c.bell && !c.script && ids.includes(c.bell)
  const legacy = !c.bell && modern
  const rules = c.script?.rules ?? []
  const effects = new Set(rules.flatMap((rule) => rule.modes.flat().map((e) => e.effect)))
  const trigger = (when: string) => rules.some((rule) => rule.when === when)
  const spell = !c.bell && (!modern || ['Ritual', 'Reaction'].includes(cardType(c)))
  return {
    card: c,
    families: rules.flatMap(({ family }) => {
      const f = family === undefined ? undefined : families?.[family]
      return f && validFamily(f) ? [f] : []
    }),
    gain: effects.has('heal') || effects.has('drain') || c.script?.keywords.includes('Lifesteal'),
    quick: c.subtype === 'Instant' || c.script?.keywords.includes('Ambush'),
    bottle:
      effects.has('bottle') ||
      slot(1, 5, 11, 12, 15, 17, 22, 23, 24, 29, 35, 40, 42, 44, 51, 53, 54, 60, 67, 69, 79, 88, 98, 118),
    whenBottled: trigger('bottle') || slot(64),
    crack: slot(3, 17, 31, 44, 46, 82, 90, 104, 118),
    second: trigger('second') || slot(2, 16, 23, 30, 40),
    entry:
      trigger('enter') ||
      slot(
        1,
        5,
        15,
        27,
        29,
        32,
        33,
        39,
        41,
        51,
        54,
        56,
        57,
        65,
        66,
        78,
        79,
        82,
        91,
        101,
        103,
        104,
        106,
        108,
      ),
    replay: effects.has('rescue') || slot(28, 31, 35),
    token:
      effects.has('summon') ||
      effects.has('beast') ||
      slot(4, 18, 20, 45, 62, 70, 71, 77, 92, 93, 99, 101, 106, 111, 117, 118, 120, 122, 123, 124),
    tokenLoss: slot(76, 113),
    crowd: slot(20, 102, 115, 122, 123),
    army: effects.has('rally') || (spell && c.effect === 'rally'),
    ally: trigger('ally'),
    death: trigger('die') || slot(7, 22, 51, 53, 55, 63, 77, 80, 88, 105, 116),
    loss: trigger('loss') || slot(69, 99),
    sacrifice: slot(86, 89, 94),
    millSelf: effects.has('dredge') || slot(27, 32, 34, 46, 48, 78, 84, 88, 92),
    recover: effects.has('recover') || slot(84, 91),
    counter: effects.has('grow') || slot(51, 54, 55, 57, 63, 64, 80, 104, 105, 113, 116, 121),
    wantsCounter: slot(52, 59, 61, 66, 68, 109, 116, 124),
    pump: effects.has('boost') || (spell && c.effect === 'grow') || (legacy && c.art === 15),
    flying:
      c.script?.keywords.includes('Flying') ||
      c.keyword === 'Flying' ||
      slot(19, 22, 26, 32, 33, 39, 49, 76, 82, 95, 106, 113, 116),
    artifact: legacy && c.art === 19,
    enchantment: legacy && c.art === 20,
  }
}

type Traits = ReturnType<typeof traits>

// A family lives on the second card. The first may supply the event itself
// or help meet a prerequisite before that event. Leave both visible.
function familyHint(a: Traits, b: Traits, f: Family) {
  const { card } = a
  if (cardType(card) === 'Land') return
  if (a.token && (f.when === 'muster' || f.when === 'ally'))
    return 'Make a creature token with the second card in play.'
  if (f.when === 'inherit' && a.counter) return 'Put a +1/+1 counter on a creature you control.'
  if (f.when === 'homecoming' && a.replay) return 'Return a nontoken creature to your hand.'
  if (f.when === 'pair' && card.cost <= 2) return 'A cheap spell leaves more mana for a second cast.'
  if (f.when === 'cheap' && card.cost <= 2) return 'The first card costs two mana or less.'
  if (f.when === 'response' && a.quick) return 'Hold the first card for your opponent’s turn.'
  if (f.when === 'craft' && card.kind === 'spell') return 'The first card is a noncreature spell.'
  if (f.when === 'titan' && card.kind === 'creature' && card.power >= 4)
    return 'The first creature has enough power as printed.'
  if (f.when === 'ally' && card.kind === 'creature')
    return 'Play the second card before the first creature.'
  if (f.when === 'enter' && a.replay && b.card.kind === 'creature')
    return 'Return the second creature to hand and cast it again.'
  if (f.when === 'loss' && a.death) return 'Trading the first creature can put both abilities to work.'
  if (f.when === 'guard' && a.token) return 'Keep a creature token back to block.'
  if (f.when === 'raid' && a.token) return 'Creature tokens can join the attack on a later turn.'
  if (f.when === 'breach' && a.flying) return 'Try attacking over ground blockers with the flier.'
  if (f.condition === 'veteran' && a.counter)
    return 'Use the first card to put a +1/+1 counter on a creature.'
  if (f.condition === 'relic' && (a.bottle || card.subtype === 'Artifact'))
    return 'Keep the artifact in play until the ability can trigger.'
  if (f.condition === 'deep' && a.millSelf) return 'Mill your own deck to fill your discard pile.'
  if (f.condition === 'renewed' && a.gain && f.when !== 'upkeep')
    return 'Look for a chance to gain life earlier in the turn.'
  if (a.token && (f.condition === 'token' || f.condition === 'crowd'))
    return 'Build up your board with creature tokens first.'
}

function familyInteraction(a: Traits, b: Traits) {
  for (const f of b.families) {
    const hint = familyHint(a, b, f)
    if (hint) {
      const timing = familyText(f).replace('when this ', 'when the second card ')
      return hint + ' ' + timing + ', ' + f.name + ' can trigger.'
    }
  }
  return ''
}

// The first card supplies the resource or action, the second rewards it.
// A possible line of play never implies the cards are free or a trigger is guaranteed.
function interaction(a: Traits, b: Traits) {
  if (a.bottle && b.crack) return 'Bottle first, then spend the token on Crack before it breaks.'
  if (a.bottle && b.whenBottled) return 'The first bottle each turn can trigger the second card.'
  if (a.entry && b.replay && a.card.kind === 'creature')
    return 'Return the first creature to hand and cast it again for its entry ability.'
  if (a.token && b.tokenLoss)
    return 'The first token creature you lose each turn can trigger the second card.'
  if (a.token && b.sacrifice) return 'Use a creature token to pay the sacrifice cost.'
  if (a.token && b.crowd) return 'Creature tokens can help you attack with three creatures at once.'
  if (a.token && b.ally) return 'A creature token entering can trigger the second card.'
  if (a.token && b.army) return 'Make tokens first so the whole team gets the bonus.'
  if (a.death && b.sacrifice)
    return 'Sacrifice the first creature to pay the cost and trigger its death ability.'
  if (a.death && b.loss) return 'When the first creature dies, both cards can trigger.'
  if (a.millSelf && b.recover)
    return 'Mill your own deck, then return a creature card from your discard pile.'
  if (a.counter && b.wantsCounter) return 'Place a +1/+1 counter to unlock the second card’s bonus.'
  if ((a.counter || a.pump) && b.flying)
    return 'Give the flier extra power to carry past ground blockers.'
  if (a.card.cost <= 2 && b.second) return 'A cheap spell makes it easier to cast twice in one turn.'
  if (a.artifact && b.card.kind === 'creature')
    return 'Cast this creature first on a turn with the artifact in play to give it +1/+1.'
  if (a.card.kind === 'spell' && b.enchantment)
    return 'With the enchantment in play, cast this spell on your turn to deal 1 extra damage.'
  return ''
}

export type CardLink = { first: Card; second: Card; reason: string }

/** Report distinct interactions. Two copies of one design don't pad the list. */
export function cardLinks(
  cards: Card[],
  modern: boolean,
  candidate?: Card,
  families?: readonly Family[],
): CardLink[] {
  const distinct = Array.from(new Map(cards.map((c) => [c.id, c])).values())
  const profiles = distinct.map((c) => traits(c, modern, families))
  const leads = candidate ? [traits(candidate, modern, families)] : profiles
  const links: CardLink[] = []
  for (const [i, a] of leads.entries()) {
    for (const b of candidate ? profiles : profiles.slice(i + 1)) {
      if (a.card.id === b.card.id) continue
      // Prefer the named set mechanic in either direction over a generic link.
      for (const explain of [familyInteraction, interaction]) {
        const forward = explain(a, b)
        const reverse = !forward && explain(b, a)
        if (forward) links.push({ first: a.card, second: b.card, reason: forward })
        else if (reverse) links.push({ first: b.card, second: a.card, reason: reverse })
        if (forward || reverse) break
      }
    }
  }
  return links
}
