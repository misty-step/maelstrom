import catalog from './themeArt.json'
import { hash } from './gamemasterGame'
import { castOf, one, tokenText } from './bell/words'
import { modifier } from './setwriting'
import type { Card, World } from './world'

const scouts = ['Flying', 'Haste', 'Vigilance', 'Lifesteal'] as const
const guards = [
  { power: 2, health: 2, text: 'A 2/2 creature token.' },
  { power: 3, health: 1, text: 'A 3/1 creature token.' },
  { power: 1, health: 3, keyword: 'Vigilance', text: 'Vigilance.' },
  { power: 2, health: 1, keyword: 'Trample', text: 'Trample.' },
] as const

// The names are fiction. Only these complete, priced profiles can change combat.
export function designTokens(
  w: World,
  motifs: string[],
  proposal: Record<string, unknown> | undefined,
  recent: World[],
) {
  // Family editions already have their printed cast, which may be empty.
  if (w.design?.families?.length) return
  const salt = hash(w.seed, w.ideas.join(' '))
  const pick = <T>(group: readonly T[], key: string) => group[hash(salt, key) % group.length]
  const nouns = motifs
    .map(modifier)
    .filter((m) => m.length <= 13)
    .slice(0, 3)
  const older = recent.slice(0, 2).flatMap((v) => v.extras?.filter((c) => c.bell! > 125) ?? [])
  const parts = [
    ['Talisman', 'Seal', 'Pearl', 'Dial', 'Compass', 'Prism', 'Orbit', 'Charm', 'Mask', 'Pendant'],
    ['Wolf', 'Imp', 'Spirit', 'Sprite', 'Wisp', 'Kite', 'Drake', 'Hawk', 'Cub', 'Fox'],
    ['Giant', 'Guard', 'Knight', 'Golem', 'Keeper', 'Dragon', 'Rider', 'Bear', 'Warden', 'Hound'],
  ]
  const used = new Set(older.map((c) => c.name.toLowerCase()))
  const token = (i: number) => w.extras!.find((c) => c.bell === 126 + i)!
  for (let i = 0; i < 3; i++) {
    const c = token(i)
    const word = Array.isArray(proposal?.tokens) ? proposal.tokens[i] : null
    const valid =
      typeof word === 'string' &&
      word.length <= 22 &&
      (word.includes(' ') || nouns.some((n) => n.toLowerCase() === word.toLowerCase())) &&
      /^\p{L}[\p{L}\p{M}-]+(?: \p{L}[\p{L}\p{M}-]+)?$/u.test(word) &&
      !/\b(?:moths?|hours?|porters?|tokens?|creatures?|artifacts?|null|undefined|bottle|crack)\b/i.test(
        word,
      ) &&
      !used.has(word.toLowerCase())
    const prefix = nouns[(i + salt) % nouns.length] ?? ['Glimmer', 'Veil', 'Drift'][i]
    const noun = pick(
      parts[i].filter((t) => !older.some((c) => c.name.endsWith(' ' + t)) && prefix !== t),
      'noun' + i,
    )
    const local = prefix + ' ' + noun
    c.name = valid
      ? word.replace(/(^| )\p{L}/gu, (l) => l.toUpperCase())
      : used.has(local.toLowerCase())
        ? prefix + ' ' + parts[i].find((t) => !used.has((prefix + ' ' + t).toLowerCase()))!
        : local
    used.add(c.name.toLowerCase())
    c.subtype = i ? c.name + ' token' : 'Artifact token'
  }
  const resource = token(0),
    small = token(1),
    large = token(2)
  const available = scouts.filter((t) => !older.some((c) => c.bell === 127 && c.keyword === t))
  const trait = available.find((t) => t === proposal?.scout) ?? pick(available, 'small')
  small.keyword = trait
  small.text = trait + '.'
  Object.assign(
    large,
    pick(
      guards.filter(
        (g) => !older.some((c) => c.bell === 128 && c.power === g.power && c.health === g.health),
      ),
      'large',
    ),
  )
  const scenes = [
    [
      ['cracking apart to reveal a nested world', 'The fracture was there when we found it.'],
      ['sinking in a cup of boiling silver', 'The last bubbles spell out your name.'],
      ['dangling over a sleeping child from a silver thread', 'Every dream leaves a trace.'],
      ['traded between two gloved hands at a masquerade', 'Neither of them knew what it was worth.'],
    ],
    [
      ['racing its own shadow over a shallow ford', 'The first sign was a ripple in the dust.'],
      ['stealing a single berry from a banquet', 'One less place to set tomorrow.'],
      ['tumbling through a window in a spray of glass', 'The latch was on the wrong side.'],
      ['nesting in the crook of a stone hand', 'The statue has never dared to move.'],
    ],
    [
      ['forcing open a stone gate as crowds scatter', 'A hundred hands had tried that door.'],
      ['shouldering a fallen tree above a crowded footpath', 'Nobody missed the ferry that day.'],
      ['hauling a runaway gondola up a cliff', 'The wind gave up first.'],
      ['unearthing a giant broken mask on a salt flat', 'The face beneath was still awake.'],
    ],
  ]
  for (const [i, c] of [resource, small, large].entries()) {
    const [action, line] = pick(scenes[i], 'story' + i)
    c.subject = c.name + ' ' + action
    c.flavor = line
  }
  const cast = castOf(w)
  for (const c of [...w.cards, resource]) c.text = tokenText(c.text, cast)
  w.ruleText = tokenText(w.ruleText, cast).replace('your small creature token', one(small.name))
}

