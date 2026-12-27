import type { Side, Unit } from './bell/model'
import type { Game } from './bell/runtime'

// Save only the author's expression. Every operand pairs its printed meaning
// with a read of public game state. No object paths, arbitrary code or hidden cards.
type Amount = { text: string; read: (g: Game, p: Side) => number }
const creatures = (g: Game, p: Side) => p.field.filter((u) => g.card(u).kind === 'creature')
const count =
  (test: (g: Game, u: Unit) => boolean): Amount['read'] =>
  (g, p) =>
    creatures(g, p).filter((u) => test(g, u)).length
const amounts: Record<string, Amount> = {
  hand: { text: 'your hand size', read: (_, p) => p.hand.length },
  life: { text: 'your life total', read: (_, p) => p.life },
  grave: { text: 'your discard pile size', read: (_, p) => p.grave.length },
  lands: { text: 'your land count', read: (g, p) => p.field.filter((u) => g.isLand(u)).length },
  creatures: { text: 'your creature count', read: (g, p) => creatures(g, p).length },
  tapped: { text: 'your tapped creature count', read: count((_, u) => u.tapped) },
  ready: { text: 'your untapped creature count', read: count((_, u) => !u.tapped) },
  wounded: { text: 'your damaged creature count', read: count((_, u) => u.damage > 0) },
  marked: { text: 'your count of creatures with +1/+1 counters', read: count((_, u) => u.counters > 0) },
  tokens: { text: 'your creature token count', read: count((_, u) => u.n === 127 || u.n === 128) },
  power: {
    text: 'your creatures’ total power',
    read: (g, p) => creatures(g, p).reduce((n, u) => n + g.power(u), 0),
  },
  powers: {
    text: 'the number of different powers among your creatures',
    read: (g, p) => new Set(creatures(g, p).map((u) => g.power(u))).size,
  },
  costs: {
    text: 'the number of different mana values among your creatures',
    read: (g, p) => new Set(creatures(g, p).map((u) => g.card(u).cost)).size,
  },
}

export const conditionGuide = {
  condition:
    'Write a short comparison of amounts using <, >, =, <= or >=. Either side can add amounts with +. Use integers 0–20. For the opponent use a prefix as in foe.hand. Join comparisons with & (all) or | (any), never both. Use at most 100 characters and keep the printed condition under 140 characters. Use only amounts below. Check at the time of the trigger.',
  amounts: Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, value.text])),
}

function operand(key: string): Amount | undefined {
  if (/^(?:[0-9]|1[0-9]|20)$/.test(key)) return { text: key, read: () => Number(key) }
  const foe = key.startsWith('foe.')
  const name = foe ? key.slice(4) : key
  if (!Object.hasOwn(amounts, name)) return
  const amount = amounts[name]
  return foe
    ? { text: amount.text.replace('your', 'your opponent’s'), read: (g, p) => amount.read(g, g.foe(p)) }
    : amount
}

function sum(input: string) {
  const keys = input.split('+').map((s) => s.trim())
  const terms: Amount[] = []
  for (const key of keys) {
    const term = operand(key)
    if (!term) return
    terms.push(term)
  }
  return {
    key: keys.sort().join('+'),
    text: terms.map((t) => t.text).join(' plus '),
    read: (g: Game, p: Side) => terms.reduce((n, t) => n + t.read(g, p), 0),
  }
}

function comparison(input: string) {
  const parts = input.split(/(<=|>=|=|<|>)/)
  if (parts.length !== 3 || !/[a-z]/.test(input)) return
  const [lhs, op, rhs] = parts
  const a = sum(lhs),
    b = sum(rhs)
  if (!a || !b || a.key === b.key) return
  // Orient equivalent tests alike for edition memory, even after a rewrite.
  const reverse = op.startsWith('>') || (op === '=' && a.key > b.key)
  const [left, right] = reverse ? [b, a] : [a, b]
  const sign = op.replace('>', '<')
  const phrase = {
    '<': 'is less than',
    '>': 'is greater than',
    '=': 'equals',
    '<=': 'is at most',
    '>=': 'is at least',
  }[op]
  return {
    key: left.key + sign + right.key,
    text: a.text + ' ' + phrase + ' ' + b.text,
    matches(g: Game, p: Side) {
      const x = left.read(g, p),
        y = right.read(g, p)
      return sign === '=' ? x === y : sign === '<' ? x < y : x <= y
    },
  }
}

export function compileCondition(source: string) {
  if (typeof source !== 'string' || source.length > 100) return
  const any = source.includes('|')
  const join = any ? '|' : '&'
  const tests: NonNullable<ReturnType<typeof comparison>>[] = []
  for (const clause of source.split(join)) {
    const test = comparison(clause)
    if (!test) return
    tests.push(test)
  }
  const text = tests.map((t) => t.text).join(any ? ' or ' : ' and ')
  const keys = tests.map((t) => t.key).sort()
  if (text.length >= 140 || new Set(keys).size !== keys.length) return
  return {
    key: keys.join(join),
    text,
    matches: (g: Game, p: Side) =>
      any ? tests.some((t) => t.matches(g, p)) : tests.every((t) => t.matches(g, p)),
  }
}
