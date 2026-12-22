import test from 'node:test'
import assert from 'node:assert/strict'
import { bellWorld } from '../src/bellSet'
import {
  beginBell,
  bellView,
  fightBell,
  bellBot,
  stepBellBot,
  type Play,
  type BellDuel,
} from '../src/bell'
import { Game } from '../src/bell/runtime'
import { applyScript } from '../src/bell/script'
import { settle } from '../src/bell/turn'
import { beginDamage } from '../src/bell/combat'
import type { Side } from '../src/bell/model'

function fixture() {
  const world = bellWorld()
  const deck = Array(40).fill(world.extras![0])
  const d = beginBell({ id: 'A', name: 'Fox', deck }, { id: 'B', name: 'Lark', deck }, world)
  const [a, b] = d.sides
  const g = new Game(d, world)
  const field = (p: Side, n: number) => {
    const u = g.object({ n, owner: p.id, id: '' })
    u.sick = false
    p.field.push(u)
    return u
  }
  const hand = (p: Side, ...numbers: number[]) => {
    p.hand = numbers.map((n) => ({ n, id: g.uid(), owner: p.id }))
  }
  const play = (find: Play['kind'] | ((m: Play) => boolean)) => {
    const view = bellView(d, d.priority, world)
    const move = view.legal.find(typeof find === 'string' ? (m) => m.kind === find : find)
    assert.ok(move, view.prompt + ' ' + view.legal.map((m) => m.label))
    // Every observed boundary must admit a conservative save/reload.
    const loaded: BellDuel = JSON.parse(JSON.stringify(d))
    assert.deepEqual(bellView(loaded, d.priority, world).legal, view.legal)
    fightBell(d, d.priority, { type: 'bell', index: move.index }, world)
  }
  return { world, d, g, a, b, field, hand, play }
}

test('Hand feedback follows actual prices, priority and combat choices without changing the duel', () => {
  const { d, a, b, world, hand, field } = fixture()
  const read = () => bellView(d, a.id, world)
  const reasons = () => read().hand.map((f) => f.unplayable)
  d.phase = 'First main'
  hand(a, 25, 3, 9)
  assert.deepEqual(reasons(), [
    undefined,
    'Need {1}{R}',
    'Need {R}',
  ])
  field(a, 25)
  a.land = true
  a.nextReduction = 1
  assert.deepEqual(reasons(), ['Already played a land this turn', undefined, 'Need a creature in play'])
  const other = JSON.stringify(bellView(d, b.id, world))
  assert.ok(!other.includes('Need a creature in play'))
  assert.ok(!other.includes('Already played a land'))
  field(b, 3)
  d.phase = 'Start of combat'
  assert.deepEqual(reasons(), ['Already played a land this turn', 'Wait for your main phase', undefined])
  assert.ok(read().legal.some((m) => m.kind === 'cast' && m.source === a.hand[2].id))
  d.phase = 'Attackers'
  d.selecting = []
  assert.ok(reasons().every((hint) => hint === 'Choose attackers'))
  delete d.selecting
  d.phase = 'After attacks'
  d.priority = b.id
  const before = structuredClone(d)
  assert.ok(reasons().every((hint) => hint === 'Lark to act'))
  assert.ok(read().me.field.every((f) => !('unplayable' in f)))
  assert.deepEqual(d, before)
})

test('Affordable spells explain missing discard and sacrifice costs separately from mana', () => {
  const { d, a, world, hand, field } = fixture()
  d.phase = 'First main'
  field(a, 25)
  field(a, 100)
  a.mana = 1
  hand(a, 12)
  assert.equal(bellView(d, a.id, world).hand[0].unplayable, 'Need another card to discard')
  hand(a, 12, 86)
  const hints = () => bellView(d, a.id, world).hand.map((f) => f.unplayable)
  assert.deepEqual(hints(), [undefined, 'Need a creature or artifact to sacrifice'])
  field(a, 3)
  assert.deepEqual(hints(), [undefined, undefined])
})

