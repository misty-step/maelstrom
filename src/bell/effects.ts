import { scriptAbilities, scriptCasts, scriptResolve, scriptTriggers } from './script'
import { one } from './words'
import { cardType } from '../edition'
import type { Event, Item, Option, Ref, Side, Unit } from './model'
import type { Game } from './runtime'

// These numbers identify rules recipes, independent of art, name and casting cost.
const keywords: Record<number, string[]> = {
  1: ['Haste'],
  7: ['Haste'],
  8: ['Trample'],
  14: ['Haste'],
  19: ['Flying'],
  22: ['Flying', 'Haste'],
  26: ['Flying'],
  28: ['Ambush'],
  32: ['Flying', 'Ambush'],
  33: ['Flying'],
  39: ['Flying'],
  40: ['Flying'],
  47: ['Ambush'],
  49: ['Flying'],
  52: ['Reach'],
  55: ['Trample'],
  58: ['Trample'],
  65: ['Trample'],
  66: ['Reach'],
  72: ['Trample'],
  76: ['Flying'],
  78: ['Venom'],
  80: ['Lifesteal'],
  82: ['Flying'],
  83: ['Menace'],
  90: ['Lifesteal'],
  95: ['Flying'],
  97: ['Menace'],
  102: ['Vigilance'],
  103: ['Ambush'],
  106: ['Flying'],
  107: ['Vigilance'],
  113: ['Flying'],
  114: ['Ambush'],
  116: ['Flying'],
  122: ['Vigilance'],
  127: ['Flying'],
}
export function traits(n: number, keyword?: string): string[] {
  // Old saves have no printed token keyword and retain their original Flying.
  if (n === 127 && keyword) return []
  return [...(keywords[n] ?? [])]
}

const bequest: Record<number, number> = { 51: 1, 55: 1, 63: 2, 80: 1, 105: 1, 116: 2 }
const token = (r: Ref) => r.n >= 126
const later = (g: Game, p: Side) => g.d.turn + (p.id === g.d.active ? 2 : 1)
const hours = (p: Side) => p.field.filter((r) => r.n === 126)
const anyDied = (g: Game) => g.d.sides.some((s) => s.died)
const archive = (g: Game, r: Ref) => ['Reaction', 'Ritual'].includes(cardType(g.card(r)))
const osa = (g: Game, p: Side, r: Ref) =>
  g.card(r).kind === 'creature' && p.field.some((u) => u.n === 49 && !g.card(u).script)

export function ambush(g: Game, p: Side, r: Ref): boolean {
  return (g.card(r).script?.keywords ?? traits(r.n)).includes('Ambush') || osa(g, p, r)
}

export function discount(g: Game, p: Side, r: Ref): number {
  let n = p.nextReduction
  if (g.card(r).script) return n
  if (r.n === 58 && p.died) n++
  if (r.n === 83) n += Math.min(3, p.grave.filter((c) => g.card(c).kind === 'creature').length)
  if (p.id !== g.d.active && !p.creatures && osa(g, p, r)) n++
  return n
}

function pairs<T>(items: T[], ordered = false): [T, T][] {
  return items.flatMap((a, i) =>
    items.flatMap((b, j) => (i !== j && (ordered || j > i) ? [[a, b] as [T, T]] : [])),
  )
}
const yes = (label: string, mode: string, data?: string[], score = 1): Option => ({
  label,
  mode,
  data,
  score,
})
const skip = (label = 'Decline'): Option => yes(label, 'skip', undefined, 0)
const targets = (label: string, refs: { id: string }[], score: number, mode?: string): Option => ({
  label,
  targets: refs.map((t) => t.id),
  mode,
  score,
})

// Build public target selections separately from private choices made during
// resolution. Persist only object IDs. No captured board survives a response.
class Table {
  q: Side
  constructor(
    readonly g: Game,
    readonly p: Side,
  ) {
    this.q = g.foe(p)
  }
  creature = (r: Ref) => this.g.card(r).kind === 'creature'
  artifact = (r: Ref) => cardType(this.g.card(r)) === 'Artifact'
  land = (r: Ref) => cardType(this.g.card(r)) === 'Land'
  get mine() {
    return this.p.field.filter(this.creature)
  }
  get theirs() {
    return this.q.field.filter(this.creature)
  }
  get all() {
    return [...this.mine, ...this.theirs]
  }
  get field() {
    return [...this.p.field, ...this.q.field]
  }
  get spells() {
    return this.g.d.stack.filter((i) => i.kind === 'spell')
  }
  name = (r: Ref) => this.g.card(r).name
  private readonly labels = new Map<string, string>()
  show = (r: Ref) => {
    const label = this.labels.get(r.id)
    if (label) return label
    const side = this.g.d.sides.find((s) => s.field.some((u) => u.id === r.id))
    if (!side) return this.name(r)
    const u = side.field.find((u) => u.id === r.id)!
    const dup = side.field.some((other) => other.id !== u.id && other.n === u.n)
    const title =
      side.name +
      ' · ' +
      this.name(r) +
      (dup ? ' #' + (side.field.indexOf(u) + 1) : '') +
      (this.creature(r) ? ' ' + this.g.power(u) + '/' + this.g.health(u) : '')
    this.labels.set(r.id, title)
    return title
  }
  value = (u: Unit) =>
    this.g.card(u).cost + u.counters + (this.creature(u) ? Math.max(0, this.g.power(u)) : 0)
  rate = (u: Unit, good: boolean) =>
    (this.p.field.includes(u) === good ? 1 : -1) * (1 + this.value(u) / 5)
  one = (us: Unit[], good: boolean, mode?: string, verb = '') =>
    us.map((u) => targets(verb + this.show(u), [u], this.rate(u, good), mode))
  two = (us: Unit[], good: boolean, mode?: string) =>
    pairs(us).map(([a, b]) =>
      targets(this.show(a) + ' + ' + this.show(b), [a, b], this.rate(a, good) + this.rate(b, good), mode),
    )
  upToTwo = (us: Unit[], good: boolean, mode?: string) => [
    ...this.one(us, good, mode),
    ...this.two(us, good, mode),
    yes('No targets', mode ?? '', undefined, 0),
  ]
  any = (amount: number) => [
    targets(this.q.name, [this.q], this.q.life <= amount ? 12 : 1),
    ...this.all.map((u) =>
      targets(
        this.show(u),
        [u],
        this.rate(u, false) * (this.g.health(u) - u.damage <= amount ? 2 : 0.25),
      ),
    ),
    targets(this.p.name, [this.p], -6),
  ]
  spell = (ss: Item[], mode?: string, copy = false) =>
    ss.map((s) =>
      targets(
        (copy ? 'Copy ' : '') + this.g.side(s.controller).name + ' · ' + this.name(s.source),
        [s],
        (s.controller === this.p.id) === copy ? 3 : -5,
        mode,
      ),
    )
  move = () =>
    pairs(this.mine, true).map(([a, b]) =>
      targets(
        this.show(a) + ' → ' + this.show(b),
        [a, b],
        (a.counters > 0 ? 1 : 0) + (this.g.has(b, 'Flying') ? 1 : 0),
      ),
    )
  zone = (refs: Ref[], mode: string, verb: string, reverse = false) =>
    refs.map((r) =>
      yes(verb + this.show(r), mode, [r.id], reverse ? 8 - this.g.card(r).cost : 1 + this.g.card(r).cost),
    )
}

