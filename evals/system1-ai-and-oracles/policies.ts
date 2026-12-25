import {
  canAttack,
  canBlock,
  canCast,
  duelView,
  fight,
  responding,
  targets,
  UNDERTOW,
  type BattleView,
  type Duel,
  type CombatAction,
  type Unit,
} from '../../src/duel'
import { cardType } from '../../src/edition'
import { readyFor } from '../../src/mechanic'
import { fork } from './game'

export type Move = Exclude<CombatAction, { type: 'concede' }>
export const bots = ['System 1', 'Random', 'Greedy', 'Two-ply']
export const defaults = [1, 1, 1, 1]
export const factors = ['Pressure', 'Board', 'Resources', 'Triggers']

// One automatic payment per cast. Every hand slot, legal target, ready
// attack subset and partial matching of blockers to attackers is distinct.
function casts(v: BattleView) {
  const moves: Move[] = []
  if (v.winner || v.priority !== v.you.id) return moves
  v.hand.forEach((_, index) => {
    if (!canCast(v, index)) return
    const ts = targets(v, index)
    if (ts.length) for (const target of ts) moves.push({ type: 'cast', index, target })
    else moves.push({ type: 'cast', index })
  })
  return moves
}
export function legal(v: BattleView) {
  const moves = casts(v)
  if (v.winner || v.priority !== v.you.id) return moves
  if (responding(v)) moves.push({ type: 'pass' })
  else if (v.phase === 'main') {
    const units = v.afterCombat ? [] : v.you.units.filter(canAttack)
    for (let mask = (1 << units.length) - 1; mask >= 0; mask--) {
      const attackers: string[] = []
      for (let i = 0; i < units.length; i++) if (mask & (1 << i)) attackers.push(units[i].id)
      moves.push({ type: 'attack', attackers })
    }
  } else if (v.phase === 'block') {
    const blocks: Record<string, string> = {}
    const attackers = v.foe.units.filter((u) => v.attackers.includes(u.id))
    function pair(i: number, used: number) {
      if (i === attackers.length) {
        moves.push({ type: 'block', blocks: { ...blocks } })
        return
      }
      const a = attackers[i]
      for (let j = 0; j < v.you.units.length; j++) {
        const u = v.you.units[j]
        if (!(used & (1 << j)) && canBlock(u, a)) {
          blocks[a.id] = u.id
          pair(i + 1, used | (1 << j))
          delete blocks[a.id]
        }
      }
      pair(i + 1, used)
    }
    pair(0, 0)
  }
  return moves
}
const value = (u: Unit) =>
  u.attack * 1.35 + u.health * 0.72 + (u.ward ? 2 : 0) + (u.card.signature ? 1 : 0)
const kills = (a: Unit, b: Unit) =>
  !b.ward && a.attack > 0 && (a.attack >= b.health || a.card.keyword === 'Venom')
