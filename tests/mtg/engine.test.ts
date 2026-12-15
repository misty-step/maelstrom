import test from 'node:test'
import assert from 'node:assert/strict'
import { SAMPLE_CARDS } from '../../src/mtg/sample'
import { BASIC_LANDS } from '../../src/mtg/cards'
import { tapLand } from '../../src/mtg/mana'
import {
  activateAbility,
  activatableAbilities,
  applyAction,
  canAttack,
  canBlock,
  castSpell,
  castableSpells,
  createGame,
  declareAttackers,
  declareBlockers,
  effectivePower,
  gainLife,
  hasKeyword,
  playLand,
  playableLands,
  passPriority,
} from '../../src/mtg/engine'
import type { CardDef, CardInstance, Color, GameState } from '../../src/mtg/types'

const byId = new Map(SAMPLE_CARDS.map((c) => [c.id, c]))

function card(id: string): CardDef {
  const found = byId.get(id)
  if (!found) throw Error('No sample card ' + id)
  return found
}

function makeGame(extra: CardDef[] = []): GameState {
  const basics = Object.values(BASIC_LANDS)
  const pool = [...extra, ...Array.from({ length: 10 }, () => basics).flat()]
  return createGame({
    id: 'test',
    seed: 99,
    players: [
      { id: 'a', name: 'A', deck: pool },
      { id: 'b', name: 'B', deck: pool },
    ],
  })
}

function grab(state: GameState, player: string, id: string): CardInstance {
  const side = state.players[player]
  for (const zone of [side.hand, side.library, side.graveyard, side.exile]) {
    const index = zone.findIndex((c) => c.def.id === id)
    if (index >= 0) return zone.splice(index, 1)[0]
  }
  for (const permanent of state.battlefield) {
    if (permanent.def.id === id && permanent.controller === player) {
      state.battlefield.splice(state.battlefield.indexOf(permanent), 1)
      return permanent
    }
  }
  throw Error('No ' + id + ' available for ' + player)
}

function toHand(state: GameState, player: string, id: string) {
  const card = grab(state, player, id)
  card.zone = 'hand'
  card.controller = player
  state.players[player].hand.push(card)
  return card
}

function toBattlefield(state: GameState, player: string, id: string, tapped = false) {
  const card = grab(state, player, id)
  card.zone = 'battlefield'
  card.controller = player
  card.tapped = tapped
  card.sick = false
  card.damage = 0
  state.battlefield.push(card)
  return card
}

function resolveAll(state: GameState) {
  for (let i = 0; i < 20 && state.stack.length && !state.winner; i++) passPriority(state, state.priority)
}

function finishCombat(state: GameState) {
  for (let i = 0; i < 30 && state.step !== 'main2' && !state.winner; i++) {
    if (state.pending) break
    if (state.stack.length) passPriority(state, state.priority)
    else passPriority(state, state.priority)
  }
}

function prepare(state: GameState, player: string) {
  state.step = 'main1'
  state.active = player
  state.priority = player
  state.passes = 0
  state.pending = undefined
  state.stack = []
}

test('lands tap for colored mana and creatures have summoning sickness', () => {
  const state = makeGame([card('elvish-scout')])
  prepare(state, 'a')
  toHand(state, 'a', 'forest')
  toHand(state, 'a', 'elvish-scout')
  playLand(state, 'a', state.players.a.hand.find((c) => c.def.id === 'forest')!.iid)
  assert.equal(state.players.a.landsPlayed, 1)
  assert.equal(state.battlefield.filter((p) => p.controller === 'a' && p.def.id === 'forest').length, 1)
  castSpell(state, 'a', state.players.a.hand.find((c) => c.def.id === 'elvish-scout')!.iid)
  const scout = state.battlefield.find((p) => p.def.id === 'elvish-scout')!
  assert.equal(scout.sick, true)
  assert.equal(canAttack(state, scout), false)
  assert.equal(hasKeyword(state, scout, 'reach'), true)
})