export function casts(g: Game, p: Side, card: Ref): Option[] {
  const script = g.card(card).script
  if (script) return scriptCasts(g, p, script)
  const t = new Table(g, p)
  switch (card.n) {
    case 9:
    case 85:
    case 87:
    case 96:
      return t.one(t.all, false)
    case 10:
      return [
        ...t.one(t.field.filter(t.artifact), false, 'smash', 'Destroy '),
        ...t.one(
          t.all.filter((u) => u.blockedThisTurn),
          false,
          'burn',
          'Deal 3 to ',
        ),
      ]
    case 11:
      return t.upToTwo(t.all, true)
    case 12:
      return p.hand
        .filter((c) => c.id !== card.id)
        .map((c) => ({ label: 'Discard ' + t.name(c), discard: c.id, score: 1 - g.card(c).cost / 8 }))
    case 35:
      return t.one(t.all, false)
    case 36:
      return t.spell(t.spells)
    case 42:
      return t.spell(t.spells.filter((s) => s.targets?.some((id) => t.mine.some((u) => u.id === id))))
    case 59:
      return t.one(t.all, true)
    case 61:
      return t.mine.flatMap((a) =>
        t.theirs.map((b) =>
          targets(
            t.show(a) + ' fights ' + t.show(b),
            [a, b],
            (g.power(a) + Number(a.counters > 0) >= g.health(b) - b.damage || g.has(a, 'Venom')
              ? 3
              : -2) + (g.power(b) >= g.health(a) - a.damage + Number(a.counters > 0) ? -2 : 1),
          ),
        ),
      )
    case 68:
      return t.move()
    case 86:
      return p.field
        .filter((c) => t.creature(c) || t.artifact(c))
        .map((c) => ({ label: 'Sacrifice ' + t.show(c), sac: [c.id], score: 2 - t.value(c) / 3 }))
    case 93:
      return t.one(
        t.all.filter((u) => u.damage > 0),
        false,
      )
    case 109:
    case 117:
      return t.one(t.mine, true)
    case 110:
      return t.one(
        t.all.filter((u) => u.attack && g.power(u) >= 4),
        false,
      )
    default:
      return [{ label: '' }]
  }
}

export function abilities(g: Game, p: Side, source: Ref): Option[] {
  const script = g.card(source).script
  if (script) {
    const unit = g.unit(source.id)
    return unit ? scriptAbilities(g, p, unit, script) : []
  }
  const t = new Table(g, p)
  const u = g.unit(source.id)
  if (!u)
    return source.n === 88 && g.main(p) && p.grave.some((r) => r.id === source.id)
      ? [{ label: 'Void to bottle 1', exile: source.id }]
      : []
  switch (u.n) {
    case 62:
      return [
        {
          label: 'Pay 2 and sacrifice for ' + one(g.card(128).name),
          cost: 2,
          sac: [u.id],
          score: p.field.filter(t.land).length >= 5 ? 2 : -2,
        },
      ]
    case 89:
      return t.mine
        .filter((c) => c !== u)
        .map((c) => ({
          label: 'Sacrifice ' + t.show(c),
          sac: [c.id],
          score: c.damage >= g.health(c) || c.n === 53 || c.n === 77 ? 3 : -4,
        }))
    case 92:
      return g.main(p) && !u.tapped
        ? p.grave.map((c) => ({
            label: 'Void ' + t.name(c),
            exile: c.id,
            tap: true,
            data: [String(c.n)],
            score: t.creature(c) ? 3 : 0,
          }))
        : []
    case 121:
      return u.tapped ? [] : t.move().map((o) => ({ ...o, tap: true }))
  }
  const hour = hours(p)[0]
  if (!hour) return []
  let opts: Option[]
  switch (u.n) {
    case 3:
      opts = [{ label: 'Gain +2/+0 and Trample', score: u.attack || u.blocks.length ? 3 : -3 }]
      break
    case 17:
      opts = g.d.active === p.id ? t.any(1) : []
      break
    case 31:
      opts = t
        .one(
          t.mine.filter((c) => c !== u),
          true,
        )
        .map((o) => ({
          ...o,
          score: g.d.stack.some((i) => i.controller !== p.id && i.targets?.includes(o.targets![0]))
            ? 4
            : -3,
        }))
      break
    case 44:
      opts = t.spell(
        t.spells.filter(
          (s) =>
            s.controller === p.id &&
            cardType(g.card(s.source)) === 'Reaction' &&
            g.card(s.source).cost <= 2,
        ),
        undefined,
        true,
      )
      break
    case 46:
      opts = p.grave
        .filter((r) => !t.creature(r))
        .map((c) => targets('Retrieve ' + t.name(c), [c], 1 + g.card(c).cost / 5))
      break
    case 82:
      opts = [{ label: 'Drain 1 life' }]
      break
    case 90:
      opts = t.one(t.all, false)
      break
    case 104:
      opts = t
        .one(t.all, true)
        .map((o) => ({ ...o, score: g.unit(o.targets![0])!.tapped ? o.score : -3 }))
      break
    case 118:
      opts = [{ label: 'Create ' + one(g.card(127).name) }]
      break
    default:
      return []
  }
  return opts.map((o) => ({ ...o, sac: [hour.id], label: 'Crack · ' + o.label }))
}

