import { color } from '../colors'
import { cardType } from '../edition'
import { creatureOnly, familyText, familyTriggers } from '../families'
import type { Card, World } from '../world'
import type { Event, Item, Option, Ref, Side, Unit } from './model'
import type { Game } from './runtime'
import { castOf, discountText, one, type Cast } from './words'

export const scriptGuide = (
  storage: boolean,
) => `Case-insensitive. A creature may have up to two keywords and two abilities separated by ; eg Flying;hit:draw or Haste;attack:burn2;die:summon. A keyword alone is fine. Artifact and Enchantment use one or two abilities eg second:grow;exhaust2:draw. Reaction and Ritual use just a body, eg burn3+heal2 or bounce/draw.
Keywords Flying Haste Reach Trample Venom Lifesteal Vigilance Shield Ambush Menace.
Ability = timing:body. Timings enter upkeep end second (your second spell) ally (another creature enters, once/turn) loss (another dies, once/turn)${storage ? ' bottle (when you bottle, once/turn)' : ''} exhaust1 through exhaust4 (activated, exhaust and pay that much mana of any color or colorless). Creatures also have attack block hit (combat damage to player) die.
Body = up to two effects joined by +. Use / to choose between two bodies. One target per body. Amounts 1 through 4, default 1. Untargeted draw heal drain mill (opponent) dredge (self mill)${storage ? ' bottle' : ''} summon (small token) beast (large token) rally (team +N/+0 this turn) discount (next spell this turn). Targeted burn (opponent or their creature), wound (enemy creature), grow (+1/+1 counters to friendly creature), boost (+N/+N friendly this turn). Targeted without amount freeze bounce kill (enemy creature), rescue (friendly creature), recover (return creature card in own discard pile to hand), cancel (counter opposing spell, Reaction only).`

export const SCRIPT_GUIDE = scriptGuide(true)

const keywords = [
  'Flying',
  'Haste',
  'Reach',
  'Trample',
  'Venom',
  'Lifesteal',
  'Vigilance',
  'Shield',
  'Ambush',
  'Menace',
]
const timings: Record<string, string> = {
  enter: 'When this enters',
  attack: 'Whenever this attacks',
  block: 'Whenever this blocks',
  hit: 'Whenever this deals combat damage to a player',
  die: 'When this dies',
  upkeep: 'At the beginning of your upkeep',
  end: 'At the beginning of your end step',
  second: 'When you cast your second spell each turn',
  ally: 'The first time each turn another creature enters under your control',
  loss: 'The first time each turn another creature you control dies',
  bottle: 'The first time you bottle each turn',
}

export function timingText(when: string): string {
  return timings[when] ?? ''
}

type Target = 'enemy' | 'ally' | 'either' | 'grave' | 'spell'
type Effect = { effect: keyof typeof actions; n: number }
export type Script = { keywords: string[]; rules: { when: string; family?: number; modes: Effect[][] }[] }
interface Action {
  target?: Target
  single?: boolean
  text(n: number, cast: Cast): string
  run(g: Game, p: Side, n: number, id: string, item: Item): void
}
const cards = (n: number) => (n === 1 ? 'a card' : n + ' cards')
const token = (n: number, name: string) =>
  n === 1 ? 'create ' + one(name) + ' token' : 'create ' + n + ' ' + name + ' tokens'