const trade = (a: Unit, b: Unit) => (kills(a, b) ? value(b) : 0) - (kills(b, a) ? value(a) : 0)
export function evaluate(v: BattleView, m: Move, w = defaults) {
  const { you: y, foe: f, mechanic: r } = v
  let pressure = 0,
    board = 0,
    economy = 0,
    bonus = 0,
    direct = 0,
    trigger = false,
    greedy = 0
  if (m.type === 'cast') {
    const c = v.hand[m.index],
      t = cardType(c),
      n = c.amount ?? 1
    const enemy = f.units.find((u) => u.id === m.target)
    greedy = c.cost + 0.1
    if (t === 'Land') {
      economy = 12 + (y.lands.some((l) => l.school === c.school) ? 0 : 3)
      greedy = 10
      trigger = r?.timing === 'land'
    } else {
      trigger =
        (r?.timing === 'second' && y.nonlandCasts === 1) ||
        (r?.timing === 'answer' && !!v.stack?.length) ||
        (r?.timing === 'spell' && c.kind === 'spell') ||
        (r?.timing === 'enter' && c.kind === 'creature')
      economy = 0.3
      if (t === 'Creature') {
        board = c.power * 1.35 + c.health * 0.72 + (c.signature ? 1.6 : 0) + (c.keyword ? 1 : 0)
        if (c.art === 15) board += y.units.length * 2
        if (c.signature && r?.timing === 'land' && !y.landPlayed && v.hand.some((a) => a.art === 23))
          bonus += 13
        greedy = c.power + c.health
      } else if (t === 'Artifact' || t === 'Enchantment') economy = 5
      else if (m.target === UNDERTOW) board = 5 + v.stack!.at(-1)!.card.cost * 2
      else
        switch (c.effect) {
          case 'burn':
            if (enemy) {
              board = enemy.ward ? 1 : n >= enemy.health ? value(enemy) + 2 : 0.4
              greedy = enemy.health <= n ? enemy.attack + 1 : n * 0.5
            } else {
              direct = n
              greedy = n * 1.5
              pressure = n * (f.life <= 6 ? 2 : 1)
            }
            break
          case 'siphon':
            direct = n
            pressure = 2 * n
            greedy = 2 * n
            break
          case 'heal':
            pressure = n * (y.life < 8 ? 1.4 : 0.45)
            greedy = n
            break
          case 'grow':
            board = n * 2 + (y.units.find((u) => u.id === m.target)?.card.keyword === 'Flying' ? 2 : 0)
            greedy = 2 * n
            break
          case 'rally':
            board = n * y.units.length * 2
            greedy = board
            break
          case 'frost':
            board = enemy!.attack * (v.attackers.includes(enemy!.id) ? 2 : 1)
            greedy = enemy!.attack
            break
          case 'draw':
            economy = n * 2
            greedy = n
            break
          case 'blast':
            for (const u of f.units) {
              board += !u.ward && u.health <= n ? value(u) : 0.3
              greedy += Math.min(n, u.health)
            }
            break
        }
      if (c.kind === 'spell' && v.active === y.id)
        direct += y.permanents.filter((a) => a.art === 20).length
    }
  } else if (m.type === 'attack' && m.attackers.length) {
    trigger = r?.timing === 'attack'
    const ready = f.units.filter((b) => !b.frozen && !b.tapped)
    const remaining = [...ready]
    for (const id of m.attackers) {
      const a = y.units.find((u) => u.id === id)!
      greedy += a.attack
      let worst = -1
      for (let i = 0; i < remaining.length; i++) {
        const b = remaining[i]
        if (canBlock(b, a) && (worst === -1 || trade(a, b) < trade(a, remaining[worst]))) worst = i
      }
      if (worst === -1) {
        direct += a.attack
        pressure += a.attack * 1.15
      } else {
        const b = remaining.splice(worst, 1)[0]
        board += Math.min(a.attack, trade(a, b)) - 0.3
      }
      if (a.card.keyword !== 'Vigilance' && ready.length) board -= 0.35
    }
  } else if (m.type === 'block') {
    trigger = r?.timing === 'block' && Object.keys(m.blocks).length > 0
    let unblocked = 0
    for (const a of f.units)
      if (v.attackers.includes(a.id)) {
        const b = y.units.find((u) => u.id === m.blocks[a.id])
        if (!b) {
          unblocked += a.attack
          continue
        }
        const excess = a.card.keyword === 'Trample' ? Math.max(0, a.attack - b.health) : 0
        unblocked += excess
        pressure += (a.attack - excess) * (y.life < 8 ? 1.6 : 0.8)
        board += trade(b, a)
        greedy += a.attack + (kills(b, a) ? a.attack : 0)
      }
    if (unblocked >= y.life) pressure -= 100
  }
  if (trigger && r) {
    const c = m.type === 'cast' ? v.hand[m.index] : null
    const state =
      c?.art === 23
        ? { ...y, lands: [...y.lands, c] }
        : c?.kind === 'creature' && r.timing === 'enter'
          ? { ...y, units: [...y.units, c] }
          : y
    if (readyFor(r, state, f)) {
      bonus += 3 + y.units.filter((u) => u.card.signature).length * 2
      direct +=
        (r.reward === 'spark' ? 2 : r.reward === 'drain' ? 1 : 0) +
        y.units.filter((u) => u.card.signature === 'spark').length
    }
  }
  if (direct >= f.life) pressure += 100
  const parts = [pressure, board, economy, bonus]
  return { parts, greedy, score: pressure * w[0] + board * w[1] + economy * w[2] + bonus * w[3] }
}

function position(g: Duel, id: string) {
  if (g.winner) return g.winner === id ? 1e5 : -1e5
  let net = 0
  for (const s of g.sides) {
    let x = s.life * 1.35 + s.hand.length * 1.45 + s.lands.length * 2 + s.permanents.length * 4
    for (const u of s.units) x += value(u) - (u.frozen ? 1.7 : 0) - (u.tapped ? 0.35 : 0)
    net += s.id === id ? x : -x
  }
  return net
}
export function after(g: Duel, m: Move) {
  const child = fork(g)
  fight(child, child.priority, m)
  return child
}

