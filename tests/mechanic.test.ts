import assert from 'node:assert/strict'
import test from 'node:test'
import { beginDuel, duelView, fight, UNDERTOW, type Duel, type Unit } from '../src/duel'
import { landCard } from '../src/edition'
import { designSet } from '../src/designSet'
import { act, createRoom, joinRoom, view } from '../src/engine'
import {
  conditions,
  draftHint,
  mechanicText,
  parseMechanic,
  rewards,
  signatures,
  signatureText,
  timings,
  type Condition,
  type Mechanic,
  type Reward,
  type Signature,
  type Timing,
} from '../src/mechanic'
import { botMove, draftChoice } from '../src/strategy'
import { generateWorld, SCHOOLS, type Card, type Rule, type School } from '../src/world'

const world = generateWorld([], [], 9003)
const basic = (school: School = 'Ember') => landCard(school, world.seed)
const design = (timing: Timing, condition: Condition = 'always', reward: Reward = 'spark'): Mechanic => ({
  name: 'Copper Chorus',
  timing,
  condition,
  reward,
})
const creature = (signature?: Signature): Card => ({
  ...world.cards[0],
  power: 2,
  health: 2,
  keyword: undefined,
  signature,
  cost: 1,
})
const blast: Card = { ...world.cards[16], cost: 1, effect: 'burn', amount: 1 }
const lance: Card = { ...world.cards[16], school: 'Tide', cost: 1, effect: 'frost', amount: 1 }
const body = (id: string, signature?: Signature): Unit => ({
  id,
  card: creature(signature),
  sick: false,
  tapped: false,
  attack: 2,
  health: 2,
  maxHealth: 2,
  ward: false,
  frozen: 0,
})
const a = { id: 'a', name: 'Fern' },
  b = { id: 'b', name: 'Pip' }
function game(mechanic?: Mechanic, rule: Rule = 'mist') {
  const d = beginDuel({ ...a, deck: [] }, { ...b, deck: [] }, rule, 2, true, true, mechanic)
  for (const s of d.sides) {
    s.lands = Array(4).fill(basic())
    s.mana = s.maxMana = s.lands.length
    s.deck = Array(8).fill(basic())
  }
  return d
}
const play = (d: Duel, target?: string) => fight(d, d.priority, { type: 'cast', index: 0, target })
const end = (d: Duel) => fight(d, d.priority, { type: 'attack', attackers: [] })
const triggers = (d: Duel) =>
  d.events.filter((e) => e.type === 'trigger' && e.text?.includes('Copper Chorus'))
const resume = (d: Duel): Duel => JSON.parse(JSON.stringify(d))

test('Only supported mechanic components survive authoring. Extra fields cannot change amounts or execute.', () => {
  const m = design('block', 'grave', 'drain')
  assert.deepEqual(parseMechanic({ ...m, amount: 999, run: 'inert' }), m)
  for (const value of [
    null,
    'spell',
    [],
    { ...m, name: '<tag>' },
    { ...m, timing: '__proto__' },
    { ...m, condition: ['grave'] },
    { ...m, reward: 'win' },
  ])
    assert.equal(parseMechanic(value), undefined)
  assert.throws(() => game({ ...m, reward: 'win' } as unknown as Mechanic), /Invalid/)
  const text = new Set<string>()
  for (const timing of timings)
    for (const condition of conditions)
      for (const reward of rewards) {
        const option = design(timing, condition, reward)
        assert.deepEqual(parseMechanic(option), option)
        assert.match(mechanicText(option), /Once each turn/)
        assert.ok(draftHint(option).length > 16)
        text.add(mechanicText(option))
      }
  assert.equal(text.size, 192)
  for (const signature of signatures) {
    assert.match(signatureText(signature, m.name), /^When you trigger Copper Chorus,/)
    assert.match(signatureText(signature, m.name, true), /^Copper Chorus/)
  }
})

test('A creature can earn its own entry bonus when it completes a pair. The turn limit survives a reload.', () => {
  const d = game(design('enter', 'company', 'drain'))
  const [left, right] = d.sides
  left.hand = [creature('spark'), creature('grow'), creature('mend')]
  play(d)
  assert.equal(left.mechanicUsed, undefined)
  assert.equal(left.units[0].ward, false)
  play(d)
  assert.equal(right.life, 18)
  assert.equal(left.life, 21)
  assert.equal(left.units[1].attack, 3)
  assert.equal(left.units[1].maxHealth, 3)
  assert.equal(triggers(d).length, 3)
  const saved = resume(d)
  assert.equal(duelView(saved, 'a').you.mechanicUsed, true)
  play(saved)
  assert.equal(saved.sides[0].life, 21)
  assert.equal(saved.sides[1].life, 18)
  end(saved)
  end(saved)
  saved.sides[0].hand = [creature('ward')]
  play(saved)
  assert.equal(saved.sides[0].life, 24)
  assert.equal(saved.sides[0].units[1].maxHealth, 4)
  assert.ok(saved.sides[0].units[3].ward)
  assert.equal(saved.sides[1].life, 16)
})