test('Generated spells use their own target modes and Ambush timing even on a busy stack', () => {
  const { d, a, b, g, world, hand, field } = fixture()
  d.phase = 'First main'
  applyScript(g.card(9), 'cancel/recover', world)
  applyScript(g.card(3), 'Ambush', world)
  hand(a, 9, 3, 25)
  field(a, 25)
  a.mana = 1
  d.stack.push({
    id: g.uid(),
    controller: a.id,
    source: { n: 3, id: g.uid(), owner: a.id },
    kind: 'spell',
    label: '',
    second: false,
    hour: false,
  })
  const hints = () => bellView(d, a.id, world).hand.map((f) => f.unplayable)
  assert.deepEqual(hints(), [
    'Need an opposing spell on the stack or a creature card in your discard pile',
    undefined,
    'Wait for the stack to clear',
  ])
  d.stack[0].controller = b.id
  assert.equal(hints()[0], undefined)
  d.payment = { source: a.hand[1].id, kind: 'spell', opt: { label: '' } }
  assert.ok(hints().every((hint) => hint === 'Choose mana sources'))
})

test('Opening redraw is private, keeping bottoms exactly the debt and skips the first draw', () => {
  const { d, a, b, play, world } = fixture()
  const before = JSON.stringify(d)
  assert.throws(() => fightBell(d, 'B', { type: 'bell', index: 0 }, world), /priority/)
  assert.throws(() => fightBell(d, 'A', { type: 'bell', index: -1 }, world), /Invalid/)
  assert.equal(JSON.stringify(d), before)
  play('mulligan')
  play('mulligan')
  play('keep')
  assert.equal(a.bottom, 2)
  assert.equal(bellView(d, 'B', world).legal.length, 0)
  play('choice')
  play('choice')
  play('keep')
  assert.equal(d.turn, 1)
  assert.equal(a.hand.length, 5)
  assert.equal(a.library.length, 35)
  play('play')
  assert.equal(d.turn, 2)
  assert.equal(b.hand.length, 8)
  assert.equal(a.field.length, 1)
  fightBell(d, 'A', { type: 'concede' }, world)
  assert.equal(d.winner, 'B')
})

test('A simultaneous Hour payment makes a single sale, precedes main spells and never pays a symbol', () => {
  const { g, d, a, b, field, hand, play } = fixture()
  d.phase = 'Draw'
  d.turn = 5
  field(a, 126)
  field(a, 126)
  field(a, 79)
  field(a, 25)
  field(a, 50)
  hand(a, 15, 22, 23)
  hand(b, 25)
  // A tap source cannot be reused. The 3 generic cost is payable with both
  // Hours and a land, the two matching red symbols are unavailable.
  settle(g)
  assert.equal(d.phase, 'First main')
  assert.equal(a.mana, 2)
  assert.equal(b.life, 19)
  assert.equal(a.field.filter((r) => r.n === 126).length, 0)
  const legal = bellView(d, a.id, g.world).legal
  assert.ok(legal.some((m) => m.source === a.hand[2].id))
  assert.ok(!legal.some((m) => m.source === a.hand[1].id))
  play((m) => m.source === a.hand[0].id)
  assert.equal(a.spent, true)
  assert.equal(a.field.filter((r) => r.n === 15).length, 1)
})

test('A payment preview can be canceled and the selected mana school is preserved', () => {
  const { g, d, a, field, hand, play } = fixture()
  d.phase = 'First main'
  d.turn = 3
  const red = field(a, 25),
    blue = field(a, 50),
    green = field(a, 75)
  hand(a, 3, 25)
  play('cast')
  assert.ok(d.payment)
  assert.equal(a.field.filter((u) => u.tapped).length, 0)
  play((m) => m.label.includes('Cancel'))
  assert.ok(!d.payment)
  play('cast')
  play((m) => m.targets?.includes(green.id) ?? false)
  assert.equal(red.tapped, true)
  assert.equal(green.tapped, true)
  assert.equal(blue.tapped, false)
  assert.equal(g.d.stack.length, 0)
})

test('Crack under removal leaves the Hour spent and the Tax trigger alive after reload', () => {
  const { g, d, a, b, field, hand, play } = fixture()
  const runner = field(a, 3)
  const block = field(b, 52)
  field(a, 98)
  field(a, 126)
  field(b, 100)
  field(b, 25)
  runner.attack = runner.blocked = true
  block.blocks = [runner.id]
  d.phase = 'After blocks'
  d.turn = 7
  hand(a, 25)
  hand(b, 85)
  play('activate')
  assert.equal(
    a.field.some((r) => r.n === 126),
    false,
  )
  play((m) => m.targets?.[0] === b.id)
  assert.equal(d.priority, b.id)
  assert.deepEqual(
    d.stack.map((i) => i.source.n),
    [3, 98],
  )
  const [ability, trigger] = d.stack.map((i) => i.id)
  assert.deepEqual(
    d.moments?.flatMap((e) => (e.kind === 'ability' ? [[e.stackId, e.source]] : [])),
    [[ability, runner.id]],
  )
  assert.ok(!d.moments?.some((e) => e.kind === 'resolve'))
  play((m) => m.targets?.[0] === runner.id)
  const events = bellView(d, a.id, g.world).moments
  const response = events.find((e) => e.kind === 'cast')
  assert.ok(response?.kind === 'cast' && response.stackId)
  assert.deepEqual(events.flatMap((e) => (e.kind === 'resolve' ? [e.stackId] : [])).slice(0, 3), [
    response.stackId,
    trigger,
    ability,
  ])
  assert.equal(g.unit(runner.id), undefined)
  assert.equal(a.grave.at(-1)?.n, 3)
  assert.equal(b.life, 19)
  assert.equal(block.damage, 0)
  assert.equal(d.stack.length, 0)
})

