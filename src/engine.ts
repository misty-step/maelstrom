import { PACK_SIZE, SEALED_PACKS, type Format } from './formats'
import { assertOriginal } from './originality'
import type { Card, School, World } from './world'
import {
  beginBell,
  bellRecorder,
  fightBell,
  bellView,
  stepBellBot,
  type BellAction,
  type BellDuel,
  type BellObserver,
  type BellView,
} from './bell/index'
import { autoLands, basic } from './edition'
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
  | { type: 'removeBot'; id: string }
  | { type: 'transfer'; id: string }
  | { type: 'dismiss'; id: string }
  | { type: 'claim' }
  | { type: 'leave' }
  | { type: 'handoff' }
  | { type: 'start' }
  | { type: 'pick'; index: number }
  | { type: 'deck'; indices: number[]; lands?: School[] }
  | BellAction
  | CombatAction
export type Stage = 'lobby' | 'draft' | 'build' | 'battle' | 'complete'
interface Seat extends Player {
  idea: string
  bot: boolean
  handedOff?: boolean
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
  shareChampionDeck?: true
  edition?: number
  postcombat?: boolean
  responses?: boolean
  code: string
  host: string
  stage: Stage
  format?: Format
  players: Seat[]
  world: World | null
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  bellDuels?: BellDuel[]
  duels: Duel[]
  random: number
}
export interface View {
  rehearsal?: true
  shareChampionDeck?: true
  edition?: number
  responses?: boolean
  code: string
  host: string
  stage: Stage
  format?: Format
  me: string
  seq: number
  players: (Player & { idea: string; bot: boolean; ready: boolean; eliminated: boolean })[]
  world: World | null
  pack: Card[]
  pool: Card[]
  recommended: number[]
  winningDeck?: string[]
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  bell?: BellView
  battle: BattleView | null
  previousBattle?: BattleView
  previousBell?: BellView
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
  let n = 1
  while (room.players.some((p) => p.id === 'bot' + n)) n++
  const base = BOT_NAMES[(n - 1) % BOT_NAMES.length]
  let name = base
  let suffix = 2
  while (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
    name = base + ' ' + suffix++
  room.players.push(seat({ id: 'bot' + n, name }, true))
}

export function createRoom(
  code: string,
  host: Player,
  solo = false,
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
  format: Format = 'draft',
): Room {
  const room: Room = {
    format,
    edition: 2,
    postcombat: true,
    responses: true,
    shareChampionDeck: true,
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
  if (room.stage !== 'lobby') throw Error('This game has already started.')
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

function botPick(room: Room, p: Seat) {
  const { rule, mechanic } = room.world!
  draftOne(p, draftChoice(cardsOf(room, p.pack), cardsOf(room, p.pool), rule, room.edition, mechanic))
}

function suggestedDeck(room: Room, pool: Card[]) {
  const { rule, mechanic } = room.world!
  return recommend(pool, rule, room.edition === 2 ? 23 : 20, mechanic)
}

function beginBuild(room: Room) {
  room.stage = 'build'
  for (const p of room.players) if (p.bot) p.deck = suggestedDeck(room, cardsOf(room, p.pool))
}

function advanceDraft(room: Room) {
  const seats = room.players
  const size = room.edition === 2 ? PACK_SIZE : 10
  if (room.pick === size && room.round === 3) {
    return beginBuild(room)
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
    if (p.bot) botPick(room, p)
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
    throw Error('Select exactly ' + size + ' cards from your pool.')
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

export function duelsOf(room: Room): (Duel | BellDuel)[] {
  return room.bellDuels ?? room.duels
}
function latest(room: Room, id: string) {
  return duelsOf(room).findLast((duel) => duel.sides.some((side) => side.id === id))
}

function entrant(room: Room, p: Seat) {
  const deck = cardsOf(
    room,
    p.deck!.map((i) => p.pool[i]),
  )
  if (room.edition === 2) {
    const mana = p.lands ?? autoLands(deck)
    for (const school of mana) deck.push(basic(room.world!, school))
  }
  return { id: p.id, name: p.name, deck: shuffle(room, deck) }
}
function nextRound(room: Room, remaining: Seat[]) {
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
      if (room.world!.bell) {
        ;(room.bellDuels ??= []).push(beginBell(entrant(room, first), entrant(room, second), room.world!))
      } else
        room.duels.push(
          beginDuel(
            entrant(room, first),
            entrant(room, second),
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

function runBots(room: Room, duel: Duel | BellDuel, observe?: BellObserver) {
  if (room.world!.bell) {
    const game = duel as BellDuel
    let remaining = 4000
    while (!game.winner && player(room, game.priority).bot) {
      if (--remaining === 0) throw Error('Duel exceeded its action limit.')
      stepBellBot(game, room.world!, observe)
    }
    return
  }
  duel = duel as Duel
  // A bot-only match terminates even on a stalled battlefield through fatigue.
  while (!duel.winner && player(room, duel.priority).bot) {
    fight(duel, duel.priority, botMove(duelView(duel, duel.priority)))
  }
}

function advanceDuel(room: Room, duel: Duel | BellDuel, actor: Seat, observe?: BellObserver) {
  const opposing = duel.sides.find((side) => side.id !== actor.id)!
  player(room, opposing.id).seq++
  runBots(room, duel, observe)
  advanceBracket(room)
}

function advanceBracket(room: Room): void {
  const matches = room.bracket.filter((m) => m.round === room.round)
  for (const match of matches) {
    if (match.winner) continue
    const duel = latest(room, match.a)!
    if (duel.winner === 'draw' && room.bellDuels) {
      // A double knockout replays this pairing with new hands and a swapped start.
      const [a, b] = duel.sides.map((s) => player(room, s.id))
      const replay = beginBell(entrant(room, b), entrant(room, a), room.world!)
      room.bellDuels[room.bellDuels.indexOf(duel as BellDuel)] = replay
      runBots(room, replay)
      return advanceBracket(room)
    }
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

function successor(room: Room, p: Seat) {
  const next = room.players.find((other) => !other.bot && other.id !== p.id)
  if (!next) throw Error('Keep at least one player at the table.')
  return next
}

// Only the worker can supply these facts. Never read presence from the action.
type Presence = { hostAway?: boolean; awayId?: string }

function inLobby(room: Room, p: Seat, action: Action, world?: World, presence?: Presence) {
  if (action.type === 'idea') {
    if (typeof action.idea !== 'string' || action.idea.length > 160)
      throw Error('Ideas can be up to 160 characters.')
    assertOriginal(action.idea)
    p.idea = action.idea.trim()
    return
  }
  if (action.type === 'leave') {
    if (room.host === p.id) room.host = successor(room, p).id
    room.players = room.players.filter((s) => s.id !== p.id)
    return
  }
  if (action.type === 'claim') {
    if (presence?.hostAway !== true || room.host === p.id) throw Error('The host is still here.')
    room.players = room.players.filter((s) => s.id !== room.host)
    room.host = p.id
    return
  }
  if (room.host !== p.id) throw Error('Only the host can manage the table.')
  if (action.type === 'bot') return addBot(room)
  if (action.type === 'removeBot' || action.type === 'dismiss') {
    const target = player(room, action.id)
    if (action.type === 'removeBot') {
      if (!target.bot) throw Error('Only bots can be removed.')
    } else if (target.bot || target.id === p.id || presence?.awayId !== target.id) {
      throw Error('Choose a player who is away.')
    }
    room.players = room.players.filter((s) => s.id !== action.id)
    return
  }
  if (action.type === 'transfer') {
    const next = player(room, action.id)
    if (next.bot || next.id === p.id) throw Error('Choose another player to host.')
    room.host = next.id
    return
  }
  if (action.type !== 'start' || !world) throw Error('Choose a world first.')
  if (room.players.length < 2) throw Error('Invite a friend or add a bot.')
  room.world = world
  if (room.format === 'sealed') {
    // Keep the original pack order. Each pool index is a distinct physical copy.
    for (const seat of room.players)
      seat.pool = Array.from({ length: SEALED_PACKS }, () => deal(room)).flat()
    return beginBuild(room)
  }
  room.stage = 'draft'
  advanceDraft(room)
}

// Keep the same seat, deck and bracket identity. Only the controller changes.
// A card or deck already locked by its owner is never replaced.
function handoff(room: Room, p: Seat) {
  if (p.eliminated) throw Error('Your match has already ended.')
  const next = successor(room, p)
  if (room.host === p.id) room.host = next.id
  p.bot = p.handedOff = true
  if (room.stage === 'draft') {
    if (!p.picked) botPick(room, p)
    if (room.players.every((s) => s.picked)) advanceDraft(room)
  } else if (room.stage === 'build') {
    if (!p.deck) submit(room, p, suggestedDeck(room, cardsOf(room, p.pool)))
  } else {
    const duel = latest(room, p.id)
    // A player with a bye, or an early win, has no moves until the next round.
    if (!duel || duel.winner || duel.priority !== p.id) return
    advanceDuel(room, duel, p)
  }
}

export function act(
  room: Room,
  userId: string,
  action: Action,
  world?: World,
  options?: Presence & { bellFrames?: BellView[] },
): Room {
  const p = player(room, userId)
  if (p.bot || !action || typeof action.type !== 'string') throw Error('Invalid move.')
  if (room.stage === 'lobby') inLobby(room, p, action, world, options)
  else if (action.type === 'handoff' && room.stage !== 'complete') handoff(room, p)
  else if (room.stage === 'draft' && action.type === 'pick') {
    draftOne(p, action.index)
    if (room.players.every((s) => s.picked)) advanceDraft(room)
  } else if (room.stage === 'build' && action.type === 'deck')
    submit(room, p, action.indices, action.lands)
  else if (
    room.stage === 'battle' &&
    (action.type === 'bell' ||
      action.type === 'cast' ||
      action.type === 'pass' ||
      action.type === 'attack' ||
      action.type === 'block' ||
      action.type === 'concede')
  ) {
    const duel = latest(room, p.id)
    if (!duel || duel.winner) throw Error('There is no active duel for you.')
    let observe: BellObserver | undefined
    if (room.world?.bell) {
      if (action.type !== 'bell' && action.type !== 'concede') throw Error('Choose a listed action.')
      if (options?.bellFrames) observe = bellRecorder(duel as BellDuel, p.id, options.bellFrames)
      fightBell(duel as BellDuel, p.id, action, room.world, observe, () => runBots(room, duel, observe))
    } else {
      if (action.type === 'bell') throw Error('That action is not available here.')
      fight(duel as Duel, p.id, action)
    }
    advanceDuel(room, duel, p, observe)
  } else throw Error('That action is not available now.')
  p.seq++
  return room
}

export function view(room: Room, userId: string): View {
  const p = player(room, userId)
  if (p.bot && !p.handedOff) throw Error('Join this table first.')
  const { code, host, stage, world, round, pick, bracket, champion } = room
  const duel = latest(room, p.id)
  // The final action can advance two bot-filled rounds in the same transaction.
  // Keep the advancing seat's last victory available for the last few seconds of playback.
  const previous = round > 1 && duel && room.duels.findLast((d) => d !== duel && d.winner === p.id)
  const previousBell = room.bellDuels?.findLast((d) => d !== duel && d.winner === p.id)
  const pool = world ? cardsOf(room, p.pool) : []
  // Only seated players see a champion list, and only once the last duel ends.
  // Do not call entrant(): constructing the view must never consume the room RNG.
  let winningDeck: string[] | undefined
  if (stage === 'complete' && champion && world && (room.shareChampionDeck || p.id === champion)) {
    const winner = room.players.find((seat) => seat.id === champion)
    if (winner?.deck) {
      const ids = winner.deck.map((i) => winner.pool[i])
      const lands = room.edition === 2 ? (winner.lands ?? autoLands(cardsOf(room, ids))) : []
      winningDeck = [...ids.sort(), ...lands.map((school) => basic(world, school).id).sort()]
    }
  }
  return {
    code,
    host,
    stage,
    world,
    round,
    pick,
    bracket,
    champion,
    format: room.format ?? 'draft',
    me: userId,
    seq: p.seq,
    edition: room.edition,
    responses: room.responses,
    shareChampionDeck: room.shareChampionDeck,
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
    ...(winningDeck && { winningDeck }),
    recommended: stage === 'build' ? (p.deck ?? suggestedDeck(room, pool)) : [],
    ...(duel && world?.bell ? { bell: bellView(duel as BellDuel, p.id, world) } : {}),
    battle: duel && !world?.bell ? duelView(duel as Duel, p.id) : null,
    ...(previousBell && world?.bell ? { previousBell: bellView(previousBell, p.id, world) } : {}),
    ...(previous ? { previousBattle: duelView(previous, p.id) } : {}),
  }
}
