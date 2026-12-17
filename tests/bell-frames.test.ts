import assert from 'node:assert/strict'
import test from 'node:test'
import { beginBell, bellRecorder, type BellView } from '../src/bell'
import type { Side } from '../src/bell/model'
import { Game } from '../src/bell/runtime'
import { bellWorld } from '../src/bellSet'
import { act, createRoom, joinRoom, view } from '../src/engine'
import { compact, cursor, expand, withBellFrames } from '../src/snapshot'

function table(bye = false) {
  const world = bellWorld()
  const room = createRoom('STAGE2', { id: 'A', name: 'Fox' }, true, 17)
  if (bye) joinRoom(room, { id: 'C', name: 'Wren' })
  room.world = world
  room.stage = 'battle'
  room.round = 1
  const [a, b] = room.players.map((p) => {
    p.deck = []
    p.lands = Array(40).fill('Ember')
    return { ...p, deck: Array(40).fill(world.extras![0]) }
  })
  room.bracket.push({ round: 1, a: a.id, b: b.id, winner: null })
  if (bye) room.bracket.push({ round: 1, a: 'C', b: null, winner: 'C' })
  const d = beginBell(a, b, world)
  room.bellDuels = [d]
  d.turn = 5
  d.phase = 'Attackers'
  const [me, foe] = d.sides
  me.hand.length = foe.hand.length = 1
  me.kept = foe.kept = true
  const g = new Game(d, world)
  const add = (p: Side, n: number) => {
    const u = g.object({ id: '', n, owner: p.id })
    u.sick = false
    p.field.push(u)
    return u
  }
  const state = () => ({ code: room.code, version: room.players[0].seq + 1, view: view(room, a.id) })
  const pass = () => {
    const before = structuredClone(state())
    const index = before.view.bell!.legal.find((m) => m.kind === 'pass')!.index
    const bellFrames: BellView[] = []
    const plain = structuredClone(room)
    act(plain, a.id, { type: 'bell', index })
    act(room, a.id, { type: 'bell', index }, undefined, { bellFrames })
    // A new pairing starts with independent shuffle entropy.
    assert.deepEqual(d, plain.bellDuels![0])
    assert.deepEqual(room.bracket, plain.bracket)
    assert.ok(!JSON.stringify(room.bellDuels).includes('"frames"'))
    const after = state()
    const wire = compact(after, cursor(before), bellFrames)!
    const next = expand(wire, before)
    assert.equal(cursor(after), cursor(next))
    assert.equal(after.view.bell?.frames, undefined)
    return { after, wire, next }
  }
  return { room, d, me, foe, add, pass, g, state }
}

test('One decision shows committed attackers, bot blocks, simultaneous hits and deaths before returning priority', () => {
  const { d, me, foe, add, pass } = table()
  const attacker = add(me, 128)
  add(foe, 128)
  d.selecting = [[attacker.id]]
  const { next, after } = pass()
  const { frames, ...live } = next.view.bell!
  assert.deepEqual(live, JSON.parse(JSON.stringify(after.view.bell)))
  assert.equal(live.phase, 'Second main')
  assert.ok(live.legal.length)
  assert.ok(frames)
  assert.deepEqual(
    frames.map((f) => f.moments[0].seq),
    [1, 2, 4, 6],
  )
  const [attack, block, impact, death] = frames
  assert.ok(attack.me.field[0].attack)
  assert.deepEqual(attack.foe.field[0].blocks, [])
  assert.deepEqual(block.foe.field[0].blocks, [attacker.id])
  assert.equal(block.me.field[0].damage, 0)
  assert.equal(impact.me.field[0].damage, 2)
  assert.equal(impact.foe.field[0].damage, 2)
  assert.equal(death.me.field.length + death.foe.field.length, 0)
})

