import type { Game } from './runtime'
import { basic, ref, type Payment } from './runtime'
import { manaNotation } from '../manaCost'
import type { BellDuel, Item, Move, Option, Phase, Ref, Side, Unit } from './model'
import { abilities, ambush, casts, discount } from './effects'
import { assign, beginDamage, declare } from './combat'
import { prepareScriptTriggers, scriptTargetHint } from './script'
import { legendary } from '../edition'

function startTurn(g: Game, p: Side) {
  const d = g.d
  d.turn++
  g.record({ kind: 'turn', seat: p.id })
  d.active = d.priority = p.id
  d.phase = 'Upkeep'
  d.delayed = []
  for (const side of d.sides) {
    side.law = side.sacrificed = side.died = side.gained = side.spent = side.land = side.leftGrave = false
    side.nextReduction = side.mana = side.spells = side.creatures = 0
    side.jarUntil = side.jarUntil.filter((t) => t >= d.turn)
    for (const u of side.field) {
      u.used =
        (g.card(u).keyword === 'Shield' || g.card(u).script?.keywords.includes('Shield')) &&
        u.used.some((k) => k === 'shield' || k === 'temporaryShield')
          ? ['shield']
          : []
      u.blockedThisTurn = false
      if (side === p) {
        u.sick = false
        if (!u.freeze) u.tapped = false
        u.freeze = false
      }
    }
  }
  g.log(`Turn ${d.turn} · ${p.name}`)
  g.emit({ p, kind: 'upkeep', units: [] })
}

function advance(g: Game) {
  const d = g.d
  d.priority = d.active
  const p = g.side(d.active)
  const q = g.foe(p)
  p.mana = q.mana = 0
  const phase = (next: Phase) => {
    d.phase = next
  }
  switch (d.phase) {
    case 'Upkeep':
      phase('Draw')
      if (d.turn > 1) g.draw(p)
      break
    case 'Draw': {
      phase('First main')
      const hours = p.field.filter((u) => u.n === 126)
      if (hours.length) {
        p.mana += hours.length
        g.record({ kind: 'bank', seat: p.id, amount: hours.length })
        g.log(p.name + ' gains ' + hours.length + ' colorless mana for the first main phase.')
        g.remove(hours, 'sacrifice')
      }
      break
    }
    case 'First main':
      phase('Start of combat')
      g.emit({ p, kind: 'combat', units: [] })
      break
    case 'Start of combat':
      phase('Attackers')
      d.selecting = []
      break
    case 'After attacks':
      if (!p.field.some((u) => u.attack)) {
        phase('Second main')
        break
      }
      phase('Blockers')
      d.selecting = []
      d.priority = q.id
      break
    case 'After blocks':
    case 'First strike':
      beginDamage(g)
      break
    case 'Damage':
      for (const u of [...p.field, ...q.field]) {
        u.blocks = []
        u.attack = u.blocked = false
      }
      phase('Second main')
      break
    case 'Second main':
      phase('End step')
      g.emit({ p, kind: 'end', units: [] })
      break
    case 'End step':
      phase('Cleanup')
      break
    case 'Cleanup':
      for (const u of [...p.field, ...q.field]) {
        u.shield = u.dp = u.dh = u.damage = 0
        u.noBlock = false
        u.traits = []
      }
      for (const side of d.sides)
        for (const r of side.exile) if ((r.until ?? Infinity) <= d.turn) delete r.until
      startTurn(g, q)
      break
    default:
      throw new Error('Unexpected phase boundary.')
  }
}

function pass(g: Game) {
  const d = g.d
  if (!d.passed) {
    d.priority = g.foe(g.side(d.priority)).id
    d.passed = true
    return
  }
  d.passed = false
  d.priority = d.active
  const top = d.stack.pop()
  if (top) {
    // A single snapshot can cover several responses. Preserve their order and
    // only trace targets still on the public board as each leaves the stack.
    g.record({
      kind: 'resolve',
      stackId: top.id,
      seat: top.controller,
      n: top.source.n,
      targets: g.publicTargets(top.targets),
    })
    g.log(g.card(top.source).name + ' · ' + (top.kind === 'spell' ? 'resolves' : top.label))
    g.finish(top)
  } else advance(g)
}