// A ply is a priority decision. A follow-up by the same seat maximizes.
// Unknown cards occupy hand space but have no playable action.
export function search(g: Duel, m: Move) {
  const id = g.priority
  const child = after(g, m)
  if (child.winner) return 2 * position(child, id)
  const maximize = child.priority === id
  let best = maximize ? -Infinity : Infinity
  for (const reply of legal(duelView(child, child.priority))) {
    const score = position(after(child, reply), id)
    best = maximize ? Math.max(score, best) : Math.min(score, best)
  }
  return Math.abs(best) === 1e5 ? best : best + 0.01 * position(child, id)
}
export function decide(g: Duel, bot: number, next: () => number) {
  const v = duelView(g, g.priority),
    moves = legal(v)
  if (moves.length === 1) return { moves, pick: moves[0] }
  if (bot === 1) return { moves, pick: moves[Math.floor(next() * moves.length)] }
  const tree = bot === 3 ? fork(g, g.priority) : null
  let best = -Infinity,
    pick = moves[0]
  for (const move of moves) {
    const score = tree
      ? search(tree, move)
      : bot === 2
        ? evaluate(v, move).greedy
        : evaluate(v, move).score
    if (score > best) {
      best = score
      pick = move
    }
    if (tree && score === 2e5) break
  }
  return { moves, pick }
}

// Selection-only version of the same policy. The inspector and referee
// still materialize the full list. Six 3-bit lanes encode a formation.
// Visit in precisely the same order, including ties and the empty block.
export function chooseFast(v: BattleView, w = defaults): Move {
  if (v.winner || v.priority !== v.you.id) throw Error('No priority')
  const defending = v.phase === 'block' && !responding(v)
  let best = -Infinity,
    pick: Move | undefined
  for (const m of defending ? casts(v) : legal(v)) {
    const score = evaluate(v, m, w).score
    if (score > best) {
      best = score
      pick = m
    }
  }
  if (!defending) return pick!
  const { you, foe, mechanic } = v
  const attackers = foe.units.filter((a) => v.attackers.includes(a.id))
  const edges = attackers.map((a) =>
    you.units.flatMap((b, j) => {
      if (!canBlock(b, a)) return []
      const excess = a.card.keyword === 'Trample' ? Math.max(0, a.attack - b.health) : 0
      return [
        {
          bit: 1 << j,
          id: j + 1,
          pressure: (a.attack - excess) * (you.life < 8 ? 1.6 : 0.8),
          board: trade(b, a),
          excess,
        },
      ]
    }),
  )
  const earns = mechanic?.timing === 'block' && readyFor(mechanic, you, foe)
  const bonus = earns ? 3 + 2 * you.units.filter((u) => u.card.signature).length : 0
  const lethal =
    earns &&
    foe.life <=
      you.units.filter((u) => u.card.signature === 'spark').length +
        (mechanic.reward === 'spark' ? 2 : mechanic.reward === 'drain' ? 1 : 0)
  let winner = -1
  function visit(i: number, used: number, code: number, pressure: number, board: number, damage: number) {
    if (i === attackers.length) {
      if (damage >= you.life) pressure -= 100
      if (used && lethal) pressure += 100
      const score = pressure * w[0] + board * w[1] + (used ? bonus * w[3] : 0)
      if (score > best) {
        best = score
        winner = code
      }
      return
    }
    const options = edges[i]
    for (let k = 0; k < options.length; k++) {
      const e = options[k]
      if (!(used & e.bit))
        visit(
          i + 1,
          used | e.bit,
          code | (e.id << (i * 3)),
          pressure + e.pressure,
          board + e.board,
          damage + e.excess,
        )
    }
    visit(i + 1, used, code, pressure, board, damage + attackers[i].attack)
  }
  visit(0, 0, 0, 0, 0, 0)
  if (winner < 0) return pick!
  const blocks: Record<string, string> = {}
  for (const [i, a] of attackers.entries()) {
    const id = (winner >>> (3 * i)) & 7
    if (id) blocks[a.id] = you.units[id - 1].id
  }
  return { type: 'block', blocks }
}
