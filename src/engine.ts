import type { Card, School, World } from './world'
import { autoLands, landCard } from './edition'
import type { CombatAction, BattleView, Duel } from './duel'
export {
  responding,
  validPayment,
  payment,
  castCost,
  canCast,
  canAttack,
  canBlock,
  targets,
  UNIT_LIMIT,
} from './duel'
export type { PendingSpell, BattleView, Unit, SideView, CombatAction, BattleEvent } from './duel'
export type Player = { id: string; name: string }
export type Action =
  | { type: 'idea'; idea: string }
  | { type: 'bot' }
  | { type: 'start' }
  | { type: 'pick'; index: number }
  | { type: 'deck'; indices: number[]; lands?: School[] }
  | CombatAction
export type Stage = 'lobby' | 'draft' | 'build' | 'battle' | 'complete'
interface Seat extends Player {
  idea: string
  bot: boolean
  seq: number
  pool: string[]
  pack: string[]
  picked: boolean
  deck: number[] | null
  lands?: School[]
  eliminated: boolean
}
export interface Match {
  round: number
  a: string
  b: string | null
  winner: string | null
}
export interface Room {
  edition?: number
  postcombat?: boolean
  responses?: boolean
  code: string
  host: string
  stage: Stage
  players: Seat[]
  world: World | null
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  duels: Duel[]
  random: number
}
export interface View {
  edition?: number
  responses?: boolean
  code: string
  host: string
  stage: Stage
  me: string
  seq: number
  players: (Player & { idea: string; bot: boolean; ready: boolean; eliminated: boolean })[]
  world: World | null
  pack: Card[]
  pool: Card[]
  recommended: number[]
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  battle: BattleView | null
  previousBattle?: BattleView
}

import { SCHOOLS } from './world'
import { beginDuel, duelView, fight } from './duel'
import { draftChoice, recommend, botMove } from './strategy'

const BOT_NAMES = ['Vesper', 'Flint', 'Aster', 'Elowen', 'Iris', 'Rune', 'Maris']
const seat = ({ id, name }: Player, bot = false): Seat => ({
  id,
  name,
  bot,
  idea: '',
  seq: 0,
  pool: [],
  pack: [],
  picked: false,
  deck: null,
  eliminated: false,
})

function player(room: Room, id: string) {
  const found = room.players.find((p) => p.id === id)
  if (!found) throw Error('Join this table first.')
  return found
}

function addBot(room: Room) {
  if (room.players.length >= 8) throw Error('The table is full.')
  const n = room.players.filter((p) => p.bot).length
  room.players.push(seat({ id: 'bot' + (n + 1), name: BOT_NAMES[n] }, true))
}

export function createRoom(
  code: string,
  host: Player,
  solo = false,
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
): Room {
  const room: Room = {
    edition: 2,
    postcombat: true,
    responses: true,
    code,
    host: host.id,
    stage: 'lobby',
    players: [seat(host)],
    world: null,
    round: 0,
    pick: 0,
    bracket: [],
    champion: null,
    duels: [],
    random: seed,
  }
  if (solo) addBot(room)
  return room
}

export function joinRoom(room: Room, p: Player): Room {
  if (room.players.some((s) => s.id === p.id)) return room
  if (room.stage !== 'lobby') throw Error('This draft has already started.')
  if (room.players.length >= 8) throw Error('The table is full.')
  room.players.push(seat(p))
  return room
}

// A room's private randomness is independent from the public set seed.
// Replaying a command against the same snapshot deals exactly the same cards.
function random(room: Room) {
  room.random = (room.random + 0x6d2b79f5) >>> 0
  let z = room.random
  z = Math.imul(z ^ (z >>> 15), z | 1)
  z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
  return ((z ^ (z >>> 14)) >>> 0) / 4294967296
}

