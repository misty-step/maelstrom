import type { Mechanic, Signature } from './mechanic'
export const SCHOOLS = ['Ember', 'Tide', 'Bloom', 'Dusk', 'Dawn'] as const
export type School = (typeof SCHOOLS)[number]
export type Rule = 'tide' | 'bloom' | 'embers' | 'echo' | 'mist'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'mythic'
export type Effect = 'burn' | 'heal' | 'draw' | 'grow' | 'frost' | 'siphon' | 'rally' | 'blast'
export type Keyword =
  'Haste' | 'Flying' | 'Guard' | 'Lifesteal' | 'Venom' | 'Trample' | 'Shield' | 'Vigilance'
export type LawReward = 'heal' | 'hour' | 'drain' | 'mill' | 'summon' | 'study' | 'discount'
export type Invocation = LawReward | 'grow' | 'ready'
export interface Card {
  script?: import('./bell/script').Script
  invocation?: Invocation
  bell?: number
  symbols?: School[]
  subtype?: string
  lanes?: string[]
  sheet?: { id: string; tile: number }
  id: string
  name: string
  school: School
  kind: 'creature' | 'spell'
  rarity: Rarity
  cost: number
  power: number
  health: number
  keyword?: Keyword
  effect?: Effect
  amount?: number
  text: string
  art: number
  painting?: 'wonders'
  illustration?: string
  subject?: string
  flavor?: string
  signature?: Signature
  signatureName?: string
}
export interface World {
  bell?: boolean
  extras?: Card[]
  bellLaw?: {
    event:
      | 'raid'
      | 'sale'
      | 'bottle'
      | 'pair'
      | 'inherit'
      | 'loss'
      | 'hit'
      | 'guard'
      | 'craft'
      | 'muster'
      | 'titan'
      | 'solo'
      | 'homecoming'
      | 'response'
    reward: LawReward
  }
  id: string
  name: string
  lore: string
  seed: number
  rule: Rule
  mechanic?: Mechanic
  design?: {
    source: 'model' | 'local'
    commission?: 2
    families?: import('./families').Family[]
    hook?: string
    ruleStory?: string
    motifs: string[]
    style?: string
    illustrators?: string[]
    independentArt?: true
    artVersion?: 2 | 3
    process?: import('./printing').Process
    spot?: string
    lanes?: string[]
    preview?: string[]
    factions?: string[]
  }
  ruleName: string
  ruleText: string
  cards: Card[]
  ideas: string[]
  parents: string[]
}
export const KEYWORDS: Record<Keyword, string> = {
  Haste: 'Can attack on the turn it enters.',
  Flying: 'Only creatures with Flying or Guard can block this.',
  Guard: 'Can block creatures with Flying.',
  Lifesteal: 'Damage dealt by this creature heals you.',
  Venom: 'Any damage this deals to a creature is lethal.',
  Trample: 'Excess combat damage hits the defending player.',
  Shield: 'Prevent the first damage this creature would take.',
  Vigilance: 'Attacking leaves this creature ready to block.',
}
export const RULES: Record<Rule, { name: string; text: string }> = {
  tide: { name: 'Twin Moons', text: 'Each player draws an extra card when their mana rises to 3 or 6.' },
  bloom: { name: 'Heartwood', text: 'The first creature you play each turn gets +1/+1.' },
  embers: { name: 'Starfall', text: 'Your first spell each turn deals 2 extra damage to your opponent.' },
  echo: {
    name: 'Resonance',
    text: 'Draw a card when you play a second card of the same color in a turn. Once per color.',
  },
  mist: { name: 'Silver Veil', text: 'The first creature you play each turn gains Shield.' },
}

/** Fiction is text. The only mechanical input is a validated, bounded set of choices. */
export interface Direction {
  name: string
  lore: string
  motifs: string[]
  factions?: string[]
  mechanic?: Mechanic
}

function dice(seed: number) {
  let state = seed | 0
  const roll = () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = <T>(items: readonly T[]) => items[Math.floor(roll() * items.length)]
  return { pick, roll }
}
type Dice = ReturnType<typeof dice>

