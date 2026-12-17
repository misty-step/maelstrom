import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { Client } from './api-driver'
import type { BellDuel, Play } from '../src/bell'
import { Game } from '../src/bell/runtime'
import type { Side } from '../src/bell/model'
import type { World } from '../src/world'
import { cursor, cursorHeader, expand, type Game as State } from '../src/snapshot'

// Start each print in a funded position using the two authenticated seats
// already paired by the real draft. Never fund or select a move in production.
function ready(initial: BellDuel, world: World, caster: string, n: number) {
  const duel = structuredClone(initial)
  const g = new Game(duel, world)
  const p = g.side(caster),
    q = g.foe(p)
  duel.phase = n === 110 ? 'After attacks' : n === 93 ? 'Second main' : 'First main'
  duel.turn = 23
  duel.active = n === 110 ? q.id : p.id
  duel.priority = p.id
  duel.passed = n === 110
  const card = (side: Side, k: number) => ({ id: g.uid(), n: k, owner: side.id })
  const put = (side: Side, k: number) => {
    const body = g.object(card(side, k))
    body.sick = false
    side.field.push(body)
    return body
  }
  for (const s of duel.sides) {
    s.kept = true
    s.hand = [card(s, 25), card(s, 34)]
    // Both players can answer every spell, including a copied or targeted spell.
    put(s, 50)
  }
  const candidate = card(p, n)
  p.hand.unshift(candidate)
  for (const basic of [25, 50, 75, 100, 125]) for (let i = 0; i < 2; i++) put(p, basic)
  p.grave = [card(p, 1), card(p, 59), card(p, 50)]
  const friend = put(p, 102)
  friend.counters = 1
  put(p, 128)
  put(p, 126)
  const rival = put(q, 58)
  rival.tapped = true
  rival.attack = n === 110
  rival.damage = n === 93 ? 1 : 0
  put(q, 126)
  put(q, 127)
  if (n === 36 || n === 42) {
    put(q, 25).tapped = true
    q.spells = 1
    duel.stack.push({
      kind: 'spell',
      controller: q.id,
      source: card(q, 9),
      id: g.uid(),
      label: 'Throw a Spark',
      second: false,
      hour: false,
      targets: [friend.id],
    })
  }
  for (const s of duel.sides) {
    const placed = [
      ...s.hand,
      ...s.grave,
      ...s.field.filter((r) => r.n < 126),
      ...duel.stack.filter((i) => i.controller === s.id).map((i) => i.source),
    ]
    const lands = placed.filter((r) => r.n % 25 === 0).length
    const spells = placed.length - lands
    s.library = [
      ...world.cards
        .filter((c) => c.bell !== n)
        .slice(0, 23 - spells)
        .map((c) => card(s, c.bell!)),
      ...Array.from({ length: 17 - lands }, (_, i) => card(s, 25 * ((i % 5) + 1))),
    ]
    assert.equal(placed.length + s.library.length, 40)
  }
  return { duel, source: candidate.id }
}

