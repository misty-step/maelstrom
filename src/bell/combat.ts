import type { Move, Side, Unit } from './model'
import { Game } from './runtime'

function canBlock(g: Game, b: Unit, a: Unit) {
  return (
    g.card(b).kind === 'creature' &&
    !b.tapped &&
    !b.noBlock &&
    (b.n !== 63 || g.card(b).script || g.power(a) > 2) &&
    (!g.has(a, 'Flying') || g.has(b, 'Flying') || g.has(b, 'Reach') || g.has(b, 'Guard'))
  )
}
const attackers = (g: Game) => g.side(g.d.active).field.filter((u) => u.attack)
const blockers = (g: Game, a: Unit) =>
  g.foe(g.side(g.d.active)).field.filter((b) => b.blocks.includes(a.id))
const lethal = (g: Game, u: Unit, t: Unit) =>
  g.has(u, 'Venom') ? 1 : Math.max(0, g.health(t) - t.damage)
const shielded = (g: Game, u: Unit) => g.has(u, 'Shield') && !u.used.includes('shield')
function favorable(g: Game, u: Unit, v: Unit) {
  const uShield = shielded(g, u)
  const vShield = shielded(g, v)
  const kills = !vShield && g.power(u) >= lethal(g, u, v)
  const dies = !uShield && g.power(v) >= lethal(g, v, u)
  return !dies ? (kills ? 3 : 2) : kills ? (g.card(v).cost >= g.card(u).cost ? 1 : -1) : -2
}

export function declare(g: Game, p: Side): Move[] {
  const d = g.d
  const picks = d.selecting!
  const moves: Move[] = []
  const q = g.foe(p)
  const toggle = (a: string[], i: number) => () => {
    if (i < 0) picks.push(a)
    else picks.splice(i, 1)
  }
  if (d.phase === 'Attackers') {
    const ready = p.field.filter(
      (u) => g.card(u).kind === 'creature' && (!u.sick || g.has(u, 'Haste')) && !u.tapped,
    )
    for (const a of ready) {
      const i = picks.findIndex(([id]) => id === a.id)
      const enemies = q.field.filter((b) => canBlock(g, b, a))
      const bad = enemies.some((b) => favorable(g, a, b) < 0)
      const rush = ready.length >= enemies.length + 2 || g.has(a, 'Vigilance') || g.power(a) >= q.life
      const score = g.power(a) <= 0 ? -1 : !bad || rush || g.has(a, 'Menace') ? 2 : -1
      moves.push({
        kind: 'attack',
        label: (i < 0 ? 'Attack with ' : 'Withdraw ') + g.card(a).name,
        source: a.id,
        score: i < 0 ? score : -8,
        go: toggle([a.id], i),
      })
    }
    moves.push({
      kind: 'pass',
      score: 0,
      label: picks.length ? 'Send ' + picks.length + ' attacking' : 'Skip attacks',
      go: () => {
        const units = picks.map(([id]) => g.unit(id)!)
        for (const a of units) {
          a.attack = true
          if (!g.has(a, 'Vigilance')) a.tapped = true
        }
        delete d.selecting
        if (units.length) {
          d.phase = 'After attacks'
          g.record({ kind: 'attack', ids: units.map((u) => u.id) })
          g.log(p.name + ' attacks with ' + units.map((u) => g.card(u).name).join(', ') + '.')
          g.emit({ kind: 'attack', p, units })
        } else d.phase = 'Second main'
        d.priority = d.active
      },
    })
  } else {
    const group = attackers(g)
    const options = p.field.filter((b) => g.card(b).kind === 'creature' && !b.tapped && !b.noBlock)
    // A token army can yield hundreds of legal pairs. Index the selected
    // edges once. Counting every potential partner again inside each pair
    // would waste an entire extra pass over the battlefield per choice.
    const assigned = new Map<string, Map<string, number>>()
    const counts = new Map<string, number>()
    for (const [i, [x, y]] of picks.entries()) {
      const links = assigned.get(x) ?? new Map<string, number>()
      links.set(y, i)
      assigned.set(x, links)
      counts.set(y, (counts.get(y) ?? 0) + 1)
    }
    const free = (u: Unit) =>
      (assigned.get(u.id)?.size ?? 0) < (u.n === 52 && !g.card(u).script && u.counters > 0 ? 2 : 1)
    const incoming = group.filter((a) => !counts.has(a.id)).reduce((n, u) => n + g.power(u), 0)
    const invalid = new Set(group.filter((a) => g.has(a, 'Menace') && counts.get(a.id) === 1))
    const needsPartner = new Set(
      group.filter((a) => {
        if (!g.has(a, 'Menace') || counts.has(a.id)) return false
        let n = 0
        for (const b of options) if (free(b) && canBlock(g, b, a) && ++n === 2) return false
        return true
      }),
    )
    for (const b of options)
      for (const a of group) {
        const i = assigned.get(b.id)?.get(a.id) ?? -1
        if (i < 0 && (!free(b) || !canBlock(g, b, a))) continue
        const n = counts.get(a.id) ?? 0
        const need = g.has(a, 'Menace') ? 2 : 1
        let score = needsPartner.has(a) || n >= need ? -4 : incoming >= p.life ? 4 : favorable(g, b, a)
        if (invalid.size) score = invalid.has(a) ? 8 : -5
        moves.push({
          kind: 'block',
          label: (i < 0 ? 'Block ' : 'Leave ') + g.card(a).name + ' with ' + g.card(b).name,
          source: b.id,
          targets: [a.id],
          score: i < 0 ? score : -9,
          go: toggle([b.id, a.id], i),
        })
      }
    if (!invalid.size)
      moves.push({
        kind: 'pass',
        label: picks.length ? 'Lock blocks' : 'Take the attack',
        score: 0,
        go: () => {
          if (picks.length) g.record({ kind: 'block', pairs: picks })
          for (const [x, y] of picks) {
            const b = g.unit(x)!
            b.blocks.push(y)
            b.blockedThisTurn = true
            g.unit(y)!.blocked = true
          }
          g.log(
            p.name +
              (picks.length
                ? ' blocks with ' +
                  [...new Set(picks.map(([x]) => x))].map((x) => g.card(g.unit(x)!).name).join(', ') +
                  '.'
                : ' declines to block.'),
          )
          if (picks.length)
            g.emit({ kind: 'block', p, units: [...new Set(picks.map(([x]) => g.unit(x)!))] })
          delete d.selecting
          d.phase = 'After blocks'
          d.priority = d.active
        },
      })
  }
  return moves
}

