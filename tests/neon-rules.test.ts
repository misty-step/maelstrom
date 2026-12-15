import test from 'node:test'
import assert from 'node:assert/strict'
import { bellWorld } from '../src/bellSet'
import { beginBell, bellView, fightBell, type Play } from '../src/bell'
import { Game } from '../src/bell/runtime'
import { decision, settle } from '../src/bell/turn'
import { applyScript, prepareScriptTriggers } from '../src/bell/script'
import { abilities, ambush, casts, discount } from '../src/bell/effects'
import type { Item, Option, Side } from '../src/bell/model'

function table() {
  const world = bellWorld()
  const deck = Array(40).fill(world.extras![0])
  const a = { id: 'a', name: 'A', deck },
    b = { id: 'b', name: 'B', deck }
  const d = beginBell(a, b, world, () => 0.3)
  const [p, q] = d.sides
  d.phase = 'First main'
  d.turn = 3
  p.hand = []
  q.hand = []
  const g = new Game(d, world)
  const card = (n: number, spec: string, type = 'Creature') => {
    const c = g.card(n)
    const creature = type === 'Creature'
    Object.assign(c, {
      name: 'Print ' + n,
      subtype: type,
      kind: creature ? 'creature' : 'spell',
      cost: 1,
      symbols: ['Ember'],
      power: creature ? 2 : 0,
      health: creature ? 3 : 0,
    })
    applyScript(c, spec, world)
    return c
  }
  const ref = (n: number, side = p) => ({ id: g.uid(), owner: side.id, n })
  const unit = (n: number, s = p) => {
    const c = g.object(ref(n, s))
    s.field.push(c)
    return c
  }
  const act = (select: (m: Play) => boolean) => {
    const view = bellView(d, d.priority, world)
    const move = view.legal.find(select)
    assert.ok(move, JSON.stringify(view.legal))
    const copy = JSON.parse(JSON.stringify(d))
    assert.deepEqual(bellView(copy, d.priority, JSON.parse(JSON.stringify(world))).legal, view.legal)
    fightBell(d, d.priority, { type: 'bell', index: move.index }, world)
  }
  const resolve = (pick: (o: Option) => boolean = () => true) => {
    let n = 0
    while (d.stack.length || d.pending.length) {
      // Twenty permanents with two triggers each queue and resolve 80 steps.
      assert.ok(n++ < 100)
      prepareScriptTriggers(g)
      const group = d.pending[0]
      if (group) g.queue(group, group.opts.find(pick) ?? group.opts[0])
      else g.finish(d.stack.pop()!)
    }
  }
  const spell = (spec: string, s: Side = p, target?: string) => {
    card(36, spec, 'Instant')
    const r = ref(36, s)
    const opt = casts(g, s, r).find((o) => !target || o.targets?.includes(target))
    assert.ok(opt, spec)
    const item: Item = {
      ...opt,
      id: g.uid(),
      source: r,
      kind: 'spell',
      controller: s.id,
      second: false,
      hour: false,
    }
    g.finish(item)
  }
  return { world, d, g, p, q, card, ref, unit, act, resolve, spell }
}

test('A script replaces every legacy rule associated with its number', () => {
  const { world, d, g, p, q, card, unit, ref } = table()
  for (const c of world.cards) card(c.bell!, 'Reach')
  p.died = true
  p.grave = Array.from({ length: 4 }, () => ref(1))
  for (const c of world.cards) unit(c.bell!)
  const faces = bellView(d, p.id, world).me.field
  for (const u of p.field) {
    assert.equal(g.health(u), 3)
    assert.equal(discount(g, p, u), 0)
    assert.equal(ambush(g, p, u), false)
    assert.deepEqual(abilities(g, p, u), [])
    assert.deepEqual(faces.find((f) => f.id === u.id)?.traits, ['Reach'])
    assert.deepEqual(casts(g, p, u), [{ label: '' }])
    g.emit({ kind: 'enter', p, units: [u] })
  }
  assert.equal(d.pending.length, 0)
  assert.equal(g.plans(p, 1).length, 0)
  assert.equal(g.plans(q, 1).length, 0)
})