// A rule has both a visual motif and a story engine. The offline generator uses
// the same rules and slot distributions as the assisted one.
const stories: Record<Rule, [string, string, string, string][]> = {
  tide: [
    [
      'Bellwater',
      'Pearl',
      'Brine',
      'Each low tide uncovers another floor of the drowned city. Tonight, a light is on in the basement.',
    ],
    [
      'The Ink Sea',
      'Ink',
      'Map',
      'Ships here sail on paper. The last cartographer has drawn a door on the horizon.',
    ],
    [
      'The Blue Vault',
      'Glass',
      'Coral',
      'The sea hangs over the city like a glass ceiling. The first cracks have begun to sing.',
    ],
  ],
  bloom: [
    [
      'The Iron Orchard',
      'Rust',
      'Apple',
      'The old machines have gone to seed. Children are picking tiny brass dragons from the trees.',
    ],
    [
      'The Walking Wood',
      'Briar',
      'Moss',
      'Every winter the forest migrates south. This year it took a sleeping town along.',
    ],
    [
      'Honeyspire',
      'Pollen',
      'Wax',
      'The queen left a crown in every flower. By noon a thousand armies will be on the wing.',
    ],
  ],
  embers: [
    [
      'The Ash Carnival',
      'Soot',
      'Mask',
      'A circus sets up camp inside a volcano. Every night the audience votes on which mountain erupts next.',
    ],
    [
      'The Cinder Atlas',
      'Copper',
      'Char',
      'The stars are falling one by one. Every village has sent a runner to catch the last.',
    ],
    [
      'The Brass Meridian',
      'Brass',
      'Coal',
      'The sun has stopped at noon. A guild of thieves means to steal the key that winds it.',
    ],
  ],
  echo: [
    [
      'The Hollow Choir',
      'Chord',
      'Hymn',
      'The mountains remember every word ever spoken. This morning they began to answer.',
    ],
    [
      'The Mirror March',
      'Mirror',
      'Silver',
      'A second army walks beneath the ice. It has stopped copying the soldiers above it.',
    ],
    [
      'The Endless Library',
      'Quill',
      'Page',
      'Each book holds a future its reader chose against. Someone is tearing out the last pages.',
    ],
  ],
  mist: [
    [
      'The Lantern Isles',
      'Wick',
      'Mist',
      'These islands drift apart at dawn. Only the lamplighters know which bridges still lead home.',
    ],
    [
      'Velvet Hollow',
      'Silk',
      'Moth',
      'Dreams here are sewn into silk. Tonight the weavers have found a loose thread in the sky.',
    ],
    [
      'The Moon Market',
      'Coin',
      'Oath',
      'A ghost can buy one more day here, but only with a memory someone living agrees to forget.',
    ],
  ],
}

const stop = new Set(
  'across after all also and are backs behind between but can create every from has have here how into just like make over our please really set some that the their there these they this through under want when where which who with world would you your'.split(
    ' ',
  ),
)
function motifs(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}]{3,}/gu) || [])
    .filter((word) => word.length <= 12 && !stop.has(word))
    .map((word) => word[0].toUpperCase() + word.slice(1))
}

