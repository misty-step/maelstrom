import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { UNDERTOW, beginDuel, duelView, fight, type Duel, type Unit } from '../src/duel'
import { battleHistory } from '../src/history'
import { fieldStatus } from '../src/ui'
import { cardType, landCard } from '../src/edition'
import { botMove, draftChoice } from '../src/strategy'
import { featuredWorld } from '../src/featured'
import { act, createRoom, view } from '../src/engine'
import type { Card, Keyword } from '../src/world'

// Exercise the actual React battle view without a browser or CSS bundler.
const hook = registerHooks({
  load(url, context, next) {
    return url.endsWith('.css')
      ? { format: 'module', source: '', shortCircuit: true }
      : next(url, context)
  },
})
const { Battle, blockPlan, playback, openingPlayback, planPlayback } = await import('../src/Battle')
hook.deregister()

const moth: Card = {
  id: 'moth',
  name: 'Ivory Moth',
  power: 2,
  health: 2,
  kind: 'creature',
  school: 'Tide',
  rarity: 'common',
  text: '',
  cost: 1,
  art: 0,
}
const frost: Card = { ...moth, id: 'ice', name: 'Frostfall', kind: 'spell', effect: 'frost' }
const ember = { id: 'ember', name: 'Ember', deck: [...Array(19).fill(moth), frost] }
const ash = { id: 'ash', name: 'Ash', deck: [frost, ...Array(19).fill(moth)] }
const unassigned = { pairs: {}, pending: null }
function unit(id: string, keyword?: Keyword): Unit {
  return {
    id,
    card: { ...moth, keyword },
    attack: 2,
    health: 2,
    maxHealth: 2,
    sick: false,
    tapped: false,
    frozen: 0,
    ward: keyword === 'Shield',
  }
}
function attacked(attackers: Unit[], blockers: Unit[]) {
  const d = beginDuel(ember, ash, 'echo')
  d.sides[1].mana = d.sides[1].maxMana = 1
  d.sides[0].units = attackers
  d.sides[1].units = blockers
  fight(d, ember.id, { type: 'attack', attackers: attackers.map((a) => a.id) })
  return d
}
function render(duel: Duel, who: string) {
  const room = createRoom('TABLE', who === ember.id ? ember : ash, false, 1)
  const v = { ...view(room, who), battle: duelView(duel, who) }
  return renderToStaticMarkup(
    createElement(Battle, { v, busy: false, act() {}, inspect() {}, showBracket() {} }),
  )
}

test('Pair in either order, replace an existing block, undo and never resolve mid-selection', () => {
  const duel = attacked([unit('a'), unit('b', 'Flying')], [unit('d', 'Guard'), unit('e')])
  const b = duelView(duel, ash.id)
  const start = blockPlan(b, unassigned)
  const pending = blockPlan(b, start.choose('b')!)
  assert.equal(pending.submit, null)
  assert.equal(pending.choose('e'), null)
  assert.deepEqual(pending.choose('b'), unassigned)
  const paired = blockPlan(b, pending.choose('d')!)
  assert.deepEqual(paired.pairs, { b: 'd' })
  assert.deepEqual(paired.choose('d'), unassigned)
  const reversed = blockPlan(b, start.choose('d')!)
  assert.deepEqual(reversed.choose('b'), pending.choose('d'))
  const replacing = blockPlan(b, paired.choose('a')!)
  assert.equal(replacing.submit, null)
  const replaced = blockPlan(b, replacing.choose('d')!)
  assert.deepEqual(replaced.submit, { type: 'block', blocks: { a: 'd' } })
  fight(duel, ash.id, replaced.submit!)
  assert.equal(duel.sides[1].life, 16)
})

test('A defensive spell invalidates just its own pairing and legal choices stay current', () => {
  const duel = attacked([unit('a'), unit('b')], [unit('c'), unit('d')])
  const plan = { pairs: { a: 'c', b: 'd' }, pending: null }
  fight(duel, ash.id, { type: 'cast', index: 0, target: 'a' })
  const after = blockPlan(duelView(duel, ash.id), plan)
  assert.deepEqual(after.pairs, { b: 'd' })
  assert.equal(after.choices.has('a'), false)
  assert.equal(after.damage, 0)
  fight(duel, ash.id, after.submit!)
  assert.equal(duel.sides[1].life, 18)
  assert.equal(duel.turn, 2)
})

