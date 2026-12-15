import { SCHOOLS, type World, type Card, type Keyword } from './world'

type Law = NonNullable<World['bellLaw']>
type Trigger = Law['event']
type Reward = Law['reward']

// The author can compose events and payouts but cannot change prices, timing,
// scope, target handling or code. Only executable events belong in this list.
export const events = {
  raid: 'attack with at least two creatures',
  sale: 'sacrifice one or more permanents',
  bottle: 'bottle one or more Hours',
  pair: 'cast your second spell of the turn',
  inherit: 'put a +1/+1 counter on a creature',
  loss: 'lose a creature you control to death',
  hit: 'deal combat damage to your opponent',
} as const
export const rewards = {
  heal: 'gain 2 life',
  hour: 'bottle 1',
  drain: 'your opponent loses 1 life',
  mill: 'put the top two cards of your deck into your graveyard',
} as const

const motifs: Record<Trigger, [RegExp, string]> = {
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
    ['Stampede', 'Bank Hours to push through blockers with Trample', 'Trample'],
    ['Surprise', 'Spend your Hours on a threat that attacks at once', 'Haste'],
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
    ['Vault', 'Bank an Hour behind a vigilant defender', 'Vigilance'],
    ['Canopy', 'Fund evasive threats with Hours', 'Flying'],
  ],
  TD: [
    ['Salvage', 'Trade Venom creatures and recover them', 'Venom'],
    ['Dredge', 'Regain life while you mine your graveyard', 'Lifesteal'],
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
) {
  const all = Object.keys(events) as Trigger[]
  const cues = all.filter((t) => motifs[t][0].test(brief))
  const options = cues.length ? cues : all
  const event = choice(all, proposal?.event, options[hash(seed, brief) % options.length])
  const payouts = Object.keys(rewards) as Reward[]
  // Breaking an Hour must never replenish the next payment. Bottling must
  // never pay for itself. No infinite loops even if the turn limit changes.
  const allowed = payouts.filter((r) => r !== 'hour' || (event !== 'sale' && event !== 'bottle'))
  const reward = choice(allowed, proposal?.reward, allowed[hash(seed, event) % allowed.length])
  const when = event === 'loss' ? 'a creature you control dies' : 'you ' + events[event]
  const verb = reward === 'drain' ? rewards[reward] : 'you ' + rewards[reward]
  return {
    law: { event, reward },
    title: motifs[event][1],
    text: 'Each turn, the first time ' + when + ', ' + verb + '.',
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
