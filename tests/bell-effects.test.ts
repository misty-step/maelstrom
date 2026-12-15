import assert from 'node:assert/strict'
import test from 'node:test'
import { bellWorld } from '../src/bellSet'
import { beginBell, bellView, fightBell } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { abilities, ambush, casts, discount, traits } from '../src/bell/effects'
import type { Play, Item, Option, Ref, Side, Unit } from '../src/bell/model'

const world = bellWorld()
const seat = (id: string) => ({ id, name: id, deck: Array(40).fill(world.cards[0]) })

function position() {
  const d = beginBell(seat('Sun'), seat('Rain'), world)
  d.phase = 'First main'
  d.turn = 5
  const g = new Game(d, world)
  const [p, q] = d.sides
  p.hand = []
  q.hand = []
  function ref(n: number, side = p): Ref {
    return { id: g.uid(), n, owner: side.id }
  }
  function unit(n: number, side = p): Unit {
    const u = g.object(ref(n, side))
    side.field.push(u)
    return u
  }
  function spell(n: number, opt: Partial<Item> = {}, side = p): Item {
    return {
      kind: 'spell',
      id: g.uid(),
      controller: side.id,
      source: ref(n, side),
      label: '',
      second: false,
      hour: false,
      ...opt,
    }
  }
  function emit(kind: 'attack' | 'combat' | 'end' | 'upkeep', ...units: Unit[]) {
    if (kind === 'attack') for (const u of units) u.attack = true
    g.emit({ kind, units, p })
  }
  function settle(pick: (o: Option) => boolean = () => true) {
    let i = 0
    while (d.stack.length || d.pending.length || d.choice) {
      assert.ok(i++ < 100, 'Effect chain must finish')
      const opts = d.choice?.opts ?? d.pending[0]?.opts
      if (opts) {
        const opt = opts.find(pick) ?? opts[0]
        if (d.choice) g.chooseOption(opt)
        else g.queue(d.pending[0], opt)
      } else g.finish(d.stack.pop()!)
    }
  }
  return { g, d, p, q, unit, ref, spell, emit, settle }
}
const count = (p: Side, n: number) => p.field.filter((u) => u.n === n).length

// These cases deliberately start from a playable main phase so every print
// is exercised as a real paid cast, including low-probability rares. Use
// public actions, serialize again between decisions and inspect both seats.
for (const card of world.cards) {
  test('Paid cast through both seats · ' + card.name, () => {
    const { g, p, q, ref, unit, spell } = position()
    const n = card.bell!
    const r = ref(n)
    p.hand = [r, ref(25), ref(34)]
    p.grave = [ref(1), ref(59), ref(50)]
    p.sacrificed = true
    p.mana = 4
    for (const basic of [25, 50, 75, 100, 125]) for (let i = 0; i < 2; i++) unit(basic)
    const a = unit(102)
    a.counters = 1
    unit(128)
    unit(126)
    const defender = unit(58, q)
    defender.tapped = defender.attack = defender.blockedThisTurn = true
    defender.damage = 1
    unit(126, q)
    unit(127, q)
    if (n === 36 || n === 42) g.d.stack.push(spell(9, { targets: [a.id] }, q))
    let duel = g.d
    let sent = false
    for (let i = 0; i < 60; i++) {
      const active = duel.priority
      const other = active === p.id ? q.id : p.id
      const view = bellView(duel, active, world)
      const hidden = bellView(duel, other, world)
      assert.deepEqual(hidden.legal, [])
      const action: Play | undefined = !sent
        ? view.legal.find((o) => o.kind === 'cast' && o.source === r.id)
        : (view.legal.find((o) => o.kind === 'pass') ?? view.legal[0])
      assert.ok(action, 'No legal cast or continuation for ' + card.name)
      const saved = JSON.parse(JSON.stringify(duel))
      assert.deepEqual(
        bellView(saved, active, world).legal.map((o) => o.label),
        view.legal.map((o) => o.label),
      )
      fightBell(saved, active, { type: 'bell', index: action.index }, world)
      duel = saved
      sent = true
      if (!duel.stack.length && !duel.pending.length && !duel.choice && !duel.payment) break
    }
    assert.ok(!duel.choice && !duel.stack.length && !duel.pending.length && !duel.payment)
    const owner = duel.sides[0]
    assert.ok(!owner.hand.some((c) => c.id === r.id))
    assert.equal(owner.spells, 1)
    assert.ok(
      [...owner.field, ...owner.grave].some((c) => c.n === n),
      'Missing resolved card ' + card.name,
    )
  })
}