test('Creature scripts load new keywords, print token names and bound recursive triggers', () => {
  const { g, d, p, q, ref, resolve, card } = table()
  g.card(127).name = 'Opal Jay'
  const c = card(1, 'Flying;Reach;ally:summon2;bottle:bottle')
  assert.match(c.text, /Flying, Reach.*2 Opal Jay tokens/)
  const creature = g.enter(p, ref(1))
  assert.ok(g.has(creature, 'Flying'))
  assert.equal(g.has(creature, 'Haste'), false)
  g.token(p, 127)
  g.bottle(p, 1)
  resolve()
  assert.equal(p.field.filter((u) => u.n === 127).length, 3)
  assert.equal(p.field.filter((u) => u.n === 126).length, 2)
  assert.equal(d.pending.length, 0)
  assert.equal(q.life, 20)
})

test('Both seats can act on a modal spell and paid counterspell across save boundaries', () => {
  const { d, p, q, ref, card, unit, act } = table()
  card(85, 'burn3+heal2/draw2', 'Instant')
  card(9, 'cancel+draw', 'Instant')
  p.hand = [ref(85)]
  q.hand = [ref(9, q)]
  const land = unit(25),
    response = unit(25, q)
  act((m) => m.kind === 'cast' && m.targets?.[0] === 'b')
  assert.equal(d.priority, 'b')
  assert.equal(land.tapped, true)
  act((m) => m.kind === 'cast' && m.targets?.[0] === d.stack[0].id)
  // Both seats are out of actions. Settlement passes through combat and untaps
  // the responder for turn four. Inspect the payment at cast time and verify
  // the refresh separately rather than mistaking that refresh for a free cast.
  const payment = d.moments?.find((m) => m.kind === 'cast' && m.n === 9 && m.seat === q.id)
  assert.ok(payment?.kind === 'cast')
  assert.deepEqual(payment.payment?.taps, [response.id])
  assert.equal(d.turn, 4)
  assert.equal(response.tapped, false)
  assert.equal(d.stack.length, 0)
  assert.deepEqual(
    p.grave.map((c) => c.n),
    [85],
  )
  assert.deepEqual(
    q.grave.map((c) => c.n),
    [9],
  )
  assert.equal(p.life, 20)
  assert.equal(q.life, 20)
  assert.equal(q.hand.length, 2) // One card from cancel+draw, one from the draw step.
  assert.ok(d.moments?.some((m) => m.kind === 'cancel' && m.n === 85))
})

test('An illegal target on resolution cancels the entire paired effect', () => {
  const { d, g, p, q, card, unit, ref, act } = table()
  card(30, 'wound2+draw', 'Instant')
  card(89, 'rescue', 'Instant')
  card(26, 'Vigilance')
  const victim = unit(26, q)
  p.hand = [ref(30)]
  q.hand = [ref(89, q)]
  unit(25)
  unit(25, q)
  act((m) => m.kind === 'cast' && m.targets?.includes(victim.id) === true)
  act((m) => m.kind === 'cast' && m.targets?.includes(victim.id) === true)
  assert.equal(g.unit(victim.id), undefined)
  assert.ok(q.hand.some((r) => r.n === 26 && r.id !== victim.id))
  assert.ok(d.log.some((l) => l.includes('lost its target')))
  assert.ok(!d.moments?.some((m) => m.kind === 'hit'))
})

test('Activated abilities require a ready source and payment and survive source removal', () => {
  const { d, g, p, q, unit, card, act, resolve } = table()
  card(3, 'tap2:drain2')
  card(44, 'kill', 'Instant')
  const source = unit(3)
  assert.deepEqual(abilities(g, p, source), [])
  source.sick = false
  unit(25)
  assert.ok(!bellView(d, p.id, g.world).legal.some((m) => m.kind === 'activate'))
  unit(25)
  unit(25, q)
  q.hand = [{ n: 44, id: g.uid(), owner: q.id }]
  act((m) => m.kind === 'activate')
  assert.ok(p.field.every((u) => u.tapped))
  assert.deepEqual(abilities(g, p, source), [])
  act((m) => m.kind === 'cast')
  resolve()
  assert.equal(g.unit(source.id), undefined)
  assert.equal(p.life, 22)
  assert.equal(q.life, 18)
})

