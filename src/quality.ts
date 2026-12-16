// Feedback for revisions. These diagnostics are not a taste score and cannot
// authorize publication. Only aggregates and the *current* file's slot numbers
// leave this function, even when comparison worlds contain private suggestions.
import { familyKey } from './families'
import { bellWorld } from './bellSet'
import { castOf } from './bell/words'
import type { Card, World } from './world'

const clean = (s = '') => s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')
export const designKey = (s = '') =>
  clean(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const stop = new Set(
  'the and for with from they their our that its onto into through are have has like this was where when while who all you your only each how what must make'.split(
    ' ',
  ),
)
function words(s = '') {
  return new Set(
    designKey(s)
      .split(' ')
      .filter((t) => t && !stop.has(t) && (t.length >= 3 || /[^a-z]/.test(t)))
      .map((t) => t.replace(/(?<!s)s$/, '')),
  )
}

function overlaps(a: string[], b: string[]) {
  // Count multiset intersection. Forty copies of one shared design are
  // forty duplicates within this file, but only one match to a singleton.
  const counts = new Map<string, number>()
  for (const key of b) if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  let n = 0
  for (const key of a) {
    const left = counts.get(key) ?? 0
    if (left) {
      counts.set(key, left - 1)
      n++
    }
  }
  return n
}
function repeated(keys: string[]) {
  const seen = new Set(keys.filter(Boolean))
  return keys.filter(Boolean).length - seen.size
}

function surface(c: Card) {
  return c.sheet ? JSON.stringify([c.sheet.id, c.sheet.tile]) : (c.illustration ?? '')
}

// Compare instructions rather than punctuation, slot IDs or stat changes.
// Preserve effect order inside a mode. Sorting choices removes cosmetic swaps.
function scriptPattern(c: Card, world: World) {
  if (!c.script) return ''
  const { keywords, rules } = c.script
  return [
    ...keywords,
    ...rules.map(
      (r) =>
        (r.family === undefined
          ? r.when.replace(/^tap[1-4]$/, 'tap')
          : familyKey(world.design!.families![r.family])) +
        ':' +
        r.modes
          .map((m) => m.map((e) => e.effect).join('+'))
          .sort()
          .join('/'),
    ),
  ]
    .sort()
    .join(';')
}

function signatures(world: World) {
  const designs = [...world.cards, ...(world.extras ?? [])]
  const cast = castOf(world)
  const names = [world.ruleName, ...cast]
    .flatMap((s, i) => {
      const word = clean(s)
      if (!word) return []
      const plural = /[^aeiou]y$/i.test(word)
        ? word.slice(0, -1) + 'ies'
        : word + (/(ch|sh|s|x|z)$/i.test(word) ? 'es' : 's')
      return [word, plural].map((name) => ({ name, role: '§' + i }))
    })
    .sort((a, b) => b.name.length - a.name.length)
  const replacements = names.map(({ name, role }) => ({
    // Literal names can contain punctuation and regex operators.
    find: new RegExp(
      '(?<![\\p{L}\\p{N}])' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])',
      'gu',
    ),
    role,
  }))
  function rules(text: string) {
    let key = clean(text)
    for (const { find, role } of replacements) key = key.replace(find, role)
    return key.replace(/\ban? §/g, '§')
  }
  const abilities = world.cards.map((c) => rules(c.text))
  return {
    abilities,
    shared: world.design?.families?.map(familyKey) ?? [],
    patterns: world.cards.map((c) => scriptPattern(c, world)),
    builds: world.cards.map((c, i) =>
      JSON.stringify([c.kind, c.cost, c.symbols ?? [], c.power, c.health, abilities[i]]),
    ),
    plans: (world.design?.lanes ?? []).map(designKey),
    law: world.design?.families
      ? world.design.families.map(familyKey).sort().join('/')
      : world.bellLaw
        ? world.bellLaw.event + '/' + world.bellLaw.reward
        : rules(world.ruleText),
    title: world.cards.map((c) => designKey(c.name)),
    flavor: world.cards.map((c) => designKey(c.flavor)),
    scenes: designs.map((c) => designKey(c.subject)),
    art: designs.map(surface),
    tokens: (world.extras ?? []).filter((c) => Number(c.bell) >= 126).map((c) => designKey(c.name)),
  }
}

// Writers work in parallel. Give the editor the slots that share a named
// setting even when their foregrounds have nothing in common. A recurring
// place can be intentional, so this is a review cue, never a publishing gate.
function sharedBackdrops(cards: Card[]) {
  const groups = new Map<string, number[]>()
  for (const c of cards) {
    if (!c.bell) continue
    const place = clean(c.subject).match(
      /^.*\b(?:in front of|backed by|against|beside|behind|under|aboard|before|at|beneath|inside|outside|above|in|on) (?:a |an |the )?([^.,;!?]+)[.,;!?]*$/u,
    )?.[1]
    if (!place || words(place).size < 2) continue
    const key = designKey(place)
    const slots = groups.get(key) ?? []
    slots.push(c.bell)
    groups.set(key, slots)
  }
  return [...groups.values()].filter((g) => g.length > 1).slice(0, 12)
}