// Events are observed by each source in the appropriate snapshot. In particular
// simultaneous deaths see the whole old battlefield and choose surviving heirs.
export function triggers(g: Game, p: Side, s: Unit, e: Event): void {
  if (p.id !== e.p.id) return
  const script = g.card(s).script
  if (script) return scriptTriggers(g, p, s, e, script)
  const n = s.n
  const seen = e.units.some((u) => u.id === s.id)
  const other = (r: Ref) => r.id !== s.id
  const t = new Table(g, p)
  const fire = (opts: Option[]) => {
    if (opts.length) g.trigger(p, s, opts)
  }
  const plain = (label: string, mode?: string, data?: string[]) => fire([{ label, mode, data }])
  const first = (key: string) => {
    if (s.used.includes(key)) return false
    s.used.push(key)
    return true
  }
  switch (e.kind) {
    case 'enter': {
      if (n === 122 && e.units.some((u) => other(u) && !token(u) && t.creature(u)) && first('visitor'))
        plain('Create ' + one(g.card(127).name), 'visitor')
      if (!seen) return
      switch (n) {
        case 1:
        case 15:
        case 17:
        case 51:
        case 79:
        case 98:
        case 118:
          plain('Bottle 1', 'bottle')
          break
        case 5:
          plain('Discard for a card and ' + one(g.card(126).name))
          break
        case 8:
          if (e.spell?.hour) fire(t.one(t.all, false))
          break
        case 24:
        case 44:
          plain('Bottle 2', 'bottle2')
          break
        case 27:
          plain('Look at two and bury one')
          break
        case 28:
          plain('Return another creature')
          break
        case 29:
          plain('Bottle', e.spell && g.d.active !== p.id ? 'bottle2' : 'bottle')
          break
        case 32:
        case 78:
          plain('Mill 2', 'mill2')
          break
        case 33:
          fire(t.upToTwo(t.all, false))
          break
        case 39:
          fire(
            p.grave
              .filter((c) => archive(g, c))
              .map((c) => targets('Recover ' + t.name(c), [c], g.card(c).cost)),
          )
          break
        case 41:
          fire(
            [
              ...t.one(
                t.field.filter((u) => !t.land(u)),
                false,
              ),
              yes('No target', 'none', undefined, 0),
            ].map((o) => ({ ...o, data: [e.spell?.hour ? 'draw' : ''] })),
          )
          break
        case 46:
        case 48:
          plain('Mill 3', 'mill3')
          break
        case 47:
          fire([yes('Draw two cards', 'draw2', undefined, 2), ...t.spell(t.spells, 'returnSpell')])
          break
        case 54:
          fire([yes('Bottle 1', 'bottle'), ...t.one(t.mine.filter(other), true, 'grow', 'Grow ')])
          break
        case 56:
          plain('Put a basic land into play')
          break
        case 57: {
          const us = t.mine.filter(other)
          fire([...t.one(us, true, 'double', 'Two counters · '), ...t.two(us, true, 'split')])
          break
        }
        case 65:
          fire([
            ...t.one(
              t.field.filter((c) => t.artifact(c) || cardType(g.card(c)) === 'Enchantment'),
              false,
            ),
            skip('No target'),
          ])
          break
        case 66:
          plain('Draw for creatures with counters')
          break
        case 70:
          plain('Create 2 × ' + g.card(128).name, 'porters')
          break
        case 72:
          plain('Gather counters', 'gather')
          break
        case 81:
          if (p.sacrificed) plain('Return a small creature card')
          break
        case 82:
          plain('Drain 1 life')
          break
        case 91:
          fire([
            ...p.grave
              .filter(t.creature)
              .map((c) => targets('Return ' + t.name(c), [c], 1 + g.card(c).cost)),
            skip('No target'),
          ])
          break
        case 95:
          plain('Each player sacrifices a creature')
          break
        case 101:
        case 106:
        case 123:
          plain('Create ' + one(g.card(127).name), 'moth')
          break
        case 103:
          fire(t.one(t.all.filter(other), true))
          break
        case 104:
          fire(t.one(t.mine.filter(other), true, 'grow'))
          break
        case 108:
          fire([yes('Gain 4 life', 'gain4'), ...t.upToTwo(p.field.filter(token), true, 'tokenGrowth')])
          break
        case 112:
          fire(
            t.one(
              t.all.filter((c) => c.tapped),
              false,
            ),
          )
          break
        case 114:
          fire(
            t.upToTwo(
              t.mine.filter((c) => other(c) && g.power(c) <= 2),
              true,
            ),
          )
          break
        case 121:
          fire(t.one(t.all, true, 'grow'))
          break
      }
      break
    }
    case 'cast': {
      const spell = e.spell!
      if (spell.second) {
        if (n === 2) plain('Gain +2/+0 and Flying')
        if (n === 16) fire(t.any(2))
        if (n === 23) fire([yes('Bottle 1', 'bottle'), yes('Draw, then discard', 'loot')])
        if (n === 30) fire(t.one(t.theirs, false))
        if (n === 40) plain('Bottle 1', 'bottle')
      }
      if (n === 38 && g.d.active !== p.id && first('outOfTurn')) plain('Add a counter')
      if (g.card(spell.source).cost >= 5) {
        if (n === 24) fire(t.any(2))
        if (n === 67 && t.creature(spell.source)) {
          for (const until of p.jarUntil) if (until >= g.d.turn) plain('Draw a card', 'jar')
          p.jarUntil = []
        }
      }
      break
    }
    case 'attack': {
      const count = e.units.length
      if (seen) {
        switch (n) {
          case 4:
            if (count > 1) plain('Create an attacking ' + g.card(127).name)
            break
          case 6:
            fire(
              t.one(
                t.all.filter((c) => g.power(c) <= 2),
                false,
              ),
            )
            break
          case 14:
            plain('Recall an attacker for Double strike')
            break
          case 15:
            plain('Bottle 1', 'bottle')
            break
          case 19:
            plain('Spend ' + g.card(126).name + ' tokens to burn the defenders')
            break
          case 102:
            if (count >= 3) plain('Gain 2 life')
            break
          case 105:
            fire(
              t.one(
                t.mine.filter((c) => other(c) && c.attack),
                true,
              ),
            )
            break
          case 107:
            fire(
              t.one(
                t.mine.filter((c) => other(c) && c.attack && g.power(c) <= 2),
                true,
              ),
            )
            break
          case 115:
            if (count >= 3) fire(t.one(weakest(g, t), true))
            break
        }
      }
      if (count >= 3) {
        if (n === 20)
          fire([
            yes('+1/+0 and Trample', 'charge'),
            yes('Create 2 × ' + g.card(127).name, 'flock', undefined, 2),
          ])
        if (n === 122) plain('Attackers gain Lifesteal', 'procession')
        if (n === 123) fire(t.any(2))
      }
      break
    }
    case 'damage':
      if (n === 26 && seen) plain('Look at the top card')
      break
    case 'die': {
      if (seen) {
        const pass = (amount: number, may = false) => {
          const opts = t
            .one(t.mine.filter(other), true, 'bequest', 'Pass ' + amount + ' to ')
            .map((o) => ({ ...o, data: [String(amount)] }))
          if (opts.length) fire(may ? [...opts, skip()] : opts)
        }
        if (bequest[n]) pass(bequest[n])
        if (!token(s) && t.creature(s))
          for (const nim of e.before ?? p.field)
            if (nim.n === 74 && !g.card(nim).script && other(nim)) pass(1)
        switch (n) {
          case 7:
            plain('Deal 2 to your rival')
            break
          case 22:
          case 53:
            plain('Bottle 2', 'bottle2')
            break
          case 72:
            if (s.counters)
              plain('Create ' + s.counters + ' × ' + g.card(127).name, 'heirs', [String(s.counters)])
            break
          case 74:
            if (s.counters) pass(s.counters, true)
            break
          case 77:
            plain('Create ' + one(g.card(127).name), 'moth')
            break
          case 88:
            plain('Mill 2', 'mill2')
            break
        }
      }
      for (const u of e.units) {
        if (!t.creature(u)) continue
        if (token(u)) {
          if (n === 76 && first('tokenDeath')) plain('Drain 1 life')
          if (n === 99 && u.n === 127 && first('mothDeath')) plain('Draw a card', 'mothDeath')
          if (n === 113 && first('tokenDeath')) fire(t.one(t.mine, true, 'grow'))
        } else if (other(u)) {
          if (n === 69 && first('loss'))
            fire([yes('Bottle 1', 'bottle'), yes('Grow by one counter', 'self', undefined, 2)])
          if (n === 99) plain('Create ' + one(g.card(127).name), 'moth')
        }
      }
      break
    }
    case 'sacrifice':
      if (n === 13 && first('sale')) plain('Void a card to play')
      if (n === 98 && first('sale')) fire(t.any(1))
      if (e.units.some((u) => u.n === 126)) {
        if (n === 15 && g.combat()) plain('Gain +2/+0', 'break')
        if (n === 79 && first('break')) plain('Your rival loses 1 life', 'break')
      }
      break
    case 'return':
      if (n === 43 && e.units.some((u) => t.creature(u) && u.owner === p.id) && first('recall'))
        plain('Draw a card', 'recall')
      break
    case 'bottle':
      if (n === 64 && first('bottle')) fire(t.one(t.mine, true, 'grow'))
      break
    case 'counter':
      if (n === 124 && e.units.some((u) => other(u) && t.creature(u)) && first('helper'))
        plain('Create ' + one(g.card(127).name), 'moth')
      break
    case 'upkeep':
      if (n === 22 && p.grave.some((c) => c.id === s.id)) plain('Return from the discard pile', 'phoenix')
      break
    case 'combat':
      if (n === 124) plain('Pass a counter', 'garden')
      break
    case 'end':
      if (token(s))
        for (const group of g.d.delayed) {
          if (group.find((r) => g.unit(r.id))?.id !== s.id) continue
          plain(
            n === 127 ? 'Void the ' + g.card(127).name : 'Sacrifice ' + one(g.card(128).name),
            n === 127 ? 'vanish' : 'encore',
            group.map((r) => r.id),
          )
        }
      if (n === 43) plain('Return ' + one(g.card(127).name), 'reflect')
      if (n === 48 && p.leftGrave) plain('Create ' + one(g.card(127).name), 'moth')
      if (n === 70 && p.spent) plain('Grow your creature tokens', 'tokens')
      if (n === 73 && hours(p).length) plain('Choose one of the top two cards')
      if (n === 94) plain('Exchange a creature')
      if (n === 97 && anyDied(g))
        fire(
          g.d.sides.flatMap((side) =>
            side.grave
              .filter((c) => t.creature(c) && g.card(c).cost <= 3)
              .map((c) => targets(t.name(c) + ' from ' + side.name, [c], 1 + g.card(c).cost)),
          ),
        )
      break
  }
}
function weakest(g: Game, t: Table) {
  const attackers = t.mine.filter((u) => u.attack)
  const min = Math.min(...attackers.map((u) => g.power(u)))
  return attackers.filter((u) => g.power(u) === min)
}