test('Actual casting targets, payment limits and alternative costs', () => {
  const { g, p, q, unit, ref, spell } = position()
  const a = unit(3)
  const b = unit(53, q)
  const spellWithTarget = spell(9, { targets: [a.id] }, q)
  g.d.stack.push(spellWithTarget)
  assert.deepEqual(casts(g, p, ref(42))[0].targets, [spellWithTarget.id])
  assert.deepEqual(casts(g, q, ref(42)), [])
  assert.deepEqual(casts(g, p, ref(61))[0].targets, [a.id, b.id])
  assert.deepEqual(casts(g, p, ref(110)), [])
  assert.deepEqual(casts(g, p, ref(10)), [])
  assert.deepEqual(casts(g, p, ref(93)), [])
  assert.deepEqual(casts(g, p, ref(12)), [])
  assert.deepEqual(casts(g, p, ref(86))[0].sac, [a.id])
  assert.deepEqual(abilities(g, p, a), [])
  const hour = unit(126)
  assert.deepEqual(abilities(g, p, a)[0].sac, [hour.id])
  assert.equal(abilities(g, p, unit(17)).length, 4)
  const notary = ref(88)
  p.grave.push(notary)
  assert.equal(abilities(g, p, notary)[0].exile, notary.id)
  g.d.active = q.id
  assert.deepEqual(abilities(g, p, notary), [])
  assert.deepEqual(abilities(g, p, unit(17)), [])
  assert.equal(ambush(g, p, ref(32)), true)
  assert.equal(ambush(g, p, ref(29)), false)
  unit(49)
  assert.equal(ambush(g, p, ref(29)), true)
  assert.equal(ambush(g, p, ref(34)), false)
  assert.equal(discount(g, p, ref(29)), 1)
  p.creatures = 1
  assert.equal(discount(g, p, ref(29)), 0)
  p.died = true
  assert.equal(discount(g, p, ref(58)), 1)
  p.grave.push(ref(1), ref(1), ref(1), ref(1))
  assert.equal(discount(g, p, ref(83)), 3)
})

test('Sale watchers see one event per batch, optional recasts expire, and a missing source cannot steal the trigger', () => {
  const { g, d, p, q, unit, ref, settle } = position()
  unit(13)
  unit(79)
  unit(98)
  const drum = unit(15)
  const runner = unit(3)
  const jar = unit(126)
  d.phase = 'After blocks'
  d.stack.push({
    kind: 'ability',
    id: g.uid(),
    controller: p.id,
    source: runner,
    label: 'Crack',
    second: false,
    hour: false,
  })
  g.remove([jar, unit(126)], 'sacrifice')
  g.remove([unit(126)], 'sacrifice')
  assert.equal(d.pending.length, 5)
  g.remove([runner], 'die')
  settle((o) => o.targets?.[0] === q.id)
  assert.equal(q.life, 18)
  assert.equal(drum.dp, 4)
  assert.equal(p.exile[0].until, d.turn + 2)
  assert.equal(count(p, 126), 0)
  g.finish({
    kind: 'spell',
    source: ref(21),
    controller: p.id,
    second: false,
    hour: false,
    id: g.uid(),
    label: '',
  })
  assert.equal(p.exile.length, 4)
  assert.equal(p.exile[1].until, d.turn)
  assert.equal(discount(g, p, ref(66)), 2)
})

test('Second-cast and opponent-turn triggers distinguish copies and retain cast flags', () => {
  const { g, p, q, d, unit, spell, settle } = position()
  d.active = q.id
  const wick = unit(2)
  unit(16)
  unit(23)
  unit(24)
  unit(30)
  unit(40)
  const otter = unit(38)
  const enemy = unit(58, q)
  const cast = spell(29, { second: true })
  g.emit({ kind: 'cast', p, units: [], spell: cast })
  g.finish(cast)
  settle((o) => o.targets?.[0] === q.id || o.mode === 'bottle')
  assert.equal(count(p, 126), 4)
  assert.equal(otter.counters, 1)
  assert.equal(wick.dp, 2)
  assert.ok(g.has(wick, 'Flying'))
  assert.ok(enemy.tapped)
  assert.equal(q.life, 18)
  g.emit({ kind: 'cast', p, units: [], spell: spell(58) })
  settle((o) => o.targets?.[0] === q.id)
  assert.equal(otter.counters, 1)
  assert.equal(q.life, 16)
})

