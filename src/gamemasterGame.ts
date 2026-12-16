import { outcomes, invocationText } from './bell/words'
import type { Invocation } from './world'
import { SCHOOLS, type World, type Card, type Keyword } from './world'

type Law = NonNullable<World['bellLaw']>
type Trigger = Law['event']
type Reward = Law['reward']

// The author can compose events and payouts but cannot change prices, timing,
// scope, target handling or code. Only executable events belong in this list.
export const events = {
  solo: 'attack with exactly one creature',
  homecoming: 'have a nontoken creature you control returned from play to its owner’s hand',
  response: 'cast a spell during your opponent’s turn',
  raid: 'attack with at least two creatures',
  sale: 'sacrifice one or more permanents',
  bottle: 'bottle one or more Hours',
  pair: 'cast your second spell of the turn',
  inherit: 'put a +1/+1 counter on a creature',
  loss: 'lose a creature you control to death',
  hit: 'deal combat damage to your opponent',
  guard: 'block with a creature',
  craft: 'cast a noncreature spell',
  muster: 'create one or more creature tokens',
  titan: 'have a creature with power 4 or greater enter under your control',
} as const
export const rewards = {
  heal: outcomes.heal,
  hour: outcomes.hour,
  drain: outcomes.drain,
  mill: outcomes.mill,
  summon: 'create your small creature token',
  study: outcomes.study,
  discount: outcomes.discount,
} as const

const motifs: Record<Trigger, [RegExp, string]> = {
  solo: [/solo|alone|solitary|hermit|lone|champion/i, 'Solitude'],
  homecoming: [/return|retreat|journey home|rebuild|refuge|rescue/i, 'Reunion'],
  response: [/ambush|reaction|interrupt|surprise|intercept/i, 'Intervention'],
  guard: [/guard|protect|wall|fort|peace|defen|shield|keeper|ward/i, 'Sanctum'],
  craft: [/book|ink|paint|artis|writ|librar|magic|spell|invent|craft/i, 'Inscription'],
  muster: [/swarm|egg|hatch|spawn|colony|hive|crew|copy|factory|rabbit/i, 'Assembly'],
  titan: [/giant|coloss|dragon|whale|titans?|vast|mountain|monument/i, 'Awakening'],
  raid: [/parad|army|band|horde|fleet|caravan|pack|train|migrat|sail|travel|journey/i, 'Procession'],
  sale: [/trad|bargain|sell|market|merchant|coin|shop|thief|thieves|pirate|steal|deal/i, 'Tribute'],
  bottle: [/time|glass|bottl|memory|clock|harvest|sun|star|cook|baker|honey|collect/i, 'Reserve'],
  pair: [/echo|mirr|doubl|twin|music|song|sing|duet|choir|dance|choir|rhyme|twice/i, 'Refrain'],
  inherit: [/garden|plant|tree|forest|grow|fung|mushroom|robot|build|repair|inherit/i, 'Graft'],
  loss: [/haunt|ghost|grav|undead|death|die|bone|mourn|soul|shadow|spirit|decay|ruin/i, 'Afterlife'],
  hit: [/hunting|battle|war|raid|race|win|crash|strike|rival|combat|monster|fight/i, 'Breakthrough'],
}