test('The Thirteenth Bell · 120 paid casts and opposing response windows across two HTTP sessions and D1 reloads', async (t) => {
  const server = createTestHarness({
    workers: [
      {
        config: {
          name: 'bell-casts',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'bell-casts',
              database_id: '00000000-0000-4000-9000-000000000120',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => server.close())
  const {
    url: { origin },
  } = await server.listen()
  const worker = server.getWorker<{ DB: D1Database }>()
  await worker.applyD1Migrations('DB')
  const { DB } = await worker.getEnv()
  const clients = [new Client(origin), new Client(origin)]
  const ids = await Promise.all(clients.map(async (c) => (await c.call('guest', {})).user!.id))
  assert.notEqual(ids[0], ids[1])
  const [a, b] = clients
  const { code } = await a.call<State>('rooms', { worldId: 'bell', nickname: 'Sun' })
  await b.call('rooms/' + code + '/join', { nickname: 'Rain' })
  const start = await a.act(await a.table(code), { type: 'start' })
  const world = start.view.world!
  assert.equal(world.id, 'bell')
  assert.equal(world.cards.length, 120)
  let states = [start, await b.table(code)]
  for (let i = 0; i < 45; i++) {
    const picked = await Promise.all(clients.map((c, j) => c.act(states[j], { type: 'pick', index: 0 })))
    const revision = Math.max(...picked.map((s) => s.version))
    states = await Promise.all(
      picked.map((s, j) => (s.version === revision ? s : clients[j].table(code))),
    )
  }
  await Promise.all(
    clients.map((c, j) => c.act(states[j], { type: 'deck', indices: states[j].view.recommended })),
  )
  const initial = JSON.parse(
    (await DB.prepare(
      "SELECT json_extract(state,'$.bellDuels[0]') AS duel FROM rooms WHERE code=? AND phase='battle'",
    )
      .bind(code)
      .first<string>('duel'))!,
  ) as BellDuel
  const root = await Promise.all(clients.map((c) => c.table(code)))
  // Exercise the same compact response protocol as the UI. A full reconnect
  // after each case must agree with that seat's most recent compact snapshot.
  async function request(j: number, state?: State, option?: Play): Promise<State> {
    const previous = state ?? root[j]
    const res = await fetch(origin + '/api/rooms/' + code, {
      method: option ? 'POST' : 'GET',
      headers: {
        origin,
        cookie: clients[j].cookie,
        'X-WM-Seat': ids[j],
        [cursorHeader]: cursor(previous),
        'Content-Type': 'application/json',
      },
      body: option
        ? JSON.stringify({
            version: previous.version,
            seq: previous.view.seq,
            action: { type: 'bell', index: option.index },
          })
        : undefined,
    })
    const body = await res.text()
    assert.equal(res.status, 200, option?.label + ' ' + body.slice(0, 128))
    assert.equal(res.headers.get(cursorHeader), '1')
    return expand(body, previous)
  }

  const seen = new Set<number>()
  for (const [i, print] of world.cards.entries()) {
    const n = print.bell!
    const seat = i % 2
    const { duel, source } = ready(initial, world, ids[seat], n)
    const seeded = await DB.prepare(
      "UPDATE rooms SET version=version+1,state=json_set(state,'$.bellDuels[0]',json(?)) WHERE code=? AND phase='battle'",
    )
      .bind(JSON.stringify(duel), code)
      .run()
    assert.equal(seeded.meta.changes, 1)
    let state = await request(seat)
    const cast = state.view.bell!.legal.find((m) => m.kind === 'cast' && m.source === source)
    assert.ok(cast, print.name)
    state = await request(seat, state, cast)
    if (n === 1) {
      const launch = state.view.bell!.frames?.find((frame) => frame.moments[0].kind === 'cast')
      assert.equal(launch?.stack.at(-1)?.card.bell, n)
      assert.deepEqual(launch?.legal, [])
      assert.equal((await request(1 - seat)).view.bell!.frames, undefined)
    }
    let responded = false
    for (let j = 0; j < 40; j++) {
      const priority = ids.indexOf(state.view.bell!.priority)
      if (state.view.me !== ids[priority]) {
        assert.deepEqual(state.view.bell!.legal, [])
        state = await request(priority)
      }
      const v = state.view.bell!
      if (!v.stack.length && v.legal.some((m) => m.kind !== 'choice')) break
      const play = v.legal.find((m) => m.kind === 'pass') ?? v.legal[0]
      assert.ok(play, print.name)
      if (priority !== seat && play.kind === 'pass' && v.stack.some((s) => s.card.bell === n))
        responded = true
      state = await request(priority, state, play)
    }
    assert.ok(responded, 'Missing opposing priority for ' + print.name)
    const reload = await clients[seat].table(code)
    assert.equal(reload.version, state.version)
    const v = reload.view.bell!
    assert.equal(v.frames, undefined)
    assert.ok(
      v.me.field.some((f) => f.tapped && f.card.subtype === 'Basic land'),
      'No mana paid for ' + print.name,
    )
    assert.equal(v.stack.length, 0, print.name)
    assert.equal(v.me.spells, 1, print.name)
    assert.ok(!v.hand.some((f) => f.id === source), print.name)
    const original = duel.sides.find((s) => s.id === ids[seat])!
    const before = [...original.field, ...original.grave].filter((r) => r.n === n).length
    const after = [...v.me.field, ...v.me.grave].filter((f) => f.card.bell === n).length
    assert.equal(after, before + 1, print.name)
    const peer = await request(1 - seat)
    assert.deepEqual(peer.view.bell!.foe, v.me)
    assert.deepEqual(peer.view.bell!.me, v.foe)
    assert.deepEqual(peer.view.bell!.log, v.log)
    if (state.view.me === ids[seat]) assert.deepEqual(v.legal, state.view.bell!.legal)
    seen.add(n)
  }
  assert.equal(seen.size, 120)
})
