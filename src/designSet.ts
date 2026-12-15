import {
  conditions,
  mechanicText,
  rewards,
  timings,
  type Mechanic,
  type Signature,
  type Timing,
  type Condition,
  type Reward,
} from './mechanic'
import { modifier, themeTerms } from './setwriting'
import { SCHOOLS, type Card, type Direction, type World } from './world'

// A model can propose a design. The same composer handles offline games, a
// malformed proposal, and repeated proposals from the player's recent sets.
const triggers: Record<Timing, RegExp> = {
  land: /land|city|cities|giant|grow|garden|island|trav[ae]|earth|seed|harvest|forest|mountain|ocean|tide|flood|map|explor|road|ship/i,
  enter:
    /born|birth|hatch|arriv|summon|family|critter|animal|swarm|folk|beast|market|cook|bak|feast|party/i,
  spell:
    /magic|potion|alchem|library|librar|invent|scient|book|ink|wizard|recipe|song|poet|school|lightning|ritual|perform|symphon|orchestra/i,
  attack:
    /race|dash|speed|chas|wild|pirate|storm|volcan|warrior|raider|rebel|duel|dragon|fire|hunt|thief|steal|march|burn/i,
  block:
    /ice|snow|guard|protect|keep|castle|defend|fort|shield|wall|sleep|shelter|sanct|winter|mountain/i,
  fall: /dead|death|grave|ghost|sacrif|decay|ash|bone|ruin|spirit|lost|rot\b|buried|mushroom|autumn|haunt/i,
  answer:
    /reply|answer|mirror|whisper|secret|spy|shadow|reflect|riddle|trick|dream|puzzle|oracle|surpris|echo/i,
  second:
    /time|clock|machine|twin|copy|music|danc|gear|echo|choir|orchestra|sing|trade|pair|double|repeat|rhythm|loop/i,
}
const gates: Record<Condition, RegExp> = {
  always: /every|endless|eternal|always/,
  company: /swarm|crew|crowd|famil|friend|hive|city|cities|party|army|pair|tribe|village|many/,
  diverse: /rainbow|travel|different|mix|cross|two|twin|union|alliance|prism|trade|color|meet/,
  behind: /lost|last|tiny|small|surviv|fight|rescue|lone|hunted|rebel|defend|hope/,
  rich: /vast|empire|tower|giant|treasure|gold|kingdom|ancient|dragon|mountain|harvest/,
  grave: /bone|die|dead|ghost|spirit|ash|past|memory|grave|lost|ruin|decay|fall/,
}
const prizes: Record<Reward, RegExp> = {
  draw: /knowledge|story|book|learn|library|librar|discover|map|invent|machine|clock|read|star|dream|memory|secret|sky|explor/,
  spark: /fire|storm|flame|spark|lightning|war|sun|spell|lava|fight|explod|burn|metal|race/,
  drain: /vampire|life|blood|steal|pirate|hunt|dark|haunt|shadow|ghost|curse|death|night|thief|moon/,
  mend: /flower|bloom|plant|green|heal|feast|food|cook|chef|bak|forest|grow|garden|fruit|bread|honey|rescue/,
}
const names: Record<Timing, string[]> = {
  land: ['Passage', 'Pilgrimage', 'Trek', 'Migration'],
  enter: ['Arrival', 'Welcome', 'Gathering', 'Procession'],
  spell: ['Rite', 'Invocation', 'Craft', 'Formula'],
  attack: ['Rush', 'Charge', 'Pursuit', 'Raid'],
  block: ['Watch', 'Vigil', 'Bastion', 'Shelter'],
  fall: ['Wake', 'Afterlife', 'Remembrance', 'Elegy'],
  answer: ['Refrain', 'Reversal', 'Reply', 'Reflection'],
  second: ['Chorus', 'Duet', 'Cadence', 'Rhythm'],
}
function pick<T>(list: readonly T[], seed: number) {
  return list[(seed >>> 0) % list.length]
}
function matches<T extends string>(values: readonly T[], patterns: Record<T, RegExp>, text: string) {
  return values.filter((k) => patterns[k].test(text))
}
export function sameMechanic(a: Mechanic, b: Mechanic) {
  return a.timing === b.timing && a.condition === b.condition && a.reward === b.reward
}
// Offer the model a fresh set of decisions without sharing any names, prompts
// or card text from earlier games. The server also checks returned mechanics.
export function designChoices(ideas: string[], recent: Mechanic[]) {
  const text = ideas.join(' ').toLowerCase()
  const available = timings.filter((t) => !recent.slice(0, 2).some((r) => r.timing === t))
  const payouts = rewards.filter((r) => r !== recent[0]?.reward)
  return {
    timings: available,
    rewards: payouts,
    cues: {
      timing: matches(available, triggers, text),
      condition: matches(conditions, gates, text),
      reward: matches(payouts, prizes, text),
    },
  }
}
function compose(world: World, roots: string[], recent: Mechanic[], proposed?: Mechanic): Mechanic {
  const { seed } = world
  const text = (world.ideas.length ? world.ideas : [world.name, ...roots]).join(' ').toLowerCase()
  const actions = matches(timings, triggers, text)
  const choices = matches(conditions, gates, text)
  const benefits = matches(rewards, prizes, text)
  const fresh = actions.filter((t) => !recent.slice(0, 2).some((r) => r.timing === t))
  const timing = proposed?.timing ?? pick(fresh.length ? fresh : actions.length ? actions : timings, seed)
  // Keep the action that carries the theme, but let related sets ask
  // different deck-building questions. No exact repeats in recent history.
  const terms = themeTerms(world.ideas)
  const rootsForName = (terms.length ? terms : roots).filter((t) => /^\p{L}[\p{L}\p{M}]{1,13}$/u.test(t))
  const root = modifier(pick(rootsForName, seed >>> 7) || 'Star')
  const noun = pick(
    names[timing].filter((n) => n !== root),
    seed >>> 12,
  )
  const name = proposed?.name ?? root + ' ' + noun
  const preferred =
    proposed?.condition ??
    pick(
      choices.length
        ? choices
        : timing === 'answer' || timing === 'second'
          ? (['always'] as const)
          : conditions,
      seed >>> 13,
    )
  const freshPayoffs = benefits.filter((v) => v !== recent[0]?.reward)
  const alternatives = rewards.filter((v) => v !== recent[0]?.reward)
  const reward = proposed?.reward ?? pick(freshPayoffs.length ? freshPayoffs : alternatives, seed >>> 19)
  const options: Mechanic[] = []
  for (const condition of new Set([preferred, ...choices, ...conditions]))
    for (const payoff of new Set([reward, ...benefits, ...rewards])) {
      const option = { name, timing, condition, reward: payoff }
      if (!recent.some((m) => sameMechanic(m, option))) options.push(option)
    }
  const chosen = options.find((opt) => opt.reward === reward) ??
    options[0] ?? { name, timing, condition: preferred, reward }
  if (recent.some((m) => m.name === name)) {
    const alternatives = [...names[timing], 'Oath', 'Pact', 'Call', 'Festival', 'Legacy']
      .filter((n) => n !== root)
      .map((noun) => root + ' ' + noun)
    chosen.name = alternatives.find((n) => !recent.some((m) => m.name === n)) ?? name
  }
  return chosen
}