test('Double strike keeps the first and regular damage waves distinct even without intervening effects', () => {
  const { d, me, add, pass } = table()
  const attacker = add(me, 128)
  attacker.traits = ['Double strike']
  d.selecting = [[attacker.id]]
  const { next } = pass()
  assert.deepEqual(
    next.view.bell!.frames!.map((f) => [f.phase, f.foe.life]),
    [
      ['After attacks', 20],
      ['First strike', 18],
      ['Damage', 16],
    ],
  )
})

test('A bot turn preserves the viewer, hides draws and separates payment from entry, attack and life loss', () => {
  const { d, me, foe, add, pass } = table()
  d.phase = 'Second main'
  add(foe, 25)
  add(foe, 128)
  foe.hand[0].n = 2
  const hidden = [foe.hand[0].id, foe.library[0].id]
  const { wire, next } = pass()
  const live = next.view.bell!
  const frames = live.frames!
  assert.equal(live.turn, 7)
  assert.deepEqual(
    frames.map((f) => f.moments[0].kind),
    ['turn', 'draw', 'enter', 'cast', 'enter', 'attack', 'hit', 'turn', 'draw'],
  )
  for (const id of hidden) assert.ok(!wire.includes('"' + id + '"'))
  for (const f of frames) {
    assert.equal(f.me.id, me.id)
    assert.equal(f.foe.id, foe.id)
    assert.equal(typeof f.foe.hand, 'number')
    assert.deepEqual(f.legal, [])
    assert.deepEqual(f.projection, [])
    assert.equal(f.winner, null)
    assert.equal(f.frames, undefined)
  }
  assert.equal(frames[1].foe.hand, 2)
  assert.equal(frames[3].foe.field.filter((f) => f.tapped).length, 2)
  assert.equal(frames[3].stack[0].card, live.foe.field.at(-1)!.card)
  assert.equal(frames[4].stack.length, 0)
  assert.equal(frames[5].me.life, 20)
  assert.equal(frames[6].me.life, 18)
  assert.equal(frames[7].hand.length, 1)
  assert.equal(frames[8].hand.length, 2)
})

test('A lethal hit stays with the old pairing for one response and never appears in the next match', () => {
  const { d, me, foe, add, pass } = table(true)
  d.selecting = [[add(me, 128).id]]
  foe.life = 1
  const { next, after } = pass()
  assert.equal(next.view.bell!.foe.id, 'C')
  assert.equal(next.view.bell!.frames, undefined)
  assert.equal(next.view.previousBell!.winner, me.id)
  assert.equal(next.view.previousBell!.frames!.at(-1)!.moments[0].kind, 'hit')
  assert.equal(after.view.previousBell!.frames, undefined)
  assert.equal(expand(compact(after, cursor(next))!, next).view.previousBell!.frames, undefined)
})

test('Playback stays bounded and excludes stale, misaddressed and oversize frames', () => {
  const { g, me, foe, state, d } = table()
  d.phase = 'First main'
  const frames: BellView[] = []
  const record = bellRecorder(d, me.id, frames)
  for (let i = 0; i < 20; i++) {
    g.record({ kind: 'turn', seat: foe.id })
    record(g)
  }
  assert.equal(frames.length, 16)
  const current = state().view
  assert.ok(withBellFrames(current, frames).bell!.frames?.length)
  assert.equal(withBellFrames({ ...current, me: foe.id }, frames).bell!.frames, undefined)
  const huge = { ...frames[0], log: ['⛵'.repeat(50_000)] }
  assert.equal(withBellFrames(current, [huge], true).bell!.frames, undefined)
  for (let i = 0; i < 48; i++) g.record({ kind: 'turn', seat: me.id })
  assert.equal(withBellFrames(state().view, frames).bell!.frames, undefined)
})

function quietTable() {
  const t = table()
  const { room, d, me, foe, add, state } = t
  d.phase = 'First main'
  d.active = foe.id
  d.passed = true
  me.hand = []
  foe.hand = []
  // Hollow Auctioneer offers the same optional sacrifice in each window.
  add(me, 89)
  add(me, 128)
  const submit = (quiet = true) => {
    const index = state().view.bell!.legal.find((m) => m.kind === 'pass')!.index
    const bellFrames: BellView[] = []
    act(room, me.id, { type: 'bell', index, quiet }, undefined, { bellFrames })
    return bellFrames
  }
  return { ...t, submit }
}

