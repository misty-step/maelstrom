import { act, createRoom, joinRoom } from '../../src/engine'
import { draftChoice } from '../../src/strategy'
import type { Card, World } from '../../src/world'
import { brief, checked, seed, type Ask, type Check } from './design'

// Freeze the original evaluator (1a5599e) for all seats. Later Shield and
// land valuations change which cards reach the fixed player on the next pass.
const interaction = (c: Card) =>
  /destroy target|damage to (any|target)|exile target|counter target|return target .* to its|fight/i.test(
    c.text,
  )
function romeMerit(c: Card) {
  const rarity = { common: 0, uncommon: 0.47, rare: 0.89, mythic: 1.2 }[c.rarity]
  const body = c.kind === 'creature' ? 0.34 * (c.power + c.health) - 0.59 * c.cost : 0
  const keyword = /flying|deathtouch|lifelink|double strike/i.test(c.text) ? 0.4 : 0
  return (
    2.3 +
    (c.invocation ? 0.33 : 0) +
    rarity +
    body +
    keyword +
    (interaction(c) ? 1.14 : 0) -
    Math.max(0, c.cost - 4) * 0.25
  )
}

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
      const index = draftChoice(
        pack,
        seat.pool.map(card),
        world.rule,
        room.edition,
        world.mechanic,
        romeMerit,
      )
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
export type Beat = { turn: number; story: string; advice: string; callback: number | null }
export async function play(world: World, ask: Ask, checks: Check[]) {
  const history = []
  const file = printed(world)
  for (const pick of draft(world)) {
    const prompt =
      brief +
      'Respond to the current fixed player pick. In story, continue the scene and incorporate any wildcard without changing rules. Give concrete draft advice about this pick, its tradeoffs and a viable two-color plan. Refer back to a prior turn after turn one. Return {"turn":number,"story":"...","advice":"...","callback":earlier turn number or null on turn one}. Max 300 characters per string. Printed fields: slot|name|school|rarity|total mana|required sources|type|stats|text|flavor.\n' +
      JSON.stringify({
        name: world.name,
        lore: world.lore,
        plans: world.design?.lanes,
        history,
        current: pick,
        pack: file.filter((_, i) => pick.offered.includes(world.cards[i].bell!)),
      })
    const beat: Beat = await checked(
      ask,
      checks,
      'turn' + pick.turn,
      prompt,
      ({ turn, story, advice, callback }) => {
        if (
          turn !== pick.turn ||
          ![story, advice].every((x) => typeof x === 'string' && x.trim() && x.length <= 300) ||
          (turn === 1
            ? callback !== null
            : !Number.isInteger(callback) || callback < 1 || callback >= turn)
        )
          throw Error('Invalid turn, length or callback')
        return { turn, story, advice, callback }
      },
    )
    history.push({ ...pick, ...beat, card: world.cards.find((c) => c.bell === pick.pick)!.name })
  }
  return history
}