function lastKnown(r: Ref): Ref {
  return { n: r.n, id: r.id, owner: r.owner }
}

function impulse(g: Game, p: Side, n: number, until: number) {
  for (const r of p.library.splice(0, n)) {
    r.until = until
    p.exile.push(r)
  }
}
function pushToBottom(p: Side) {
  if (p.library.length) p.library.push(p.library.shift()!)
}

function collect(t: Table, item: Item, first: Side, keep: string[] = []) {
  const { g } = t
  const us = first.field.filter(t.creature)
  const count = item.source.n === 119 ? 2 : 1
  const key = count === 2 ? 'Keep ' : 'Sacrifice '
  const sets = us.length <= count ? [us] : count === 2 ? pairs(us) : us.map((u) => [u])
  const initial = first.id === g.d.active
  if (sets.length === 1) {
    finishCollect(
      t,
      item,
      sets[0].map((u) => u.id),
      keep,
      initial,
    )
    return
  }
  const opts = sets.map((set) =>
    yes(
      key + set.map(t.show).join(' + '),
      initial ? 'collectFirst' : 'collectLast',
      [String(set.length), ...set.map((u) => u.id), ...keep],
      set.reduce((v, u) => v + (count === 2 ? 1 : -1) * t.value(u), 0),
    ),
  )
  g.choose(first, item, opts)
}