test('Declarations stay private, Menace requires two legal blockers and one guard can defend twice', () => {
  const { d, g, a, b, field, play, world } = fixture()
  const menace = field(a, 83),
    wing = field(a, 26)
  menace.traits.push('Flying')
  const guard = field(b, 52),
    bird = field(b, 127),
    mouse = field(b, 51)
  guard.counters++
  d.phase = 'Attackers'
  d.turn = 5
  d.selecting = []
  play((m) => m.source === menace.id)
  play((m) => m.source === wing.id)
  assert.deepEqual(bellView(d, b.id, world).moments, [])
  assert.equal(
    bellView(d, b.id, world).foe.field.some((u) => u.attack),
    false,
  )
  play('pass')
  assert.ok(!bellView(d, b.id, world).legal.some((m) => m.source === mouse.id))
  play((m) => m.source === guard.id && m.targets?.[0] === menace.id)
  assert.equal(bellView(d, a.id, world).foe.field[0].blocks.length, 0)
  assert.deepEqual(
    bellView(d, a.id, world).moments.map((e) => e.kind),
    ['attack'],
  )
  assert.ok(!bellView(d, b.id, world).legal.some((m) => m.kind === 'pass'))
  play((m) => m.source === guard.id && m.targets?.[0] === wing.id)
  play((m) => m.source === bird.id && m.targets?.[0] === menace.id)
  play('pass')
  assert.equal(g.d.assigning, a.id)
  play('pass')
  assert.equal(g.d.assigning, b.id)
  assert.equal(guard.blocks.length, 2)
  assert.equal(
    bellView(d, a.id, world).moments.some((e) => e.kind === 'block' && e.pairs.length === 3),
    true,
  )
  play('pass')
  assert.equal(b.life, 20)
})

test('Venom + Trample assigns one lethal point through Shield. Lifesteal counts actual damage only', () => {
  const { d, g, a, b, field, play } = fixture()
  const u = field(a, 8),
    guard = field(b, 52)
  u.attack = u.blocked = true
  u.traits.push('Venom', 'Lifesteal')
  guard.blocks = [u.id]
  guard.traits.push('Shield')
  d.phase = 'After blocks'
  d.turn = 3
  beginDamage(g)
  assert.equal(d.assigns?.[u.id].filter((x) => x === guard.id).length, 1)
  assert.equal(
    bellView(d, a.id, g.world).legal.some((m) => m.targets?.[1] === b.id),
    false,
  )
  play('pass')
  assert.equal(a.life, 24)
  assert.equal(b.life, 16)
  assert.ok(g.unit(guard.id))
  assert.equal(guard.damage, 0)
})

test('First strike removes a blocker before the regular wave. A blocked attacker stays blocked', () => {
  const { d, g, a, b, field } = fixture()
  const u = field(a, 14),
    target = field(b, 1)
  u.traits.push('Double strike')
  target.blocks = [u.id]
  u.attack = u.blocked = true
  d.phase = 'After blocks'
  d.turn = 3
  beginDamage(g)
  settle(g)
  assert.equal(g.unit(target.id), undefined)
  assert.equal(u.damage, 0)
  assert.equal(b.life, 20)
})

test('Triggered inheritance sees a simultaneous death snapshot, survives the donor and expires with its original target', () => {
  const { g, d, a, field, play } = fixture()
  const nim = field(a, 74),
    stag = field(a, 55),
    recipient = field(a, 52)
  d.phase = 'First main'
  d.turn = 5
  g.remove([nim, stag], 'die')
  settle(g)
  assert.equal(d.pending.length, 2)
  play('choice')
  assert.equal(recipient.counters, 2)
  assert.equal(nim.counters, 0)
  const donor = field(a, 51)
  g.remove([donor], 'die')
  const [card] = g.remove([recipient], 'return')
  const reentered = g.enter(a, g.take(card.id))
  settle(g)
  assert.notEqual(recipient.id, reentered.id)
  assert.equal(reentered.counters, 0)
})