// Artwork stays one-to-one even without an image reservation. Pick the cast
// before writing names and scenes, so the fallback and the brief share a subject.
const paintings = catalog.map((a) => ({
  ...a,
  words: (a.subject.toLowerCase() + ' ' + a.tags).split(' '),
  subjectWords: a.subject.toLowerCase().split(/[^a-z]+/),
}))
const related = new Map(
  Object.entries({
    pup: ['wolf', 'hound', 'dog'],
    hound: ['wolf', 'dog'],
    kitten: ['cat'],
    whelp: ['drake', 'dragon', 'wolf'],
    sentry: ['knight', 'guard', 'guardian'],
    brute: ['giant', 'troll', 'ogre'],
    scout: ['ranger', 'tracker'],
    shard: ['gem', 'crystal', 'prism'],
    coin: ['dial', 'talisman', 'seal'],
    seed: ['lotus', 'pearl', 'gem'],
  }),
)
const pool = new Map<string, typeof paintings>()
for (const p of paintings) {
  const id = p.kind
  if (!pool.has(id)) pool.set(id, [])
  pool.get(id)!.push(p)
}
export function castLibrary(w: World, motifs: string[], recent: World[]) {
  // The archive supplies fallback prints. Keep authored subjects and types
  // intact so subsequent commissions still see the Game Master's own briefs.
  const authored = !!w.cards[0]?.script
  const avoided = new Set(
    recent
      .slice(0, 2)
      .flatMap((v) => [...v.cards, ...(v.extras ?? [])])
      .filter((c) => !c.sheet)
      .map((c) => c.illustration),
  )
  const used = new Set<string>(),
    subjects = new Set<string>()
  const keywords = new Set(motifs.map((s) => modifier(s).toLowerCase()))
  const salt = hash(w.seed, w.ideas.join(' '))
  const order = (c: Card) => (c.bell! > 125 ? 0 : c.rarity === 'mythic' ? 1 : c.invocation ? 2 : 3)
  const cards = [...w.cards, ...w.extras!].sort((a, b) => order(a) - order(b))
  for (const c of cards) {
    const id = c.bell!
    if (id <= 125 && id % 25 === 0) {
      const options = Array.from(
        { length: 4 },
        (_, i) => c.school.toLowerCase() + ((hash(salt, 'land' + id) + i) % 4) + '-23',
      )
      c.illustration = options.find((art) => !avoided.has(art)) ?? options[0]
      if (!authored) c.subject = 'unbroken landscape'
      continue
    }
    const legend = c.subtype?.startsWith('Legendary')
    const kind =
      c.kind === 'creature'
        ? legend
          ? 'legend'
          : 'creature'
        : c.subtype?.includes('Artifact')
          ? 'artifact'
          : 'spell'
    const role = kind === 'creature' || kind === 'legend'
    const flying = c.text.includes('Flying')
    const noun = c.name.toLowerCase().split(' ').at(-1)!
    let best = -Infinity,
      art: (typeof paintings)[number] | undefined
    // Reserve close subject matches for their authored characters, even when a
    // matching painting lives in another school or the other creature pool.
    const species =
      c.script && role
        ? (c.subtype ?? '')
            .toLowerCase()
            .split(/[^a-z]+/)
            .filter((w) => w.length > 2 && w !== 'legendary')
        : []
    const scene = c.script
      ? new Set(
          (c.name + ' ' + c.subject)
            .toLowerCase()
            .split(/[^a-z]+/)
            .filter((w) => w.length > 3),
        )
      : null
    const candidates = species.length
      ? [...pool.get('creature')!, ...pool.get('legend')!]
      : pool.get(kind)!
    for (const p of candidates) {
      if (
        used.has(p.id) ||
        (p.words.some((t) => /^moths?$/.test(t)) && !keywords.has('moth')) ||
        (p.words.some((t) => /^hours?$/.test(t)) && !keywords.has('hour'))
      )
        continue
      const airborne = /\b(wing|wings|winged|flying|fly|bird|angel|sky|soaring)\b/.test(p.tags)
      const fit =
        (species.length && p.subjectWords.includes(species[0])
          ? 150
          : species.some((w) => p.subjectWords.includes(w))
            ? 65
            : species.some((w) => p.words.includes(w))
              ? 38
              : 0) +
        (scene ? p.words.filter((w) => scene.has(w)).length * 10 + (p.kind === kind ? 9 : 0) : 0) +
        (p.school === c.school ? 6 : 0) +
        (role && flying === airborne ? 6 : 0) +
        (p.words.some((k) => keywords.has(k)) ? 10 : 0) +
        (id < 126
          ? 0
          : p.words.includes(noun)
            ? 80
            : related.get(noun)?.some((t) => p.words.includes(t))
              ? 39
              : 0) -
        (avoided.has(p.id) ? 35 : 0) -
        (subjects.has(p.subject) ? 16 : 0) +
        (hash(salt + id, p.id) / 0x100000000) * 9
      if (fit > best) {
        best = fit
        art = p
      }
    }
    // An authored file can have more artifacts or legends than a single gallery.
    if (!art && c.script) art = paintings.find((p) => !used.has(p.id))
    if (!art) throw Error('No distinct illustration for ' + id)
    c.illustration = art.id
    used.add(art.id)
    subjects.add(art.subject)
    if (authored || id > 125) continue
    c.subject = art.subject
    if (role) c.subtype = (legend ? 'Legendary · ' : '') + art.subject
  }
}