test('A world triggers on the newly played land and replaces the old moon, fire, mirror and growth bonuses.', () => {
  const d = game(design('land', 'diverse', 'mend'), 'tide')
  const [left] = d.sides
  left.lands = [basic(), basic()]
  left.mana = left.maxMana = 2
  left.hand = [basic('Bloom')]
  play(d)
  assert.equal(left.life, 23)
  assert.equal(left.hand.length, 0)
  assert.equal(triggers(d).length, 1)
  for (const rule of ['bloom', 'embers', 'echo', 'mist'] as const) {
    const match = game(design('land'), rule)
    match.sides[0].hand = [creature(), blast]
    play(match)
    play(match, 'b')
    const [g, h] = match.sides
    assert.deepEqual([g.units[0].attack, g.units[0].ward, g.hand.length, h.life], [2, false, 0, 19])
  }
  const old = game()
  old.sides[0].hand = [creature()]
  play(old)
  assert.equal(old.sides[0].units[0].ward, true)
  assert.ok(!('mechanic' in duelView(old, 'a')))
})

test('A second cast counts across both main phases, ignores a land and triggers before even a countered creature enters.', () => {
  const d = game(design('second', 'rich', 'draw'))
  const [left, right] = d.sides
  left.hand = [basic(), creature(), creature()]
  left.units = [body('hawk', 'mend')]
  play(d)
  play(d)
  assert.equal(duelView(d, 'a').you.nonlandCasts, 1)
  assert.deepEqual(triggers(d), [])
  fight(d, 'a', { type: 'attack', attackers: ['hawk'] })
  assert.ok(d.afterCombat)
  right.hand = [lance]
  right.lands[0] = basic('Tide')
  play(d)
  assert.equal(left.hand.length, 1)
  assert.equal(left.life, 22)
  assert.equal(left.units.length, 2)
  play(d, UNDERTOW)
  assert.equal(left.units.length, 2)
  assert.equal(left.grave.length, 1)
  assert.equal(left.deck.length, 7)
  assert.equal(triggers(d).length, 2)
})

test('A response can earn the custom rule on either turn, independently for each player and once per stack chain.', () => {
  const d = game(design('answer', 'always', 'draw'))
  const [left, right] = d.sides
  left.hand = [blast, blast]
  right.hand = [blast, blast]
  play(d, 'b')
  assert.equal(triggers(d).length, 0)
  play(d, 'a')
  play(d, 'b')
  play(d, 'a')
  assert.equal(triggers(d).length, 2)
  assert.equal(left.deck.length, 7)
  assert.equal(right.deck.length, 7)
  assert.deepEqual(d.stack, [])
  assert.equal(left.life, 18)
  assert.equal(right.life, 18)
  assert.ok(!('hand' in duelView(d, 'a').foe))
})

test('An artifact counts as a noncreature cast, even if countered. A creature and a land do not.', () => {
  const d = game(design('spell'))
  const [left, right] = d.sides
  left.hand = [basic(), creature(), { ...world.cards[19], cost: 1 }]
  play(d)
  play(d)
  assert.equal(right.life, 20)
  right.hand = [lance]
  right.lands[0] = basic('Tide')
  play(d)
  assert.equal(right.life, 18)
  play(d, UNDERTOW)
  assert.equal(left.life, 18)
  assert.equal(left.permanents.length, 0)
  assert.equal(left.deck.length, 8)
  assert.equal(triggers(d).length, 2)
})

test('Simultaneous deaths count the new graveyard, exclude the fallen, and sample both life totals before paying rewards.', () => {
  for (const condition of ['grave', 'behind'] as const) {
    const d = game(design('fall', condition, 'mend'))
    const [left, right] = d.sides
    left.units = [body('l', 'spark'), body('m', 'grow'), body('n', 'mend')]
    right.units = [body('r', 'grow'), body('s', 'spark'), body('t', 'mend')]
    fight(d, 'a', { type: 'attack', attackers: ['l', 'm'] })
    fight(d, 'b', { type: 'block', blocks: { l: 'r', m: 's' } })
    assert.equal(left.grave.length, 2)
    assert.equal(right.grave.length, 2)
    assert.equal(left.life, 25)
    assert.equal(right.life, 25)
    assert.equal(triggers(d).length, 4)
  }
})

