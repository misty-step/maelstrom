import type { Card, World } from '../world'
import { project } from './combat'
import { ambush, traits } from './effects'
import { manaHint, shortfall } from './hand'
import type { BellAction, BellDuel, BellView, Board, Face, Move, Ref, Side, Unit } from './model'
import { Game, shuffle } from './runtime'
import { costOf, decision, prompt, settle } from './turn'
export type { BellAction, BellDuel, BellView, Board, Face, Play } from './model'

interface Entrant {
  id: string
  name: string
  deck: Card[]
}

export function beginBell(
  a: Entrant,
  b: Entrant,
  world: World,
  random: () => number = Math.random,
): BellDuel {
  let seq = 0
  const valid = new Set([...world.cards, ...(world.extras ?? [])].map((c) => c.bell))
  const seat = ({ id, name, deck }: Entrant): Side => {
    const numbers = deck.map((c) => {
      if (!c.bell || c.bell > 125 || !valid.has(c.bell))
        throw new Error('This card is outside the edition.')
      return c.bell
    })
    shuffle(numbers, random)
    const library = numbers.map((n) => ({ n, id: 'b' + (++seq).toString(36), owner: id }))
    return {
      id,
      name,
      life: 20,
      hand: library.splice(0, 7),
      library,
      grave: [],
      exile: [],
      field: [],
      spells: 0,
      creatures: 0,
      sacrificed: false,
      died: false,
      leftGrave: false,
      gained: false,
      spent: false,
      jarUntil: [],
      nextReduction: 0,
      mana: 0,
      land: false,
      mulligans: 0,
      bottom: 0,
      kept: false,
      law: false,
    }
  }
  return {
    sides: [seat(a), seat(b)],
    seq,
    entropy: Math.floor(random() * 4294967295) + 1,
    phase: 'Opening',
    priority: a.id,
    active: a.id,
    turn: 0,
    winner: null,
    stack: [],
    passed: false,
    delayed: [],
    pending: [],
    log: [a.name + ' plays first.'],
  }
}

export type BellObserver = (g: Game) => void

// One recorder follows one seat's action through its mandatory work and the
// responding bots. It is never attached to the serializable duel.
export function bellRecorder(d: BellDuel, actor: string, frames: BellView[]): BellObserver {
  let seq = d.moments?.at(-1)?.seq ?? 0
  return (g) => {
    if (g.d !== d || frames.length >= 16) return
    const last = d.moments?.at(-1)
    if (!last || last.seq <= seq) return
    seq = last.seq
    frames.push(projectSeat(g, actor, true))
  }
}

// Confirming attacks, blocks or damage is also spelled "pass" in the move
// list. Only a normal priority window permits this shortcut.
function ordinaryPriority(d: BellDuel) {
  return !(
    d.winner ||
    d.stack.length ||
    d.pending.length ||
    d.choice ||
    d.payment ||
    d.legend ||
    d.selecting ||
    d.assigning ||
    d.phase === 'Opening' ||
    d.phase === 'Cleanup' ||
    d.phase === 'Attackers' ||
    d.phase === 'Blockers'
  )
}

function quietPass(g: Game, actor: string, offered: Move[]) {
  const { d } = g
  const turn = d.turn
  const event = d.moments?.at(-1)?.seq
  // Some phase changes clear mana or combat flags without emitting a beat.
  // Compare exactly what this seat could see and leave hidden zones private.
  const board = () => {
    const { me, foe, hand } = projectSeat(g, actor, true)
    return JSON.stringify([me, foe, hand], (key, value) => (key === 'card' ? value.id : value))
  }
  const initial = board()
  const responses = (moves: Move[]) =>
    new Set(
      moves
        .filter((m) => m.kind === 'activate' || m.kind === 'cast')
        .map((m) => JSON.stringify([m.kind, m.source, m.targets, m.label, m.payment])),
    )
  let previous = responses(offered)
  return () => {
    if (
      d.priority !== actor ||
      d.turn !== turn ||
      d.moments?.at(-1)?.seq !== event ||
      !ordinaryPriority(d) ||
      g.main(g.side(actor)) ||
      board() !== initial
    )
      return
    const moves = decision(g)
    const current = responses(moves)
    for (const option of current) if (!previous.has(option)) return
    previous = current
    return moves.find((m) => m.kind === 'pass')
  }
}

export function fightBell(
  d: BellDuel,
  actor: string,
  action: BellAction,
  world: World,
  observe?: BellObserver,
  respond?: () => void,
) {
  const g = new Game(d, world)
  if (d.winner || !g.side(actor)) throw new Error('This duel is not active for you.')
  if (action.type === 'concede') {
    d.winner = g.foe(g.side(actor)).id
    g.log(g.side(actor).name + ' concedes.')
    return
  }
  if (actor !== d.priority) throw new Error('Wait for priority.')
  if (!Number.isSafeInteger(action.index) || action.index < 0) throw new Error('Invalid action.')
  const moves = decision(g)
  const move = moves[action.index]
  if (!move) throw new Error('That choice is no longer legal.')
  if (action.quiet !== undefined && typeof action.quiet !== 'boolean') throw Error('Invalid action.')
  if (action.quiet && (move.kind !== 'pass' || !ordinaryPriority(d)))
    throw Error('You can only pass quiet phases with an empty stack and no pending decision.')
  const next = action.quiet ? quietPass(g, actor, moves) : undefined
  move.go()
  settle(g, observe)
  // This permission lives only for this submission. A bot can return
  // priority, but another human's optional move always ends the shortcut.
  if (!next) return
  for (let count = 1; count < 16; count++) {
    if (!d.winner && d.priority !== actor) respond?.()
    const pass = next()
    if (!pass) return
    pass.go()
    settle(g, observe)
  }
}

