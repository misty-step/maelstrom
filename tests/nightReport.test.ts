import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTestHarness } from 'wrangler'
import { Client } from './api-driver'
import { promoteLegacyGuest } from './test-auth'
import { curated } from '../src/publicEditions'
import { decklist } from '../src/ChampionDeck'
import { digest, nonce } from '../src/auth'
import { createRoom, joinRoom, view } from '../src/engine'
import { DuelFeedback } from '../src/DuelFeedback'
import { measurePace, type Night, type NightReport } from '../src/nightReport'

test('Draft night records the first-to-last wait once per pass, including the last pick', () => {
  const room = createRoom('TEST22', { id: 'a', name: 'One' })
  joinRoom(room, { id: 'b', name: 'Two' })
  joinRoom(room, { id: 'c', name: 'Three' })
  const night: Night = {}
  room.stage = 'draft'
  measurePace(night, room, true, 100)
  room.players[0].picked = true
  measurePace(night, room, false, 200)
  room.players[1].picked = true
  measurePace(night, room, false, 300)
  for (const p of room.players) p.picked = false
  measurePace(night, room, false, 500)
  assert.equal(night.pace?.longestWait, 300)
  room.players[2].picked = true
  measurePace(night, room, false, 600)
  room.stage = 'build'
  measurePace(night, room, false, 1300)
  measurePace(night, room, false, 1400)
  assert.deepEqual(night.pace, { seats: 3, start: 100, passes: 2, longestWait: 700, build: 1300 })
})

test('Only completed duels for this seat offer optional feedback, including previous rounds', () => {
  const room = createRoom('TEST22', { id: 'a', name: 'One' })
  room.bracket.push(
    { round: 1, a: 'a', b: null, winner: 'a' },
    { round: 1, a: 'b', b: 'c', winner: 'c' },
    { round: 2, a: 'c', b: 'a', winner: null },
  )
  const html = () => renderToStaticMarkup(h(DuelFeedback, { v: view(room, 'a') }))
  assert.equal(html(), '')
  room.bracket[2].winner = 'a'
  room.bracket.push({ round: 3, a: 'a', b: 'd', winner: null })
  assert.match(html(), /Round 2 · Share private feedback/)
  assert.doesNotMatch(html(), /Round 1|Round 3/)
})