function opening(g: Game, p: Side): Move[] {
  const d = g.d
  const next = () => {
    if (p.bottom) return
    const q = g.foe(p)
    if (q.kept) startTurn(g, g.side(d.active))
    else d.priority = q.id
  }
  const lands = p.hand.filter((r) => g.isLand(r))
  const spells = p.hand.filter((r) => !g.isLand(r))
  if (p.kept)
    return p.hand.map((r) => ({
      kind: 'choice',
      label: 'Bottom ' + g.card(r).name,
      source: r.id,
      score: g.isLand(r) ? (lands.length >= 4 ? (basic(r) ? 10 : 6) : 0) : g.card(r).cost,
      go: () => {
        p.library.push(g.take(r.id))
        p.bottom--
        next()
      },
    }))
  const reasonable = lands.length >= 2 && lands.length <= 5 && spells.some((r) => g.card(r).cost <= 3)
  const moves: Move[] = [
    {
      kind: 'keep',
      label: 'Keep ' + (p.hand.length - p.mulligans),
      score: reasonable || p.mulligans >= 2 ? 4 : 0,
      go: () => {
        p.kept = true
        p.bottom = p.mulligans
        g.log(p.name + ' keeps ' + (p.hand.length - p.bottom) + '.')
        next()
      },
    },
  ]
  if (p.hand.length > p.mulligans)
    moves.push({
      kind: 'mulligan',
      label: 'Redraw · bottom ' + (p.mulligans + 1) + ' on keep',
      score: 2,
      go: () => {
        p.mulligans++
        p.library.push(...p.hand.splice(0))
        g.shuffle(p)
        p.hand.push(...p.library.splice(0, 7))
        for (const r of p.hand) r.id = g.uid()
      },
    })
  return moves
}

export function costOf(g: Game, p: Side, r: Ref) {
  const c = g.card(r)
  return Math.max(c.symbols?.length ?? 0, c.cost - discount(g, p, r))
}

function price(g: Game, p: Side, r: Ref, kind: 'ability' | 'spell', opt: Option) {
  if (kind === 'ability') return g.plans(p, opt.cost ?? 0, [], opt.tap ? r.id : undefined)
  const c = g.card(r)
  const symbols = c.symbols ?? []
  return g.plans(p, costOf(g, p, r), symbols)
}

function commit(g: Game, p: Side, r: Ref, kind: 'spell' | 'ability', opt: Option, plan: Payment) {
  const d = g.d
  delete d.payment
  d.passed = false
  g.apply(p, plan)
  const source = kind === 'spell' ? g.take(r.id) : ref(r)
  const item: Item = {
    ...opt,
    id: g.uid(),
    controller: p.id,
    kind,
    source,
    second: kind === 'spell' && p.spells === 1,
    hour: plan.hours > 0,
  }
  g.record({
    kind: kind === 'spell' ? 'cast' : 'ability',
    stackId: item.id,
    source: kind === 'ability' ? g.unit(r.id)?.id : undefined,
    seat: p.id,
    n: r.n,
    targets: g.publicTargets(opt.targets),
    payment: { taps: plan.taps, hours: plan.hours },
  })
  d.stack.push(item)
  if (kind === 'ability') {
    const u = g.unit(r.id)
    if (u) {
      u.used.push('activate')
      if (opt.tap) u.tapped = true
    }
  }
  if (opt.discard) p.grave.push(g.take(opt.discard))
  if (opt.exile) p.exile.push(g.take(opt.exile))
  if (opt.sac)
    g.remove(
      opt.sac.map((id) => g.unit(id)!),
      'sacrifice',
    )
  g.log(
    p.name +
      (kind === 'spell' ? ' casts ' : ' activates ') +
      g.card(r).name +
      (opt.label ? ' · ' + opt.label : '') +
      '.',
  )
  if (kind === 'spell') {
    p.spells++
    p.nextReduction = 0
    if (g.card(r).kind === 'creature') p.creatures++
    g.emit({ kind: 'cast', p, units: [], spell: item })
  }
}
function castScore(g: Game, p: Side, r: Ref, opt: Option) {
  const c = g.card(r)
  const threat = g.d.stack.some(
    (i) => i.controller !== p.id && i.targets?.some((id) => opt.targets?.includes(id)),
  )
  if (c.script) return threat ? 18 : (opt.score ?? 0) < 0 ? opt.score! : 3 + c.cost + (opt.score ?? 0)
  const battle = opt.targets?.some((id) => g.unit(id)?.attack || g.unit(id)?.blocks.length)
  if ([11, 59, 109, 117].includes(r.n) && !threat && (!battle || g.d.phase !== 'After blocks')) return -2
  if ([11, 59, 109, 117].includes(r.n) && threat) return 18
  if (r.n === 45 || r.n === 119) {
    const threshold = r.n === 45 ? 3 : -100
    const count = (s: Side) =>
      s.field.filter((u) => g.card(u).kind === 'creature' && g.power(u) >= threshold).length
    if (count(g.foe(p)) <= Math.max(count(p), r.n === 119 ? 2 : 0)) return -3
  }
  if (r.n === 18 && !g.main(p)) return -1
  if (r.n === 18 && g.d.phase === 'Second main') return -1
  if ((opt.score ?? 0) < 0) return opt.score!
  if ([9, 85].includes(r.n) && opt.targets) {
    const u = g.unit(opt.targets[0])!
    if (
      g.health(u) - u.damage >
        (r.n === 9 ? (p.spells === 1 ? 3 : 2) : g.d.sides.some((s) => s.died) ? 4 : 2) &&
      !battle
    )
      return -1
  }
  return 3 + c.cost + (opt.score ?? 0) + (threat ? 4 : 0)
}