test('Combat forecast agrees with resolution for trample, lifesteal and shield', () => {
  for (const ward of [true, false]) {
    const duel = attacked(
      [{ ...unit('a', 'Trample'), attack: 7, ward }, unit('b')],
      [unit('d', 'Lifesteal')],
    )
    const b = duelView(duel, ash.id)
    const plan = blockPlan(b, { pairs: { a: 'd' }, pending: null })
    assert.equal(plan.damage, 7)
    assert.equal(plan.healing, ward ? 0 : 2)
    fight(duel, ash.id, plan.submit!)
    assert.equal(duel.sides[1].life, b.you.life - plan.damage + plan.healing)
  }
})

test('Impossible blockers never invite pairing and dangerous incoming damage is explicit', () => {
  const duel = attacked([unit('a', 'Flying')], [unit('b'), { ...unit('c', 'Guard'), tapped: true }])
  duel.sides[1].life = 2
  const b = duelView(duel, ash.id)
  assert.equal(blockPlan(b, unassigned).choices.size, 0)
  assert.equal(blockPlan(duelView(duel, ember.id), unassigned).submit, null)
  const html = render(duel, ash.id)
  assert.match(html, /Lethal damage/)
  assert.match(html, /Cast a defensive spell/)
  assert.match(html, /Take 2/)
  assert.match(html, /Inspect Ivory Moth, 2 power, 2 health, Flying/)
  assert.match(html, /View all 5 cards in your hand, 1 playable/)
  assert.doesNotMatch(html, /Assign Ivory Moth/)
  assert.match(render(duel, ember.id), /Waiting for blocks/)
})

test('Battle renders ready creatures and summoning sickness distinctly without hiding their abilities', () => {
  const duel = beginDuel(ember, ash, 'echo')
  duel.sides[0].units = [unit('a', 'Vigilance'), { ...unit('b', 'Flying'), ward: true, sick: true }]
  const html = render(duel, ember.id)
  assert.match(html, /Attack with Ivory Moth, 2 power, 2 health, Vigilance/)
  assert.match(html, /Inspect Ivory Moth, 2 power, 2 health, Flying, Shield, Summoning sickness/)
  assert.match(html, /View all 5 cards in your hand, 5 playable/)
  assert.match(html, /Select all attackers/)
  assert.match(html, /End turn/)
  assert.doesNotMatch(html, /Frostfall/)
})

function opening() {
  const deck = (name: string) => [
    ...Array.from({ length: 23 }, (_, i) => ({
      ...moth,
      name: i === 0 ? 'Ivory Moth' : name + ' ' + i,
      id: i === 0 ? 'public-0' : name + '-' + i,
    })),
    ...Array.from({ length: 17 }, () => landCard('Tide', 55)),
  ]
  const duel = beginDuel({ ...ember, deck: deck('Hidden') }, { ...ash, deck: deck('Visible') }, 'mist', 2)
  const first = duel.sides[0]
  fight(duel, first.id, { type: 'cast', index: first.hand.findIndex((c) => cardType(c) === 'Land') })
  fight(duel, first.id, { type: 'cast', index: first.hand.findIndex((c) => c.name === 'Ivory Moth') })
  fight(duel, first.id, { type: 'attack', attackers: [] })
  return duel
}