test('Private feedback requires a completed seat, stays out of the table, and excludes rehearsals', async (t) => {
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'night-report',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'night-report',
              database_id: '00000000-0000-4000-9000-000000000009',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => harness.close())
  const {
    url: { origin },
  } = await harness.listen()
  const worker = harness.getWorker<{ DB: D1Database }>()
  await worker.applyD1Migrations('DB')
  const { DB } = await worker.getEnv()
  const [a, b, outside, desk] = Array.from({ length: 4 }, () => new Client(origin))
  await t.test('Only selected worlds are public, even when another set has the same title', async () => {
    const [world] = curated.values()
    const privateId = crypto.randomUUID()
    await DB.prepare(
      'INSERT INTO worlds(id,title,description,rule_name,rule_text,data) VALUES(?,?,?,?,?,?)',
    )
      .bind(
        privateId,
        world.name,
        world.lore,
        world.ruleName,
        world.ruleText,
        JSON.stringify({ ...world, id: privateId, ideas: ['Hidden brief'] }),
      )
      .run()
    assert.deepEqual(await outside.call('worlds/' + world.id), { world })
    await outside.call('worlds/' + privateId, undefined, 401)
    await outside.call('ratings/' + privateId, undefined, 401)
  })
  const guests = await Promise.all([a, b, outside].map((c) => c.call('guest', {})))
  const vote = async (client: Client, seat: string, stars: unknown, status: number, id = 'bell') => {
    const response = await fetch(origin + '/api/ratings/' + id, {
      method: 'POST',
      headers: { cookie: client.cookie, 'content-type': 'application/json', 'X-WM-Seat': seat, origin },
      body: JSON.stringify({ stars }),
    })
    assert.equal(response.status, status)
    return response.json()
  }
  const host = guests[0].user!.id,
    friend = guests[1].user!.id
  await promoteLegacyGuest(DB, host, 'TesterOne', crypto.randomUUID())
  const { code } = await a.call<{ code: string }>('rooms', { worldId: 'bell', nickname: 'HiddenHost' })
  const path = 'rooms/' + code + '/feedback'
  const reply = { round: 1, experience: 'slow', note: 'A private observation' }
  await desk.call(path, reply, 401)
  await outside.call(path, reply, 404)
  await a.call(path, reply, 403)
  await b.call('rooms/' + code + '/join', { nickname: 'HiddenFriend' })
  let first = await a.act(await a.table(code), { type: 'start' })
  let second = await b.table(code)
  for (let i = 0; i < 45; i++) {
    await a.act(first, { type: 'pick', index: 0 })
    second = await b.act(second, { type: 'pick', index: 0 })
    first = await a.table(code)
  }
  await a.act(first, { type: 'deck', indices: first.view.recommended })
  await b.act(second, { type: 'deck', indices: second.view.recommended })
  await a.call(path, reply, 403)
  await vote(a, host, 5, 403)
  const battle = await a.table(code)
  assert.ok(!('winningDeck' in battle.view))
  const final = await a.act(battle, { type: 'concede' })
  assert.equal(final.view.stage, 'complete')
  await t.test(
    'The winning list appears after the final duel and preserves lands and duplicates',
    async () => {
      const winningDeck = final.view.winningDeck!
      assert.equal(winningDeck.length, 40)
      assert.deepEqual(
        winningDeck.slice(0, 23),
        second.view.recommended.map((i) => second.view.pool[i].id).sort(),
      )
      assert.deepEqual(winningDeck.slice(23), winningDeck.slice(23).sort())
      assert.deepEqual((await b.table(code)).view.winningDeck, winningDeck)
      const list = decklist(final.view.world!, winningDeck)
      assert.equal(
        list.reduce((n, item) => n + item.count, 0),
        40,
      )
      assert.equal(
        list.filter(({ card }) => card.subtype === 'Basic land').reduce((n, item) => n + item.count, 0),
        17,
      )
      await outside.call('rooms/' + code, undefined, 404)
    },
  )
  await t.test(
    'One editable vote per completed account and set, with only totals visible to others',
    async () => {
      await vote(b, friend, 5, 403)
      await vote(a, friend, 5, 401)
      await a.call('ratings/bell', { stars: 5 }, 401)
      await vote(a, host, 5, 403, 'moonfall')
      for (const stars of [0, 6, 2.5, '5']) await vote(a, host, stars, 400)
      assert.deepEqual(await vote(a, host, 3, 200), { votes: 1, average: 3, mine: 3, eligible: true })
      assert.deepEqual(await vote(a, host, 4, 200), { votes: 1, average: 4, mine: 4, eligible: true })
      await promoteLegacyGuest(DB, friend, 'TesterTwo', crypto.randomUUID())
      assert.deepEqual(await vote(b, friend, 5, 200), { votes: 2, average: 4.5, mine: 5, eligible: true })
      assert.deepEqual(await a.call('ratings/bell'), { votes: 2, average: 4.5, mine: 4, eligible: true })
      assert.deepEqual(await desk.call('ratings/bell'), {
        votes: 2,
        average: 4.5,
        mine: null,
        eligible: false,
      })
    },
  )
  await a.call(path, { ...reply, round: 2 }, 403)
  await a.call(path, { ...reply, note: 'x'.repeat(501) }, 400)
  await a.call(path, { ...reply, experience: 'unexpected' }, 400)
  const wrongSeat = await fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: {
      cookie: a.cookie,
      'content-type': 'application/json',
      'X-WM-Seat': guests[1].user!.id,
    },
    body: JSON.stringify(reply),
  })
  assert.equal(wrongSeat.status, 401)
  for (let retry = 0; retry < 2; retry++) assert.deepEqual(await a.call(path, reply), { ok: true })
  await b.call(path, { round: 1, experience: 'smooth' })
  await b.call(path, undefined, 404)
  await b.call('admin/draft-night', undefined, 401)
  const peer = await b.table(code)
  assert.equal(peer.version, final.version)
  assert.doesNotMatch(JSON.stringify(peer), /private observation|duel_feedback|longestWait/)
  const key = nonce()
  await DB.prepare('INSERT INTO studio_operators VALUES(?,0)')
    .bind(await digest(key))
    .run()
  const unlock = await fetch(origin + '/api/admin/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ key }),
  })
  desk.cookie = unlock.headers.get('set-cookie')!.split(';')[0]
  const report = await desk.call<NightReport>('admin/draft-night')
  assert.equal(report.tables[0].passes, 45)
  assert.equal(report.tables[0].rehearsal, false)
  assert.ok(report.tables[0].battle !== null)
  assert.equal(report.replies.length, 2)
  assert.equal(report.replies.filter((r) => r.note === reply.note).length, 1)
  for (const secret of [code, 'HiddenHost', 'HiddenFriend', 'receipt', ...guests.map((g) => g.user!.id)])
    assert.ok(!JSON.stringify(report).includes(secret))
  assert.doesNotMatch(JSON.stringify(await desk.call('admin/sets/bell')), /private observation/)
  // Mark this fixture as an automated run and verify a client cannot submit
  // a fabricated reply even when it has a valid seat and completed match.
  await DB.prepare("UPDATE rooms SET setup=json_set(setup,'$.rehearsal',1) WHERE code=?").bind(code).run()
  const practice = (await a.table(code)).view
  assert.equal(practice.rehearsal, true)
  assert.equal(renderToStaticMarkup(h(DuelFeedback, { v: practice })), '')
  await a.call(path, { ...reply, note: 'Synthetic reply' }, 403)
  await t.test('Rehearsal seats cannot rate a public set', async () => {
    await vote(a, host, 1, 403)
  })
  const after = await desk.call<NightReport>('admin/draft-night')
  assert.equal(after.tables[0].rehearsal, true)
  assert.deepEqual(after.replies, report.replies)
  await t.test('Tables created before deck sharing keep the winner’s deck private', async () => {
    await DB.prepare("UPDATE rooms SET state=json_remove(state,'$.shareChampionDeck') WHERE code=?")
      .bind(code)
      .run()
    assert.ok(!('winningDeck' in (await a.table(code)).view))
    assert.deepEqual((await b.table(code)).view.winningDeck, final.view.winningDeck)
  })
  await t.test('A handed-off seat cannot rate the set that its bot finished', async () => {
    const [world] = curated.values()
    const { code } = await a.call<{ code: string }>('rooms', { worldId: world.id })
    await b.call('rooms/' + code + '/join', {})
    await a.act(await a.table(code), { type: 'start' })
    await b.act(await b.table(code), { type: 'handoff' })
    let human = await a.table(code)
    for (let i = 0; i < 45; i++) human = await a.act(human, { type: 'pick', index: 0 })
    human = await a.act(human, { type: 'deck', indices: human.view.recommended })
    human = await a.act(human, { type: 'concede' })
    assert.equal(human.view.stage, 'complete')
    await vote(b, friend, 3, 403, world.id)
    await vote(a, host, 4, 200, world.id)
  })
})