const enemy = 'target creature an opponent controls'
const friend = 'target creature you control'
const actions = {
  draw: { text: (n) => 'draw ' + cards(n), run: (g, p, n) => g.draw(p, n) },
  heal: { text: (n) => 'gain ' + n + ' life', run: (g, p, n) => g.gain(p, n) },
  drain: {
    text: (n) => 'your opponent loses ' + n + ' life and you gain ' + n + ' life',
    run(g, p, n) {
      g.lose(g.foe(p), n)
      g.gain(p, n)
    },
  },
  mill: { text: (n) => 'your opponent mills ' + cards(n), run: (g, p, n) => g.mill(g.foe(p), n) },
  dredge: { text: (n) => 'mill ' + cards(n), run: (g, p, n) => g.mill(p, n) },
  bottle: { text: (n) => 'bottle ' + n, run: (g, p, n) => g.bottle(p, n) },
  summon: {
    text: (n, t) => token(n, t[1]),
    run(g, p, n) {
      for (let i = 0; i < n; i++) g.token(p, 127)
    },
  },
  beast: {
    text: (n, t) => token(n, t[2]),
    run(g, p, n) {
      for (let i = 0; i < n; i++) g.token(p, 128)
    },
  },
  rally: {
    text: (n) => 'creatures you control get +' + n + '/+0 until end of turn',
    run(g, p, n) {
      for (const u of p.field)
        if (g.card(u).kind === 'creature') {
          u.dp += n
          g.record({ kind: 'boost', id: u.id, amount: n })
        }
    },
  },
  discount: {
    text: discountText,
    run(g, p, n) {
      p.nextReduction += n
    },
  },
  burn: {
    target: 'either',
    text: (n) => 'deal ' + n + ' damage to target opponent or creature they control',
    run: (g, p, n, id, i) => g.damage(id, n, i.source, p),
  },
  wound: {
    target: 'enemy',
    text: (n) => 'deal ' + n + ' damage to ' + enemy,
    run: (g, p, n, id, i) => g.damage(id, n, i.source, p),
  },
  grow: {
    target: 'ally',
    text: (n) => 'put ' + (n === 1 ? 'a +1/+1 counter' : n + ' +1/+1 counters') + ' on ' + friend,
    run: (g, p, n, id) => g.counter(g.unit(id)!, n),
  },
  boost: {
    target: 'ally',
    text: (n) => friend + ' gets +' + n + '/+' + n + ' until end of turn',
    run(g, p, n, id) {
      const u = g.unit(id)!
      u.dp += n
      u.dh += n
      g.record({ kind: 'boost', id, amount: n })
    },
  },
  freeze: {
    target: 'enemy',
    single: true,
    text: () => 'exhaust ' + enemy + ' and prevent it from readying during that player’s next ready step',
    run(g, p, n, id) {
      const u = g.unit(id)!
      u.freeze = u.tapped = true
    },
  },
  bounce: {
    target: 'enemy',
    single: true,
    text: () => 'return ' + enemy + ' to its owner’s hand',
    run: (g, p, n, id) => g.remove([g.unit(id)!], 'return'),
  },
  kill: {
    target: 'enemy',
    single: true,
    text: () => 'destroy ' + enemy,
    run: (g, p, n, id) => g.remove([g.unit(id)!], 'die'),
  },
  rescue: {
    target: 'ally',
    single: true,
    text: () => 'return ' + friend + ' to its owner’s hand',
    run: (g, p, n, id) => g.remove([g.unit(id)!], 'return'),
  },
  recover: {
    target: 'grave',
    single: true,
    text: () => 'return target creature card from your discard pile to your hand',
    run: (g, p, n, id) => p.hand.push(g.take(id)),
  },
  cancel: {
    target: 'spell',
    single: true,
    text: () => 'counter target opposing spell',
    run: (g, p, n, id) => g.cancel(g.d.stack.find((s) => s.id === id)!),
  },
} satisfies Record<string, Action>