function shuffle<T>(room: Room, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; --i) {
    const j = Math.floor(random(room) * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

function deal(room: Room) {
  const { cards } = room.world!
  const pack: Card[] = []
  function take(choices: Card[]) {
    const eligible = choices.filter((c) => !pack.includes(c))
    if (!eligible.length) throw Error('The set cannot fill a pack.')
    pack.push(eligible[Math.floor(random(room) * eligible.length)])
  }
  const commons = cards.filter((c) => c.rarity === 'common')
  if (room.edition === 2) {
    const rarity = random(room) < 0.125 ? 'mythic' : 'rare'
    take(cards.filter((c) => c.rarity === rarity))
    const uncommons = cards.filter((c) => c.rarity === 'uncommon')
    for (let i = 0; i < 3; i++) take(uncommons)
    // Guarantee two commons per school, but only reveal the rarity groups.
    for (const school of SCHOOLS) {
      const group = commons.filter((c) => c.school === school)
      take(group)
      take(group)
    }
    take(commons)
    // If the normal deal missed the set's mechanic, change one common in
    // place. Its school count, rarity, and the other fourteen picks survive.
    if (room.world!.mechanic && !pack.some((c) => c.signature)) {
      const candidates = commons.filter((c) => c.signature && c.kind === 'creature')
      if (candidates.length) {
        const card = candidates[Math.floor(random(room) * candidates.length)]
        const slot = pack.findIndex((c) => c.rarity === 'common' && c.school === card.school)
        pack[slot] = card
      }
    }
    return [...pack.slice(0, 4), ...shuffle(room, pack.slice(4))].map((c) => c.id)
  }
  for (const school of SCHOOLS) take(commons.filter((c) => c.school === school))
  take(commons)
  const uncommons = cards.filter((c) => c.rarity === 'uncommon')
  for (let i = 0; i < 3; ++i) take(uncommons)
  const rarity = random(room) < 0.125 ? 'mythic' : 'rare'
  take(cards.filter((c) => c.rarity === rarity))
  return shuffle(
    room,
    pack.map((c) => c.id),
  )
}

function cardsOf(room: Room, ids: string[]) {
  const cards = new Map(room.world!.cards.map((c) => [c.id, c]))
  return ids.map((id) => cards.get(id)!)
}

function draftOne(p: Seat, index: number) {
  if (p.picked) throw Error('Pick already locked.')
  if (!Number.isInteger(index) || index < 0 || index >= p.pack.length)
    throw Error('Choose a card in this pack.')
  p.pool.push(p.pack.splice(index, 1)[0])
  p.picked = true
}

function advanceDraft(room: Room) {
  const seats = room.players
  const size = room.edition === 2 ? 15 : 10
  if (room.pick === size && room.round === 3) {
    room.stage = 'build'
    for (const p of seats)
      if (p.bot)
        p.deck = recommend(
          cardsOf(room, p.pool),
          room.world!.rule,
          room.edition === 2 ? 23 : 20,
          room.world!.mechanic,
        )
    return
  }
  if (room.pick === 0 || room.pick === size) {
    room.round++
    room.pick = 1
    for (const p of seats) p.pack = deal(room)
  } else {
    room.pick++
    const passed = seats.map((p) => p.pack)
    const direction = room.round === 2 ? 1 : -1
    seats.forEach((p, i) => {
      p.pack = passed[(i + direction + seats.length) % seats.length]
    })
  }
  for (const p of seats) {
    p.picked = false
    if (p.bot)
      draftOne(
        p,
        draftChoice(
          cardsOf(room, p.pack),
          cardsOf(room, p.pool),
          room.world!.rule,
          room.edition,
          room.world!.mechanic,
        ),
      )
  }
}

function submit(room: Room, p: Seat, indices: number[], lands?: School[]) {
  const size = room.edition === 2 ? 23 : 20
  if (p.deck) throw Error('Deck already locked.')
  if (
    !Array.isArray(indices) ||
    indices.length !== size ||
    new Set(indices).size !== size ||
    indices.some((i) => !Number.isInteger(i) || i < 0 || i >= p.pool.length)
  )
    throw Error('Select exactly ' + size + ' drafted cards.')
  if (room.edition === 2 && lands !== undefined) {
    if (!Array.isArray(lands) || lands.length !== 17 || !lands.every((s) => SCHOOLS.includes(s)))
      throw Error('Select exactly 17 basic lands.')
    p.lands = lands.slice()
  }
  p.deck = indices.slice()
  if (room.players.every((s) => s.deck)) {
    room.stage = 'battle'
    room.round = room.pick = 0
    nextRound(room, shuffle(room, room.players.slice()))
  }
}

function latest(room: Room, id: string) {
  return room.duels.findLast((duel) => duel.sides.some((side) => side.id === id))
}

function nextRound(room: Room, remaining: Seat[]) {
  const entrant = (p: Seat) => {
    const deck = cardsOf(
      room,
      p.deck!.map((i) => p.pool[i]),
    )
    if (room.edition === 2) {
      const mana = p.lands ?? autoLands(deck)
      for (const school of mana) deck.push(landCard(school, room.world!.seed))
    }
    return { id: p.id, name: p.name, deck: shuffle(room, deck) }
  }
  room.round++
  // Rebase only moves from independent matches. Starting a new round
  // invalidates even an old concession made by someone who had a bye.
  for (const p of room.players) p.seq++
  const byes = 2 ** Math.ceil(Math.log2(remaining.length)) - remaining.length
  for (let i = 0; i < remaining.length;) {
    const a = remaining[i++]
    const b = i <= byes ? null : remaining[i++]
    room.bracket.push({ round: room.round, a: a.id, b: b?.id ?? null, winner: b ? null : a.id })
    if (b) {
      const [first, second] = random(room) < 0.5 ? [a, b] : [b, a]
      room.duels.push(
        beginDuel(
          entrant(first),
          entrant(second),
          room.world!.rule,
          room.edition,
          room.postcombat,
          room.responses,
          room.world!.mechanic,
        ),
      )
    }
  }
  for (const match of room.bracket.filter((m) => m.round === room.round && !m.winner))
    runBots(room, latest(room, match.a)!)
  advanceBracket(room)
}

function runBots(room: Room, duel: Duel) {
  // A bot-only match terminates even on a stalled battlefield through fatigue.
  while (!duel.winner && player(room, duel.priority).bot) {
    fight(duel, duel.priority, botMove(duelView(duel, duel.priority)))
  }
}

function advanceBracket(room: Room) {
  const matches = room.bracket.filter((m) => m.round === room.round)
  for (const match of matches) {
    if (match.winner) continue
    const duel = latest(room, match.a)!
    if (duel.winner) {
      match.winner = duel.winner
      player(room, match.a === duel.winner ? match.b! : match.a).eliminated = true
    }
  }
  if (matches.some((m) => !m.winner)) return
  if (matches.length === 1) {
    room.champion = matches[0].winner
    room.stage = 'complete'
  } else
    nextRound(
      room,
      matches.map((m) => player(room, m.winner!)),
    )
}

function inLobby(room: Room, p: Seat, action: Action, world?: World) {
  if (action.type === 'idea') {
    if (typeof action.idea !== 'string' || action.idea.length > 160)
      throw Error('Ideas can be up to 160 characters.')
    p.idea = action.idea.trim()
    return
  }
  if (room.host !== p.id) throw Error('Only the host can start or add a bot.')
  if (action.type === 'bot') return addBot(room)
  if (action.type !== 'start' || !world) throw Error('Choose a world first.')
  if (room.players.length < 2) throw Error('Invite a friend or add a bot.')
  room.world = world
  room.stage = 'draft'
  advanceDraft(room)
}

export function act(room: Room, userId: string, action: Action, world?: World): Room {
  const p = player(room, userId)
  if (p.bot || !action || typeof action.type !== 'string') throw Error('Invalid move.')
  if (room.stage === 'lobby') inLobby(room, p, action, world)
  else if (room.stage === 'draft' && action.type === 'pick') {
    draftOne(p, action.index)
    if (room.players.every((s) => s.picked)) advanceDraft(room)
  } else if (room.stage === 'build' && action.type === 'deck')
    submit(room, p, action.indices, action.lands)
  else if (
    room.stage === 'battle' &&
    (action.type === 'cast' ||
      action.type === 'pass' ||
      action.type === 'attack' ||
      action.type === 'block' ||
      action.type === 'concede')
  ) {
    const duel = latest(room, p.id)
    if (!duel || duel.winner) throw Error('There is no active duel for you.')
    fight(duel, p.id, action)
    player(room, duel.sides.find((side) => side.id !== p.id)!.id).seq++
    runBots(room, duel)
    advanceBracket(room)
  } else throw Error('That action is not available now.')
  p.seq++
  return room
}

export function view(room: Room, userId: string): View {
  const p = player(room, userId)
  if (p.bot) throw Error('Join this table first.')
  const { code, host, stage, world, round, pick, bracket, champion } = room
  const duel = latest(room, p.id)
  // The final action can advance two bot-filled rounds in the same transaction.
  // Keep the advancing seat's last victory available for the last few seconds of playback.
  const previous = round > 1 && duel && room.duels.findLast((d) => d !== duel && d.winner === p.id)
  const pool = world ? cardsOf(room, p.pool) : []
  return {
    code,
    host,
    stage,
    world,
    round,
    pick,
    bracket,
    champion,
    me: userId,
    seq: p.seq,
    edition: room.edition,
    responses: room.responses,
    pool,
    players: room.players.map(({ id, name, bot, idea, eliminated, picked, deck }) => ({
      id,
      name,
      bot,
      idea,
      eliminated,
      ready: stage === 'draft' ? picked : !!deck,
    })),
    pack: stage === 'draft' && !p.picked ? cardsOf(room, p.pack) : [],
    recommended:
      stage === 'build'
        ? (p.deck ?? recommend(pool, world!.rule, room.edition === 2 ? 23 : 20, world!.mechanic))
        : [],
    battle: duel ? duelView(duel, p.id) : null,
    ...(previous ? { previousBattle: duelView(previous, p.id) } : {}),
  }
}