test('Creatures execute their own attack, connect, block, death and loss triggers', () => {
  const { g, p, q, card, unit, resolve } = table()
  card(1, 'attack:grow;hit:mill2')
  card(2, 'block:draw;die:beast')
  card(3, 'loss:heal3')
  const x = unit(1),
    y = unit(2, q)
  unit(3, q)
  g.emit({ p, kind: 'attack', units: [x] })
  g.emit({ p: q, kind: 'block', units: [y] })
  resolve()
  assert.equal(x.counters, 1)
  assert.equal(q.hand.length, 1)
  g.batch([{ source: x, target: q.id, amount: 3 }], true)
  resolve()
  assert.equal(q.grave.length, 2)
  g.remove([y], 'die')
  resolve()
  assert.ok(q.field.some((u) => u.n === 128))
  assert.equal(q.life, 20)
})

test('Entry, timing, modal, graveyard and temporary effects follow their printed order', () => {
  const { g, p, q, ref, card, unit, resolve, spell } = table()
  card(36, 'upkeep:dredge2;end:discount2', 'Enchantment')
  card(9, 'enter:draw/heal2;second:rally2')
  const x = g.enter(p, ref(9))
  unit(36)
  resolve((o) => o.label.includes('Gain'))
  assert.equal(p.life, 22)
  g.emit({ p, kind: 'upkeep', units: [] })
  g.emit({ p, kind: 'end', units: [] })
  p.spells = 2
  g.emit({ p, kind: 'cast', units: [] })
  resolve()
  assert.equal(p.grave.length, 2)
  assert.equal(p.nextReduction, 2)
  assert.equal(g.power(x), 4)
  // Move the scripted enchantment off its fixture number before staging another spell.
  p.field = p.field.filter((u) => u.n !== 36)
  spell('boost2', p, x.id)
  assert.equal(g.power(x), 6)
  assert.equal(g.health(x), 5)
  card(2, 'Reach')
  const y = unit(2, q)
  spell('freeze', p, y.id)
  assert.ok(y.freeze && y.tapped)
  spell('bounce', p, y.id)
  assert.equal(q.hand[0].n, 2)
  g.remove([x], 'die')
  spell('recover', p, p.grave.find((r) => r.n === 9)!.id)
  assert.equal(p.hand[0].n, 9)
  spell('burn4', p, q.id)
  assert.equal(q.life, 16)
})

test('Invalid scripts cannot mutate an authored print, invent actions, or use privileged slots', () => {
  const { g, world } = table()
  const c = g.card(1),
    before = structuredClone(c)
  for (const bad of [
    '',
    'constructor',
    'attack:burn5',
    'attack:kill2',
    'tap0:draw',
    'enter:gain',
    'enter:cancel',
    'hit:wound+burn',
    'end:heal+mill+drain',
    'enter:draw/mill/draw',
    'Flying;Flying',
    'attack:heal;hit:draw;end:draw',
    'enter:heal;enter:heal',
    'tap1:__proto__',
  ]) {
    assert.throws(() => applyScript(c, bad, world), Error, bad)
    assert.deepEqual(c, before)
  }
  for (const n of [25, 125, 126, 127, 128]) assert.throws(() => applyScript(g.card(n), 'Flying', world))
})

test('When a single action creates multiple tokens, the trigger can target the last arrival', () => {
  const { card, g, p, d, unit, spell, act } = table()
  card(49, 'ally:grow2', 'Artifact')
  unit(49)
  spell('summon2')
  const tokens = p.field.filter((u) => u.n === 127)
  settle(g)
  assert.equal(d.pending.length, 1)
  const choices = decision(g)
  assert.equal(choices.length, 2)
  assert.notEqual(choices[0].label, choices[1].label)
  act((m) => m.targets?.[0] === tokens[1].id)
  assert.equal(tokens[0].counters, 0)
  assert.equal(tokens[1].counters, 2)
})