test('An attacking token never counts towards a prior declaration and vanishes at end step', () => {
  const { g, p, q, unit, emit, settle } = position()
  const usher = unit(4)
  const page = unit(102)
  unit(20)
  unit(122)
  unit(123)
  emit('attack', usher, page)
  settle()
  assert.equal(count(p, 127), 1)
  const moth = p.field.at(-1)!
  assert.ok(moth.tapped && moth.attack)
  assert.equal(p.life, 20)
  assert.equal(q.life, 20)
  emit('end')
  settle()
  assert.equal(count(p, 127), 0)
  const third = unit(115)
  emit('attack', usher, page, third)
  settle((o) => o.mode === 'charge' || o.targets?.[0] === q.id)
  assert.equal(p.life, 22)
  assert.equal(q.life, 18)
  assert.ok(g.has(usher, 'Trample') && g.has(usher, 'Lifesteal'))
  assert.equal(usher.dp, 1)
})

test('Grouped attack can grant evasion, lifesteal and double strike, then deal damage to defenders', () => {
  const { g, p, q, unit, emit, settle } = position()
  const low = unit(26)
  const enemy = unit(102, q)
  unit(126)
  unit(126)
  const drummer = unit(14)
  emit('attack', low, unit(105), unit(107), unit(6), unit(19), drummer)
  settle(
    (o) =>
      (o.mode === 'burnAll' && o.data?.length === 2) ||
      (o.mode === 'recallAttacker' && o.data?.[0] === low.id) ||
      o.targets?.[0] === enemy.id ||
      (o.targets?.[0] === drummer.id && o.score! > 0),
  )
  assert.equal(enemy.damage, 2)
  assert.ok(enemy.noBlock)
  assert.ok(g.has(drummer, 'Double strike'))
  assert.ok(g.has(drummer, 'Lifesteal'))
  assert.equal(p.hand[0].n, 26)
})

test('Bequeath, last-known counters and multiple simultaneous deaths are separate effects', () => {
  const { g, p, q, unit, settle } = position()
  const heir = unit(52)
  const nim = unit(74)
  nim.counters = 2
  const pear = unit(72)
  pear.counters = 3
  unit(69)
  unit(76)
  unit(99)
  unit(113)
  g.remove([nim, pear, unit(63), unit(77), unit(7), unit(53), unit(127), unit(127)], 'die')
  settle((o) => o.targets?.[0] === heir.id || o.mode === 'bottle')
  // 5 from Nim to other dead nontokens, 2 of Nim's own, 2 printed and one Seraph.
  assert.equal(heir.counters, 10)
  assert.equal(q.life, 17)
  assert.equal(p.life, 21)
  assert.equal(count(p, 126), 3)
  assert.equal(count(p, 127), 10)
  assert.equal(p.hand.length, 1)
  assert.equal(p.grave.length, 6)
  const exiled = unit(55)
  g.remove([exiled], 'exile')
  assert.equal(g.d.pending.length, 0)
})

test('A bequest selects a survivor and cannot follow an exiled and returned heir', () => {
  const { g, p, unit, spell, settle } = position()
  const heir = unit(52)
  g.remove([unit(51), unit(80)], 'die')
  assert.equal(g.d.pending.length, 2)
  g.finish(spell(117, { targets: [heir.id] }))
  settle()
  assert.equal(p.field[0].counters, 0)
  assert.notEqual(p.field[0].id, heir.id)
})

test('Artifact copies pick fresh targets, retain mode and never count as a cast', () => {
  const { g, p, q, d, unit, spell, settle } = position()
  const theatre = unit(44)
  const x = unit(52, q),
    y = unit(58, q)
  const original = spell(9, { targets: [x.id], second: true })
  d.stack.push(original)
  g.finish(spell(44, { kind: 'ability', source: theatre, targets: [original.id] }))
  settle((o) => o.targets?.[0] === y.id)
  assert.equal(x.damage, 3)
  assert.equal(y.damage, 2)
  assert.equal(p.spells, 0)
  assert.equal(p.grave.filter((c) => c.n === 9).length, 1)
})