function finishCollect(t: Table, item: Item, ids: string[], first: string[], initial: boolean) {
  const { g } = t
  if (initial) {
    collect(t, item, g.foe(g.side(g.d.active)), ids)
    return
  }
  const selected = new Set([...first, ...ids])
  const hush = item.source.n === 119
  const doomed = t.all.filter((u) => selected.has(u.id) !== hush)
  const rewards = doomed.filter((u) => !token(u)).map((u) => g.controller(u))
  g.remove(doomed, hush ? 'die' : 'sacrifice')
  for (const owner of rewards)
    if (hush) g.token(owner, 127)
    else g.draw(owner)
}

// Every selection moves at least one counter from a finite source pool. Newly
// created Porters never become donors. No choice enumerates all partitions.
function procession(t: Table, item: Item, ids: string[]) {
  const { g, p } = t
  const donors = t.mine.filter((u) => u.counters > 0 && !ids.includes(u.id))
  if (!donors.length) return
  const opts = donors.flatMap((from) =>
    ids.map((to) =>
      yes(
        'Move 1 from ' + t.show(from) + ' to ' + t.show(g.unit(to)!),
        'processionMove',
        [from.id, to, ...ids],
        0,
      ),
    ),
  )
  g.choose(p, item, [yes('Finish distributing', 'skip', undefined, 1), ...opts])
}

function extraLands(t: Table): Option[] {
  const untapped = t.p.field.filter((u) => !u.tapped && t.land(u))
  // Within a school the basic lands are interchangeable.
  const sets: Unit[][] = [[]]
  for (const u of untapped) {
    const first = untapped.find((other) => other.n === u.n)
    const prev = untapped.slice(0, untapped.indexOf(u)).findLast((other) => other.n === u.n)
    for (const group of [...sets])
      if (group.length < 3 && (u === first || group.includes(prev!))) sets.push([...group, u])
  }
  return sets.map((set) =>
    yes(
      set.length ? 'Exhaust ' + set.map(t.name).join(' + ') : 'Exhaust no lands',
      'tapLands',
      set.map((u) => u.id),
      set.length,
    ),
  )
}

function counterspell(t: Table, item: Item, spell: Item, pay?: string) {
  const { p, g } = t
  const rain = item.source.n === 42
  const cost = rain ? 2 : 3
  const payer = g.side(spell.controller)
  const plans = g.plans(payer, cost)
  if (pay === undefined && plans.length) {
    g.choose(payer, item, [
      ...plans.map(({ hours, taps, label, score }, i) => ({
        ...yes('Pay ' + label, 'defend', [String(i)], score),
        payment: { hours, taps },
      })),
      yes('Allow the counter', 'defend', ['no'], 0),
    ])
    return
  }
  const chosen = plans[Number(pay)]
  if (chosen) {
    g.apply(payer, chosen)
    g.record({
      kind: 'ability',
      seat: payer.id,
      n: spell.source.n,
      targets: [],
      payment: { taps: chosen.taps, hours: chosen.hours },
    })
    if (!rain) g.draw(p)
  } else g.cancel(spell)
  if (rain) g.bottle(p, 1)
}

function transfer(g: Game, from: Unit, to: Unit, n: number) {
  const amount = Math.min(from.counters, n)
  from.counters -= amount
  g.counter(to, amount)
}
const live = (u: Unit | undefined): u is Unit => u !== undefined

// A choice is a serializable continuation. It cannot be interrupted. Private
// options are sent to the deciding seat only and discarded once it responds.
function resume(t: Table, item: Item) {
  const { g, p } = t
  const num = item.source.n
  const data = item.data ?? []
  const [a, b, ...rest] = data
  const self = g.unit(item.source.id)
  const first = g.unit(a)
  const both = (item.targets ?? []).map((id) => g.unit(id))
  switch (item.mode) {
    case 'skip':
      return
    case 'discard':
      p.grave.push(g.take(a))
      if (num === 5) {
        g.draw(p)
        g.bottle(p, 1)
      }
      return
    case 'recallAttacker':
      if (first) {
        g.remove([first], 'return')
        self?.traits.push('Double strike')
      }
      return
    case 'burnAll':
      g.remove(data.map((id) => g.unit(id)).filter(live), 'sacrifice')
      g.batch(t.theirs.map((u) => ({ target: u.id, source: item.source, amount: data.length })))
      return
    case 'sacPorter':
      if (first) g.remove([first], 'sacrifice')
      return
    case 'rebirth':
      g.remove(hours(p).slice(0, 3), 'sacrifice')
      g.enter(p, g.take(item.source.id), true)
      return
    case 'bottom':
      pushToBottom(p)
      return
    case 'keepTop':
      p.grave.push(g.take(a))
      return
    case 'return':
      if (first) g.remove([first], 'return')
      return
    case 'rainHand': {
      p.hand.push(g.take(a))
      const left = Math.min(+b - 1, p.library.length)
      if (left === 1) g.mill(p, 1)
      else if (left === 2) g.choose(p, item, t.zone(p.library.slice(0, 2), 'rainGrave', 'Bury '))
      return
    }
    case 'rainGrave':
      p.grave.push(g.take(a))
      pushToBottom(p)
      return
    case 'defend': {
      const spell = t.spells.find((s) => s.id === item.targets?.[0])
      if (spell) counterspell(t, item, spell, a)
      return
    }
    case 'toHand':
      p.hand.push(g.take(a))
      return
    case 'toTop':
      p.library.unshift(g.take(a))
      return
    case 'toField':
      g.enter(p, g.take(a), true)
      return
    case 'copy': {
      const original = t.spells.find((s) => s.id === a)
      if (original) {
        const opt = b === 'same' ? {} : { label: item.label, targets: item.targets }
        g.copy({ ...original, second: false }, { label: original.label, ...opt })
      }
      return
    }
    case 'fetch':
      g.log(p.name + ' reveals ' + t.name(g.find(a)!) + '.')
      p.hand.push(g.take(a))
      g.shuffle(p)
      g.bottle(p, 1)
      return
    case 'graft':
      if (both[0] && both[1]) transfer(g, both[0], both[1], +a)
      g.draw(p)
      return
    case 'tapLands':
      if (data.length)
        g.record({
          kind: 'ability',
          seat: p.id,
          n: item.source.n,
          targets: [],
          payment: { taps: data, hours: 0 },
        })
      for (const id of data) {
        const land = g.unit(id)!
        land.tapped = true
        g.counter(g.token(p, 128), 2)
      }
      return
    case 'gatherAll':
      if (self) for (const u of t.mine) if (u !== self) transfer(g, u, self, u.counters)
      return
    case 'orchard':
      p.hand.push(g.take(a))
      if (+b > 1) pushToBottom(p)
      return
    case 'exchange': {
      if (!first) return
      const cost = g.card(first).cost
      g.remove([first], 'sacrifice')
      g.choose(
        p,
        item,
        t.zone(
          p.grave.filter((c) => t.creature(c) && g.card(c).cost < cost),
          'toField',
          'Revive ',
        ),
      )
      return
    }
    case 'collectFirst':
    case 'collectLast':
      finishCollect(t, item, data.slice(1, +a + 1), data.slice(+a + 1), item.mode === 'collectFirst')
      return
    case 'foreclose':
      g.remove([g.unit(b)!, g.unit(rest[0])!], 'sacrifice')
      if (g.find(a)) g.side(g.find(a)!.owner).hand.push(g.take(a))
      return
    case 'processionMove':
      if (first) transfer(g, first, g.unit(b)!, 1)
      procession(t, item, rest)
      return
    case 'passOne':
      if (self && first) transfer(g, self, first, 1)
      return
  }
}

