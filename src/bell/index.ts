import type { Card, World } from '../world'
import { project } from './combat'
import { traits } from './effects'
import type { BellAction, BellDuel, BellView, Board, Face, Ref, Side, Unit } from './model'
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

export function fightBell(d: BellDuel, actor: string, action: BellAction, world: World) {
  const g = new Game(d, world)
  if (d.winner || !g.side(actor)) throw new Error('This duel is not active for you.')
  if (action.type === 'concede') {
    d.winner = g.foe(g.side(actor)).id
    g.log(g.side(actor).name + ' concedes.')
    return
  }
  if (actor !== d.priority) throw new Error('Wait for priority.')
  if (!Number.isSafeInteger(action.index) || action.index < 0) throw new Error('Invalid action.')
  const move = decision(g)[action.index]
  if (!move) throw new Error('That choice is no longer legal.')
  move.go()
  settle(g)
}

export function bellView(d: BellDuel, actor: string, world: World): BellView {
  const g = new Game(d, world)
  const me = g.side(actor)
  if (!me) throw new Error('No seat in this duel.')
  const selecting = d.priority === actor ? d.selecting : undefined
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
      temporary: u?.traits ?? [],
      power: u ? g.power(u) : card.power,
      health: u ? g.health(u) : card.health,
      counters: u?.counters ?? 0,
      damage: u?.damage ?? 0,
      tapped: !!u?.tapped,
      sick: !!u?.sick && !keys.has('Haste'),
      traits: [...keys],
      used: u?.used ?? [],
      attack: !!u?.attack || !!(d.phase === 'Attackers' && selecting?.some(([x]) => x === r.id)),
      blocked: !!u?.blocked || !!selecting?.some(([, y]) => y === r.id),
      blocks:
        d.phase === 'Blockers' && selecting
          ? selecting.filter(([x]) => x === r.id).map(([, y]) => y)
          : (u?.blocks ?? []),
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
  const incoming: Record<string, number> = {}
  return {
    active: d.active,
    priority: d.priority,
    phase: d.phase,
    turn: d.turn,
    winner: d.winner,
    me: board(me),
    foe: board(g.foe(me)),
    hand: me.hand.map(face),
    legal: actor === d.priority ? decision(g).map(({ go, ...play }, index) => ({ ...play, index })) : [],
    stack: d.stack.map((i) => ({
      id: i.id,
      targets: g.publicTargets(i.targets),
      card: g.card(i.source),
      controller: i.controller,
      label: i.label || g.card(i.source).name,
    })),
    log: d.log.slice(),
    prompt: prompt(g, actor),
    moments: d.moments?.slice() ?? [],
    projection: project(g, actor, incoming),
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
export function stepBellBot(d: BellDuel, world: World) {
  const g = new Game(d, world)
  const moves = decision(g)
  moves[best(moves)].go()
  settle(g)
}