function action(e: Effect): Action {
  return actions[e.effect]
}
function parseEffect(word: string, c: Card): Effect {
  const m = /^([a-z]+)([1-4]?)$/.exec(word)
  if (!m || !Object.hasOwn(actions, m[1])) throw Error('Unknown effect ' + word)
  const e = { effect: m[1] as keyof typeof actions, n: Number(m[2] || 1) }
  if (m[2] && action(e).single) throw Error('Effect takes no amount ' + word)
  if (e.effect === 'cancel' && (c.kind === 'creature' || c.subtype !== 'Instant'))
    throw Error('Only a reaction can cancel')
  return e
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const bodyText = (effects: Effect[], cast: Cast) =>
  effects.map((e) => action(e).text(e.n, cast)).join(', then ')

export function abilityText({ modes }: Script['rules'][number], cast: Cast) {
  return modes.length === 1
    ? bodyText(modes[0], cast)
    : 'choose one — ' + modes.map((m) => bodyText(m, cast)).join(' or ')
}

/** A card contains only validated, serializable instructions. Its number remains
 * the stable table identifier, never a reference to a legacy rules recipe. */
export function applyScript(card: Card, specString: string, world: World) {
  if (
    typeof specString !== 'string' ||
    specString.length > 160 ||
    !card.bell ||
    card.bell <= 0 ||
    !Number.isSafeInteger(card.bell) ||
    card.bell >= 125 ||
    card.bell % 25 === 0
  )
    throw Error('Invalid script or reserved card')
  const creature = card.kind === 'creature'
  const type = cardType(card)
  const instant = !creature && (type === 'Reaction' || type === 'Ritual')
  const isLand = !creature && type === 'Land'
  if (!creature && !instant && type !== 'Artifact' && type !== 'Enchantment' && !isLand)
    throw Error('Unknown permanent type')
  const script: Script = { keywords: [], rules: [] }
  const cast = castOf(world)
  const text: string[] = []
  const parts = specString
    .replace(/\s/g, '')
    .toLowerCase()
    .replace(/exhaust([1-4]):/g, 'tap$1:')
    .split(';')
  if (instant && parts.length !== 1) throw Error('Spell needs exactly one body')
  for (const part of parts) {
    const keyword = keywords.find((k) => k.toLowerCase() === part)
    if (keyword) {
      if (!creature || script.keywords.length === 2 || script.keywords.includes(keyword))
        throw Error('Invalid or duplicate keyword ' + part)
      script.keywords.push(keyword)
      continue
    }
    const [when, body, extra] = instant ? ['cast', part] : part.split(':')
    const tap = /^tap[1-4]$/.test(when)
    const index = /^m[1-4]$/.test(when) ? Number(when[1]) - 1 : -1
    const family = world.design?.families?.[index]
    if (family && !creature && creatureOnly(family)) throw Error('Only creatures can use ' + when)
    if (!body || extra !== undefined || (!instant && !tap && !family && !Object.hasOwn(timings, when)))
      throw Error('Invalid timing or missing effect ' + part)
    if (!creature && ['attack', 'block', 'hit', 'die'].includes(when))
      throw Error('Only creatures can ' + when)
    if (script.rules.length === 2 || script.rules.some((r) => r.when === when))
      throw Error('Choose up to two distinct timings')
    const modes = body.split('/').map((branch) => {
      const effects = branch.split('+').map((word) => parseEffect(word, card))
      if (effects.length > 2 || effects.filter((e) => action(e).target).length > 1)
        throw Error('Max two effects and one target per mode')
      return effects
    })
    if (modes.length > 2) throw Error('Choose at most two modes')
    if (
      world.design?.families &&
      (when === 'bottle' || modes.flat().some((e) => e.effect === 'bottle')) &&
      !world.extras?.some((c) => c.bell === 126 && c.name)
    )
      throw Error('This set has no stored mana. Choose an available timing and effect.')
    script.rules.push(family ? { when, modes, family: index } : { when, modes })
    const ability = abilityText(script.rules[script.rules.length - 1], cast)
    text.push(
      (instant
        ? cap(ability)
        : tap
          ? 'Pay ' + when[3] + ' mana and exhaust this → ' + cap(ability)
          : (family ? family.name + ' — ' + familyText(family) : timings[when]) + ', ' + ability) + '.',
    )
  }
  if (script.keywords.length) text.unshift(script.keywords.join(', ') + '.')
  if (isLand) text.unshift('Exhaust → Add one ' + color(card.school) + ' mana.')
  card.script = script
  card.text = text.join(' ')
  delete card.keyword
  delete card.invocation
}

function targets(g: Game, p: Side, t: Target): Ref[] {
  const q = g.foe(p)
  if (t === 'spell')
    return g.d.stack
      .filter((i) => i.kind === 'spell' && i.controller === q.id)
      .map((i) => ({ ...i.source, id: i.id }))
  if (t === 'grave') return p.grave.filter((r) => g.card(r).kind === 'creature')
  const list: Ref[] = (t === 'ally' ? p : q).field.filter((r) => g.card(r).kind === 'creature')
  if (t === 'either') list.push({ id: q.id, n: 0, owner: q.id })
  return list
}

function value(g: Game, p: Side, branch: Effect[], r?: Ref) {
  const u = r && g.unit(r.id)
  const q = g.foe(p)
  const danger = u && g.d.stack.some((s) => s.controller === q.id && s.targets?.includes(u.id))
  return branch.reduce((score, { effect, n }) => {
    switch (effect) {
      case 'cancel':
        return score + 6
      case 'draw':
        return score + (p.library.length >= n ? 2 * n : -100)
      case 'drain':
        return score + (q.life <= n ? 30 : n)
      case 'wound':
      case 'burn':
        if (!u) return score + (q.life <= n ? 30 : 1)
        if (g.has(u, 'Shield') && !u.used.includes('shield')) return score + 1
        return score + (g.health(u) - u.damage <= n ? 4 + g.card(u).cost : 0)
      case 'rescue':
        return score + (danger ? 10 : -6)
      case 'boost':
        return score + (danger ? 10 : u && (u.attack || u.blocks.length) ? 4 : 0)
      case 'grow':
        return score + (u?.attack ? 4 : 2)
      case 'kill':
      case 'freeze':
      case 'bounce':
      case 'recover':
        return score + (r ? g.card(r).cost : 1)
      default:
        return score + n
    }
  }, 0)
}
// Keep distinct copies addressable, including tokens and identical spells.
function targetName(g: Game, p: Side, r: Ref, available: (Ref | undefined)[]) {
  if (!r.n) return g.foe(p).name
  const u = g.unit(r.id)
  const copies = available.filter((other) => other?.n === r.n)
  const ordinal = copies.length > 1 ? ' #' + (copies.indexOf(r) + 1) : ''
  return g.card(r).name + ordinal + (u ? ' ' + g.power(u) + '/' + g.health(u) : '')
}

const targetOf = (mode: Effect[]) => mode.map((e) => action(e).target).find(Boolean)

function options(g: Game, p: Side, script: Script, i: number): Option[] {
  const rule = script.rules[i]
  return rule.modes.flatMap((branch, j) => {
    const target = targetOf(branch)
    const label = cap(bodyText(branch, castOf(g.world)))
    const available = target ? targets(g, p, target) : [undefined]
    return available.map((r): Option => ({
      label: r ? label + ' · ' + targetName(g, p, r, available) : label,
      mode: 'script',
      data: [String(i), String(j)],
      ...(r ? { targets: [r.id] } : {}),
      score: value(g, p, branch, r),
    }))
  })
}
export function scriptCasts(g: Game, p: Side, s: Script) {
  return s.rules[0]?.when === 'cast' ? options(g, p, s, 0) : [{ label: '' }]
}

const targetNeeds: Record<Target, string> = {
  enemy: 'an opposing creature',
  ally: 'a creature you control',
  either: 'an opponent or their creature',
  grave: 'a creature card in your discard pile',
  spell: 'an opposing spell on the stack',
}

/** Called only if every mode of a cast failed to find a target. */
export function scriptTargetHint(s: Script) {
  const needs = new Set<string>()
  for (const mode of s.rules[0].modes) {
    const target = targetOf(mode)
    if (target) needs.add(targetNeeds[target])
  }
  return 'Need ' + [...needs].join(' or ')
}

export function scriptAbilities(g: Game, p: Side, u: Unit, s: Script) {
  if (u.tapped || (u.sick && !g.has(u, 'Haste'))) return []
  return s.rules.flatMap(({ when }, i) =>
    when.startsWith('tap')
      ? options(g, p, s, i).map((o) => ({
          ...o,
          tap: true,
          cost: Number(when[3]),
          label: 'Exhaust · ' + o.label,
        }))
      : [],
  )
}
export function scriptTriggers(g: Game, p: Side, u: Unit, e: Event, s: Script) {
  const self = e.units.some((t) => t.id === u.id)
  s.rules.forEach(({ when, family }, i) => {
    if (family !== undefined) {
      const f = g.world.design?.families?.[family]
      if (!f || u.used.includes(when) || !familyTriggers(f, g, p, u, e)) return
      // Consume before queueing so two copies can each trigger but neither
      // can trigger itself recursively. The normal turn reset clears used.
      u.used.push(when)
      g.trigger(p, u, [], i)
      return
    }
    const matches =
      when === 'ally' || when === 'loss'
        ? e.kind === (when === 'ally' ? 'enter' : 'die') &&
          e.units.some((t) => t.id !== u.id && g.card(t).kind === 'creature')
        : when === 'second'
          ? e.kind === 'cast' && p.spells === 2
          : when === 'hit'
            ? e.kind === 'damage' && self
            : when === e.kind && (self || when === 'upkeep' || when === 'end' || when === 'bottle')
    if (!matches) return
    if (when === 'ally' || when === 'loss' || when === 'bottle') {
      if (u.used.includes(when)) return
      u.used.push(when)
    }
    g.trigger(p, u, [], i)
  })
}
// Activate neither trigger nor cost again. Resolve the set of targets only
// after the rest of the action (e.g. making a second token) has completed.
export function prepareScriptTriggers(g: Game) {
  for (const group of g.d.pending) {
    if (group.scriptIndex === undefined) continue
    group.opts = options(g, g.side(group.controller), g.card(group.source).script!, group.scriptIndex)
    delete group.scriptIndex
  }
}
export function scriptResolve(g: Game, item: Item, s: Script) {
  const branch = s.rules[Number(item.data?.[0])]?.modes[Number(item.data?.[1])]
  if (!branch) throw Error('Missing ability or mode')
  const p = g.side(item.controller)
  const id = item.targets?.[0] ?? ''
  const target = targetOf(branch)
  if (target && !targets(g, p, target).some((t) => t.id === id)) {
    g.log(g.card(item.source).name + ' lost its target.')
    return
  }
  for (const e of branch) action(e).run(g, p, e.n, id, item)
}