test('A bot opening is staged from the deal, with payment, a revealed creature and two private draws', () => {
  const duel = opening()
  const current = duelView(duel, ash.id)
  const before = structuredClone(current)
  const frames = openingPlayback(current)
  assert.ok(frames.length)
  assert.equal(frames[0].event.type, 'land')
  assert.equal(frames[0].board.foe.handSize, 6)
  assert.equal(frames[0].board.hand.length, 7)
  assert.equal(frames[0].board.you.deckSize, 33)
  assert.equal(frames[0].board.foe.lands.length, 1)
  assert.deepEqual(
    frames.filter((f) => f.event.type === 'mana').map((f) => [f.board.foe.mana, f.board.foe.spent]),
    [
      [1, []],
      [0, [0]],
    ],
  )
  const cast = frames.find((f) => f.event.type === 'cast')!
  assert.equal(cast.title, 'Ivory Moth')
  assert.equal(cast.board.foe.units[0].ward, true)
  assert.deepEqual(
    frames.filter((f) => f.event.type === 'draw').map((f) => f.board.hand.length),
    [8, 9],
  )
  assert.deepEqual(frames.at(-1)!.board.hand, current.hand)
  assert.deepEqual(frames.at(-1)!.board.foe, current.foe)
  assert.doesNotMatch(JSON.stringify(frames), /Hidden/)
  const history = battleHistory(current).join(' ')
  assert.match(history, /Mana 1 → 0 · Blue/)
  assert.match(history, /Draw · Hand 8 → 9/)
  assert.doesNotMatch(history, /Hidden/)
  assert.deepEqual(current, before)
  assert.deepEqual(openingPlayback(duelView(duel, ember.id)), [])
  assert.deepEqual(playback(current, structuredClone(current)), [])
  const html = render(duel, ash.id)
  for (const label of [
    'Life',
    'Mana',
    'Hand',
    'Deck',
    'Discard pile',
    'Blue exhausted',
    'Play land',
    'Guide',
    'Bracket',
    'Log',
  ])
    assert.ok(html.includes(label), label)
  assert.doesNotMatch(html, /Hidden/)
  assert.match(html, /Inspect Sunken Spire · Blue land.*Inspect Ivory Moth · Creature/)
})

test('Fresh bot entry animates while reconnect and a missing event history jump directly to play', () => {
  const duel = opening()
  const room = createRoom('TABLE', ash, false, 1)
  const v = { ...view(room, ash.id), battle: duelView(duel, ash.id) }
  v.players.push({ ...v.players[0], id: ember.id, bot: true })
  const html = (fresh: boolean) =>
    renderToStaticMarkup(
      createElement(Battle, { v, fresh, busy: false, act() {}, inspect() {}, showBracket() {} }),
    )
  assert.match(html(true), /Skip/)
  assert.match(html(true), /plays a blue land/)
  assert.doesNotMatch(html(false), /Skip/)
  v.battle.events = []
  assert.doesNotMatch(html(true), /Skip/)
  const old = beginDuel(ash, ember, 'mist')
  Reflect.deleteProperty(old, 'events')
  Reflect.deleteProperty(old.sides[0], 'lands')
  Reflect.deleteProperty(old.sides[0], 'spent')
  Reflect.deleteProperty(old.sides[1], 'permanents')
  assert.match(render(old, ash.id), /End turn/)
  assert.deepEqual(playback(duelView(old, ash.id), duelView(old, ash.id)), [])
})

test('Block forecasts and the public timeline show Shield breaking, spending, then a casualty', () => {
  const duel = beginDuel(ember, ash, 'mist')
  duel.sides[0].units = [unit('a'), unit('b', 'Vigilance')]
  duel.sides[1].units = [unit('c', 'Shield')]
  const previous = structuredClone(duelView(duel, ash.id))
  fight(duel, ember.id, { type: 'attack', attackers: ['a', 'b'] })
  const blocks = blockPlan(duelView(duel, ash.id), { pairs: { a: 'c' }, pending: null })
  assert.equal(blocks.outcomes.get('c'), 'Shield breaks')
  assert.equal(blocks.outcomes.get('a'), 'Falls')
  assert.equal(blocks.outcomes.get('b'), '−2 life')
  assert.match(render(duel, ash.id), /Attack 1/)
  assert.match(render(duel, ash.id), /Attack 2/)
  fight(duel, ash.id, blocks.submit!)
  const frames = playback(previous, duelView(duel, ash.id))
  assert.deepEqual(
    frames.filter((f) => f.event.type === 'attack').map((f) => f.board.foe.units.map((u) => u.tapped)),
    [
      [true, false],
      [true, false],
    ],
  )
  const pair = frames.find((f) => f.event.type === 'block')!
  assert.deepEqual(pair.pairs, { a: 'c' })
  assert.equal(pair.board.you.units[0].ward, true)
  const shield = frames.find((f) => f.event.type === 'shield')!
  assert.equal(shield.board.you.units[0].ward, false)
  assert.equal(shield.board.you.units[0].health, 2)
  const death = frames.find((f) => f.event.type === 'death')!
  assert.equal(death.board.foe.units[0].health, 0)
  assert.deepEqual(
    frames.at(-1)!.board.foe.units.map((u) => u.id),
    ['b'],
  )
  assert.equal(frames.at(-1)!.board.you.life, 16)
  assert.equal(frames.at(-1)!.board.foe.grave.length, 1)
})