export function bellView(d: BellDuel, actor: string, world: World): BellView {
  return projectSeat(new Game(d, world), actor, false)
}

function projectSeat(g: Game, actor: string, frame: boolean): BellView {
  const { d, world } = g
  const me = g.side(actor)
  if (!me) throw new Error('No seat in this duel.')
  const selecting = !frame && d.priority === actor ? d.selecting : undefined
  const face = (r: Ref): Face => {
    const u = 'tapped' in r ? (r as Unit) : undefined
    const card = g.card(r)
    const keys = new Set([...(card.script?.keywords ?? traits(r.n, card.keyword)), ...(u?.traits ?? [])])
    if (card.keyword) keys.add(card.keyword)
    if (u && g.has(u, 'Vigilance')) keys.add('Vigilance')
    if (u?.used.includes('shield')) keys.delete('Shield')
    return {
      id: r.id,
      card,
      cost: me.hand.includes(r) ? costOf(g, me, r) : card.cost,
      freeze: !!u?.freeze,
      noBlock: !!u?.noBlock,
      shield: u?.shield ?? 0,
      holding: !!u?.keep,
      temporary: u?.traits.slice() ?? [],
      power: u ? g.power(u) : card.power,
      health: u ? g.health(u) : card.health,
      counters: u?.counters ?? 0,
      damage: u?.damage ?? 0,
      tapped: !!u?.tapped,
      sick: !!u?.sick && !keys.has('Haste'),
      traits: [...keys],
      used: u?.used.slice() ?? [],
      attack: !!u?.attack || !!(d.phase === 'Attackers' && selecting?.some(([x]) => x === r.id)),
      blocked: !!u?.blocked || !!selecting?.some(([, y]) => y === r.id),
      blocks:
        d.phase === 'Blockers' && selecting
          ? selecting.filter(([x]) => x === r.id).map(([, y]) => y)
          : (u?.blocks.slice() ?? []),
    }
  }
  const board = (p: Side): Board => ({
    id: p.id,
    name: p.name,
    life: p.life,
    hand: p.hand.length,
    library: p.library.length,
    field: p.field.map(face),
    grave: p.grave.map(face),
    exile: p.exile.map(face),
    mana: p.mana,
    land: p.land,
    ...(world.bellLaw ? { lawUsed: p.law } : {}),
    reduction: p.nextReduction,
    spells: p.spells,
  })
  const mine = board(me)
  const blocked = new Map<string, string>()
  const legal =
    !frame && actor === d.priority
      ? decision(g, blocked).map(({ go, ...play }, index) => ({ ...play, index }))
      : []
  // Avoid a second pass button when the ordinary pass already skips
  // every intervening phase (e.g. only a land is playable).
  const canPassQuiet =
    ordinaryPriority(d) &&
    legal.some((m) => {
      if (m.kind === 'activate') return true
      if (m.kind !== 'cast' || !m.source) return false
      const r = g.find(m.source)
      return r && (g.card(r).subtype === 'Instant' || ambush(g, me, r))
    })
  const instruction = frame ? d.phase : prompt(g, actor)
  const hand = me.hand.map(face)
  if (!frame)
    for (const f of hand) {
      const reason = blocked.get(f.id)
      if (reason) f.unplayable = manaHint(shortfall(f, mine)) ?? reason
      else if (!legal.some((m) => m.source === f.id && (m.kind === 'play' || m.kind === 'cast')))
        f.unplayable = instruction
    }
  const incoming: Record<string, number> = {}
  return {
    active: d.active,
    priority: d.priority,
    phase: d.phase,
    turn: d.turn,
    winner: frame ? null : d.winner,
    me: mine,
    foe: board(g.foe(me)),
    hand,
    legal,
    ...(canPassQuiet && { canPassQuiet: true as const }),
    stack: d.stack.map((i) => ({
      id: i.id,
      targets: g.publicTargets(i.targets),
      card: g.card(i.source),
      controller: i.controller,
      label: i.label || g.card(i.source).name,
    })),
    log: d.log.slice(frame ? -1 : 0),
    prompt: instruction,
    moments: d.moments?.slice(frame ? -1 : 0) ?? [],
    projection: frame ? [] : project(g, actor, incoming),
    incoming,
  }
}

export function best(legal: { score: number }[]) {
  if (!legal.length) throw new Error('No legal decision for this seat.')
  let index = 0
  for (let i = 1; i < legal.length; i++)
    if (legal[i].score > legal[index].score || (legal[i].score === 0 && legal[index].score === 0))
      index = i
  return index
}

export function bellBot(v: BellView): BellAction {
  return { type: 'bell', index: best(v.legal) }
}

/** Same moves and scores as the public bot. Skip materializing a board and
 * rebuilding the legal menu for every turn of an entirely automated match. */
export function stepBellBot(d: BellDuel, world: World, observe?: BellObserver) {
  const g = new Game(d, world)
  const moves = decision(g)
  moves[best(moves)].go()
  settle(g, observe)
}