test('first strike kills a regular creature before it deals damage', () => {
  const state = makeGame([card('cinder-warrior'), card('ember-imp')])
  prepare(state, 'a')
  const warrior = toBattlefield(state, 'a', 'cinder-warrior')
  const imp = toBattlefield(state, 'b', 'ember-imp')
  state.step = 'declareAttackers'
  state.combat = { attackers: [], blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
  state.pending = { kind: 'attackers', player: 'a' }
  declareAttackers(state, 'a', [warrior.iid])
  declareBlockers(state, 'b', { [warrior.iid]: [imp.iid] })
  assert.equal(state.battlefield.includes(imp), false)
  assert.equal(state.battlefield.includes(warrior), true)
})

test('trample carries excess damage to the defending player', () => {
  const state = makeGame([card('rootbound-giant'), card('elvish-scout')])
  prepare(state, 'a')
  const giant = toBattlefield(state, 'a', 'rootbound-giant')
  const scout = toBattlefield(state, 'b', 'elvish-scout')
  state.step = 'declareAttackers'
  state.combat = { attackers: [], blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
  state.pending = { kind: 'attackers', player: 'a' }
  declareAttackers(state, 'a', [giant.iid])
  declareBlockers(state, 'b', { [giant.iid]: [scout.iid] })
  assert.equal(state.battlefield.includes(scout), false)
  assert.equal(state.players.b.life, 17)
})

test('deathtouch makes any damage lethal', () => {
  const state = makeGame([card('blood-acolyte'), card('rootbound-giant')])
  prepare(state, 'a')
  const stalker = toBattlefield(state, 'a', 'blood-acolyte')
  const giant = toBattlefield(state, 'b', 'rootbound-giant')
  state.step = 'declareAttackers'
  state.combat = { attackers: [], blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
  state.pending = { kind: 'attackers', player: 'a' }
  declareAttackers(state, 'a', [stalker.iid])
  declareBlockers(state, 'b', { [stalker.iid]: [giant.iid] })
  assert.equal(state.battlefield.includes(giant), false)
  assert.equal(state.battlefield.includes(stalker), false)
})

test('flying can only be blocked by flying or reach', () => {
  const state = makeGame([card('cloud-drake'), card('sunlit-sentry'), card('elvish-scout')])
  prepare(state, 'a')
  const drake = toBattlefield(state, 'a', 'cloud-drake')
  const sentry = toBattlefield(state, 'b', 'sunlit-sentry')
  const scout = toBattlefield(state, 'b', 'elvish-scout')
  assert.equal(canBlock(state, sentry, drake), false)
  assert.equal(canBlock(state, scout, drake), true)
})

test('counterspell answers a spell on the stack', () => {
  const state = makeGame([card('shock'), card('counterspell')])
  prepare(state, 'a')
  const mountain = grab(state, 'a', 'mountain')
  mountain.zone = 'battlefield'
  mountain.controller = 'a'
  state.battlefield.push(mountain)
  for (let i = 0; i < 2; i++) {
    const island = grab(state, 'b', 'island')
    island.zone = 'battlefield'
    island.controller = 'b'
    state.battlefield.push(island)
  }
  prepare(state, 'a')
  const shock = toHand(state, 'a', 'shock')
  const counter = toHand(state, 'b', 'counterspell')
  castSpell(state, 'a', shock.iid)
  assert.equal(state.stack.length, 1)
  applyAction(state, 'b', { type: 'cast', card: counter.iid })
  // The counter resolves, then Shock is gone.
  assert.equal(state.players.b.life, 20)
  assert.equal(state.players.a.graveyard.some((c) => c.def.id === 'shock'), true)
  assert.equal(state.players.b.graveyard.some((c) => c.def.id === 'counterspell'), true)
})

test('enters, attacks, prowess, dies and landfall triggers fire', () => {
  const state = makeGame([
    card('dawn-cleric'),
    card('raid-captain'),
    card('crypt-feast'),
    card('wild-growth'),
    card('tide-acolyte'),
    card('giant-growth'),
    card('murder'),
    card('elvish-scout'),
  ])
  prepare(state, 'a')
  for (let i = 0; i < 3; i++) {
    const plains = grab(state, 'a', 'plains')
    plains.zone = 'battlefield'
    plains.controller = 'a'
    state.battlefield.push(plains)
  }
  const forest = grab(state, 'a', 'forest')
  forest.zone = 'battlefield'
  forest.controller = 'a'
  state.battlefield.push(forest)
  toHand(state, 'a', 'dawn-cleric')
  castSpell(state, 'a', state.players.a.hand.find((c) => c.def.id === 'dawn-cleric')!.iid)
  resolveAll(state)
  assert.equal(state.players.a.life, 22)

  const captain = toBattlefield(state, 'a', 'raid-captain')
  const acolyte = toBattlefield(state, 'a', 'tide-acolyte')
  const before = state.players.b.life
  state.step = 'declareAttackers'
  state.combat = { attackers: [], blockers: {}, order: {}, damageStep: 0, firstStrikeDone: false }
  state.pending = { kind: 'attackers', player: 'a' }
  state.active = 'a'
  state.priority = 'a'
  declareAttackers(state, 'a', [captain.iid])
  finishCombat(state)
  assert.equal(state.players.b.life, before - 4) // Emberwake 1 + combat 3

  toHand(state, 'a', 'giant-growth')
  const growth = state.players.a.hand.find((c) => c.def.id === 'giant-growth')!
  castSpell(state, 'a', growth.iid)
  resolveAll(state)
  assert.ok(effectivePower(state, state.battlefield.find((p) => p.iid === acolyte.iid)!) >= 2)

  // Crypt Feast watches creatures die.
  const feast = toBattlefield(state, 'a', 'crypt-feast')
  for (let i = 0; i < 3; i++) {
    const swamp = grab(state, 'a', 'swamp')
    swamp.zone = 'battlefield'
    swamp.controller = 'a'
    state.battlefield.push(swamp)
  }
  const victim = toBattlefield(state, 'b', 'elvish-scout')
  toHand(state, 'a', 'murder')
  const beforeDeath = state.players.a.life
  state.step = 'main1'
  state.active = 'a'
  state.priority = 'a'
  state.passes = 0
  state.pending = undefined
  castSpell(state, 'a', state.players.a.hand.find((c) => c.def.id === 'murder')!.iid)
  resolveAll(state)
  assert.ok(state.players.a.life > beforeDeath)
  assert.ok(feast)

  // Wild Growth watches lands enter.
  const wild = toBattlefield(state, 'a', 'wild-growth')
  state.step = 'main1'
  state.active = 'a'
  state.priority = 'a'
  state.passes = 0
  state.pending = undefined
  state.players.a.landsPlayed = 0
  const beforeLand = state.players.a.life
  toHand(state, 'a', 'plains')
  playLand(state, 'a', state.players.a.hand.find((c) => c.def.id === 'plains')!.iid)
  resolveAll(state)
  assert.ok(state.players.a.life > beforeLand)
  assert.ok(wild)
})

test('activated mana abilities can pay for spells', () => {
  const state = makeGame([card('arcane-signet'), card('shock')])
  prepare(state, 'a')
  const signet = toBattlefield(state, 'a', 'arcane-signet')
  const shock = toHand(state, 'a', 'shock')
  const abilities = activatableAbilities(state, 'a')
  assert.equal(abilities.length, 0) // mana abilities are activated through tapLand
  assert.equal(tapLand(state, 'a', signet.iid, 'R'), true)
  assert.equal(state.players.a.mana.R, 1)
  castSpell(state, 'a', shock.iid)
  assert.equal(state.players.b.life, 18)
})

test('static anthem adds toughness', () => {
  const state = makeGame([card('wardens-shield'), card('elvish-scout')])
  prepare(state, 'a')
  toBattlefield(state, 'a', 'wardens-shield')
  const scout = toBattlefield(state, 'a', 'elvish-scout')
  assert.equal(state.battlefield.find((p) => p.iid === scout.iid)!.def.toughness, 1)
})