test('Sequential playback of a full duel accounts for both players’ mana, hand, deck and life', () => {
  const duel = opening()
  let actions = 0
  while (!duel.winner && actions++ < 240) {
    const actor = duel.priority
    const previous = structuredClone(duelView(duel, ash.id))
    fight(duel, actor, botMove(duelView(duel, actor)))
    const current = duelView(duel, ash.id)
    const frames = playback(previous, current)
    const end = frames.at(-1)!.board
    for (const key of ['you', 'foe'] as const) {
      for (const resource of [
        'life',
        'mana',
        'maxMana',
        'handSize',
        'deckSize',
        'lands',
        'spent',
      ] as const)
        assert.deepEqual(
          end[key][resource],
          current[key][resource],
          key + ' ' + resource + ' at ' + actions,
        )
    }
    assert.equal(end.winner, current.winner)
  }
  assert.ok(duel.winner)
})

test('Inspecting a creature distinguishes printed abilities from current protection and readiness', () => {
  const guard = unit('guard', 'Guard')
  guard.ward = true
  guard.sick = true
  assert.match(fieldStatus(guard), /Can block, but cannot attack yet. Shield prevents the next hit/)
  const attacker = unit('rider', 'Shield')
  attacker.ward = false
  attacker.tapped = true
  assert.match(fieldStatus(attacker), /Exhausted. Cannot block until it readies. Shield has broken/)
  const duel = attacked([unit('rider', 'Shield')], [unit('d', 'Shield')])
  fight(duel, ash.id, { type: 'block', blocks: { rider: 'd' } })
  const lines = battleHistory(duelView(duel, ash.id))
  assert.equal(lines.filter((line) => line.includes('prevents 2 damage')).length, 2)
})

test('Normal playback separates each opposing play while keeping a local cast immediate', () => {
  const duel = beginDuel(ember, ash, 'embers', 2, true, true)
  const caster = duel.sides[0]
  caster.hand = [moth, { ...moth, id: 'second', name: 'Lantern Drake' }]
  caster.lands = [landCard('Tide', 55), landCard('Tide', 55)]
  caster.mana = caster.maxMana = 2
  const local = structuredClone(duelView(duel, ember.id))
  const previous = structuredClone(duelView(duel, ash.id))
  fight(duel, ember.id, { type: 'cast', index: 0 })
  assert.equal(planPlayback(local, duelView(duel, ember.id), 'normal')[0].duration, 0)
  fight(duel, ember.id, { type: 'cast', index: 0 })
  const current = duelView(duel, ash.id)
  const frames = planPlayback(previous, current, 'normal')
  assert.deepEqual(
    frames.map((f) => f.title),
    ['Ivory Moth', 'Lantern Drake'],
  )
  assert.deepEqual(
    frames.map((f) => f.board.foe.units.length),
    [1, 2],
  )
  assert.ok(frames.every((f) => f.duration >= 600))
  assert.deepEqual(
    frames.flatMap((f) => f.effects),
    current.events.slice(previous.events.length),
  )
  assert.doesNotMatch(JSON.stringify(planPlayback(null, duelView(opening(), ash.id), 'normal')), /Hidden/)
})

test('Normal combat shows each pair, simultaneous return damage, casualties and survivors in order', () => {
  const duel = beginDuel(ember, ash, 'echo')
  duel.sides[0].units = [unit('a'), unit('b')]
  duel.sides[1].units = [unit('c', 'Shield'), unit('d')]
  const before = structuredClone(duelView(duel, ash.id))
  fight(duel, ember.id, { type: 'attack', attackers: ['a', 'b'] })
  fight(duel, ash.id, { type: 'block', blocks: { a: 'c', b: 'd' } })
  const current = duelView(duel, ash.id)
  const frames = planPlayback(before, current, 'normal')
  assert.deepEqual(
    frames.map((f) => f.event.type),
    ['attack', 'attack', 'block', 'block', 'shield', 'death', 'turn'],
  )
  assert.deepEqual(frames[3].pairs, { a: 'c', b: 'd' })
  assert.deepEqual(
    frames[4].effects.map((e) => e.target),
    ['c', 'a', 'd', 'b'],
  )
  assert.equal(frames[5].effects.length, 3)
  assert.equal(frames[5].board.foe.units.length, 2)
  assert.deepEqual(frames.at(-1)!.board.you.units, current.you.units)
  assert.deepEqual(frames.at(-1)!.board.foe.units, [])
  assert.deepEqual(
    frames.flatMap((f) => f.effects),
    current.events.slice(before.events.length),
  )
  const html = render(duel, ash.id)
  assert.match(html, /data-pace="normal"/)
  assert.match(html, /data-card-grip=""/)
  assert.match(html, /data-drop-zone=""/)
  assert.match(html, /data-drop-target="c"/)
  assert.match(html, /data-drop-target="ember"/)
})