test('A single attack or block rewards the whole team once before damage. Missing defenders never qualify.', () => {
  const d = game(design('attack'))
  d.sides[0].units = [body('x', 'grow'), body('y')]
  fight(d, 'a', { type: 'attack', attackers: ['x', 'y'] })
  assert.equal(d.sides[1].life, 13)
  assert.equal(triggers(d).length, 2)
  const defense = game(design('block'))
  defense.sides[0].units = [body('x'), body('y')]
  defense.sides[1].units = [body('p', 'ward'), body('q', 'grow')]
  fight(defense, 'a', { type: 'attack', attackers: ['x', 'y'] })
  const declined = resume(defense)
  fight(declined, 'b', { type: 'block', blocks: {} })
  assert.equal(triggers(declined).length, 0)
  fight(defense, 'b', { type: 'block', blocks: { x: 'p', y: 'q' } })
  assert.equal(defense.sides[0].life, 18)
  assert.equal(defense.sides[0].units.length, 0)
  assert.equal(defense.sides[1].units.length, 2)
  assert.equal(defense.sides[1].units[0].ward, false)
  assert.equal(defense.sides[1].units[1].attack, 3)
  assert.equal(triggers(defense).length, 3)
})

test('Lifelink gains life on damage from a signature, including outside combat.', () => {
  const d = game(design('land'))
  d.sides[0].hand = [basic()]
  const ally = body('bat', 'spark')
  ally.card.keyword = 'Lifesteal'
  d.sides[0].units = [ally]
  play(d)
  assert.equal(d.sides[0].life, 21)
  assert.equal(d.sides[1].life, 17)
})

test('Terminal rewards stop play before combat or resolution. Empty-deck fatigue is still lethal.', () => {
  const d = game(design('block'))
  d.sides[0].life = 2
  d.sides[0].units = [body('cat')]
  d.sides[1].units = [body('dog')]
  fight(d, 'a', { type: 'attack', attackers: ['cat'] })
  fight(d, 'b', { type: 'block', blocks: { cat: 'dog' } })
  assert.equal(d.winner, 'b')
  assert.equal(d.sides[0].units[0].health, 2)
  const fatigue = game(design('attack', 'always', 'draw'))
  fatigue.sides[0].units = [body('fox')]
  fatigue.sides[0].deck = []
  fatigue.sides[0].life = 1
  fight(fatigue, 'a', { type: 'attack', attackers: ['fox'] })
  assert.equal(fatigue.winner, 'b')
  const win = game(design('spell'))
  win.sides[1].life = 2
  win.sides[0].hand = [blast]
  play(win, 'b')
  assert.equal(win.winner, 'a')
  assert.deepEqual(win.stack, [])
  assert.equal(win.sides[0].grave.length, 1)
  assert.ok(!win.events.some((e) => e.type === 'cast'))
})

test('Bots can draft a signature and cast it before playing the land that rewards it.', () => {
  const m = design('land')
  assert.equal(draftChoice([creature(), creature('spark')], [], 'echo', 2, m), 1)
  const d = game(m)
  d.sides[0].hand = [basic(), creature('spark')]
  d.sides[1].life = 3
  for (let i = 0; i < 2; i++) fight(d, 'a', botMove(duelView(d, 'a')))
  assert.equal(d.winner, 'a')
})

test('A full draft carries one signature in every fresh pack, then the set rule into the duel and its saves.', () => {
  const mechanic = design('land')
  const lone = world.cards.find((c) => c.art === 0 && c.school === 'Bloom')
  const custom = {
    ...world,
    mechanic,
    cards: world.cards.map((c) => (c === lone ? { ...c, signature: 'spark' as const } : c)),
  }
  let table = createRoom('THEMED', a, true, 783)
  act(table, 'a', { type: 'start' }, custom)
  for (let i = 0; i < 45; i++) {
    const v = view(table, 'a')
    if (i % 15 === 0) {
      assert.ok(v.pack.some((c) => c.signature))
      assert.equal(new Set(v.pack.map((c) => c.id)).size, 15)
      assert.equal(v.pack.filter((c) => c.rarity === 'common').length, 11)
      for (const school of SCHOOLS)
        assert.ok(v.pack.filter((c) => c.rarity === 'common' && c.school === school).length >= 2)
    }
    act(table, 'a', { type: 'pick', index: draftChoice(v.pack, v.pool, world.rule, 2, mechanic) })
  }
  act(table, 'a', { type: 'deck', indices: view(table, 'a').recommended })
  for (let steps = 0; steps < 200 && table.stage === 'battle'; steps++) {
    table = JSON.parse(JSON.stringify(table))
    const v = view(table, 'a')
    assert.deepEqual(v.battle?.mechanic, mechanic)
    act(table, 'a', botMove(v.battle!))
  }
  assert.equal(table.stage, 'complete')
  assert.ok(table.duels[0].events.some((e) => e.type === 'trigger' && e.text?.includes(mechanic.name)))
})