const talents: Record<Card['school'], Signature[]> = {
  Ember: ['spark', 'grow', 'ward'],
  Tide: ['ward', 'mend', 'grow'],
  Bloom: ['grow', 'mend', 'ward'],
  Dusk: ['spark', 'mend', 'grow'],
  Dawn: ['ward', 'mend', 'spark'],
}

export function designSet(
  base: World,
  roots: string[],
  recent: Mechanic[],
  direction?: Direction,
): World {
  const mechanic = compose(base, roots, recent, direction?.mechanic)
  const cards = base.cards.slice()
  // Each school gets two common and two uncommon build-arounds plus a
  // legend. The creatures are part of the normal curve and rarity sheet.
  for (const [i, school] of SCHOOLS.entries()) {
    const roll = Math.imul(base.seed ^ (i + 1), 0x9e3779b1) >>> 0
    const creatures = cards.filter((c) => c.school === school && c.kind === 'creature')
    const selected = [
      pick([0, 1, 2, 8], roll >>> 13),
      pick([3, 4, 6, 7], roll >>> 7),
      pick([9, 11], roll >>> 21),
      pick([10, 12], roll >>> 25),
      15,
    ]
    for (const [n, slot] of selected.entries()) {
      const c = creatures.find((c) => c.art === slot)!
      const pool = talents[school].filter((t) => !(t === 'ward' && c.keyword === 'Shield'))
      const signature = pick(pool, n + (roll >>> 10) + timings.indexOf(mechanic.timing))
      // Trade one point of printed power on larger bodies for repeatable value.
      const power = c.cost >= 3 && c.power >= 2 ? c.power - 1 : c.power
      cards[cards.indexOf(c)] = { ...c, power, signature, signatureName: mechanic.name }
    }
  }
  return {
    ...base,
    cards,
    mechanic,
    ruleName: mechanic.name,
    ruleText: mechanicText(mechanic),
    design: {
      source: direction?.mechanic ? 'model' : 'local',
      motifs: roots,
      factions: direction?.factions,
    },
  }
}