test('Quick play keeps grouped casts, shields and simultaneous damage on a single visible board', () => {
  const opened = opening()
  const b = duelView(opened, ash.id)
  const quick = planPlayback(null, b, 'quick')
  assert.equal(quick.filter((f) => f.duration).length, 1)
  assert.equal(quick[0].title, 'Ivory Moth')
  assert.match(quick[0].line, /plays a blue land .* spends 1 mana/)
  assert.deepEqual(quick.at(-1)!.board, b)
  assert.deepEqual(
    quick.flatMap((f) => f.effects),
    b.events.slice(1),
  )
  assert.deepEqual(planPlayback(null, b, 'detailed'), openingPlayback(b))
  const html = render(opened, ash.id)
  assert.match(html, /aria-label="Replay speed"/)
  for (const pace of ['Quick', 'Detailed', 'Direct']) assert.ok(html.includes(pace))
  const duel = attacked([unit('a', 'Shield'), unit('b')], [unit('c', 'Shield')])
  const before = structuredClone(duelView(duel, ash.id))
  fight(duel, ash.id, { type: 'block', blocks: { a: 'c' } })
  const now = duelView(duel, ash.id)
  const [clash] = planPlayback(before, now, 'quick')
  assert.equal(clash.pairs.a, 'c')
  assert.match(clash.line, /2 shields break/)
  assert.match(clash.line, /You −2 life/)
  assert.equal(clash.board.you.units[0].ward, false)
  assert.equal(clash.board.foe.units[0].ward, false)
  assert.equal(before.foe.units[0].ward, true)
  assert.equal(before.you.units[0].ward, true)
  assert.strictEqual(clash.board.you.units[0].card, before.you.units[0].card)
})

test('Replay budget over complete solo drafts keeps controls live on every local cast in both editions', (t) => {
  const world = featuredWorld()
  const drafts = process.env.MAELSTROM_BALANCE === 'full' ? 48 : 3
  const total = (frames: ReturnType<typeof planPlayback>) => frames.reduce((n, f) => n + f.duration, 0)
  for (const edition of [1, 2]) {
    let detailed = 0,
      quick = 0,
      actions = 0,
      casts = 0,
      castTime = 0
    for (let seed = 5; seed < 5 + drafts; seed++) {
      const r = createRoom('REPLAY', { id: 'user', name: 'Ion' }, true, seed)
      if (edition === 1) delete r.edition
      act(r, 'user', { type: 'start' }, world)
      while (r.stage === 'draft') {
        const v = view(r, 'user')
        act(r, 'user', { type: 'pick', index: draftChoice(v.pack, v.pool, world.rule, v.edition) })
      }
      act(r, 'user', { type: 'deck', indices: view(r, 'user').recommended })
      let previous = structuredClone(view(r, 'user').battle!)
      while (!previous.winner) {
        assert.ok(++actions < drafts * 400)
        const action = botMove(previous)
        act(r, 'user', action)
        const current = structuredClone(view(r, 'user').battle!)
        const normal = planPlayback(previous, current, 'detailed')
        const fast = planPlayback(previous, current, 'quick')
        const instant = planPlayback(previous, current, 'instant')
        assert.equal(total(instant), 0)
        assert.ok(total(fast) <= 720)
        assert.deepEqual(
          fast.flatMap((f) => f.effects),
          normal.map((f) => f.event),
        )
        detailed += total(normal)
        quick += total(fast)
        if (action.type === 'cast' && !current.winner) {
          casts++
          castTime += total(normal)
          assert.equal(total(fast), 0)
          assert.strictEqual(fast[0].board, current)
        }
        previous = current
      }
    }
    t.diagnostic(
      JSON.stringify({
        edition,
        drafts,
        actions,
        casts,
        meanDetailedMs: Math.round(detailed / drafts),
        meanQuickMs: Math.round(quick / drafts),
        meanDetailedCastMs: Math.round(castTime / casts),
        meanQuickCastMs: 0,
      }),
    )
    assert.ok(casts > 0 && quick * 7 < detailed)
  }
})