test('A bot keeps an instant ready for a response-themed world, then earns the reward on the opposing turn.', () => {
  const d = game(design('answer'))
  const [left, right] = d.sides
  left.hand = [{ ...blast, effect: 'siphon', amount: 2 }]
  left.units = [{ ...body('kit'), sick: true }]
  right.hand = [creature()]
  const wait = botMove(duelView(d, 'a'))
  assert.deepEqual(wait, { type: 'attack', attackers: [] })
  fight(d, 'a', wait)
  play(d)
  const answer = botMove(duelView(d, 'a'))
  assert.equal(answer.type, 'cast')
  fight(d, 'a', answer)
  assert.equal(right.life, 16)
  assert.equal(triggers(d).length, 1)
})

test('Generated signature cards and world mechanics survive full drafts, with an independent once-per-turn limit per player.', (t) => {
  const full = process.env.WILD_MAGIC_BALANCE === 'full'
  let games = 0,
    openingWins = 0,
    turns = 0,
    setsTriggered = 0,
    signatureGames = 0
  const active = new Set<Timing>()
  // Cycle through every rule recipe in the long balance run. The short
  // version still plays one draft per timing for each type of reward.
  for (const condition of conditions)
    for (const reward of rewards)
      for (const timing of timings) {
        if (!full && condition !== 'always') continue
        const seed = Math.imul(games + 7, 0x9e3779b1) >>> 0
        const mechanic = design(timing, condition, reward)
        const base = generateWorld(['Steam engine choir'], [], seed)
        const authored = designSet(base, ['Steam', 'Engine'], [], {
          name: base.name,
          lore: base.lore,
          motifs: ['Steam', 'Engine'],
          mechanic,
        })
        assert.deepEqual(authored.mechanic, mechanic)
        const table = createRoom('SONNET', a, false, seed)
        joinRoom(table, b)
        act(table, 'a', { type: 'start' }, authored)
        for (let pick = 0; pick < 45; pick++) {
          for (const seat of table.players) {
            const v = view(table, seat.id)
            if (pick % 15 === 0) assert.ok(v.pack.some((c) => c.signature))
            act(table, seat.id, {
              type: 'pick',
              index: draftChoice(v.pack, v.pool, authored.rule, 2, mechanic),
            })
          }
        }
        for (const seat of table.players) {
          const v = view(table, seat.id)
          act(table, seat.id, { type: 'deck', indices: v.recommended })
        }
        const duel = table.duels[0]
        const earned = new Set<string>()
        let reacted = false
        for (let action = 0; action < 350 && !duel.winner; action++) {
          const state = view(table, duel.priority).battle!
          const seq = state.events.at(-1)!.seq
          act(table, duel.priority, botMove(state))
          for (const event of duel.events) {
            if (event.seq <= seq || event.type !== 'trigger' || !event.text?.startsWith(mechanic.name))
              continue
            if (event.card) {
              reacted = true
              assert.ok(event.card.signature)
              continue
            }
            const key = event.side + '-' + state.turn
            assert.ok(!earned.has(key))
            earned.add(key)
            active.add(timing)
          }
          for (const side of duel.sides) {
            const pending = duel.stack!.filter((spell) => spell.side === side.id).length
            assert.equal(
              side.hand.length +
                side.deck.length +
                side.grave.length +
                side.lands.length +
                side.units.length +
                side.permanents.length +
                pending,
              40,
            )
          }
        }
        assert.ok(duel.winner)
        games++
        openingWins += Number(duel.winner === duel.sides[0].id)
        turns += duel.turn
        setsTriggered += Number(earned.size > 0)
        signatureGames += Number(reacted)
      }
  t.diagnostic(
    JSON.stringify({ games, openingWins, turns: turns / games, setsTriggered, signatureGames }),
  )
  assert.equal(active.size, timings.length)
  assert.ok(setsTriggered / games > 0.8)
  assert.ok(signatureGames / games > 0.7)
  if (full) assert.ok(openingWins / games > 0.4 && openingWins / games < 0.6)
})
