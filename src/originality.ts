import type { World } from './world.ts'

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
  mana: 'Flux',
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
    return t[0] === t[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r
  })
}
export function readEdition(data: string): World {
  const w = JSON.parse(data) as World
  w.ruleText = prose(w.ruleText)
  if (w.design?.lanes) w.design.lanes = w.design.lanes.map(prose)
  for (const c of [...w.cards, ...(w.extras ?? [])]) {
    if (c.text) c.text = prose(c.text)
    if (c.name === 'Graveyard Shift') c.name = 'Midnight Shift'
  }
  return w
}