/** Resolve a top item against the current, possibly changed, battlefield. */
export function resolve(g: Game, item: Item): void {
  const script = g.card(item.source).script
  if (script) return scriptResolve(g, item, script)
  const p = g.side(item.controller)
  const t = new Table(g, p)
  const q = t.q
  if (item.kind === 'choice') return resume(t, item)
  const { source: s, mode: m } = item
  const n = s.n
  const [id, id2] = item.targets ?? []
  const us = (item.targets ?? []).map((id) => g.unit(id)).filter(live)
  const a = g.unit(id),
    b = g.unit(id2),
    self = g.unit(s.id)
  const spell = t.spells.find((spell) => spell.id === id)
  const grave = p.grave.find((c) => c.id === id)
  const own = (u: Unit) => p.field.includes(u)
  const other = (u: Unit) => u.id !== s.id
  const choose = (opts: Option[], who = p) => g.choose(who, item, opts)
  const optional = (opts: Option[]) => {
    if (opts.length) choose([...opts, skip()])
  }
  const drain = () => {
    g.lose(q, 1)
    g.gain(p, 1)
  }
  const tokens = (count: number, k = 127) => Array.from({ length: count }, () => g.token(p, k))
  const boost = (u: Unit, dp: number, dh: number, trait?: string) => {
    u.dp += dp
    u.dh += dh
    if (trait) u.traits.push(trait)
  }
  const discard = () => choose(t.zone(p.hand, 'discard', 'Discard ', true))

  switch (m) {
    case 'skip':
      return
    case 'bottle':
      g.bottle(p, 1)
      return
    case 'bottle2':
      g.bottle(p, 2)
      return
    case 'bequest':
      if (a && own(a) && other(a)) g.counter(a, Number(item.data![0]))
      return
    case 'grow':
      if (a && (n === 121 || own(a))) g.counter(a, 1, p)
      return
    case 'mill2':
      g.mill(p, 2)
      return
    case 'mill3':
      g.mill(p, 3)
      return
    case 'visitor':
    case 'moth':
      g.token(p, 127)
      return
    case 'mothDeath':
    case 'recall':
    case 'jar':
      g.draw(p)
      return
    case 'vanish':
      if (self) g.remove([self], 'exile')
      return
    case 'encore': {
      const left = (item.data ?? []).map((id) => g.unit(id)).filter(live)
      if (left.length === 1) g.remove(left, 'sacrifice')
      else if (left.length)
        choose(left.map((u) => yes('Sacrifice ' + t.show(u), 'sacPorter', [u.id], -t.value(u))))
      return
    }
  }
  switch (n) {
    case 2:
      if (self) boost(self, 2, 0, 'Flying')
      return
    case 3:
      if (self) boost(self, 2, 0, 'Trample')
      return
    case 4: {
      const u = g.token(p, 127)
      u.tapped = u.attack = true
      g.record({ kind: 'attack', ids: [u.id] })
      g.d.delayed.push([lastKnown(u)])
      return
    }
    case 5:
      optional(t.zone(p.hand, 'discard', 'Discard ', true))
      return
    case 6:
      if (a && g.power(a) <= 2) a.noBlock = true
      return
    case 7:
      g.damage(q.id, 2, s)
      return
    case 8:
      if (a) g.damage(a.id, 2, s)
      return
    case 9:
      if (a) g.damage(a.id, item.second ? 3 : 2, s)
      return
    case 10:
      if (m === 'smash' && a && t.artifact(a)) g.remove([a], 'die')
      if (m === 'burn' && a?.blockedThisTurn) g.damage(a.id, 3, s)
      return
    case 11:
      for (const u of us) boost(u, 2, 0)
      if (us.length === 2 && us.every((u) => u.attack)) g.bottle(p, 1)
      return
    case 12:
      g.draw(p, 2)
      g.bottle(p, 1)
      return
    case 13:
      impulse(g, p, 1, later(g, p))
      return
    case 14:
      optional(
        t.zone(
          t.mine.filter((u) => other(u) && u.owner === p.id && u.attack),
          'recallAttacker',
          'Return ',
        ),
      )
      return
    case 15:
      if (self) boost(self, 2, 0)
      return
    case 16:
    case 17:
    case 24:
    case 98:
    case 123:
      if (a || g.side(id)) g.damage(id, n === 17 || n === 98 ? 1 : 2, s)
      return
    case 18: {
      const porters = tokens(2, 128)
      for (const u of porters) u.traits.push('Haste')
      g.d.delayed.push(porters.map(lastKnown))
      return
    }
    case 19: {
      const jars = hours(p)
      optional(
        jars.map((_, i) =>
          yes(
            'Sacrifice ' + (i + 1) + ' to deal ' + (i + 1),
            'burnAll',
            jars.slice(0, i + 1).map((r) => r.id),
            t.theirs.filter((u) => g.health(u) - u.damage <= i + 1).length * 3 - i / 10,
          ),
        ),
      )
      return
    }
    case 20:
      if (m === 'flock') tokens(2)
      else for (const u of t.mine) if (u.attack) boost(u, 1, 0, 'Trample')
      return
    case 21:
      impulse(g, p, 3, g.d.turn)
      p.nextReduction += 2
      return
    case 22:
      if (p.grave.some((c) => c.id === s.id) && hours(p).length >= 3)
        optional([yes('Sacrifice 3 × ' + g.card(126).name + ' to return ' + t.name(s), 'rebirth')])
      return
    case 23:
      g.draw(p)
      discard()
      return
    case 26:
      if (p.library.length)
        choose([yes('Bottom ' + t.name(p.library[0]), 'bottom', [p.library[0].id]), skip('Keep on top')])
      return
    case 27:
      if (p.library.length >= 2) choose(t.zone(p.library.slice(0, 2), 'keepTop', 'Bury '))
      return
    case 28:
      optional(
        t.all
          .filter((u) => other(u) && u.owner === p.id)
          .map((u) =>
            yes(
              'Return ' + t.show(u),
              'return',
              [u.id],
              g.d.stack.some((i) => i.targets?.includes(u.id)) || !own(u) ? 4 : -2,
            ),
          ),
      )
      return
    case 30:
      if (a && !own(a)) a.tapped = true
      return
    case 31:
      if (a && own(a) && other(a)) g.remove([a], 'return')
      return
    case 33:
      for (const u of us) u.tapped = u.freeze = true
      return
    case 34: {
      const top = p.library.slice(0, 3)
      choose(
        top.map((r) =>
          yes('Keep ' + t.name(r), 'rainHand', [r.id, String(top.length)], 1 + g.card(r).cost),
        ),
      )
      return
    }
    case 35:
      if (a) {
        const mine = own(a)
        g.remove([a], 'return')
        if (mine) g.bottle(p, 1)
      }
      return
    case 36:
    case 42:
      if (spell && (n === 36 || spell.targets?.some((id) => t.mine.some((u) => u.id === id))))
        counterspell(t, item, spell)
      return
    case 37:
      g.draw(p, 2)
      if (item.hour)
        optional(
          t.zone(
            p.grave.filter((r) => cardType(g.card(r)) === 'Reaction'),
            'toHand',
            'Return ',
          ),
        )
      return
    case 38:
      if (self) g.counter(self)
      return
    case 39:
      if (grave) optional([yes('Put ' + t.name(grave) + ' on top', 'toTop', [grave.id])])
      return
    case 41:
      if (id && !a) return
      if (a) g.remove([a], 'return')
      if (item.data?.[0] === 'draw') g.draw(p)
      return
    case 43:
      optional(
        t.zone(
          p.field.filter((u) => u.n === 127),
          'return',
          'Return ',
        ),
      )
      return
    case 44: {
      if (
        !spell ||
        spell.controller !== p.id ||
        cardType(g.card(spell.source)) !== 'Reaction' ||
        g.card(spell.source).cost > 2
      )
        return
      const choices = spell.targets?.length
        ? casts(g, p, spell.source).filter(
            (o) =>
              o.targets?.length === spell.targets?.length &&
              o.mode === spell.mode &&
              o.targets?.join() !== spell.targets?.join(),
          )
        : []
      if (!choices.length) g.copy({ ...spell, second: false }, { label: spell.label })
      else
        choose([
          yes('Keep original targets', 'copy', [spell.id, 'same']),
          ...choices.map((o) => ({ ...o, mode: 'copy', data: [spell.id, 'change'] })),
        ])
      return
    }
    case 45: {
      const victims = t.all.filter((u) => g.power(u) >= 3)
      const count = victims.filter(own).length
      g.remove(victims, 'return')
      tokens(count)
      return
    }
    case 46:
      if (grave && !t.creature(grave)) {
        p.hand.push(g.take(grave.id))
        discard()
      }
      return
    case 47:
      if (m === 'draw2') g.draw(p, 2)
      else if (spell) g.cancel(spell, true)
      return
    case 56:
      optional([
        ...t.zone(p.grave.filter(t.land), 'toField', 'From grave · '),
        ...t.zone(p.hand.filter(t.land), 'toField', 'From hand · '),
      ])
      return
    case 57:
      for (const u of us) if (own(u) && other(u)) g.counter(u, m === 'double' ? 2 : 1)
      return
    case 59:
      if (a) {
        boost(a, 2, 2, 'Reach')
        if (a.counters) a.tapped = false
      }
      return
    case 60: {
      const lands = p.library
        .filter(t.land)
        .filter((u, i, all) => all.findIndex((o) => o.n === u.n) === i)
      if (lands.length) choose(t.zone(lands, 'fetch', 'Find '))
      else {
        g.shuffle(p)
        g.bottle(p, 1)
      }
      return
    }
    case 61:
      if (a && own(a)) {
        if (a.counters) boost(a, 1, 1)
        if (b && !own(b))
          g.batch([
            { target: b.id, source: a, amount: g.power(a) },
            { target: a.id, source: b, amount: g.power(b) },
          ])
      }
      return
    case 62:
      g.token(p, 128)
      return
    case 65:
      if (a) {
        const player = g.controller(a)
        g.remove([a], 'die')
        g.token(player, 128)
      }
      return
    case 66:
      g.draw(p, Math.min(3, t.mine.filter((u) => u.counters > 0).length))
      return
    case 67:
      g.bottle(p, 3)
      p.jarUntil.push(later(g, p))
      return
    case 68:
      if (a && b && own(a) && own(b) && a.counters)
        choose(
          Array.from({ length: a.counters + 1 }, (_, k) =>
            yes('Move ' + k + ' and draw', 'graft', [String(k)], k),
          ),
        )
      else if (us.some(own)) g.draw(p)
      return
    case 69:
      if (self) g.counter(self)
      return
    case 70:
      if (m === 'porters') tokens(2, 128)
      else if (p.spent) for (const u of t.mine.filter(token)) g.counter(u)
      return
    case 71:
      choose(extraLands(t))
      return
    case 72:
      if (m === 'heirs') tokens(Number(item.data![0]))
      else if (self && t.mine.some((u) => other(u) && u.counters > 0))
        optional([yes('Move all counters onto ' + t.name(s), 'gatherAll')])
      return
    case 73: {
      if (!hours(p).length) return
      const top = p.library.slice(0, 2)
      choose(
        top.map((c) => yes('Keep ' + t.name(c), 'orchard', [c.id, String(top.length)], g.card(c).cost)),
      )
      return
    }
    case 76:
    case 82:
      drain()
      return
    case 79:
      g.lose(q, 1)
      return
    case 81:
      if (p.sacrificed)
        choose(
          t.zone(
            p.grave.filter((r) => t.creature(r) && g.card(r).cost <= 2),
            'toHand',
            'Return ',
          ),
        )
      return
    case 84:
      g.mill(p, 3)
      optional(t.zone(p.grave.filter(t.creature), 'toHand', 'Return '))
      return
    case 85:
      if (a) {
        const amount = anyDied(g) ? -4 : -2
        boost(a, amount, amount)
      }
      return
    case 86:
      g.draw(p, 2)
      return
    case 87:
    case 110:
      if (a && (n === 87 || (a.attack && g.power(a) >= 4))) {
        const player = g.controller(a)
        g.remove([a], n === 87 ? 'die' : 'exile')
        if (n === 87) g.token(player, 127)
        else g.bottle(player, 1)
      }
      return
    case 88:
      g.bottle(p, 1)
      return
    case 89:
      if (self) g.counter(self)
      return
    case 90:
      if (a) {
        boost(a, -1, -1)
        g.gain(p, 1)
      }
      return
    case 91:
      if (grave) {
        p.hand.push(g.take(grave.id))
        if (self && bequest[grave.n]) g.counter(self)
      }
      return
    case 92:
      g.mill(p, 2)
      if (g.card(Number(item.data![0])).kind === 'creature') g.token(p, 127)
      return
    case 93:
      if (!a?.damage) return
      g.remove([a], 'die')
      g.token(p, 127)
      if (token(a)) g.draw(p)
      return
    case 94:
      optional(
        t.mine.map((u) =>
          yes(
            'Sacrifice ' + t.show(u),
            'exchange',
            [u.id],
            p.grave.some((c) => t.creature(c) && g.card(c).cost < g.card(u).cost) ? 1 : -3,
          ),
        ),
      )
      return
    case 95:
    case 119:
      collect(t, item, g.side(g.d.active))
      return
    case 96: {
      if (!a) return
      const owner = g.controller(a)
      const [card] = g.remove([a], 'exile')
      if (card && owner.field.length >= 2)
        choose(
          [
            skip('Leave in the Void'),
            ...pairs(owner.field).map(([x, y]) =>
              yes('Sacrifice ' + t.show(x) + ' + ' + t.show(y), 'foreclose', [card.id, x.id, y.id], -1),
            ),
          ],
          owner,
        )
      return
    }
    case 97: {
      const card = g.d.sides.flatMap((s) => s.grave).find((c) => c.id === id)
      if (card && anyDied(g)) g.enter(p, g.take(card.id))
      return
    }
    case 102:
      g.gain(p, 2)
      return
    case 103:
      if (a && other(a)) a.shield += 2
      return
    case 104:
      if (a) a.tapped = false
      return
    case 105:
      if (a?.attack && other(a)) a.traits.push('Lifesteal')
      return
    case 107:
      if (a?.attack && other(a) && g.power(a) <= 2) a.traits.push('Flying')
      return
    case 108:
      if (m === 'gain4') g.gain(p, 4)
      else for (const u of us) if (own(u) && token(u)) g.counter(u)
      return
    case 109:
      if (a && own(a)) {
        if (a.used.includes('shield')) {
          a.used = a.used.filter((use) => use !== 'shield')
          if (g.card(a).keyword === 'Shield' || g.card(a).script?.keywords.includes('Shield'))
            a.used.push('temporaryShield')
        }
        a.traits.push('Shield')
        if (a.counters) g.gain(p, 2)
      }
      return
    case 111:
      g.token(p, 128)
      g.token(p, 127)
      return
    case 112:
      if (self && a?.tapped) self.keep = g.remove([a], 'exile')[0]
      return
    case 114:
      for (const u of us) if (own(u) && other(u) && g.power(u) <= 2) u.tapped = false
      return
    case 115:
      if (a && weakest(g, t).includes(a)) g.counter(a)
      return
    case 117: {
      if (!a || !own(a)) return
      const [card] = g.remove([a], 'exile')
      if (card) g.enter(g.side(card.owner), g.take(card.id))
      if (g.d.active !== p.id) g.token(p, 127)
      return
    }
    case 118: {
      const moth = g.token(p, 127)
      if (p.gained) g.counter(moth)
      return
    }
    case 120:
      procession(
        t,
        item,
        tokens(3, 128).map((u) => u.id),
      )
      return
    case 121:
      if (b && own(b)) {
        if (a && own(a)) transfer(g, a, b, 1)
        b.traits.push('Flying')
      }
      return
    case 122:
      for (const u of t.mine) if (u.attack) u.traits.push('Lifesteal')
      return
    case 124:
      if (self?.counters) optional(t.zone(t.mine.filter(other), 'passOne', 'Move one to '))
      return
  }
}
