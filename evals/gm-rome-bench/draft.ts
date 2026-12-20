import { act, createRoom, joinRoom } from '../../src/engine'
import {
  buildDraftCoachingPrompt,
  canonicalCard,
  validateDraftBeat,
  type DraftBeat,
} from '../../src/draftCoaching'
import { draftChoice } from '../../src/strategy'
import type { World } from '../../src/world'
import { brief, checked, seed, type Ask, type Check } from './design'

const twists: Record<number, string> = {
  5: 'A stone falls out of the aqueduct during the grain dole.',
  10: 'The augurs retract their reading before the games.',
  15: 'Two legions swear allegiance to different consuls.',
}
export function draft(world: World) {
  const player = (i: number) => ({ id: String(i), name: 'Seat ' + i })
  const room = createRoom('ROME', player(0), false, seed)
  for (let i = 1; i < 8; i++) joinRoom(room, player(i))
  act(room, '0', { type: 'start' }, world)
  const cards = new Map(world.cards.map((c) => [c.id, c]))
  const card = (id: string) => cards.get(id)!
  const picks = []
  for (let turn = 1; turn <= 15; turn++) {
    for (const seat of room.players) {
      const pack = seat.pack.map(card)
      if (pack.length !== 16 - turn || seat.pool.length !== turn - 1) throw Error('Incorrect draft state')
      const index = draftChoice(pack, seat.pool.map(card), world.rule, room.edition, world.mechanic)
      if (seat.id === '0')
        picks.push({
          turn,
          offered: pack.map((c) => c.bell!),
          pick: pack[index].bell!,
          wildcard: twists[turn],
        })
      act(room, seat.id, { type: 'pick', index })
      if (seat.pool[turn - 1] !== pack[index].id) throw Error('Pick not committed')
    }
  }
  return picks
}
export function printed(world: World) {
  return world.cards.map(
    ({ bell, name, cost, symbols, subtype, power, health, text, flavor, rarity, school }) =>
      [
        bell,
        name,
        school,
        rarity,
        cost,
        symbols?.join('/'),
        subtype,
        health ? power + '/' + health : '-',
        text,
        flavor,
      ].join('|'),
  )
}
export function printedCanonical(world: World) {
  return world.cards.map((card) => canonicalCard(card, world))
}
export type Beat = DraftBeat
export type PlayOptions = { legacy?: boolean }
export async function play(world: World, ask: Ask, checks: Check[], options: PlayOptions = {}) {
  const history: (DraftBeat & {
    turn: number
    offered: number[]
    pick: number
    wildcard?: string
    card: string
  })[] = []
  const byBell = new Map(world.cards.map((c) => [c.bell!, c]))
  const drafted: { turn: number; card: (typeof world.cards)[number] }[] = []
  const file = printed(world)
  for (const pick of draft(world)) {
    const pickedCard = byBell.get(pick.pick)!
    const packCards = pick.offered.map((bell) => byBell.get(bell)!)
    const turnInput = {
      turn: pick.turn,
      picked: pickedCard,
      drafted: drafted.slice(),
      pack: packCards,
      history: history.slice(),
      wildcard: pick.wildcard,
    }
    const prompt = options.legacy
      ? brief +
        'Respond to the current fixed player pick. In story, continue the scene and incorporate any wildcard without changing rules. Give concrete draft advice about this pick, its tradeoffs and a viable two-color plan. Refer back to a prior turn after turn one. Return {"turn":number,"story":"...","advice":"...","callback":earlier turn number or null on turn one}. Max 300 characters per string. Printed fields: slot|name|school|rarity|total mana|required sources|type|stats|text|flavor.\n' +
        JSON.stringify({
          name: world.name,
          lore: world.lore,
          plans: world.design?.lanes,
          history,
          current: pick,
          pack: file.filter((_, i) => pick.offered.includes(world.cards[i].bell!)),
        })
      : buildDraftCoachingPrompt(world, turnInput, brief)
    const beat: Beat = await checked(ask, checks, 'turn' + pick.turn, prompt, (data) => {
      if (options.legacy) {
        const { turn, story, advice, callback } = data
        if (
          turn !== pick.turn ||
          ![story, advice].every((x) => typeof x === 'string' && x.trim() && x.length <= 300) ||
          (turn === 1
            ? callback !== null
            : !Number.isInteger(callback) || callback < 1 || callback >= turn)
        )
          throw Error('Invalid turn, length or callback')
        return { turn, story, advice, callback }
      }
      return validateDraftBeat(world, turnInput, data)
    })
    history.push({ ...pick, ...beat, card: pickedCard.name })
    drafted.push({ turn: pick.turn, card: pickedCard })
  }
  return history
}
