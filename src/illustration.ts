import catalog from './themeArt.json'
import { printId } from './prints'
import { type Card, type World, SCHOOLS } from './world'

// Within a slot every painting has the right role and silhouette, e.g.
// a flyer stays airborne and a relic is always an object. Tags describe
// the actual painting, not a name from a previously generated world.
function words(text: string) {
  return (text.toLowerCase().match(/[\p{L}]{3,}/gu) || []).map((word) =>
    word.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'),
  )
}
const neighbors = [
  'ocean water sea flood island tide ship whale fish jellyfish diver underwater waves sail pirate port coast',
  'clockwork time mechanism clock gear machine brass copper metal inventor workshop steam',
  'ghost haunted spirit memory night dream nightmare shade lost moon shadow phantom mist',
  'star constellation cosmic sky planet galaxy space astronomy celestial moon nebula',
  'castle giant city kingdom tower stone village walking mountain wall fortress citadel titan',
  'chef pastry food soup baker baking kitchen feast fruit bread cake cook vegetable harvest',
  'bird feather flying wing sky wind cloud floating sail airship pirate aviator',
  'animal fox otter mouse frog cat wolf familiar tiny fur pet critter squirrel',
  'music song choir singing bell horn dance festival opera performance theatre parade',
  'king queen royal court crown throne palace prince princess knight armor',
  'garden flower bloom forest leaf green wood moss jungle vine root tree plant',
  'ice winter cold snow frost frozen polar penguin glacier',
  'library book memory map scroll letter writer librarian ink oracle',
  'lava volcano flame ember fire dragon sun smoke ash burning heat',
].map(words)
const slots = Array.from(
  { length: 23 },
  () =>
    [] as {
      id: string
      subject: string
      school: string
      tags: string[]
      salt: number
    }[],
)
for (const [i, entry] of catalog.entries()) {
  const slot = Number(entry.id.split('-').at(-1))
  slots[slot].push({ ...entry, tags: words(entry.tags), salt: Math.imul(i + 1, 0x9e3779b1) })
}

function associations(world: World) {
  const focus = new Set(words((world.ideas.length ? world.ideas : [world.name]).join(' ')))
  const context = new Set(
    words([world.name, ...(world.design?.motifs ?? []), ...(world.design?.factions ?? [])].join(' ')),
  )
  const related = new Set(
    neighbors.filter((group) => group.some((w) => focus.has(w) || context.has(w))).flat(),
  )
  return (tags: string[]) => {
    let hits = 0
    for (const word of new Set(tags))
      hits += focus.has(word) ? 14 : context.has(word) ? 6 : related.has(word) ? 1.5 : 0
    return Math.min(hits, 44)
  }
}

// Reserve the strongest thematic matches for signature cards and legends.
// New drafts of a saved set bypass this function and retain the exact prints.
export function illustrate(world: World, recent: World[] = []): World {
  const lastSeen = new Map<string, number>()
  for (const [i, w] of recent.slice(0, 4).entries()) {
    for (const c of w.cards) {
      const id = printId(c)
      if (!lastSeen.has(id)) lastSeen.set(id, (4 - i) * 100)
    }
  }
  const used = new Set<string>()
  const matches: { card: Card; affinity: number }[] = []
  const score = associations(world)
  const cards = world.cards.slice()
  for (const [slot, group] of slots.entries()) {
    const order = cards
      .map((c, i) => [c, i] as const)
      .filter(([c]) => c.art === slot)
      .sort(([a], [b]) => Number(!!b.signature) - Number(!!a.signature))
    const options = group.map((p) => ({ ...p, affinity: score(p.tags) }))
    for (const [card, i] of order) {
      let best = -Infinity,
        choice
      const schoolIndex = SCHOOLS.indexOf(card.school)
      for (const p of options) {
        if (used.has(p.id)) continue
        let mix = world.seed ^ p.salt ^ Math.imul(0x5bd1e995, schoolIndex + 1)
        mix = Math.imul(mix ^ (mix >>> 16), 0x7feb352d)
        const tie = (mix >>> 0) / 4294967296
        const fit =
          (p.school === card.school ? 15 : 0) +
          p.affinity * (card.signature ? 1.5 : 1) +
          tie * 5 -
          (lastSeen.get(p.id) ?? 0)
        if (fit > best) {
          best = fit
          choice = p
        }
      }
      if (!choice) throw Error('Missing art for a card slot.')
      used.add(choice.id)
      cards[i] = { ...card, illustration: choice.id, subject: choice.subject }
      matches.push({ card: cards[i], affinity: choice.affinity + (best % 1) })
    }
  }
  if (!world.design) return { ...world, cards }
  // The reveal is the first impression of the player's idea. Lead with the
  // best matching legend, then two different schools and a contrasting ability.
  const byTheme = matches.sort((a, b) => b.affinity - a.affinity).map((m) => m.card)
  const center = byTheme.find((c) => c.rarity === 'mythic')!
  const left = byTheme.find((c) => c.kind === 'spell' && c.school !== center.school)!
  const right = byTheme.find(
    (c) =>
      c.kind === 'creature' &&
      c.rarity !== 'mythic' &&
      c.keyword !== center.keyword &&
      c.school !== center.school &&
      c.school !== left.school,
  )!
  const preview = [left.id, center.id, right.id]
  return { ...world, cards, design: { ...world.design, preview } }
}