test('Paying for a counter is offered to the targeted spell’s controller and failing to pay counters it', () => {
  const { g, p, q, d, spell, unit, settle } = position()
  const target = unit(52)
  q.mana = 3
  const attack = spell(9, { targets: [target.id] }, q)
  d.stack.push(attack)
  g.finish(spell(36, { targets: [attack.id] }))
  assert.equal(d.choice?.player, q.id)
  settle()
  assert.equal(q.mana, 0)
  assert.equal(p.hand.length, 1)
  assert.equal(target.damage, 2)
  const again = spell(9, { targets: [target.id] }, q)
  d.stack.push(again)
  g.finish(spell(42, { targets: [again.id] }))
  settle()
  assert.equal(target.damage, 2)
  assert.equal(count(p, 126), 1)
  assert.equal(q.grave.length, 2)
})

test('Glass, Porters and delayed rewards remain individually tracked', () => {
  const { g, p, unit, spell, emit, settle } = position()
  const apprentice = unit(64)
  const pip = unit(124)
  g.finish(spell(67))
  settle((o) => o.targets?.[0] === apprentice.id)
  assert.equal(apprentice.counters, 1)
  assert.equal(count(p, 127), 1)
  g.emit({ kind: 'cast', p, spell: spell(58), units: [] })
  g.emit({ kind: 'cast', p, spell: spell(58), units: [] })
  settle()
  assert.equal(p.hand.length, 1)
  g.finish(spell(18))
  assert.equal(count(p, 128), 2)
  assert.ok(g.has(p.field.at(-1)!, 'Haste'))
  emit('end')
  settle()
  assert.equal(count(p, 128), 1)
  pip.counters = 1
  emit('combat')
  settle()
  assert.equal(pip.counters, 0)
  assert.equal(apprentice.counters, 2)
  assert.equal(count(p, 127), 1)
})

test('Partial target loss respects divided counters, optional targets, and checks power again', () => {
  const { g, p, q, unit, ref, spell, settle } = position()
  const a = unit(52),
    b = unit(52)
  g.enter(p, ref(57))
  g.remove([b], 'return')
  settle((o) => o.mode === 'split')
  assert.equal(a.counters, 1)
  const enemy = unit(58, q)
  enemy.attack = true
  const gate = spell(110, { targets: [enemy.id] })
  g.finish(spell(85, { targets: [enemy.id] }))
  assert.equal(g.power(enemy), 4)
  g.finish(spell(85, { targets: [enemy.id] }))
  g.finish(gate)
  assert.ok(g.unit(enemy.id))
  assert.equal(count(q, 126), 0)
})

test('Exiled creatures return as new objects when a binding leaves, and lost bindings do nothing', () => {
  const { g, p, q, unit, ref, settle } = position()
  const a = unit(52, q)
  a.tapped = true
  a.counters = 2
  const lock = g.enter(p, ref(112))
  settle()
  assert.equal(q.exile.length, 1)
  assert.equal(q.field.length, 0)
  g.remove([lock], 'return')
  assert.equal(q.exile.length, 0)
  assert.equal(q.field[0].counters, 0)
  assert.notEqual(q.field[0].id, a.id)
  q.field[0].tapped = true
  const lock2 = g.enter(p, ref(112))
  g.remove([lock2], 'return')
  settle()
  assert.equal(q.field.length, 1)
})

test('End-step recursion can borrow from the other grave while keeping the original owner', () => {
  const { g, p, q, unit, ref, emit, settle } = position()
  unit(97)
  q.died = true
  q.grave.push(ref(52, q))
  emit('end')
  settle()
  assert.equal(q.grave.length, 0)
  assert.equal(count(p, 52), 1)
  const borrowed = p.field.at(-1)!
  g.remove([borrowed], 'return')
  assert.equal(q.hand[0].n, 52)
  assert.equal(p.hand.length, 0)
})

