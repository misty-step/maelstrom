import type { CardDef, Color, GameState, GameView, SetDef } from './types'
import { COLORS } from './types'
import { BASIC_LANDS } from './cards'
import { applyAction, createGame, viewFor } from './engine'
import type { GameAction } from './engine'
import { botAction, botBuild, botDraftPick } from './bot'

export interface Seat {
  id: string
  name: string
  bot: boolean
  idea: string
  seq: number
  pool: string[]
  pack: string[]
  picked: boolean
  deck: number[] | null
  lands: Record<Color, number> | null
  eliminated: boolean
}

export interface Match {
  round: number
  a: string
  b: string | null
  winner: string | null
}

export interface Room {
  code: string
  host: string
  stage: 'lobby' | 'draft' | 'build' | 'battle' | 'complete'
  set: SetDef | null
  players: Seat[]
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  duels: GameState[]
  random: number
}

export type Action =
  | { type: 'idea'; idea: string }
  | { type: 'bot' }
  | { type: 'start' }
  | { type: 'pick'; index: number }
  | { type: 'deck'; indices: number[]; lands?: Record<Color, number> }
  | GameAction

const PACK_SIZE = 15
const DECK_SIZE = 23
const LAND_COUNT = 17

function nextRandom(room: Room): number {
  room.random = (room.random + 0x6d2b79f5) >>> 0
  let z = room.random
  z = Math.imul(z ^ (z >>> 15), z | 1)
  z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
  return ((z ^ (z >>> 14)) >>> 0) / 4294967296
}

function pickIndex(room: Room, list: readonly CardDef[]): CardDef {
  return list[Math.floor(nextRandom(room) * list.length)]
}

const seed = () => Array.from(crypto.getRandomValues(new Uint32Array(1)))[0]

export function createRoom(
  code: string,
  host: { id: string; name: string },
  solo = false,
  random = seed(),
): Room {
  const room: Room = {
    code,
    host: host.id,
    stage: 'lobby',
    set: null,
    players: [
      {
        id: host.id,
        name: host.name,
        bot: false,
        idea: '',
        seq: 0,
        pool: [],
        pack: [],
        picked: false,
        deck: null,
        lands: null,
        eliminated: false,
      },
    ],
    round: 0,
    pick: 0,
    bracket: [],
    champion: null,
    duels: [],
    random,
  }
  if (solo) addBot(room)
  return room
}

export function joinRoom(room: Room, player: { id: string; name: string }) {
  if (room.stage !== 'lobby') throw Error('This table has already started.')
  if (room.players.length >= 8) throw Error('The table is full.')
  if (!room.players.some((p) => p.id === player.id))
    room.players.push({
      id: player.id,
      name: player.name,
      bot: false,
      idea: '',
      seq: 0,
      pool: [],
      pack: [],
      picked: false,
      deck: null,
      lands: null,
      eliminated: false,
    })
}

const BOT_NAMES = ['Vesper', 'Flint', 'Aster', 'Elowen', 'Iris', 'Rune', 'Maris', 'Linear']

export function addBot(room: Room) {
  if (room.stage !== 'lobby') throw Error('This table has already started.')
  if (room.players.length >= 8) throw Error('The table is full.')
  const n = room.players.filter((p) => p.bot).length
  room.players.push({
    id: 'bot' + (n + 1),
    name: BOT_NAMES[n % BOT_NAMES.length],
    bot: true,
    idea: '',
    seq: 0,
    pool: [],
    pack: [],
    picked: false,
    deck: null,
    lands: null,
    eliminated: false,
  })
}

function cardsOf(room: Room, ids: string[]): CardDef[] {
  const cards = new Map((room.set?.cards ?? []).map((c) => [c.id, c]))
  return ids.map((id) => cards.get(id)).filter((c): c is CardDef => !!c)
}

function deal(room: Room): string[] {
  const set = room.set!
  const rares = set.cards.filter((c) => c.rarity === 'rare')
  const mythics = set.cards.filter((c) => c.rarity === 'mythic')
  const uncommons = set.cards.filter((c) => c.rarity === 'uncommon')
  const commons = set.cards.filter((c) => c.rarity === 'common' && !c.types.includes('land'))
  const lands = set.cards.filter((c) => c.types.includes('land') && c.rarity === 'common')
  const pack: string[] = []
  const add = (card: CardDef | undefined) => {
    if (card && !pack.includes(card.id)) pack.push(card.id)
  }
  const rare = mythics.length && nextRandom(room) < 0.125 ? pickIndex(room, mythics) : pickIndex(room, rares)
  add(rare)
  while (pack.length < 4) {
    const card = pickIndex(room, uncommons)
    add(card)
  }
  const byColor = new Map<Color, CardDef[]>()
  for (const card of commons) for (const color of card.colors) byColor.set(color, [...(byColor.get(color) ?? []), card])
  for (const color of COLORS) {
    const pool = byColor.get(color) ?? commons
    add(pickIndex(room, pool))
  }
  while (pack.length < 14) {
    const card = pickIndex(room, commons)
    add(card)
  }
  if (lands.length) add(pickIndex(room, lands))
  while (pack.length < PACK_SIZE) add(pickIndex(room, commons))
  const tail = pack.slice(4)
  for (let index = tail.length - 1; index > 0; index--) {
    const swap = Math.floor(nextRandom(room) * (index + 1))
    ;[tail[index], tail[swap]] = [tail[swap], tail[index]]
  }
  return [...pack.slice(0, 4), ...tail]
}