type Route = [name: string, plan: string, gift: Exclude<Keyword, 'Guard'>]
// Two different build-arounds for each signpost. Each route buys a trait
// on cards shared with other decks, changing picks outside its own colors.
export const routes: Record<string, [Route, Route]> = {
  ET: [
    ['Slipstream', 'Fly over the blocker with your second spell ready', 'Flying'],
    ['Tempo', 'Race with Haste and two cheap spells', 'Haste'],
  ],
  EB: [
    ['Stampede', 'Bank mana to push through blockers with Trample', 'Trample'],
    ['Surprise', 'Spend banked mana on a threat that attacks at once', 'Haste'],
  ],
  ED: [
    ['Tithe', 'Trade off Venom creatures to feed sacrifices', 'Venom'],
    ['Leech', 'Race with Lifesteal and damage from sacrifices', 'Lifesteal'],
  ],
  EA: [
    ['Convoy', 'Attack in a crowd and keep blockers ready', 'Vigilance'],
    ['Charge', 'Rush a third attacker into the fray', 'Haste'],
  ],
  TB: [
    ['Vault', 'Bank mana behind a vigilant defender', 'Vigilance'],
    ['Canopy', 'Fund evasive threats with banked mana', 'Flying'],
  ],
  TD: [
    ['Salvage', 'Trade Venom creatures and recover them', 'Venom'],
    ['Dredge', 'Regain life while you mine your discard pile', 'Lifesteal'],
  ],
  TA: [
    ['Shelter', 'Rescue fliers and replay their entry effects', 'Flying'],
    ['Sentry', 'Attack and leave a vigilant creature to rescue', 'Vigilance'],
  ],
  BD: [
    ['Succession', 'Send inherited counters through with Trample', 'Trample'],
    ['Legacy', 'Trade Venom creatures to leave counters behind', 'Venom'],
  ],
  BA: [
    ['Aerie', 'Lift counters onto evasive creatures', 'Flying'],
    ['Citadel', 'Grow vigilant creatures to rule both turns', 'Vigilance'],
  ],
  DA: [
    ['Sanctuary', 'Outlast the opponent with Lifesteal and dying tokens', 'Lifesteal'],
    ['Vigil', 'Hold the ground while your disposable tokens attack', 'Vigilance'],
  ],
}

function choice<T>(values: T[], v: unknown, fallback: T): T {
  return values.find((option) => option === v) ?? fallback
}

// Introduce a little texture even in local games with the same suggestions.
// A different suggestion also changes the mechanical draft at a fixed seed.
export function hash(seed: number, s: string) {
  let h = seed | 0
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h ^ (h >>> 16)) >>> 0
}

export function composeLaw(
  brief: string,
  seed: number,
  proposal?: { event?: unknown; reward?: unknown },
  recent: World[] = [],
) {
  const all = (Object.keys(events) as Trigger[]).filter(
    (t) => !recent.slice(0, 2).some((w) => w.bellLaw?.event === t),
  )
  const cues = all.filter((t) => motifs[t][0].test(brief))
  // A cue is a preference. Even a single strong motif admits more than one play style.
  const options = [...cues, ...cues, all[hash(seed, 'wildcard:' + brief) % all.length]]
  const event = choice(all, proposal?.event, options[hash(seed, brief) % options.length])
  const payouts = Object.keys(rewards) as Reward[]
  // Breaking an Hour must never replenish the next payment. Bottling must
  // never pay for itself. No infinite loops even if the turn limit changes.
  const allowed = payouts.filter((r) => legalReward(event, r))
  const reward = choice(allowed, proposal?.reward, allowed[hash(seed, event + brief) % allowed.length])
  const when = event === 'loss' ? 'a creature you control dies' : 'you ' + events[event]
  const verb = reward === 'drain' || reward === 'discount' ? rewards[reward] : 'you ' + rewards[reward]
  return {
    law: { event, reward },
    title: motifs[event][1],
    text: 'The first time each turn ' + when + ', ' + verb + '.',
  }
}

function schoolCreatures(world: World, school: string, code: string, trait: Keyword) {
  const candidates = world.cards.filter(
    (c) =>
      c.kind === 'creature' &&
      c.school === school &&
      c.lanes?.includes(code) &&
      !c.keyword &&
      !c.text.includes(trait) &&
      c.power + c.health >= 4 &&
      !c.subtype?.includes('Legendary') &&
      c.rarity !== 'rare' &&
      !(trait === 'Flying' && c.text.includes('Reach')) &&
      !(trait === 'Venom' && c.text.includes('Trample')),
  )
  const rank = (c: Card) => hash(world.seed, code + c.bell)
  return candidates.sort((a, b) => rank(a) - rank(b))
}

function buyTrait(c: Card, gift: Keyword) {
  // Pay in stats. Never shrink either side of a body to zero.
  if (c.power > 1 && (c.power >= c.health || gift === 'Venom')) c.power--
  else c.health--
  c.keyword = gift
  c.text = gift + '. ' + c.text
}