test('Pass quiet phases crosses repeated activation windows once and stops on a new turn or draw', () => {
  const manual = quietTable()
  manual.submit(false)
  assert.equal(manual.d.phase, 'Start of combat')
  const { d, me, room, state, submit } = quietTable()
  assert.equal(state().view.bell!.canPassQuiet, true)
  const frames = submit()
  assert.deepEqual(
    frames.map((f) => f.moments[0].kind),
    ['turn'],
  )
  assert.equal(d.turn, 6)
  assert.equal(d.phase, 'Upkeep')
  assert.equal(d.priority, me.id)
  assert.deepEqual(
    room.players.map((s) => s.seq),
    [1, 1],
  )
  assert.equal(state().view.bell!.legal[0].kind, 'activate')
  assert.ok(!JSON.stringify(room.bellDuels).includes('"quiet"'))
  submit()
  assert.equal(d.phase, 'Draw')
  assert.equal(me.hand.length, 1)
  submit()
  assert.equal(d.phase, 'First main')
})

test('Quiet passing stops when mana expires without an event or another human has priority', () => {
  const loss = quietTable()
  loss.me.mana = 1
  loss.submit()
  assert.equal(loss.me.mana, 0)
  assert.equal(loss.d.phase, 'Start of combat')
  assert.equal(loss.d.moments, undefined)

  const human = quietTable()
  human.room.players[1].bot = false
  human.add(human.foe, 89)
  human.add(human.foe, 128)
  human.submit()
  assert.equal(human.d.priority, human.foe.id)
  assert.equal(human.state().view.bell!.canPassQuiet, undefined)
  assert.equal(human.d.phase, 'Start of combat')
})

test('Quiet passing preserves combat choices, spell responses, triggered effects and damage windows', () => {
  const own = quietTable()
  own.d.active = own.me.id
  own.d.passed = false
  own.submit()
  assert.equal(own.d.phase, 'Attackers')
  assert.equal(own.state().view.bell!.canPassQuiet, undefined)
  assert.throws(() => own.submit(), /quiet phases/)
  assert.deepEqual(own.d.selecting, [])

  const cast = quietTable()
  cast.d.phase = 'Draw'
  cast.add(cast.foe, 25)
  cast.add(cast.foe, 25)
  cast.foe.hand = [{ id: cast.g.uid(), owner: cast.foe.id, n: 2 }]
  const frames = cast.submit()
  assert.equal(frames[0].moments[0].kind, 'cast')
  assert.equal(cast.d.stack[0].kind, 'spell')
  assert.equal(cast.d.priority, cast.me.id)
  assert.equal(cast.state().view.bell!.canPassQuiet, undefined)
  assert.throws(() => cast.submit(), /quiet phases/)

  const trigger = quietTable()
  trigger.add(trigger.foe, 124)
  trigger.submit()
  assert.equal(trigger.d.stack[0].kind, 'trigger')

  const attack = quietTable()
  attack.add(attack.foe, 127)
  attack.add(attack.me, 127)
  attack.submit()
  assert.equal(attack.d.phase, 'After attacks')
  assert.equal(attack.me.life, 20)
  attack.submit()
  assert.equal(attack.d.phase, 'Blockers')
  assert.throws(() => attack.submit(), /quiet phases/)
  attack.submit(false)
  assert.equal(attack.d.phase, 'After blocks')
  attack.submit()
  assert.equal(attack.d.phase, 'Damage')
  assert.equal(attack.me.life, 19)
})

test('Quiet permission rejects an activation index without spending it', () => {
  const { room, me, state } = quietTable()
  const index = state().view.bell!.legal.find((m) => m.kind === 'activate')!.index
  const before = structuredClone(room)
  assert.throws(() => act(room, me.id, { type: 'bell', index, quiet: true }), /quiet phases/)
  assert.deepEqual(room, before)
})