test('Combat reopens the same turn for casting without offering an attack to a vigilant creature', () => {
  const duel = beginDuel(ember, ash, 'echo', 2, true)
  const [us] = duel.sides
  us.units = [unit('watch', 'Vigilance')]
  us.hand = [moth, landCard('Tide', 55)]
  const first = structuredClone(duelView(duel, ember.id))
  assert.match(render(duel, ember.id), /Select all attackers/)
  fight(duel, ember.id, { type: 'attack', attackers: ['watch'] })
  const main = structuredClone(duelView(duel, ember.id))
  const html = render(duel, ember.id)
  assert.match(html, /Second main phase/)
  assert.match(html, /Play a land for mana/)
  assert.match(html, /End turn/)
  assert.doesNotMatch(html, /Attack with|Select attackers|Select all attackers|without attacking/)
  const quick = planPlayback(first, main, 'quick')
  assert.equal(quick[0].title, 'Clash')
  assert.equal(quick.at(-1)!.board.afterCombat, true)
  assert.ok(quick[0].duration > 0)
  const last = playback(first, main).at(-1)!
  assert.equal(last.title, 'Second main phase')
  assert.equal(last.board.priority, ember.id)
  assert.deepEqual(last.board.attackers, [])
  assert.equal(last.board.foe.life, 18)
  fight(duel, ember.id, { type: 'cast', index: 1 })
  assert.match(render(duel, ember.id), /Cast or end turn/)
  fight(duel, ember.id, { type: 'cast', index: 0 })
  const later = structuredClone(duelView(duel, ember.id))
  assert.ok(later.afterCombat && later.you.creatureCast)
  assert.equal(planPlayback(main, later, 'quick')[0].duration, 0)
  fight(duel, ember.id, { type: 'attack', attackers: [] })
  const next = playback(later, duelView(duel, ember.id)).at(-1)!.board
  assert.equal(next.afterCombat, false)
  assert.equal(next.you.creatureCast, false)
  assert.equal(next.priority, ash.id)
})