export function cleanIdeas(ideas: readonly string[]): string[] {
  return ideas
    .slice(0, 8)
    .map((s) =>
      typeof s === 'string'
        ? s
            .replace(/[^\p{L}\p{M}\p{N} .,'’!?-]/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 140)
        : '',
    )
    .filter(Boolean)
}

// Require a concrete connection to each brief. If a model ignores the table,
// keep the players' imagery and let the world rule supply the twist.
export function reflectsTable(direction: Direction, ideas: string[]) {
  const story = (direction.name + ' ' + direction.lore).toLowerCase()
  const groups = ideas.map(motifs).filter((words) => words.length)
  const covered = groups.filter((words) => words.some((word) => story.includes(word.toLowerCase())))
  return covered.length >= Math.min(groups.length, 3)
}

const twists: Record<Rule, string[]> = {
  tide: [
    'By dawn, the second moon has pulled the sea into the sky.',
    'The tide recedes, leaving two sets of footprints for every traveler.',
  ],
  bloom: [
    'When the first seed splits, a sleeping city unfolds from its shell.',
    'A single root has cracked the palace floor. An hour later it wears the crown.',
  ],
  embers: [
    'Tonight, a falling star strikes the great bell and cracks the sky.',
    'At sunset, every hearth sends a fiery bird to the capital.',
  ],
  echo: [
    'Yesterday has started happening again. This time, the children remember.',
    'A voice from the next century has begun answering the bells.',
  ],
  mist: [
    'When the fog lifts, every shadow is wearing a silver mask.',
    'At the first light of day, every door opens onto the same garden.',
  ],
}

function localLore(ideas: string[], rule: Rule, story: string, pick: Dice['pick']) {
  const lines = ideas.map((s) => s.replace(/[.?!]+$/u, '').trim()).filter(Boolean)
  if (!lines.length) return story
  const twist = pick(twists[rule])
  const terms = lines
    .map(motifs)
    .filter((a) => a.length)
    .slice(0, 5)
    .map((a) => a[0])
  if (!terms.length) return story
  const opening =
    lines.length === 1
      ? lines[0][0].toUpperCase() + lines[0].slice(1)
      : lines.length === 2 && lines.join('').length <= 135
        ? 'The two pages of the prophecy read “' + lines[0] + '” and “' + lines[1] + '”'
        : 'The archivists have found a map marked with ' + terms.join(', ')
  return opening + '. ' + twist
}

function chooseSetting(rng: Dice, ideas: string[], parents: World[]) {
  const { pick, roll } = rng
  const inherited = parents.map((p) => p.rule).filter((r) => RULES[r])
  const candidate = Object.keys(stories) as Rule[]
  const lexicon: Record<Rule, RegExp> = {
    tide: /ocean|water|tide|boat|sea\b|ice\b|fish|pirate|deep|sail|ship|flood|sunken|drown/i,
    bloom: /plant|orchard|fruit|green|forest|animal|earth|bird|garden|insect|bloom|fae/i,
    embers: /fire|sun\b|volcan|flame|dragon|storm|meteor|lava|ash\b|clock|metal|machine/i,
    echo: /copy|time\b|mirror|music|echo|bell|book|memory|history|sound|glass|library/i,
    mist: /mist|dusk|fog|ghost|dead|debt|spirit|dream|magic|moon|wolf|snow|night|shad/i,
  }
  const aligned = candidate.filter((rule) => ideas.some((idea) => lexicon[rule].test(idea)))
  const rule =
    inherited.length && roll() < 0.65
      ? pick(inherited)
      : aligned.length && roll() < 0.8
        ? pick(aligned)
        : pick(candidate)
  const [place, a, b, story] = pick(stories[rule])
  // Keep one contribution per seat before taking any extra terms from longer
  // briefs. A family suggesting "clockwork birds" gets both images in the set.
  const themes = [...parents.map((p) => p.name), ...ideas].map(motifs).filter((m) => m.length)
  const roots = [
    ...new Set(themes.map((words) => pick(words.length > 1 ? [words[0], words.at(-1)!] : words))),
  ]
  const landmark = place.replace(/^The /, 'the ')
  const visitor =
    pick([
      'Eri',
      'Sol',
      'Yva',
      'Aev',
      'Avi',
      'Tan',
      'Ily',
      'Ver',
      'Kai',
      'Ysa',
      'Or',
      'Lys',
      'Vel',
      'Nim',
      'Char',
      'An',
    ]) +
    pick(['th', 'rin', 'ara', 'is', 'eth', 'rian', 'an', 'iel', 'wyn', 'enna', 'os', 'elle', 'iah', 'en'])
  const named = roots[0]
  const solo = themes.length === 1 && themes[0].length > 1 ? themes[0] : undefined
  const name = solo
    ? pick([
        solo[0] + ' & ' + solo.at(-1),
        solo[0] + ' of ' + solo.at(-1),
        solo[0] + ' Beyond ' + solo.at(-1),
        solo.length === 2 ? solo.join(' ') : solo[0] + ' and ' + solo.at(-1),
      ])
    : roots.length > 1
      ? pick([
          roots[0] + ' & ' + roots[1],
          roots[0] + ' of ' + roots[1],
          roots[0] + ' Beyond ' + roots[1],
        ])
      : named
        ? pick([
            named + ' Rising',
            'The ' + named + ' Pact',
            named + ' Vale',
            'Echoes of ' + named,
            named + ' Requiem',
            named + ' Crossing',
          ])
        : pick([
            place,
            visitor + ' and ' + landmark,
            visitor + ' of ' + landmark,
            'Beyond ' + landmark,
            'Return to ' + landmark,
            'Winter in ' + landmark,
            'The Fall of ' + landmark,
          ])
  return {
    rule,
    name,
    lore: localLore(ideas, rule, story, dice(visitor.charCodeAt(0) + name.length).pick),
    motifs: [...roots, a, b, ...motifs(place), ...themes.flatMap((terms) => [terms[0], terms.at(-1)!])],
    visitor,
  }
}

const schools: Record<
  School,
  {
    stems: string
    beings: string
    gifts: Keyword[]
    spells: Effect[]
  }
> = {
  Ember: {
    stems: 'Cinder Copper Ember Pyre Flare Scorch Magma Scarlet Soot Brass',
    beings:
      'Fox Scout Phoenix Duelist Ripper Firedrake Alchemist Sentinel Spark Dragoon Sunhawk Archer Oracle Regent Ashwolf Colossus',
    gifts: ['Haste', 'Trample', 'Vigilance'],
    spells: ['burn', 'grow', 'blast', 'rally', 'siphon', 'burn', 'blast'],
  },
  Tide: {
    stems: 'Salt Foam Rime Tidal Pearl Glass Brine Azure Current Coral',
    beings:
      'Otter Diver Wavewing Corsair Snapper Leviathan Seer Warden Wisp Skyrider Osprey Harpooner Siren Admiral Seawolf Titan',
    gifts: ['Flying', 'Guard', 'Shield'],
    spells: ['frost', 'draw', 'burn', 'heal', 'frost', 'draw', 'blast'],
  },
  Bloom: {
    stems: 'Juniper Brier Fern Root Moss Thorn Acorn Ivy Clover Willow',
    beings:
      'Familiar Forager Swiftwing Lancer Greatclaw Wyrm Herbalist Keeper Seedling Cavalier Kite Hunter Dryad Monarch Thornwolf Behemoth',
    gifts: ['Trample', 'Guard', 'Venom'],
    spells: ['grow', 'heal', 'rally', 'draw', 'grow', 'burn', 'rally'],
  },
  Dusk: {
    stems: 'Velvet Gloom Void Shade Raven Ash Veil Hollow Violet Ghost',
    beings:
      'Kit Stalker Nightwing Fencer Prowler Nightwyrm Medium Watcher Wraith Rider Crow Ranger Witch Baron Nightfang Devourer',
    gifts: ['Venom', 'Lifesteal', 'Haste'],
    spells: ['siphon', 'draw', 'frost', 'burn', 'siphon', 'blast', 'burn'],
  },
  Dawn: {
    stems: 'Halo Marble Sun Rose Ivory Opal Gold Radiant Morning White',
    beings:
      'Lightkin Page Cloudwing Knight Lion Skyserpent Priest Shieldbearer Lantern Herald Eagle Bowman Muse Sovereign Hound Archon',
    gifts: ['Vigilance', 'Shield', 'Lifesteal'],
    spells: ['burn', 'heal', 'grow', 'rally', 'draw', 'rally', 'heal'],
  },
}

// Spell titles follow the scene in each illustration. Cards in the same set
// share its vocabulary, while their second word identifies the visible subject.
const spellNouns = [
  ['Arrow', 'Lance', 'Bolt', 'Comet', 'Flare', 'Shard', 'Strike'],
  ['Nectar', 'Draft', 'Extract', 'Elixir', 'Cordial', 'Tonic'],
  ['Storm', 'Tempest', 'Thunder', 'Squall', 'Cyclone', 'Gale'],
  ['Relic', 'Seal', 'Amulet', 'Crown', 'Charm', 'Idol'],
  ['Rite', 'Bargain', 'Invocation', 'Pact', 'Ritual', 'Harvest'],
  ['Flash', 'Rupture', 'Burst', 'Bloom', 'Surge', 'Nova'],
  ['Cascade', 'Reckoning', 'Revelation', 'Deluge', 'Horizon', 'Eclipse'],
]

function spellText(effect: Effect, x: number): string {
  switch (effect) {
    case 'burn':
      return 'Deal ' + x + ' damage to an enemy creature or your opponent.'
    case 'heal':
      return 'Restore ' + x + ' life.'
    case 'draw':
      return 'Draw ' + x + ' cards.'
    case 'grow':
      return 'Give an allied creature +' + x + '/+' + x + '.'
    case 'frost':
      return 'Freeze an enemy creature for ' + x + ' turn' + (x === 1 ? '' : 's') + '.'
    case 'siphon':
      return 'Deal ' + x + ' damage to your opponent and restore ' + x + ' life.'
    case 'rally':
      return 'Give all your creatures +' + x + '/+' + x + '.'
    case 'blast':
      return 'Deal ' + x + ' damage to each enemy creature.'
  }
}

// Low and high versions of each spell. Casting cost and magnitude vary together
// so a small change to the seed cannot produce free board clears or draw loops.
const prices: Record<Effect, [number, number][]> = {
  burn: [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 5],
  ],
  heal: [
    [1, 4],
    [2, 6],
    [3, 8],
    [4, 10],
  ],
  draw: [
    [2, 2],
    [3, 2],
    [4, 3],
    [5, 4],
  ],
  grow: [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ],
  frost: [
    [1, 1],
    [2, 2],
    [3, 3],
  ],
  siphon: [
    [2, 2],
    [3, 3],
    [4, 3],
    [5, 4],
  ],
  rally: [
    [3, 1],
    [4, 1],
    [5, 2],
  ],
  blast: [
    [2, 1],
    [4, 2],
    [6, 3],
  ],
}

const creatureCosts = [1, 2, 2, 3, 4, 6, 3, 4, 1, 3, 4, 2, 5, 4, 3, 7]
const rarities: Rarity[] = [
  'common',
  'common',
  'common',
  'common',
  'common',
  'rare',
  'common',
  'common',
  'common',
  'uncommon',
  'uncommon',
  'uncommon',
  'uncommon',
  'rare',
  'rare',
  'mythic',
  'common',
  'common',
  'common',
  'common',
  'uncommon',
  'uncommon',
  'rare',
]
const giftCost: Record<Keyword, number> = {
  Haste: 1,
  Flying: 1,
  Guard: 0,
  Lifesteal: 2,
  Trample: 0,
  Venom: 1,
  Shield: 2,
  Vigilance: 1,
}

const titles: Record<School, string[]> = {
  Ember: ['the Forge', 'the Red Sun', 'Bright Ruin', 'the Firewell'],
  Tide: ['the Abyss', 'the Maelstrom', 'the Cold Deep', 'the Flood'],
  Bloom: ['the Grove', 'the Long Spring', 'the Wilds', 'the Hunt'],
  Dusk: ['the Dark', 'the Last Gate', 'the Beyond', 'the Eclipse'],
  Dawn: ['the Sky', 'the First Light', 'the Sun', 'the High Court'],
}
const verses: Record<School, string[]> = {
  Ember: [
    '“A spark is a sun in waiting.”',
    '“We walk where the coals are red.”',
    '“Still warm from the mountain.”',
  ],
  Tide: [
    '“Every wave brings a message.”',
    '“The sea keeps its promises.”',
    '“We have no word for shore.”',
  ],
  Bloom: [
    '“Even stones take root here.”',
    '“The forest has a thousand eyes.”',
    '“Spring follows in its steps.”',
  ],
  Dusk: [
    '“It knows the shape of silence.”',
    '“Some doors open only at dusk.”',
    '“Leave a light in the window.”',
  ],
  Dawn: [
    '“The first to see the sunrise.”',
    '“A little light goes a long way.”',
    '“We keep watch until morning.”',
  ],
}

function creature(art: number, school: School, rng: Dice) {
  const { pick, roll } = rng
  const cost = creatureCosts[art] + (art === 5 || art === 12 || art >= 13 ? pick([-1, 0, 0, 1]) : 0)
  const rarity = rarities[art]
  const gifts = schools[school].gifts
  const keyword: Keyword | undefined =
    art === 2 || art === 10
      ? 'Flying'
      : art === 7 || art === 11
        ? 'Guard'
        : art === 9
          ? pick(['Haste', 'Vigilance'])
          : art === 5
            ? pick(['Flying', 'Trample'])
            : art === 15
              ? pick(['Trample', 'Vigilance', 'Flying'])
              : rarity === 'common' && roll() < 0.48
                ? undefined
                : pick(gifts)
  const bonus = rarity === 'mythic' ? 3 : rarity === 'rare' ? 2 : rarity === 'uncommon' ? 1 : 0
  const total = Math.max(2, 2 * cost + 1 + bonus - (keyword ? giftCost[keyword] : 0))
  const bias = art === 7 || art === 11 ? -1 : school === 'Ember' || art === 4 ? 1 : 0
  const base = Math.min(total - 1, Math.max(1, Math.floor(total / 2) + bias + pick([-1, 0, 0, 1])))
  // An early Ember push and a sturdier Bloom line compete with Tide's access
  // to evasive creatures. Natural fliers keep their full stat allotment.
  const power =
    school === 'Ember' && cost === 2 && base < 4
      ? base + 1
      : school === 'Tide' && cost > 2 && keyword === 'Flying' && art !== 2 && art !== 10
        ? Math.max(1, base - 1)
        : base
  const health = total - base + (school === 'Bloom' && cost <= 2 ? 1 : 0)
  const text = keyword ? KEYWORDS[keyword] : verses[school][art % 3]
  return { cost, power, health, keyword, text }
}

function buildCards(seed: number, roots: string[], visitor: string, rng: Dice): Card[] {
  const names = new Set<string>()
  const { pick, roll } = rng
  // A retitle or a failed model call must never change a pack's strength.
  const words = dice(seed ^ 0x93a5e1)
  const cards: Card[] = []
  const central = words.pick(SCHOOLS)
  for (const [index, school] of SCHOOLS.entries()) {
    const { stems, beings, spells } = schools[school]
    const creatures = beings.split(' ')
    if (school === 'Tide' && seed % 4 === 0) creatures[0] = 'Axolotl'
    if (school === 'Ember' && seed % 4 === 2) creatures[0] = 'Kit'
    if (school === 'Dusk' && seed % 4 === 0) creatures[0] = 'Ferret'
    const prefixes = stems.split(' ')
    const kit = [...spells]
    // Shift a few spell roles within a school's slice, keeping its specialties.
    for (const [i, j] of [
      [0, 2],
      [1, 3],
      [4, 5],
    ])
      if (roll() < 0.5) [kit[i], kit[j]] = [kit[j], kit[i]]
    const used = new Set<string>()
    for (const [art, rarity] of rarities.entries()) {
      const effect = kit[art - 16]
      const noun = effect ? words.pick(spellNouns[art - 16]) : creatures[art]
      const cycle = [1, 6, 13, 18, 20].indexOf(art)
      const motif = roots[((cycle >= 0 ? cycle * SCHOOLS.length : art) + index) % roots.length]
      const word =
        (words.roll() < 0.38 || cycle >= 0) && motif !== noun
          ? motif
          : words.pick(prefixes.filter((p) => p !== noun))
      let name = word + ' ' + noun
      if (rarity === 'mythic')
        name =
          school === central
            ? visitor + ', the ' + noun
            : noun + ' of ' + titles[school][(seed + index) % 4]
      if (names.has(name)) name = prefixes.find((p) => !names.has(p + ' ' + noun)) + ' ' + noun
      names.add(name)
      const base = { id: seed.toString(36) + '-' + cards.length.toString(36), name, school, rarity, art }
      if (!effect) {
        cards.push({ ...base, kind: 'creature', ...creature(art, school, rng) })
        continue
      }
      const options = prices[effect].filter(([, x]) => !used.has(effect + x))
      const [cost, amount] =
        rarity === 'rare'
          ? options[options.length - 1]
          : rarity === 'common'
            ? pick(options.slice(0, Math.min(2, options.length)))
            : pick(options)
      used.add(effect + amount)
      cards.push({
        ...base,
        kind: 'spell',
        effect,
        cost,
        amount,
        power: 0,
        health: 0,
        text: spellText(effect, amount),
      })
    }
  }
  return cards
}

export function generateWorld(
  ideas: string[] = [],
  parents: World[] = [],
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
  direction?: Direction,
): World {
  ideas = cleanIdeas(ideas)
  parents = parents.slice(0, 2)
  const rng = dice(seed)
  const setting = chooseSetting(rng, ideas, parents)
  const { name, lore } = direction ?? setting
  const { rule } = setting
  const roots = [...new Set([...(direction?.motifs ?? []), ...setting.motifs])]
  const cards = buildCards(seed, roots, setting.visitor, rng)
  return {
    id: crypto.randomUUID(),
    name,
    lore,
    seed,
    rule,
    ruleName: RULES[rule].name,
    ruleText: RULES[rule].text,
    cards,
    ideas,
    parents: parents.map((parent) => parent.id),
  }
}