test('Damage after a death uses the printed Venom and Lifesteal of the source unless prevented', () => {
  const { card, g, p, q, unit, resolve } = table()
  card(1, 'Venom;Lifesteal;die:wound')
  card(2, 'Shield')
  const victim = unit(2, q)
  g.remove([unit(1)], 'die')
  resolve()
  assert.equal(victim.damage, 0)
  assert.equal(victim.venom, undefined)
  assert.equal(p.life, 20)
  g.remove([unit(1)], 'die')
  resolve()
  assert.equal(victim.damage, 1)
  assert.equal(victim.venom, true)
  assert.equal(p.life, 21)
  settle(g)
  assert.equal(g.unit(victim.id), undefined)
})

test('Freeze works on an already tapped creature for precisely its next refresh', () => {
  const { g, d, q, unit, card, spell, ref } = table()
  card(62, 'Haste;tap1:draw')
  const creature = unit(62, q)
  creature.tapped = true
  spell('freeze')
  assert.ok(creature.freeze && creature.tapped)
  assert.deepEqual(abilities(g, q, creature), [])
  const end = () => {
    d.phase = 'End step'
    d.priority = d.active
    d.passed = false
    settle(g)
  }
  end()
  assert.equal(d.turn, 4)
  assert.equal(creature.freeze, false)
  assert.equal(creature.tapped, true)
  assert.deepEqual(abilities(g, q, creature), [])
  end()
  end()
  assert.equal(d.turn, 6)
  assert.equal(creature.tapped, false)
  assert.equal(g.canPay(q, 1), false)
  assert.ok(abilities(g, q, creature).length)
  q.hand.push(ref(1, q))
  assert.ok(!decision(g).some((m) => m.kind === 'activate' || m.kind === 'cast'))
})

test('Cascading token production is limited to one activation per listener and timing each turn', () => {
  const { g, p, unit, card, resolve } = table()
  card(22, 'ally:summon4;bottle:bottle4')
  for (let i = 0; i < 20; i++) unit(22)
  g.token(p, 127)
  g.bottle(p, 1)
  resolve()
  for (const n of [126, 127]) assert.equal(p.field.filter((u) => u.n === n).length, 81)
  assert.equal(g.d.pending.length, 0)
})

test('Large block menus preserve Menace commitments and suppress legacy extra blocks and power limits', () => {
  const { d, p, q, unit, card, g } = table()
  card(1, 'Menace')
  card(52, 'Reach')
  card(63, 'Reach')
  const group = Array.from({ length: 30 }, () => unit(1, p))
  for (const a of group) a.attack = true
  const defenders = Array.from({ length: 30 }, (_, i) => unit(i % 2 === 0 ? 52 : 63, q))
  defenders[0].counters = 1
  d.phase = 'Blockers'
  d.selecting = []
  d.priority = q.id
  const list = decision(g)
  assert.equal(list.length, 901)
  list[0].go()
  const again = decision(g)
  assert.equal(again.filter((m) => m.source === defenders[0].id).length, 1)
  assert.equal(
    again.some((m) => m.kind === 'pass'),
    false,
  )
  again.find((m) => m.source === defenders[1].id && m.targets?.includes(group[0].id))!.go()
  assert.equal(
    decision(g).some((m) => m.kind === 'pass'),
    true,
  )
})

test('Stolen Rail-Rig supports both the single durable blocker and the three hasty tokens', () => {
  for (const [choice, tokens] of [
    ['Rail Colossus', [128]],
    ['Rabbit Scout', [127, 127, 127]],
  ] as const) {
    const { g, p, ref, unit, card, act } = table()
    Object.assign(g.card(127), { name: 'Rabbit Scout', power: 1, health: 1, keyword: 'Haste' })
    Object.assign(g.card(128), { name: 'Rail Colossus', power: 2, health: 2, keyword: undefined })
    const rig = card(68, 'beast/summon3', 'Sorcery')
    Object.assign(rig, { name: 'Stolen Rail-Rig', cost: 5, symbols: ['Bloom', 'Bloom'] })
    p.hand = [ref(68)]
    for (let i = 0; i < 5; i++) unit(75)
    act((m) => m.kind === 'cast' && m.label.includes(choice))
    const made = p.field.filter((u) => u.n >= 127)
    assert.deepEqual(
      made.map((u) => u.n),
      tokens,
    )
    assert.equal(g.health(made[0]), choice === 'Rail Colossus' ? 2 : 1)
    assert.equal(g.has(made[0], 'Haste'), choice === 'Rabbit Scout')
  }
})