// Requirements for the printed edition when casts() has no options.
// Generated editions describe their own targets through their rules.
const castNeeds: Record<number, string> = {
  10: 'an artifact or a creature that blocked this turn',
  12: 'another card to discard',
  36: 'a spell on the stack',
  42: 'a spell targeting a creature you control',
  61: 'a creature on each side',
  68: 'two creatures you control',
  86: 'a creature or artifact to sacrifice',
  93: 'a damaged creature',
  109: 'a creature you control',
  110: 'an attacking creature with 4 or more power',
  117: 'a creature you control',
}

/** The same legality path serves priority auto-passes, the client and the bot.
 * A saved choice is validated only against the matching room revision. */
function actions(g: Game, p: Side, blocked?: Map<string, string>): Move[] {
  const d = g.d
  const moves: Move[] = []
  const main = g.main(p)
  const slow = main && !d.stack.length
  const wait = main ? 'Wait for the stack to clear' : 'Wait for your main phase'
  const include = (r: Ref, kind: 'spell' | 'ability', opt: Option, plans: Payment[]) => {
    if (!plans.length) return
    // With several ways to pay there are no sources to show yet, so print the price.
    const symbols = kind === 'spell' ? (g.card(r).symbols ?? []) : []
    const cost = kind === 'spell' ? costOf(g, p, r) : (opt.cost ?? 0)
    const payment =
      plans.length === 1
        ? [plans[0].label]
        : [!opt.label?.includes('{') && manaNotation(cost - symbols.length, symbols), 'Choose payment']
    const label = [g.card(r).name, opt.label, ...payment]
      .filter(Boolean)
      .join(' · ')
    moves.push({
      kind: kind === 'spell' ? 'cast' : 'activate',
      payment: plans.length === 1 ? { taps: plans[0].taps, hours: plans[0].hours } : undefined,
      source: r.id,
      targets: opt.targets,
      label,
      score: kind === 'spell' ? castScore(g, p, r, opt) : (opt.score ?? 2),
      go: () => {
        if (plans.length === 1) commit(g, p, r, kind, opt, plans[0])
        else d.payment = { source: r.id, kind, opt }
      },
    })
  }
  for (const r of [...p.hand, ...p.exile.filter((r) => r.until !== undefined && r.until >= d.turn)]) {
    const c = g.card(r)
    if (g.isLand(r)) {
      if (slow && !p.land) {
        const wanted = p.hand.filter((x) => g.card(x).symbols?.includes(c.school)).length
        const newSchool = !p.field.some((u) => g.isLand(u) && g.card(u).school === c.school)
        moves.push({
          kind: 'play',
          source: r.id,
          label: 'Play ' + c.name,
          score: 20 + wanted + (newSchool ? 4 : 0) + (basic(r) ? 0 : 2),
          go: () => {
            d.passed = false
            p.land = true
            g.enter(p, g.take(r.id))
            g.log(p.name + ' plays ' + c.name + '.')
          },
        })
      } else blocked?.set(r.id, p.land ? 'Already played a land this turn' : wait)
      continue
    }
    if (!slow && (c.kind === 'creature' || c.subtype !== 'Instant') && !ambush(g, p, r)) {
      blocked?.set(r.id, wait)
      continue
    }
    const plans = price(g, p, r, 'spell', { label: '' })
    if (!plans.length) {
      blocked?.set(r.id, 'Not enough mana')
      continue
    }
    const options = casts(g, p, r)
    if (!options.length)
      blocked?.set(
        r.id,
        c.script ? scriptTargetHint(c.script) : 'Need ' + (castNeeds[r.n] ?? 'a creature in play'),
      )
    for (const opt of options) include(r, 'spell', opt, plans)
  }
  for (const r of [...p.field, ...p.grave.filter((r) => r.n === 88 && !g.card(r).script)]) {
    const u = g.unit(r.id)
    if (!g.card(r).script) {
      if (u?.used.includes('activate') && u.n !== 62 && u.n !== 92 && u.n !== 121) continue
      if (![3, 17, 31, 44, 46, 62, 82, 88, 89, 90, 92, 104, 118, 121].includes(r.n)) continue
    }
    for (const opt of abilities(g, p, r)) include(r, 'ability', opt, price(g, p, r, 'ability', opt))
  }
  const label = d.stack.length
    ? 'Pass priority'
    : d.phase === 'First main'
      ? 'To combat'
      : d.phase === 'Second main'
        ? 'End turn'
        : d.phase === 'After attacks'
          ? 'To blocks'
          : d.phase === 'After blocks'
            ? 'To damage'
            : 'Pass'
  moves.push({ kind: 'pass', score: 0, label, go: () => pass(g) })
  return moves
}