test('Resurrection pays exactly three Hours and sees a departed graveyard card', () => {
  const { g, p, unit, ref, emit, settle } = position()
  unit(48)
  p.grave.push(ref(22))
  g.bottle(p, 4)
  emit('upkeep')
  settle()
  assert.equal(count(p, 126), 1)
  assert.equal(count(p, 22), 1)
  assert.ok(p.field.at(-1)?.tapped)
  emit('end')
  settle()
  assert.equal(count(p, 127), 1)
})

test('Private selection of the top three cards preserves all other cards and order', () => {
  const { g, p, ref, spell, settle } = position()
  p.library = [ref(1), ref(2), ref(3), ref(4)]
  g.finish(spell(34))
  settle(
    (o) =>
      o.data?.[0] === p.library.find((c) => c.n === 3)?.id ||
      (o.mode === 'rainGrave' && o.data?.[0] === p.library.find((c) => c.n === 2)?.id),
  )
  assert.deepEqual(
    p.library.map((c) => c.n),
    [4, 1],
  )
  assert.deepEqual(
    p.hand.map((c) => c.n),
    [3],
  )
  assert.deepEqual(
    p.grave.map((c) => c.n),
    [2, 34],
  )
})

for (const n of [3, 17, 31, 44, 46, 62, 82, 88, 89, 90, 92, 104, 118, 121]) {
  test('Activated through priority · ' + world.cards.find((c) => c.bell === n)!.name, () => {
    const { g, d, p, q, unit, ref, spell } = position()
    p.hand = [ref(25), ref(50)]
    p.gained = true
    p.mana = 2
    const source = n === 88 ? ref(n) : unit(n)
    if (n === 88) p.grave.push(source)
    const helper = unit(52)
    helper.tapped = true
    helper.counters = 1
    const target = unit(58, q)
    const other = unit(102)
    p.grave.push(ref(52), ref(36))
    unit(126)
    unit(126)
    if (n === 44) d.stack.push(spell(9, { targets: [target.id] }))
    const pick = (o: Play) => {
      if (o.kind !== 'activate' || o.source !== source.id) return false
      if (n === 17) return o.targets?.[0] === q.id
      if (n === 90) return o.targets?.[0] === target.id
      if (n === 104 || n === 121) return o.targets?.[0] === helper.id
      return true
    }
    const act = bellView(d, p.id, world).legal.find(pick)
    assert.ok(act)
    fightBell(d, p.id, { type: 'bell', index: act.index }, world)
    let steps = 0
    while (d.choice || d.stack.length || d.pending.length || d.payment) {
      assert.ok(steps++ < 10)
      const legal = bellView(d, d.priority, world).legal
      const move = legal.find((o) => o.kind === 'pass') ?? legal[0]
      fightBell(d, d.priority, { type: 'bell', index: move.index }, world)
    }
    if ([3, 17, 31, 44, 46, 82, 90, 104, 118].includes(n)) {
      assert.equal(count(p, 126), 1)
      assert.ok(!bellView(d, p.id, world).legal.some(pick))
    }
    switch (n) {
      case 3:
        assert.ok(g.has(g.unit(source.id)!, 'Trample'))
        assert.equal(g.unit(source.id)!.dp, 2)
        break
      case 17:
        assert.equal(q.life, 19)
        break
      case 31:
        assert.equal(p.hand.at(-1)!.n, 52)
        break
      case 44:
        assert.equal(target.damage, 4)
        break
      case 46:
        assert.equal(p.hand.at(-1)!.n, 36)
        assert.equal(p.grave.at(-1)!.n, 25)
        break
      case 62:
        assert.equal(p.mana, 0)
        assert.equal(count(p, 128), 1)
        assert.equal(count(p, 62), 0)
        break
      case 82:
        assert.equal(q.life, 19)
        assert.equal(p.life, 21)
        break
      case 88:
        assert.equal(count(p, 126), 3)
        assert.equal(p.exile[0].n, 88)
        break
      case 89:
        assert.equal(g.unit(source.id)!.counters, 1)
        assert.equal(count(p, 52), 0)
        break
      case 90:
        assert.equal(p.life, 21)
        assert.equal(target.dh, -1)
        break
      case 92:
        assert.ok(g.unit(source.id)!.tapped)
        assert.equal(count(p, 127), 1)
        assert.equal(p.exile[0].n, 52)
        break
      case 104:
        assert.ok(!helper.tapped)
        break
      case 118:
        assert.equal(p.field.at(-1)!.counters, 1)
        assert.equal(count(p, 127), 1)
        break
      case 121:
        assert.equal(helper.counters, 0)
        assert.equal(other.counters, 1)
        assert.ok(g.has(other, 'Flying'))
        break
    }
  })
}