test('Law watches each player once per turn and simultaneous losses are a draw', () => {
  const { d, g, a, b, field } = fixture()
  g.world.bellLaw = { event: 'loss', reward: 'heal' }
  d.phase = 'First main'
  d.turn = 5
  g.remove([field(a, 3), field(b, 3)], 'die')
  g.remove([field(a, 3)], 'die')
  settle(g)
  assert.equal(a.life, 22)
  assert.equal(b.life, 22)
  g.batch([
    { target: b.id, amount: 22 },
    { target: a.id, amount: 22 },
  ])
  settle(g)
  assert.equal(d.winner, 'draw')
})

test('Public bot menu and server bot agree at replayable decisions', () => {
  const { d, world } = fixture()
  for (let i = 0; i < 15 && !d.winner; i++) {
    const other: BellDuel = JSON.parse(JSON.stringify(d))
    const view = bellView(d, d.priority, world)
    fightBell(d, d.priority, bellBot(view), world)
    stepBellBot(other, world)
    assert.deepEqual(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(other)))
  }
})

test('Uncommitted double strike preview accounts for the first wave and leaves the game unchanged', () => {
  const { d, g, a, b, field, world } = fixture()
  const striker = field(a, 14),
    target = field(b, 1)
  striker.traits.push('Double strike', 'Trample')
  striker.attack = striker.blocked = true
  target.blocks = [striker.id]
  d.phase = 'After blocks'
  d.turn = 3
  const before = JSON.stringify(d)
  const { projection: forecast, incoming } = bellView(d, a.id, world)
  assert.equal(incoming[target.id], 1)
  assert.equal(incoming[b.id], 2 * g.power(striker) - 1)
  assert.ok(forecast.some((line) => line.startsWith('First') && line.includes('lethal')))
  assert.equal(forecast.filter((line) => line.includes('to Lark')).length, 2)
  assert.equal(
    forecast.some((line) => line.startsWith(g.card(target).name)),
    false,
  )
  assert.equal(JSON.stringify(d), before)
})

test('Losing an anthem removes a doomed heir before Bequeath offers any targets', () => {
  const { d, g, a, field } = fixture()
  const marshal = field(a, 114),
    donor = field(a, 51),
    doomed = field(a, 127),
    heir = field(a, 52)
  d.phase = 'First main'
  d.turn = 3
  marshal.damage = donor.damage = 9
  doomed.damage = 1
  settle(g)
  assert.equal(g.unit(doomed.id), undefined)
  assert.equal(heir.counters, 1)
  assert.equal(d.pending.length, 0)
})

test('Ambush can arrive ahead of blockers. Summoning sickness affects attacks, not defense', () => {
  const { g, d, a, b, field, hand, play } = fixture()
  const attacker = field(a, 3)
  attacker.attack = true
  d.phase = 'After attacks'
  d.turn = 3
  hand(a, 25)
  hand(b, 28)
  field(b, 50)
  field(b, 25)
  settle(g)
  assert.equal(d.priority, b.id)
  play('cast')
  const defender = b.field.find((c) => c.n === 28)!
  assert.equal(defender.sick, true)
  assert.equal(d.phase, 'Blockers')
  assert.ok(bellView(d, b.id, g.world).legal.some((m) => m.kind === 'block' && m.source === defender.id))
})

test('The last card can be drawn safely. A later failed draw loses before priority', () => {
  const { d, g, a, b } = fixture()
  d.phase = 'First main'
  a.library.length = 1
  g.draw(a)
  settle(g)
  assert.equal(d.winner, null)
  g.draw(a)
  settle(g)
  assert.equal(d.winner, b.id)
})

test('Two legends require a deliberate selection before priority resumes', () => {
  const { g, d, a, field, play } = fixture()
  const original = field(a, 22)
  const second = field(a, 22)
  d.phase = 'First main'
  d.turn = 3
  settle(g)
  assert.ok(d.legend)
  play((m) => m.source === original.id)
  assert.equal(g.unit(second.id), undefined)
  assert.ok(g.unit(original.id))
  assert.equal(a.field.filter((u) => u.n === 126).length, 2)
})