function pendingMoves(g: Game) {
  const d = g.d
  const groups = d.pending.filter((group) => group.controller === d.priority)
  return groups.flatMap((group) =>
    group.opts.map((opt): Move => {
      // The event source and the creature offering the alternative can differ.
      const issuer = opt.mode === 'world-law' && opt.data?.[1] ? g.unit(opt.data[1]) : undefined
      return {
        ...(issuer ? { card: g.card(issuer) } : {}),
        kind: 'choice',
        label: opt.mode === 'world-law' ? opt.label : g.card(group.source).name + ' · ' + opt.label,
        source: group.source.id,
        targets: opt.targets,
        score: opt.score ?? 1,
        go: () => g.queue(group, opt),
      }
    }),
  )
}

function allLegend(g: Game, p: Side, n: number) {
  return p.field.filter((u) => u.n === n)
}
function checkState(g: Game, observe?: (g: Game) => void) {
  const d = g.d
  for (;;) {
    const lost = d.sides.filter((s) => s.life <= 0 || s.failed)
    if (lost.length) {
      d.winner = lost.length === 2 ? 'draw' : g.foe(lost[0]).id
      g.log(
        lost.length === 2
          ? 'Both players fall. Draw.'
          : g.side(d.winner).name + ' wins' + (lost[0].failed ? ' by exhaustion.' : '.'),
      )
      return
    }
    const dead = d.sides.flatMap((p) =>
      p.field.filter((u) => g.card(u).kind === 'creature' && (g.health(u) <= u.damage || u.venom)),
    )
    if (!dead.length) break
    g.remove(dead, 'die')
    observe?.(g)
  }
  const p = g.side(d.active)
  for (const side of [p, g.foe(p)]) {
    const same = side.field.find((u) => legendary(g.card(u)) && allLegend(g, side, u.n).length > 1)
    if (same) {
      d.legend = same.id
      d.priority = side.id
      return
    }
  }
}

