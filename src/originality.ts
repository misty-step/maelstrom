import { color } from './colors.ts'
import { discountText, outcome, castOf, invocationText } from './bell/words.ts'
import type { School, World } from './world.ts'

// Normalize accents, invisible characters, separated words and punctuation before
// comparing creative fields. Keep the vocabulary out of provider instructions.
const identities = [
  'planeswalker',
  'phyrexia',
  'eldrazi',
  'sliver',
  'ravnica',
  'dominaria',
  'innistrad',
  'zendikar',
  'mirrodin',
  'kaladesh',
  'nicol bolas',
  'jace',
  'liliana',
  'chandra',
  'urza',
  'beholder',
  'mind flayer',
  'illithid',
  'displacer beast',
  'githyanki',
  'umber hulk',
  'yuan ti',
  'forgotten realms',
  'faerun',
  'underdark',
  'vecna',
  'mordenkainen',
  'magic the gathering',
  'mtg',
  'wizards of the coast',
  'wotc',
]
const artists = [
  'john avon',
  'rebecca guay',
  'terese nielsen',
  'seb mckinnon',
  'magali villeneuve',
  'greg staples',
  'mark poole',
  'dan scott',
  'michael whelan',
  'rob alexander',
  'brom',
  'rk post',
  'noah bradley',
  'chris rahn',
  'steve argyle',
  'johannes voss',
  'jason chan',
  'marta nael',
  'donato giancola',
  'ryan pancoast',
  'jason felix',
  'kieran yanner',
  'karla ortiz',
  'niki drayden',
  'dan frazier',
  'mark tedin',
  'bob eggleton',
  'volkan baga',
  'steven belledin',
  'chris seaman',
  'howard lyon',
  'tyler jacobson',
  'alena aenami',
]
const pattern = (list: string[]) =>
  new RegExp(
    '(?:^|[^a-z0-9])(?:' +
      list.map((w) => w.replaceAll(' ', '').split('').join('[^a-z0-9]*')).join('|') +
      ')(?:s|ian|n|ns)?(?=$|[^a-z0-9])',
    'i',
  )
const reserved = pattern([...identities, ...artists])
const credit =
  /\b(?:in (?:the )?(?:art )?(?:style|manner) of|(?:art|painting|artwork|illustration|painted|illustrated|drawn|rendered|inspired|work) by|artist\s*[:=]|after the work of)\b/i
export function original(value: string) {
  const s = value.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '')
  return !reserved.test(s) && !credit.test(s)
}
export function assertOriginal(value: string) {
  if (!original(value))
    throw Error('Use an original setting, characters and a visual description without artist references.')
}
export function screenEdition(w: World) {
  for (const card of [...w.cards, ...(w.extras ?? [])])
    for (const text of [card.name, card.subtype, card.subject, card.flavor, card.text])
      if (text) assertOriginal(text)
  return w
}

// Archived editions retain engine identifiers and script opcodes. Only prose changes.
const terms: Record<string, string> = {
  flux: 'mana',
  tap: 'exhaust',
  taps: 'exhausts',
  tapped: 'exhausted',
  tapping: 'exhausting',
  untap: 'ready',
  untaps: 'readies',
  untapped: 'ready',
  untapping: 'readying',
  instant: 'reaction',
  instants: 'reactions',
  sorcery: 'ritual',
  sorceries: 'rituals',
  library: 'deck',
  graveyard: 'discard pile',
  graveyards: 'discard piles',
  exile: 'void',
  exiled: 'banished',
  exiles: 'banishes',
}
const legacy = new RegExp('\\b(' + Object.keys(terms).join('|') + ')\\b', 'gi')
export function prose(s: string) {
  return s.replace(/an instant\b/gi, 'a reaction').replace(legacy, (t) => {
    const r = terms[t.toLowerCase()]
    return r !== 'mana' && t[0] === t[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r
  })
}
// Only migrate known rules phrases. A name like “Ember Cub” and a story about
// the tide remain intact, as do every printed price and saved script.
export function normalizeRules(text: string) {
  return prose(text)
    .replace(/\b(Ember|Tide|Bloom|Dusk|Dawn) (?=mana\b)/g, (_, s: School) => color(s) + ' ')
    .replace(/\b(any|same) school\b/g, '$1 color')
    .replace('Once per school.', 'Once per color.')
    .replace('lands of at least two schools', 'lands of at least two colors')
    .replace(/^Each turn, the first time /, 'The first time each turn ')
    .replace(
      /(Y|y)our next spell this turn costs (\d+) less generic mana/g,
      (_, y: string, n: string) => y + discountText(Number(n)).slice(1),
    )
    .replace(/\b(bank|pays|gives) (1|one) generic mana\b/g, '$1 $2 colorless mana')
    .replace(/\bPay (\d+) and exhaust this: /g, 'Pay $1 mana and exhaust this → ')
    .replace(
      'Each pays one colorless mana in that phase.',
      'Each gives 1 colorless mana for that phase only.',
    )
    .replace(
      'Each pays 1 colorless mana in that phase.',
      'Each gives 1 colorless mana for that phase only.',
    )
}
export function readEdition(data: string): World {
  const w = JSON.parse(data) as World
  // The card-family compiler already prints current terms. Legacy prose
  // migration can otherwise rename a card in the middle of a draft tip.
  if (w.design?.families?.length) return w
  w.ruleText = normalizeRules(w.ruleText)
  if (w.design?.lanes) w.design.lanes = w.design.lanes.map(normalizeRules)
  for (const c of [...w.cards, ...(w.extras ?? [])]) {
    if (c.text) c.text = normalizeRules(c.text)
    if (c.invocation) {
      const old = w.ruleName + ' — Instead, ' + outcome(c.invocation, castOf(w)) + '.'
      if (c.text.startsWith(old)) c.text = invocationText(c, w) + c.text.slice(old.length)
    }
    if (c.name === 'Graveyard Shift') c.name = 'Midnight Shift'
  }
  return w
}