// Exchange a point on the curve between two creatures of equal rarity.
// Keep the same cost histogram and the same total stats for every school.
function exchange(world: World, school: string, rarity: string) {
  const pool = world.cards.filter(
    (c) =>
      c.kind === 'creature' &&
      !c.keyword &&
      c.school === school &&
      c.rarity === rarity &&
      !c.subtype?.includes('Legendary'),
  )
  const rank = (c: Card) => hash(world.seed, 'curve' + c.bell)
  pool.sort((a, b) => rank(a) - rank(b))
  const expensive = pool.find(
    (c) => c.cost >= 3 && c.power >= 2 && c.health >= 2 && pool.some((b) => b.cost === c.cost - 1),
  )
  const cheap = pool.find((c) => expensive && c.cost === expensive.cost - 1)
  if (!cheap || !expensive) return
  cheap.cost++
  cheap.power++
  cheap.health++
  expensive.cost--
  expensive.power--
  expensive.health--
}

const letters = 'ETBDA'
export function buildRoutes(world: World, suggestions: unknown, salt: number) {
  const lanes: string[] = []
  const featured: Card[] = []
  for (const [code, paths] of Object.entries(routes)) {
    const secondary = Array.isArray(suggestions)
      ? suggestions.includes(paths[1][0])
      : (hash(salt, code) & 1) === 1
    const [, plan, gift] = paths[secondary ? 1 : 0]
    lanes.push(code + ' · ' + plan)
    for (const ch of code) {
      const candidate = schoolCreatures(world, SCHOOLS[letters.indexOf(ch)], code, gift)[0]
      if (!candidate) continue
      buyTrait(candidate, gift)
      featured.push(candidate)
    }
  }
  for (const school of SCHOOLS) {
    exchange(world, school, 'common')
    exchange(world, school, 'uncommon')
  }
  const lead = featured[salt % featured.length] ?? world.cards[0]
  const legend = world.cards.find((c) => c.rarity === 'mythic' && c.school !== lead.school)!
  const sign = world.cards.find(
    (c) => c.symbols?.length === 2 && c.symbols.includes(lead.school) && new Set(c.symbols).size === 2,
  )!
  return { lanes, preview: [lead.id, legend.id, sign.id] }
}

export function legalReward(event: Trigger, r: Invocation) {
  if (r === 'hour') return event !== 'sale' && event !== 'bottle'
  if (r === 'summon') return event !== 'muster'
  return true
}

const alternatives: Record<string, Invocation[]> = {
  Ember: ['ready', 'discount', 'grow', 'drain', 'hour'],
  Tide: ['study', 'ready', 'hour', 'summon', 'discount'],
  Bloom: ['grow', 'hour', 'ready', 'summon', 'heal'],
  Dusk: ['drain', 'summon', 'study', 'grow', 'hour'],
  Dawn: ['heal', 'ready', 'summon', 'grow', 'study'],
}

// Three different opportunities per school, including an accessible common.
// Choose recipients after costing so their printed keyword and original ability still fit.
export function buildInvocations(w: World, preferences: unknown) {
  const { event, reward } = w.bellLaw!
  const examples: Card[] = []
  for (const [i, school] of SCHOOLS.entries()) {
    const picks = alternatives[school].filter((id) => id !== reward && legalReward(event, id))
    const preferred = Array.isArray(preferences) ? preferences[i] : undefined
    picks.sort(
      (a, b) =>
        Number(b === preferred) - Number(a === preferred) ||
        hash(w.seed, school + a) - hash(w.seed, school + b),
    )
    const pool = w.cards.filter(
      (c) => c.kind === 'creature' && c.school === school && !c.subtype?.startsWith('Legendary'),
    )
    const rank = (c: Card) => c.text.length + (hash(w.seed, 'invocation' + c.bell) % 64)
    pool.sort((a, b) => rank(a) - rank(b))
    for (const [j, invocation] of picks.slice(0, 3).entries()) {
      const card = pool.find((c) => !c.invocation && (j !== 0 || c.rarity === 'common'))!
      card.invocation = invocation
      card.text = invocationText(card, w) + ' ' + card.text
      if (!j) examples.push(card)
    }
  }
  const lead = examples[hash(w.seed, event) % examples.length]
  w.design!.preview = [lead.id, ...w.design!.preview!.filter((id) => id !== lead.id).slice(-2)]
}