test('A tap transfer and a combat trick conserve counters, trigger Pip once and grant Vigilance', () => {
  const { g, p, unit, spell, settle } = position()
  const halo = unit(121),
    donor = unit(52),
    heir = unit(102)
  unit(124)
  unit(116)
  donor.counters = 3
  g.finish(spell(121, { source: halo, kind: 'ability', targets: [donor.id, heir.id] }))
  settle()
  assert.ok(g.has(heir, 'Flying') && g.has(heir, 'Vigilance'))
  assert.equal(heir.counters, 1)
  g.finish(spell(68, { targets: [donor.id, heir.id] }))
  settle((o) => o.data?.[0] === '2')
  assert.equal(donor.counters, 0)
  assert.equal(heir.counters, 3)
  assert.equal(count(p, 127), 1)
  assert.equal(p.hand.length, 1)
})

test('The dual sacrifice and mass removal resolve only after both sides choose', () => {
  const { g, p, q, unit, ref, spell, settle } = position()
  const mine = unit(52)
  const theirs = unit(102, q)
  unit(52, q)
  g.enter(p, ref(95))
  settle((o) => o.data?.includes(mine.id) || o.data?.includes(theirs.id) || false)
  assert.equal(p.hand.length, 1)
  assert.equal(q.hand.length, 1)
  assert.equal(p.grave.length, 1)
  assert.equal(q.grave.length, 1)
  unit(52)
  unit(52)
  unit(52, q)
  unit(127, q)
  g.finish(spell(119))
  assert.equal(g.d.choice!.player, p.id)
  g.chooseOption(g.d.choice!.opts[0])
  assert.equal(g.d.choice!.player, q.id)
  assert.equal(p.field.length, 3)
  assert.equal(q.field.length, 3)
  settle()
  assert.equal(count(p, 127), 1)
  assert.equal(count(q, 127), 0)
  assert.equal(p.grave.filter((c) => c.n === 119).length, 1)
})

test('Gathering counters and distributing them among Porters terminates with no duplication', () => {
  const { g, p, unit, ref, spell, settle } = position()
  const a = unit(52),
    b = unit(52)
  a.counters = 2
  b.counters = 1
  const pear = g.enter(p, ref(72))
  settle()
  assert.equal(pear.counters, 3)
  g.finish(spell(120))
  settle((o) => o.mode === 'processionMove')
  assert.equal(count(p, 128), 3)
  assert.equal(
    p.field.filter((c) => c.n === 128).reduce((s, u) => s + u.counters, 0),
    3,
  )
  assert.equal(pear.counters, 0)
  assert.equal(p.grave.filter((r) => r.n === 120).length, 1)
})

test('Shield absorbs one event, can be renewed and only actual damage grants life', () => {
  const { g, p, q, unit, spell } = position()
  const a = unit(52)
  a.counters = 1
  const rival = unit(80, q)
  for (let i = 0; i < 2; i++) {
    g.finish(spell(109, { targets: [a.id] }))
    g.damage(a.id, 3, rival)
    assert.equal(a.damage, 0)
    assert.equal(q.life, 20)
  }
  assert.equal(p.life, 24)
  g.damage(a.id, 1, rival)
  assert.equal(q.life, 21)
})