test('Active player orders simultaneous triggers first and the other side resolves on top', () => {
  const { g, d, a, b, field, hand, play } = fixture()
  d.phase = 'First main'
  d.turn = 3
  hand(a, 9)
  const target = field(a, 3)
  field(a, 25)
  g.remove([field(a, 7), field(a, 53), field(b, 77), field(b, 53)], 'die')
  settle(g)
  assert.equal(d.priority, a.id)
  play('choice')
  assert.equal(d.priority, b.id)
  play('choice')
  assert.deepEqual(
    d.stack.map((i) => i.controller),
    ['A', 'A', 'B', 'B'],
  )
  assert.equal(d.priority, a.id)
  assert.equal(g.unit(target.id)?.damage, 0)
})

test('A canceled copy has its own public identity and never launches the original spell', () => {
  const { g, d, a, b, field, world } = fixture()
  const unit = field(a, 3)
  const privateId = a.hand[0].id
  const option = { label: 'Test', targets: [b.id, privateId] }
  g.trigger(a, unit, [option])
  g.queue(d.pending[0], option)
  const original = d.stack[0]
  g.copy(original, option)
  const copy = d.stack[1]
  g.cancel(copy)
  const events = bellView(d, b.id, world).moments
  assert.deepEqual(
    events.flatMap((e) => ('stackId' in e ? [[e.kind, e.stackId]] : [])),
    [
      ['trigger', original.id],
      ['cast', copy.id],
      ['cancel', copy.id],
    ],
  )
  assert.ok(!JSON.stringify(events).includes('"' + privateId + '"'))
  assert.deepEqual(
    d.stack.map((item) => item.id),
    [original.id],
  )
})

test('Public playback follows the real payment, preserves mana previews and hides the hand and draw', () => {
  const { d, world, g, a, b, hand, play } = fixture()
  d.phase = 'First main'
  d.turn = 3
  hand(a, 25, 3)
  a.mana = 1
  const hidden = a.hand.map((c) => c.id)
  play('play')
  const land = a.field[0].id
  const me = bellView(d, a.id, world)
  assert.ok(me.me.land)
  const plan = me.legal.find((m) => m.kind === 'cast')!.payment
  assert.deepEqual(plan, { taps: [land], hours: 1 })
  play('cast')
  const drawn = a.library[0].id
  g.draw(a)
  const foe = bellView(d, b.id, world)
  const cast = foe.moments.find((m) => m.kind === 'cast')
  assert.ok(cast?.kind === 'cast' && cast.payment)
  assert.deepEqual(cast.payment, plan)
  assert.deepEqual(cast.balance, { ready: 0, total: 1 })
  assert.deepEqual(
    foe.moments.map((e) => e.kind),
    ['enter', 'cast', 'resolve', 'enter', 'turn', 'draw', 'draw'],
  )
  assert.deepEqual(foe.moments.at(-1), { kind: 'draw', seat: a.id, seq: 7 })
  for (const id of [...hidden, drawn]) assert.ok(!JSON.stringify(foe.moments).includes('"' + id + '"'))
})

test('Playback is bounded and survives old saves, damage prevention, a death and healing', () => {
  const { d, g, a, b, field, world } = fixture()
  delete d.moments
  assert.deepEqual(bellView(d, b.id, world).moments, [])
  const u = field(a, 1)
  u.shield = 2
  for (let i = 0; i < 70; i++) g.record({ kind: 'turn', seat: b.id })
  g.damage(u.id, 3)
  g.remove([u], 'die')
  g.gain(a, 1)
  const beats = bellView(JSON.parse(JSON.stringify(d)), a.id, world).moments
  assert.equal(beats.length, 48)
  assert.equal(beats.at(-1)?.seq, 74)
  assert.deepEqual(
    beats.slice(-4).map((e) => e.kind),
    ['guard', 'hit', 'leave', 'heal'],
  )
})

test('A spell with several ways to pay prints its cost once on the action', () => {
  const { d, a, world, hand, field } = fixture()
  d.phase = 'First main'
  // 25 is an Ember land and 50 a land of another school; 3 costs {1}{R}.
  hand(a, 3)
  for (const n of [25, 25, 50]) field(a, n)
  const casts = bellView(d, a.id, world).legal.filter((m) => m.source === a.hand[0].id && m.kind === 'cast')
  assert.ok(casts.length)
  for (const move of casts) {
    assert.ok(move.label.endsWith('{1}{R} · Choose payment'), move.label)
    assert.equal(move.label.split('{1}{R}').length, 2, move.label)
  }
})