export function decision(g: Game, blocked?: Map<string, string>): Move[] {
  const d = g.d
  const p = g.side(d.priority)
  if (d.winner) return []
  if (d.phase === 'Opening') return opening(g, p)
  if (d.payment) {
    const { source, kind, opt } = d.payment
    const r = g.find(source)!
    const moves = price(g, p, r, kind, opt).map((plan): Move => ({
      kind: 'choice',
      source,
      label: 'Pay ' + plan.label,
      targets: plan.taps,
      payment: { taps: plan.taps, hours: plan.hours },
      score: plan.score,
      go: () => commit(g, p, r, kind, opt, plan),
    }))
    moves.push({
      kind: 'choice',
      label: 'Cancel payment',
      score: -100,
      go: () => {
        delete d.payment
      },
    })
    return moves
  }
  if (d.choice) {
    return d.choice.opts.map((opt): Move => {
      const id = opt.data?.[0]
      const r = id ? g.find(id) : undefined
      return {
        kind: 'choice',
        label: opt.label,
        source: r?.id,
        payment:
          opt.payment ?? (opt.mode === 'tapLands' ? { taps: opt.data ?? [], hours: 0 } : undefined),
        targets: opt.targets,
        card: r ? g.card(r) : undefined,
        score: opt.score ?? 1,
        go: () => {
          d.priority = d.active
          g.chooseOption(opt)
        },
      }
    })
  }
  if (d.legend) {
    const copies = allLegend(g, p, g.unit(d.legend)!.n)
    return copies.map((u): Move => ({
      kind: 'choice',
      source: u.id,
      score: u.counters - u.damage,
      label:
        'Keep ' +
        g.card(u).name +
        (g.card(u).kind === 'creature' ? ' ' + g.power(u) + '/' + g.health(u) : '') +
        ' · #' +
        (p.field.indexOf(u) + 1),
      go: () => {
        g.remove(
          copies.filter((c) => c !== u),
          'die',
        )
        delete d.legend
        d.priority = d.active
      },
    }))
  }
  if (d.pending.length) return pendingMoves(g)
  if (d.selecting) return declare(g, p)
  if (d.assigning) return assign(g, p)
  if (d.phase === 'Cleanup')
    return p.hand.map((r) => ({
      kind: 'choice',
      source: r.id,
      label: 'Discard ' + g.card(r).name,
      score: g.isLand(r) ? (basic(r) ? 8 : 5) : 7 - g.card(r).cost,
      go: () => {
        p.grave.push(g.take(r.id))
      },
    }))
  return actions(g, p, blocked)
}

export function settle(g: Game, observe?: (g: Game) => void) {
  const d = g.d
  // Do all compulsory work before returning a decision. A phase or stack item
  // advances only after two consecutive passes. Never auto-decline a choice.
  for (;;) {
    // The last move is complete, including simultaneous damage, but lethal
    // creatures are still on the field. Individual records can be mid-mutation.
    observe?.(g)
    if (d.winner || d.phase === 'Opening' || d.payment) return
    if (d.choice) {
      d.priority = d.choice.player
      return
    }
    checkState(g, observe)
    if (d.winner || d.legend) return
    // Simultaneous deaths can remove a source of extra toughness. Wait for
    // all resulting deaths before presenting recipients for triggered gifts.
    if (d.pending.length) {
      prepareScriptTriggers(g)
      for (const group of d.pending)
        group.opts = group.opts.filter(
          (o) =>
            o.targets?.every((id) => g.side(id) || g.find(id) || d.stack.some((i) => i.id === id)) ??
            true,
        )
      d.pending = d.pending.filter((group) => group.opts.length)
    }
    if (d.pending.length) {
      d.resume ??= d.priority
      d.priority = d.pending.some((group) => group.controller === d.active)
        ? d.active
        : g.foe(g.side(d.active)).id
      const moves = pendingMoves(g)
      if (moves.length > 1) return
      moves[0].go()
      continue
    }
    if (d.resume) {
      d.priority = d.resume
      delete d.resume
    }
    if (d.phase === 'Cleanup') {
      if (g.side(d.active).hand.length > 7) return
      advance(g)
      continue
    }
    const list = decision(g)
    if (list.length !== 1 || list[0].kind !== 'pass') return
    list[0].go()
  }
}

export function prompt(g: Game, viewer: string) {
  const d = g.d
  if (d.winner) return d.winner === 'draw' ? 'Draw' : g.side(d.winner).name + ' wins'
  if (d.priority !== viewer) return g.side(d.priority).name + ' to act'
  if (d.phase === 'Opening')
    return g.side(viewer).kept ? 'Choose cards to put on the bottom' : 'Keep seven or redraw?'
  if (d.payment) return 'Choose mana sources'
  if (d.choice)
    return d.choice.item.mode === 'world-law'
      ? g.world.ruleName + ' · Bottom one card'
      : 'Resolve ' + g.card(d.choice.item.source).name
  if (d.legend) return 'Choose which legend stays'
  if (d.pending.length === 1 && d.pending[0].opts[0]?.mode === 'world-law')
    return g.world.ruleName + ' · Choose one reward'
  if (d.pending.length) return 'Choose the next trigger to place on the stack'
  if (d.selecting)
    return d.phase === 'Attackers' ? 'Choose attackers' : 'Assign blockers · Menace needs two'
  if (d.assigning) return 'Distribute combat damage'
  if (d.phase === 'Cleanup') return 'Discard down to seven cards'
  if (d.stack.length) return 'Respond or pass priority'
  return d.phase
}