test('Field and graveyard choices distinguish buying, recalling and reviving a creature', () => {
  const { g, p, q, ref, unit, spell, settle, emit } = position()
  const large = unit(58)
  const offer = unit(102, q)
  unit(126, q)
  unit(25, q)
  g.finish(spell(96, { targets: [offer.id] }))
  assert.equal(g.d.choice!.player, q.id)
  settle((o) => o.mode === 'foreclose')
  assert.equal(q.hand[0].n, 102)
  assert.equal(q.field.length, 0)
  unit(94)
  p.grave.push(ref(52))
  emit('end')
  settle((o) => (o.mode === 'exchange' && o.data?.[0] === large.id) || o.mode === 'toField')
  const revived = p.field.find((u) => u.n === 52)!
  assert.ok(revived.tapped)
  assert.equal(p.grave.at(-1)?.n, 58)
  unit(43)
  unit(127)
  emit('end')
  settle((o) => o.mode === 'return' || o.mode === 'skip')
  assert.equal(count(p, 127), 0)
  assert.equal(p.hand.length, 1)
  g.remove([revived], 'return')
  settle()
  assert.equal(p.hand.length, 2)
})

test('Top-deck manipulation never leaks a private decision to the opposing seat', () => {
  const { g, d, p, q, ref, unit, settle, emit } = position()
  const swallow = unit(26)
  p.library = [ref(52), ref(58), ref(60), ref(63)]
  g.batch([{ source: swallow, target: q.id, amount: 1 }], true)
  const group = d.pending[0]
  g.queue(group, group.opts[0])
  g.finish(d.stack.pop()!)
  assert.equal(bellView(d, p.id, world).legal[0].card?.bell, 52)
  assert.ok(!JSON.stringify(bellView(d, q.id, world)).includes(g.card(52).name))
  settle()
  assert.deepEqual(
    p.library.map((r) => r.n),
    [58, 60, 63, 52],
  )
  g.enter(p, ref(27))
  settle()
  assert.deepEqual(
    p.library.map((r) => r.n),
    [60, 63, 52],
  )
  assert.equal(p.grave[0].n, 58)
  unit(73)
  unit(126)
  emit('end')
  settle()
  assert.equal(p.hand[0].n, 60)
  assert.deepEqual(
    p.library.map((r) => r.n),
    [52, 63],
  )
})

test('Hour mana bonuses honor controller, timing and the correct card zone', () => {
  const { g, p, q, ref, unit, spell, settle, emit } = position()
  const current = unit(70)
  const moth = unit(127)
  p.spent = true
  emit('end')
  settle()
  assert.equal(moth.counters, 1)
  assert.equal(current.counters, 0)
  const c = ref(9)
  p.grave.push(c)
  g.finish(spell(37, { hour: true }))
  settle()
  assert.equal(p.hand.at(-1)?.n, 9)
  assert.equal(p.grave[0].n, 37)
  g.enter(p, ref(39))
  settle()
  assert.equal(p.library[0].n, 37)
  const foe = unit(52, q)
  g.finish(spell(8, { hour: true }))
  settle((o) => o.targets?.[0] === foe.id)
  assert.equal(foe.damage, 2)
  g.finish(spell(93, { targets: [foe.id] }))
  assert.equal(count(p, 127), 2)
  assert.equal(count(q, 52), 0)
})

test('The complete printing agrees with each permanent’s innate traits and every Crack and Bequeath line', () => {
  assert.equal(world.cards.length, 120)
  assert.equal(new Set(world.cards.map((c) => c.bell)).size, 120)
  for (const card of [...world.cards, ...world.extras!]) {
    const { g, p, q, unit, spell, ref, settle } = position()
    const n = card.bell!
    const innate = card.text
      .split(/[.,] */)
      .filter((word) =>
        /^(Flying|Haste|Vigilance|Ambush|Reach|Venom|Lifesteal|Trample|Menace)$/.test(word),
      )
    assert.deepEqual(traits(n), innate, card.name)
    if (card.text.includes('Crack —')) {
      const u = unit(n)
      const body = unit(52)
      p.grave.push(ref(59))
      g.d.stack.push(spell(9, { targets: [body.id] }))
      assert.equal(abilities(g, p, u).length, 0)
      const payment = unit(126)
      const legal = abilities(g, p, u)
      assert.ok(legal.length > 0, card.name)
      assert.ok(
        legal.every((o) => o.sac?.[0] === payment.id),
        card.name,
      )
    }
    if (card.kind === 'creature' && n !== 74) {
      const printed = Number(card.text.match(/Bequeath (\d+)/)?.[1] ?? 0)
      const recipient = unit(52, q)
      g.remove([unit(n, q)], 'die')
      settle()
      assert.equal(recipient.counters, printed, card.name)
    }
  }
})