function participants(g: Game) {
  const p = g.side(g.d.active)
  return [...attackers(g), ...g.foe(p).field.filter((u) => u.blocks.length)]
}

function targets(g: Game, u: Unit) {
  const enemies = u.attack ? blockers(g, u) : attackers(g).filter((a) => u.blocks.includes(a.id))
  const through =
    u.attack && (!u.blocked || g.has(u, 'Trample')) ? g.foe(g.side(g.d.active)).id : undefined
  return { enemies, through }
}

/** Record one target per point, separately for every source and damage step. */
function distribution(g: Game) {
  const assignments: Record<string, string[]> = {}
  for (const u of participants(g)) {
    if (g.d.strike && !g.has(u, 'Double strike')) continue
    const { enemies, through } = targets(g, u)
    if (!enemies.length && !through) continue
    const ids: string[] = []
    let remaining = Math.max(0, g.power(u))
    for (const e of enemies) {
      const n = Math.min(remaining, lethal(g, u, e))
      ids.push(...Array<string>(n).fill(e.id))
      remaining -= n
    }
    ids.push(...Array<string>(remaining).fill(through ?? enemies.at(-1)!.id))
    assignments[u.id] = ids
  }
  return assignments
}

function hits(assignments: Record<string, string[]>, g: Game) {
  return Object.entries(assignments).flatMap(([id, ids]) =>
    [...new Set(ids)].map((target) => ({
      source: g.unit(id)!,
      target,
      amount: ids.filter((t) => t === target).length,
    })),
  )
}

function deal(g: Game) {
  const d = g.d
  const packets = hits(d.assigns!, g)
  g.batch(packets, true)
  if (packets.length)
    g.log(
      (d.strike ? 'First strike' : 'Combat') +
        ' · ' +
        packets
          .map(
            ({ source, target, amount }) =>
              g.card(source).name +
              ' → ' +
              (g.unit(target) ? g.card(g.unit(target)!).name : g.side(target).name) +
              ' ' +
              amount,
          )
          .join(', '),
    )
  d.phase = d.strike ? 'First strike' : 'Damage'
  d.priority = d.active
  delete d.assigns
  delete d.assigning
  delete d.strike
}