test('Hand previews show whether Cities Relic will apply, including multiple artifacts and a late cast', () => {
  const duel = beginDuel(ember, ash, 'echo', 2, true)
  const [us] = duel.sides
  const relic = { ...frost, id: 'relic', name: 'Cities Relic', art: 19 }
  us.hand = [relic, relic, moth, relic, moth]
  us.lands = Array.from({ length: 5 }, () => landCard('Tide', 55))
  us.mana = us.maxMana = us.lands.length
  assert.match(render(duel, ember.id), /data-hint="Cast this before your first creature/)
  fight(duel, ember.id, { type: 'cast', index: 0 })
  const withOne = render(duel, ember.id)
  assert.match(withOne, /data-hint="Cities Relic gives this creature \+1\/\+1/)
  assert.match(withOne, /wm-land-hint">\+1\/\+1/)
  fight(duel, ember.id, { type: 'cast', index: 0 })
  assert.match(render(duel, ember.id), /data-hint="Your 2 artifacts give this creature \+2\/\+2/)
  const before = structuredClone(duelView(duel, ember.id))
  fight(duel, ember.id, { type: 'cast', index: 0 })
  const current = duelView(duel, ember.id)
  const [cast] = planPlayback(before, current, 'quick')
  assert.equal(cast.duration, 0)
  assert.equal(cast.effects.filter((e) => e.type === 'grow' && e.target === us.units[0].id).length, 2)
  assert.equal(us.units[0].attack, 4)
  assert.equal(us.units[0].maxHealth, 4)
  const late = render(duel, ember.id)
  assert.match(late, /data-hint="You already cast a creature this turn. The bonus starts next turn./)
  assert.doesNotMatch(late, /wm-land-hint">\+/)
})

const burn: Card = { ...frost, id: 'cinder', name: 'Cinder', effect: 'burn', amount: 2 }
const growth: Card = { ...frost, id: 'veil', name: 'Veil', effect: 'grow', amount: 2 }
function responses(left: Card[], right: Card[]) {
  const d = beginDuel(ember, ash, 'mist', 2, true, true)
  d.sides[0].hand = left
  d.sides[1].hand = right
  for (const s of d.sides) {
    s.lands = Array.from({ length: 3 }, () => landCard('Tide', 55))
    s.maxMana = s.mana = s.lands.length
  }
  return d
}

test('Pending spells show the current caster and target, with Pass only for the responding player', () => {
  const d = responses([burn, burn, moth], [growth, moth, landCard('Tide', 55)])
  d.sides[1].units = [unit('target')]
  d.sides[0].units = [unit('ready')]
  const initial = structuredClone(duelView(d, ember.id))
  fight(d, ember.id, { type: 'cast', index: 0, target: 'target', lands: [2] })
  const defender = render(d, ash.id)
  assert.match(
    defender,
    /Your response. View 1 pending spell. Next to resolve, Cinder · Ember → Ivory Moth/,
  )
  assert.match(defender, /Target of Cinder/)
  assert.match(defender, /Only reactions can be cast in response/)
  assert.match(defender, /View all 3 cards in your hand, 1 playable/)
  assert.match(defender, />Pass<\/button>/)
  assert.doesNotMatch(defender, /End turn|Attack with|Play a land for mana/)
  const waiting = render(d, ember.id)
  assert.match(waiting, /Waiting for Ash/)
  assert.doesNotMatch(waiting, />Pass<\/button>|Select all attackers|End turn/)
  const one = structuredClone(duelView(d, ember.id))
  const paid = playback(initial, one).at(-1)!.board
  assert.deepEqual(paid.stack, one.stack)
  assert.deepEqual(paid.you.spent, [2])
  assert.deepEqual(paid.hand, one.hand)
  assert.equal(paid.you.grave.length, 0)
  fight(d, ash.id, { type: 'cast', index: 0, target: 'target' })
  const two = structuredClone(duelView(d, ember.id))
  const reply = render(d, ember.id)
  assert.match(reply, /Your response. View 2 pending spells. Next to resolve, Veil · Ash → Ivory Moth/)
  assert.doesNotMatch(reply, /Select all attackers|End turn/)
  fight(d, ember.id, { type: 'cast', index: 0, target: 'target' })
  const live = duelView(d, ember.id)
  const frames = playback(two, live)
  assert.deepEqual(
    frames.filter((f) => f.event.type === 'fizzle').map((f) => f.title),
    ['Veil', 'Cinder'],
  )
  assert.equal(frames.find((f) => f.event.type === 'queue')!.board.stack!.length, 3)
  assert.equal(two.stack!.length, 2)
  const end = frames.at(-1)!.board
  for (const side of ['you', 'foe'] as const) {
    assert.equal(end[side].handSize, live[side].handSize)
    assert.deepEqual(end[side].grave, live[side].grave)
  }
  assert.deepEqual(end.hand, live.hand)
  assert.deepEqual(end.stack, [])
  assert.match(render(d, ember.id), /Cinder lost its target/)
  assert.match(render(d, ember.id), /Select all attackers/)
  assert.equal(planPlayback(two, live, 'quick')[0].duration, 0)
})

test('Locked combat keeps numbered pairs and a live forecast for both players without offering a new block', () => {
  const d = responses([burn, growth], [growth])
  d.sides[0].units = [unit('attacker')]
  d.sides[1].units = [unit('guard')]
  fight(d, ember.id, { type: 'attack', attackers: ['attacker'] })
  const initial = structuredClone(duelView(d, ember.id))
  fight(d, ash.id, { type: 'block', blocks: { attacker: 'guard' } })
  const committed = structuredClone(duelView(d, ember.id))
  assert.equal(committed.phase, 'clash')
  const frames = playback(initial, committed)
  assert.deepEqual(frames.at(-1)!.board.blocks, { attacker: 'guard' })
  for (const id of [ember.id, ash.id]) {
    const html = render(d, id)
    assert.match(html, /Attack 1, Falls/)
    assert.match(html, /Block 1, Falls/)
    assert.match(html, /Blocks locked/)
    assert.doesNotMatch(html, /Assign Ivory Moth|Clear blocks|Resolve combat|End turn/)
    assert.equal(blockPlan(duelView(d, id), unassigned).submit, null)
  }
  fight(d, ember.id, { type: 'cast', index: 0, target: 'guard' })
  assert.match(render(d, ash.id), /Block 1, Target of Cinder/)
  fight(d, ash.id, { type: 'pass' })
  const after = duelView(d, ember.id)
  assert.equal(after.phase, 'clash')
  assert.match(render(d, ember.id), /Attack 1, Blocked/)
  assert.equal(blockPlan(after, unassigned).damage, 0)
  assert.deepEqual(playback(committed, after).at(-1)!.pairs, { attacker: 'guard' })
  fight(d, ember.id, { type: 'pass' })
  assert.equal(d.sides[1].life, 20)
  assert.match(render(d, ember.id), /Second main phase/)
})

test('A concession sends pending spells to their owners’ graveyards in the last replay frame', () => {
  const d = responses([burn], [burn])
  fight(d, ember.id, { type: 'cast', index: 0, target: ash.id })
  const queued = structuredClone(duelView(d, ash.id))
  fight(d, ash.id, { type: 'concede' })
  const live = duelView(d, ash.id)
  const end = playback(queued, live).at(-1)!.board
  assert.deepEqual(end.stack, [])
  assert.deepEqual(end.foe.grave, live.foe.grave)
})

test('Undertow points to the spell under it. A canceled artifact never appears in play during replay', () => {
  const relic = { ...frost, name: 'Sunken Dial', id: 'dial', art: 19, cost: 2 }
  const d = responses([relic, burn], [frost, burn])
  fight(d, ember.id, { type: 'cast', index: 0 })
  const [caster, responder] = d.sides
  responder.lands[2] = responder.lands[1] = landCard('Bloom', 55)
  assert.match(render(d, ash.id), /Undertow needs 2 blue lands to counter Sunken Dial. You control 1./)
  responder.lands[1] = landCard('Tide', 55)
  assert.match(render(d, ash.id), /Undertow can counter Sunken Dial/)
  assert.match(render(d, ash.id), /data-drop-target="undertow"/)
  assert.match(render(d, ash.id), /wm-land-hint">Counter</)
  fight(d, ash.id, { type: 'cast', index: 0, target: UNDERTOW })
  const queued = structuredClone(duelView(d, ember.id))
  assert.match(render(d, ember.id), /Next to resolve, Frostfall · Ash → Sunken Dial/)
  fight(d, ember.id, { type: 'pass' })
  const replay = playback(queued, duelView(d, ember.id))
  const last = replay.at(-1)!
  assert.equal(last.event.type, 'fizzle')
  assert.match(last.line, /Undertow countered Sunken Dial/)
  assert.match(render(d, ember.id), /Undertow countered Sunken Dial/)
  assert.deepEqual(last.board.you.permanents, [])
  assert.deepEqual(last.board.you.grave, caster.grave)
  assert.deepEqual(last.board.foe.grave, responder.grave)
})

test('A pending block previews signature growth, Shield and healing exactly once before combat locks.', () => {
  const m = { name: 'River Watch', timing: 'block', condition: 'always', reward: 'mend' } as const
  const d = beginDuel(ember, ash, 'embers', 2, true, true, m)
  const [active, defender] = d.sides
  active.units = [unit('a', 'Trample'), unit('b')]
  active.units[0].attack = 4
  defender.units = [unit('d'), unit('e')]
  defender.units[0].card.signature = 'grow'
  defender.units[1].card.signature = 'ward'
  // Keep a reply open in the locked phase so we can inspect the second forecast.
  defender.hand = [{ ...moth, kind: 'spell', effect: 'heal', amount: 2, art: 16 }]
  defender.lands = [landCard('Tide', 1)]
  defender.mana = defender.maxMana = 1
  fight(d, ember.id, { type: 'attack', attackers: ['a', 'b'] })
  const before = duelView(d, ash.id)
  assert.equal(blockPlan(before, unassigned).healing, 0)
  const pending = blockPlan(before, { pairs: { a: 'd', b: 'e' }, pending: null })
  assert.equal(pending.damage, 1)
  assert.equal(pending.healing, 3)
  assert.equal(pending.outcomes.get('e'), 'Shield breaks')
  assert.equal(defender.units[0].attack, 2)
  assert.equal(defender.units[1].ward, false)
  fight(d, ash.id, pending.submit!)
  assert.equal(d.phase, 'clash')
  const locked = blockPlan(duelView(d, ash.id), unassigned)
  assert.equal(locked.healing, 0)
  assert.equal(locked.damage, pending.damage)
  assert.deepEqual(locked.outcomes, pending.outcomes)
  fight(d, ash.id, { type: 'pass' })
  assert.equal(defender.life, before.you.life - pending.damage + pending.healing)
})