// Compare descriptions separately from image IDs. Repeated locations can
// survive a foreground swap. These pairs always need visual review.
function scenePairs(cards: Card[]) {
  const scenes = cards.map((c) => words(c.subject))
  const examples: number[][] = []
  let pairs = 0
  for (let i = 0; i < scenes.length; i++) {
    const a = scenes[i]
    if (a.size < 4) continue
    for (let j = 0; j < i; j++) {
      const b = scenes[j]
      if (b.size < 4) continue
      let common = 0
      for (const v of a) if (b.has(v)) common++
      if (common < 4 || 2 * common < 0.7 * (a.size + b.size)) continue
      pairs++
      if (examples.length < 4) examples.push([cards[j].bell ?? j + 1, cards[i].bell ?? i + 1])
    }
  }
  return { pairs, examples }
}

export function quality(world: World, prior: World[] = []) {
  const file = signatures(world)
  const cards = world.cards
  const all = [...cards, ...(world.extras ?? [])]
  const subjectWords = cards.map((c) => words([c.name, c.flavor, c.subject].join(' ')))
  const scripts = cards.flatMap((c) => (c.script ? [c.script] : []))
  const rules = scripts.flatMap((s) => s.rules)
  const mechanics = file.abilities.map((s) => s.replace(/\d+/g, '#'))
  return {
    cards: cards.length,
    scripted: scripts.length,
    legacyBell: world.bell ? cards.length - scripts.length : 0,
    scriptCoverage: {
      patterns: new Set(file.patterns.filter(Boolean)).size,
      keywordsOnly: scripts.filter((s) => !s.rules.length).length,
      modalCards: scripts.filter((s) => s.rules.some((r) => r.modes.length > 1)).length,
      triggers: new Set(rules.map((r) => r.when.replace(/^tap[1-4]$/, 'tap'))).size,
      effects: new Set(rules.flatMap((r) => r.modes.flatMap((m) => m.map((e) => e.effect)))).size,
    },
    uniqueRules: new Set(file.abilities.filter(Boolean)).size,
    uniquePatterns: new Set(mechanics.filter(Boolean)).size,
    repeatedBuilds: repeated(file.builds),
    repeatedNames: repeated(all.map((c) => designKey(c.name))),
    uniquePlans: new Set(file.plans.map((p) => p.replace(/^[a-z]{2} /, '')).filter(Boolean)).size,
    // Lexical evidence by seat, excluding lore. Metaphors and proper nouns
    // need the blinded brief review even if all contributions have matches.
    brief: world.ideas.map((idea) => {
      const terms = words(idea)
      const found = new Set<string>()
      const slots: number[] = []
      subjectWords.forEach((subject, i) => {
        const hits = [...terms].filter((t) => subject.has(t))
        for (const t of hits) found.add(t)
        if (hits.length) slots.push(cards[i].bell ?? i + 1)
      })
      return { terms: terms.size, found: found.size, cards: slots.length, examples: slots.slice(0, 3) }
    }),
    flavor: {
      missing: file.flavor.filter((t) => !t).length,
      repeated: repeated(file.flavor),
      reusedOpenings: repeated(file.flavor.map((t) => t.split(' ').slice(0, 4).join(' '))),
    },
    art: {
      missing: file.art.filter((v) => !v).length,
      sheetTiles: all.filter((c) => c.sheet).length,
      repeatedAssets: repeated(file.art),
      missingScenes: file.scenes.filter((v) => !v).length,
      repeatedScenes: repeated(file.scenes),
      closeScenes: scenePairs(all),
      sharedBackdrops: sharedBackdrops(cards),
    },
    overlap: [bellWorld(), ...prior].map((other, i) => {
      const before = signatures(other)
      return {
        source: i ? 'recent-' + i : 'Bell',
        sameLaw: Boolean(file.law) && file.law === before.law,
        ...(file.shared.length
          ? { repeatedTriggers: file.shared.filter((k) => before.shared.includes(k)) }
          : {}),
        rules: overlaps(file.abilities, before.abilities),
        scriptPatterns: overlaps(file.patterns, before.patterns),
        builds: overlaps(file.builds, before.builds),
        plans: overlaps(file.plans, before.plans),
        tokens: overlaps(file.tokens, before.tokens),
        titles: overlaps(file.title, before.title),
        lines: overlaps(file.flavor, before.flavor),
        scenes: overlaps(file.scenes, before.scenes),
        assets: overlaps(file.art, before.art),
      }
    }),
  }
}