export function beginDamage(g: Game) {
  const d = g.d
  if (d.phase === 'After blocks' && participants(g).some((u) => g.has(u, 'Double strike')))
    d.strike = participants(g)
      .filter((u) => g.has(u, 'Double strike'))
      .map((u) => u.id)
  d.assigns = distribution(g)
  d.assigning = d.priority = d.active
}

export function assign(g: Game, p: Side) {
  const d = g.d
  const moves: Move[] = []
  const title = (id: string) => (g.unit(id) ? g.card(g.unit(id)!).name : g.side(id).name)
  for (const u of p.field) {
    const rows = d.assigns![u.id]
    if (!rows?.length) continue
    const { enemies, through } = targets(g, u)
    const candidates = enemies.map((u) => u.id)
    if (through) candidates.push(through)
    for (const from of new Set(rows))
      for (const to of candidates) {
        if (from === to) continue
        const next = rows.slice()
        next[next.indexOf(from)] = to
        if (
          through &&
          next.includes(through) &&
          enemies.some((t) => next.filter((x) => x === t.id).length < lethal(g, u, t))
        )
          continue
        moves.push({
          kind: 'assign',
          source: u.id,
          targets: [from, to],
          label: `${title(u.id)} · Move 1 from ${title(from)} to ${title(to)}`,
          score: -1,
          go: () => {
            d.assigns![u.id] = next
          },
        })
      }
  }
  moves.push({
    kind: 'pass',
    label: 'Confirm damage',
    score: 0,
    go: () => {
      if (p.id === d.active) d.assigning = d.priority = g.foe(p).id
      else deal(g)
    },
  })
  return moves
}

/** Preview declared damage without exposing a rival's uncommitted choices or
 * modifying the server board. Responses and later death triggers may change it. */
export function project(game: Game, viewer: string, incoming: Record<string, number> = {}): string[] {
  if (!['After attacks', 'Blockers', 'After blocks', 'First strike'].includes(game.d.phase)) return []
  const g = new Game(structuredClone(game.d), game.world)
  const d = g.d
  if (d.phase === 'Blockers' && d.priority === viewer)
    for (const [x, y] of d.selecting ?? []) {
      g.unit(x)!.blocks.push(y)
      g.unit(y)!.blocked = true
    }
  if (d.phase !== 'First strike') d.phase = 'After blocks'
  if (!d.assigns) beginDamage(g)
  else if (d.assigning && d.assigning !== viewer) {
    const defaults = distribution(g)
    for (const u of g.side(d.assigning).field) if (defaults[u.id]) d.assigns[u.id] = defaults[u.id]
  }
  const result: string[] = []
  const wave = () => {
    const packets = hits(d.assigns!, g)
    const previous = new Map(packets.map(({ target }) => [target, g.unit(target)?.damage]))
    const start = d.moments?.at(-1)?.seq ?? 0
    g.batch(packets, true)
    for (const e of d.moments ?? [])
      if (e.seq > start && e.kind === 'hit') incoming[e.id] = (incoming[e.id] ?? 0) + e.amount
    for (const { target, source, amount } of packets) {
      const u = g.unit(target)
      const name = u ? g.card(u).name : g.side(target).name
      const prevented = u && u.damage === previous.get(target)
      const dead = u && (u.venom || u.damage >= g.health(u))
      result.push(
        (d.strike ? 'First · ' : '') +
          g.card(source).name +
          ' → ' +
          amount +
          ' to ' +
          name +
          (prevented ? ' · prevented' : dead ? ' · lethal' : ''),
      )
    }
  }
  wave()
  if (d.strike && !d.sides.some((s) => s.life <= 0)) {
    delete d.strike
    for (;;) {
      const dead = d.sides.flatMap((p) =>
        p.field.filter((u) => g.card(u).kind === 'creature' && (u.venom || u.damage >= g.health(u))),
      )
      if (!dead.length) break
      g.remove(dead, 'die')
    }
    d.assigns = distribution(g)
    wave()
  }
  return result
}