function draftOne(seat: Seat, index: number) {
  if (seat.picked) throw Error('Pick already locked.')
  if (!Number.isInteger(index) || index < 0 || index >= seat.pack.length)
    throw Error('Choose a card in this pack.')
  seat.pool.push(seat.pack.splice(index, 1)[0])
  seat.picked = true
}

function advanceDraft(room: Room) {
  if (room.pick === PACK_SIZE && room.round === 3) {
    room.stage = 'build'
    for (const seat of room.players) {
      if (!seat.bot) continue
      const build = botBuild(room.set!, seat.pool, room.random + seat.pool.length)
      seat.deck = build.deck
      seat.lands = build.lands
    }
    return
  }
  if (room.pick === 0 || room.pick === PACK_SIZE) {
    room.round++
    room.pick = 1
    for (const seat of room.players) seat.pack = deal(room)
  } else {
    room.pick++
    const passed = room.players.map((seat) => seat.pack)
    const direction = room.round === 2 ? 1 : -1
    room.players.forEach((seat, index) => {
      seat.pack = passed[(index + direction + room.players.length) % room.players.length]
    })
  }
  for (const seat of room.players) {
    seat.picked = false
    if (!seat.bot) continue
    draftOne(seat, botDraftPick(room.set!, seat.pool, seat.pack, room.random + seat.pool.length))
  }
}

export function startRoom(room: Room, set: SetDef) {
  if (room.stage !== 'lobby') throw Error('This table has already started.')
  if (room.players.length < 2) throw Error('Invite a friend or add a bot.')
  room.set = set
  room.stage = 'draft'
  advanceDraft(room)
}

function landsTotal(lands: Record<Color, number>) {
  return COLORS.reduce((n, color) => n + (lands[color] ?? 0), 0)
}

function submitDeck(room: Room, seat: Seat, indices: number[], lands?: Record<Color, number>) {
  if (seat.deck) throw Error('Deck already locked.')
  if (
    !Array.isArray(indices) ||
    indices.length !== DECK_SIZE ||
    new Set(indices).size !== DECK_SIZE ||
    indices.some((index) => !Number.isInteger(index) || index < 0 || index >= seat.pool.length)
  )
    throw Error('Select exactly ' + DECK_SIZE + ' drafted cards.')
  const recommended = botBuild(room.set!, seat.pool, room.random + seat.pool.length)
  const chosen = lands ?? recommended.lands
  if (!chosen || landsTotal(chosen) !== LAND_COUNT || COLORS.some((color) => !Number.isInteger(chosen[color]) || chosen[color] < 0))
    throw Error('Choose exactly ' + LAND_COUNT + ' basic lands.')
  seat.deck = indices.slice()
  seat.lands = { ...chosen }
  if (room.players.every((player) => player.deck)) {
    room.stage = 'battle'
    room.round = room.pick = 0
    nextRound(room, room.players.slice())
  }
}

function entrant(room: Room, seat: Seat) {
  const set = room.set!
  const cards = seat.deck!.map((index) => set.cards.find((c) => c.id === seat.pool[index])!)
  const lands = seat.lands!
  for (const color of COLORS)
    for (let i = 0; i < (lands[color] ?? 0); i++) cards.push(set.basicLands[color])
  return { id: seat.id, name: seat.name, deck: cards }
}

function latest(room: Room, id: string) {
  return room.duels.findLast((duel) => !!duel.players[id])
}

function runBots(room: Room, duel: GameState) {
  for (let guard = 0; guard < 500 && !duel.winner && room.players.find((p) => p.id === duel.priority)?.bot; guard++) {
    try {
      applyAction(duel, duel.priority, botAction(duel, duel.priority, room.random + guard))
    } catch {
      try {
        applyAction(duel, duel.priority, { type: 'pass' })
      } catch {
        break
      }
    }
  }
}

function nextRound(room: Room, remaining: Seat[]) {
  room.round++
  for (const seat of room.players) seat.seq++
  const byes = 2 ** Math.ceil(Math.log2(Math.max(1, remaining.length))) - remaining.length
  for (let index = 0; index < remaining.length; ) {
    const a = remaining[index++]
    const b = index <= byes ? null : remaining[index++]
    room.bracket.push({ round: room.round, a: a.id, b: b?.id ?? null, winner: b ? null : a.id })
    if (!b) continue
    const duel = createGame({
      id: room.code + '-' + room.round + '-' + a.id + '-' + b.id,
      seed: room.random + room.round * 97 + a.id.length * 13 + b.id.length * 7,
      players: [entrant(room, a), entrant(room, b)],
    })
    room.duels.push(duel)
  }
  for (const match of room.bracket.filter((m) => m.round === room.round && !m.winner)) {
    const duel = latest(room, match.a)
    if (duel) runBots(room, duel)
  }
  advanceBracket(room)
}

function advanceBracket(room: Room) {
  const matches = room.bracket.filter((m) => m.round === room.round)
  for (const match of matches) {
    if (match.winner) continue
    const duel = latest(room, match.a)
    if (duel?.winner) {
      match.winner = duel.winner
      const loser = match.a === duel.winner ? match.b! : match.a
      const seat = room.players.find((p) => p.id === loser)
      if (seat) seat.eliminated = true
    }
  }
  if (matches.some((m) => !m.winner)) return
  if (matches.length === 1) {
    room.champion = matches[0].winner
    room.stage = 'complete'
    return
  }
  nextRound(room, matches.map((m) => room.players.find((p) => p.id === m.winner)!))
}

export function act(room: Room, userId: string, action: Action, set?: SetDef) {
  const seat = room.players.find((p) => p.id === userId)
  if (!seat) throw Error('Join this table first.')
  if (room.stage === 'lobby') {
    if (action.type === 'idea') {
      if (typeof action.idea !== 'string' || action.idea.length > 160) throw Error('Ideas can be up to 160 characters.')
      seat.idea = action.idea.trim()
      seat.seq++
      return
    }
    if (room.host !== seat.id) throw Error('Only the host can start or add a bot.')
    if (action.type === 'bot') {
      addBot(room)
      seat.seq++
      return
    }
    if (action.type !== 'start' || !set) throw Error('Choose a world first.')
    startRoom(room, set)
    seat.seq++
    return
  }
  if (room.stage === 'draft' && action.type === 'pick') {
    draftOne(seat, action.index)
    if (room.players.every((p) => p.picked)) advanceDraft(room)
    seat.seq++
    return
  }
  if (room.stage === 'build' && action.type === 'deck') {
    submitDeck(room, seat, action.indices, action.lands)
    seat.seq++
    return
  }
  if (room.stage === 'battle') {
    const duel = latest(room, seat.id)
    if (!duel || duel.winner) throw Error('There is no active duel for you.')
    if (!['playLand', 'cast', 'activate', 'pass', 'attack', 'block', 'discard', 'cycle', 'concede'].includes(action.type))
      throw Error('That action is not available now.')
    applyAction(duel, seat.id, action as GameAction)
    runBots(room, duel)
    advanceBracket(room)
    seat.seq++
    return
  }
  throw Error('That action is not available now.')
}

export interface RoomView {
  code: string
  host: string
  stage: Room['stage']
  set: SetDef | null
  me: string
  seq: number
  players: {
    id: string
    name: string
    bot: boolean
    idea: string
    ready: boolean
    eliminated: boolean
  }[]
  pack: CardDef[]
  pool: CardDef[]
  recommended: { deck: number[]; lands: Record<Color, number> }
  round: number
  pick: number
  bracket: Match[]
  champion: string | null
  battle: GameView | null
}

export function view(room: Room, userId: string): RoomView {
  const seat = room.players.find((p) => p.id === userId)
  if (!seat) throw Error('Join this table first.')
  const duel = latest(room, seat.id)
  const current = room.bracket.find((match) => match.round === room.round && (match.a === seat.id || match.b === seat.id))
  const activeBattle = room.stage === 'battle' ? (current && current.b ? duel : null) : duel
  const fallback = room.set ? botBuild(room.set, seat.pool, room.random + seat.pool.length) : { deck: [], lands: { W: 0, U: 0, B: 0, R: 0, G: 0 } }
  return {
    code: room.code,
    host: room.host,
    stage: room.stage,
    set: room.set,
    me: seat.id,
    seq: seat.seq,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      bot: player.bot,
      idea: player.idea,
      ready: room.stage === 'draft' ? player.picked : !!player.deck,
      eliminated: player.eliminated,
    })),
    pack: room.stage === 'draft' && !seat.picked ? cardsOf(room, seat.pack) : [],
    pool: cardsOf(room, seat.pool),
    recommended: seat.deck ? { deck: seat.deck, lands: seat.lands ?? fallback.lands } : fallback,
    round: room.round,
    pick: room.pick,
    bracket: room.bracket,
    champion: room.champion,
    battle: activeBattle ? viewFor(activeBattle, seat.id) : null,
  }
}
