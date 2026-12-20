import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { Client, checkAccounts, playthrough } from './api-driver'
import { promoteLegacyGuest } from './test-auth'
import type { View } from '../src/engine'
import { cursor, cursorHeader, expand, type Game } from '../src/snapshot'
import { FEATURED_ID, featuredWorld } from '../src/featured'
import type { World } from '../src/world'

test('Maelstrom API with an isolated Workers runtime and real local D1 migrations', async (t) => {
  const server = createTestHarness({
    workers: [
      {
        config: {
          name: 'maelstrom-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'maelstrom-test',
              database_id: '00000000-0000-4000-9000-000000000000',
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
  await server.getWorker().applyD1Migrations('DB')

  const { DB } = await server.getWorker<{ DB: D1Database }>().getEnv()
  // Move only this test seat's stored heartbeat into the past. The Worker
  // still authenticates, applies the real clock and commits the move in D1.
  const away = (code: string, userId: string) =>
    DB.prepare('UPDATE seats SET last_seen=0 WHERE code=? AND user_id=?').bind(code, userId).run()

  type Lobby = Game & { online: string[] }
  async function seated<T = Lobby>(
    client: Client,
    id: string,
    path: string,
    input?: unknown,
    status = 200,
  ) {
    const result = await fetch(origin + '/api/' + path, {
      method: input === undefined ? 'GET' : 'POST',
      headers: { origin, cookie: client.cookie, 'Content-Type': 'application/json', 'X-WM-Seat': id },
      body: input === undefined ? undefined : JSON.stringify(input),
    })
    const data = (await result.json()) as T
    assert.equal(result.status, status, path + ' HTTP ' + result.status)
    return data
  }

  await t.test(
    'Sealed survives the D1 lobby, private rejoin, concurrent deck locks, duel and a Draft replay',
    async () => {
      const a = new Client(origin),
        b = new Client(origin),
        stranger = new Client(origin)
      for (const c of [a, b, stranger]) await c.call('guest', {})
      for (const format of ['other', null, [], 17])
        await a.call('rooms', { worldId: 'bell', format }, 400)
      const lobby = await a.call<Game>('rooms', { format: 'sealed', worldId: 'bell' })
      const { code } = lobby
      assert.equal(lobby.view.format, 'sealed')
      const join = 'rooms/' + code + '/join'
      const guest = await b.call<Game>(join, { format: 'draft' })
      assert.equal(guest.view.format, 'sealed')
      await b.act(guest, { type: 'start' }, 400)
      const host = await a.act(await a.table(code), { type: 'start' })
      const second = await b.table(code)
      for (const snapshot of [host, second]) {
        assert.equal(snapshot.view.stage, 'build')
        assert.equal(snapshot.view.format, 'sealed')
        assert.equal(snapshot.view.pool.length, 90)
        assert.equal(snapshot.view.pack.length, 0)
        assert.ok(snapshot.view.players.every((p) => !('pool' in p || 'deck' in p)))
      }
      assert.notDeepEqual(host.view.pool, second.view.pool)
      assert.deepEqual((await b.call<Game>(join, {})).view.pool, second.view.pool)
      await stranger.call('rooms/' + code, undefined, 404)
      await stranger.call(join, {}, 400)
      await a.act(host, { type: 'pick', index: 0 }, 400)
      await Promise.all([
        a.act(host, { type: 'deck', indices: host.view.recommended }),
        b.act(second, { type: 'deck', indices: second.view.recommended }),
      ])
      const duel = await a.table(code)
      assert.equal(duel.view.stage, 'battle')
      assert.equal(duel.view.bell?.me.hand, 7)
      const final = await a.act(duel, { type: 'concede' })
      assert.equal(final.view.stage, 'complete')
      const milestones = (
        await DB.prepare(
          "SELECT event,series FROM product_events WHERE mode='sealed' ORDER BY rowid",
        ).all()
      ).results
      assert.deepEqual(
        milestones.map((r) => r.event),
        ['table_opened', 'game_build', 'game_battle', 'game_complete'],
      )
      assert.equal(new Set(milestones.map((r) => r.series)).size, 1)
      assert(!JSON.stringify(milestones).includes(code))
      assert.equal(final.view.winningDeck?.length, 40)
      const me = await a.call('me')
      assert.equal(me.rooms.find((r) => r.code === code)?.format, 'sealed')
      const replay = await a.call<Game>('rooms', {
        worldId: host.view.world!.id,
        solo: true,
        format: 'draft',
      })
      assert.equal(replay.view.world?.id, host.view.world?.id)
      assert.equal(replay.view.stage, 'draft')
      assert.equal(replay.view.pack.length, 15)
      const solo = await b.call<Game>('rooms', {
        worldId: second.view.world!.id,
        solo: true,
        format: 'sealed',
      })
      assert.equal(solo.view.stage, 'build')
      assert.equal(solo.view.pool.length, 90)
      assert.notDeepEqual(solo.view.pool, second.view.pool)
      assert.equal(solo.view.players.find((p) => p.bot)?.ready, true)
    },
  )

  await t.test(
    'An expected seat survives reloads and rejects another tab’s identity even at the same revision',
    async () => {
      const a = new Client(origin),
        b = new Client(origin)
      const alice = (await a.call('guest', {})).user!
      const bob = (await b.call('guest', {})).user!
      await a.call('rooms', { nickname: '<forbidden>' }, 400)
      await seated(a, bob.id, 'rooms', {}, 401)
      const first = await seated(a, alice.id, 'rooms', { nickname: '  Áster  ' })
      const path = 'rooms/' + first.code
      assert.deepEqual(first.online, [alice.id])
      assert.equal(first.view.players[0].name, 'Áster')
      await seated(b, alice.id, path + '/join', {}, 401)
      const second = await seated(b, bob.id, path + '/join', { nickname: 'áster' })
      assert.deepEqual(second.online.sort(), [alice.id, bob.id].sort())
      assert.equal(second.view.players[1].name, 'áster (2)')
      assert.equal((await a.call('me')).user!.name, alice.name)
      assert.deepEqual((await a.table(first.code)).view.players, second.view.players)
      const poll = path + '?since=' + second.version
      await seated(a, bob.id, path, undefined, 401)
      await seated(a, bob.id, poll, undefined, 401)
      await seated(a, bob.id, path, { action: { type: 'bot' }, version: second.version }, 401)
      assert.deepEqual(await a.call(poll), { unchanged: true })
      const original = await a.table(first.code)
      await a.act(original, { type: 'dismiss', id: bob.id }, 400)
      await b.act(second, { type: 'claim' }, 400)
      await away(first.code, alice.id)
      assert.deepEqual(await seated(b, bob.id, poll), { unchanged: true, online: [bob.id] })
      // An old tab can reconnect without incrementing the gameplay revision.
      const returned = await seated<{ unchanged: boolean; online: string[] }>(a, alice.id, poll)
      assert.equal(returned.unchanged, true)
      assert.deepEqual(returned.online.sort(), [alice.id, bob.id].sort())
      await b.act(second, { type: 'claim' }, 400)
      await away(first.code, bob.id)
      const dismissed = await a.act(original, { type: 'dismiss', id: bob.id })
      assert.equal(dismissed.view.players.length, 1)
      await b.call(path, undefined, 404)
      assert.equal((await b.call('me')).rooms.length, 0)
      await b.call(path + '/join', {})
      await a.act(dismissed, { type: 'leave' }, 409)
      const now = await a.table(first.code)
      const bot = await a.act(now, { type: 'bot' })
      const removed = await a.act(bot, { type: 'removeBot', id: bot.view.players[2].id })
      assert.equal(removed.view.players.length, 2)
      const transfer = await a.act(removed, { type: 'transfer', id: bob.id })
      assert.equal(transfer.view.host, bob.id)
      assert.deepEqual(await b.act(await b.table(first.code), { type: 'leave' }), { left: true })
      await b.call(path, undefined, 404)
      assert.equal((await a.table(first.code)).view.host, alice.id)
    },
  )

  await t.test(
    'Only one claim wins, preserving private redrafts, and an explicit bot handoff can finish a pack',
    async () => {
      const a = new Client(origin),
        b = new Client(origin),
        c = new Client(origin)
      const alice = (await a.call('guest', {})).user!
      await b.call('guest', {})
      await c.call('guest', {})
      const source = (await a.call<Game>('rooms', { solo: true, idea: 'A parliament of moths' })).view
        .world!
      const lobby = await a.call<Game>('rooms', { worldId: source.id })
      const { code } = lobby
      const path = 'rooms/' + code
      await Promise.all([b, c].map((p) => p.call(path + '/join', {})))
      const snapshots = await Promise.all([b.table(code), c.table(code)])
      await b.call('worlds/' + source.id, undefined, 404)
      await away(code, alice.id)
      await a.table((await a.call<Game>('rooms', {})).code)
      const statuses = await Promise.all(
        [b, c].map(async (p, i) => {
          const res = await fetch(origin + '/api/' + path, {
            method: 'POST',
            headers: { origin, cookie: p.cookie, 'content-type': 'application/json' },
            body: JSON.stringify({
              version: snapshots[i].version,
              seq: snapshots[i].view.seq,
              action: { type: 'claim' },
            }),
          })
          await res.text()
          return res.status
        }),
      )
      assert.deepEqual([...statuses].sort(), [200, 409])
      const [host, friend] = statuses[0] === 200 ? [b, c] : [c, b]
      await a.call(path, undefined, 404)
      const claimed = await host.table(code)
      assert.equal(claimed.view.host, claimed.view.me)
      assert.equal(claimed.view.players.length, 2)
      assert.equal(claimed.view.world, null)
      assert.ok(!('sourceOwner' in claimed))
      const start = await host.act(claimed, { type: 'start' })
      assert.deepEqual(start.view.world, source)
      const peer = await friend.table(code)
      await host.act(start, { type: 'pick', index: 0 })
      await friend.act(peer, { type: 'handoff' }, 409)
      const bot = await friend.act(await friend.table(code), { type: 'handoff' })
      assert.equal(bot.view.pick, 2)
      assert.equal(bot.view.players.find((p) => p.id === peer.view.me)?.bot, true)
      assert.deepEqual(await friend.table(code), bot)
      await friend.act(bot, { type: 'pick', index: 0 }, 400)
      const human = await host.table(code)
      assert.equal(human.view.pack.length, 14)
      assert.ok(human.view.pack.every((card) => peer.view.pack.some((p) => p.id === card.id)))
    },
  )

  await t.test(
    'Guest upgrade retains the archive and rotates the session. Logout revokes it.',
    async () => {
      await checkAccounts(origin)
    },
  )
  await t.test(
    'Legacy recovery requires the password to issue, rotates, is consumed once and revokes all old sessions.',
    async () => {
      const a = new Client(origin),
        b = new Client(origin),
        stranger = new Client(origin)
      const profile = { name: 'Wanderer', password: crypto.randomUUID() }
      const next = { name: 'wanderer', password: crypto.randomUUID() }
      await a.call('recovery-code', profile, 401)
      const guest = await a.call('guest', {})
      await a.call('recovery-code', profile, 403)
      const guestRoom = await a.call<{ code: string }>('rooms', { solo: true })
      await promoteLegacyGuest(DB, guest.user!.id, profile.name, profile.password)
      const account = await a.call('login', profile)
      assert.equal(account.user?.hasRecovery, false)
      await a.call('recovery-code', next, 403)
      const first = await a.call<{ code: string }>('recovery-code', profile)
      assert.match(first.code, /^[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){5}$/)
      const second = await a.call<{ code: string }>('recovery-code', profile)
      assert.notEqual(second.code, first.code)
      assert.equal((await a.call('me')).user?.hasRecovery, true)
      const login = await b.call('login', profile)
      assert.equal(login.user?.hasRecovery, true)
      assert.equal(JSON.stringify(login).includes(second.code), false)
      await stranger.call('recover', { ...next, code: first.code }, 401)
      await stranger.call('recover', { ...next, name: 'Other', code: second.code }, 401)
      const restore = { ...next, code: second.code.replaceAll('-', ' ').toLowerCase() }
      const attempts = await Promise.all(
        [0, 1].map(() =>
          fetch(origin + '/api/recover', {
            method: 'POST',
            headers: { origin, 'content-type': 'application/json' },
            body: JSON.stringify(restore),
          }),
        ),
      )
      assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 401])
      stranger.cookie = attempts
        .find((r) => r.ok)!
        .headers.get('set-cookie')!
        .split(';')[0]
      const restored = await stranger.call('me')
      assert.equal(restored.user?.id, account.user?.id)
      assert.equal(restored.user?.hasRecovery, false)
      assert.equal(restored.rooms[0].code, guestRoom.code)
      assert.deepEqual(restored.worlds, account.worlds)
      assert.equal((await a.call('me')).user, null)
      assert.equal((await b.call('me')).user, null)
      await a.call('recover', restore, 401)
      await a.call('login', profile, 401)
      assert.equal((await b.call('login', next)).user?.id, account.user?.id)
    },
  )
  await t.test(
    'Concurrent human seats can pick and build together, duel, then redraft and remix.',
    async () => {
      await playthrough(origin)
    },
  )
  await t.test(
    'Only Moonfall is public. Solo, lobby and remixed drafts keep their own access lists.',
    async () => {
      const outer = new Client(origin),
        a = new Client(origin),
        b = new Client(origin),
        c = new Client(origin)
      const path = 'worlds/' + FEATURED_ID
      const expected: World = JSON.parse(JSON.stringify(featuredWorld()))
      const { world } = await outer.call<{ world: World }>(path)
      assert.deepEqual(world, expected)
      await outer.call('rooms', { worldId: FEATURED_ID, solo: true }, 401)
      await Promise.all([a, b, c].map((client) => client.call('guest', {})))
      const lobby = await a.call<{ code: string }>('rooms', { worldId: FEATURED_ID })
      await b.call('rooms/' + lobby.code + '/join', {})
      const first = await a.table(lobby.code)
      const [multi, solo] = await Promise.all([
        a.act(first, { type: 'start' }),
        c.call<{ view: View }>('rooms', { worldId: FEATURED_ID, solo: true }),
      ])
      assert.deepEqual(multi.view.world, expected)
      assert.deepEqual(solo.view.world, expected)
      assert.deepEqual((await b.table(lobby.code)).view.world, expected)
      assert.equal((await b.call('me')).worlds[0].seed, expected.seed)
      const redraft = await b.call<{ view: View }>('rooms', { worldId: FEATURED_ID, solo: true })
      assert.deepEqual(redraft.view.world, expected)
      assert.equal((await b.call('me')).worlds.length, 1)
      const remix = await a.call<{ view: View }>('rooms', { remixIds: [FEATURED_ID], solo: true })
      const privateId = remix.view.world!.id
      assert.notEqual(privateId, FEATURED_ID)
      assert.deepEqual(remix.view.world!.parents, [FEATURED_ID])
      await outer.call('worlds/' + privateId, undefined, 401)
      await c.call('worlds/' + privateId, undefined, 404)
      await c.call('rooms', { solo: true, remixIds: [FEATURED_ID, privateId] }, 404)
      assert.deepEqual((await outer.call<{ world: World }>(path)).world, expected)
    },
  )
  await t.test(
    'Private D1 history prevents repeated paintings and rule combinations across five new worlds. Redrafts reuse the stored world.',
    async () => {
      const c = new Client(origin)
      await c.call('guest', {})
      const used = new Set<string>()
      const rules = new Set<string>()
      const first: World[] = []
      for (let i = 0; i < 5; i++) {
        const g = await c.call<Game>('rooms', {
          solo: true,
          idea: 'Floating cities on the backs of wandering giants',
        })
        const w = g.view.world!
        assert.ok(w.mechanic)
        assert.equal(w.design?.source, 'local')
        const { timing, condition, reward } = w.mechanic
        rules.add([timing, condition, reward].join(':'))
        assert.ok(g.view.pack.some((card) => card.signature))
        for (const card of w.cards) {
          assert.ok(card.illustration)
          used.add(card.illustration)
        }
        first.push(w)
        assert.deepEqual((await c.table(g.code)).view.world, w)
      }
      assert.equal(used.size, 575)
      assert.equal(rules.size, 5)
      const redraft = await c.call<Game>('rooms', { solo: true, worldId: first[0].id })
      assert.deepEqual(redraft.view.world, first[0])
      await c.call('logout', {})
    },
  )
  await t.test(
    'Two simultaneous matches do not invalidate each other. Old moves cannot cross rounds.',
    async () => {
      const players = Array.from({ length: 4 }, () => new Client(origin))
      await Promise.all(players.map((c) => c.call('guest', {})))
      const host = players[0]
      const { code } = await host.call<{ code: string }>('rooms', {})
      await Promise.all(players.slice(1).map((c) => c.call('rooms/' + code + '/join', {})))
      const read = () => Promise.all(players.map((c) => c.table(code)))
      await host.act(await host.table(code), { type: 'start' })
      for (let n = 0; n < 45; n++) {
        const states = await read()
        await Promise.all(players.map((c, i) => c.act(states[i], { type: 'pick', index: 0 })))
      }
      const decks = await read()
      await Promise.all(
        players.map((c, i) => c.act(decks[i], { type: 'deck', indices: decks[i].view.recommended })),
      )
      const opening = await read()
      const rounds = opening[0].view.bracket
      assert.equal(rounds.length, 2)
      const active = opening.flatMap(({ view }, i) => (view.me === view.battle!.priority ? [i] : []))
      assert.equal(active.length, 2)
      const turns = await Promise.all(
        active.map((i) => players[i].act(opening[i], { type: 'attack', attackers: [] })),
      )
      assert.deepEqual(
        turns.map((s) => s.version).sort((a, b) => a - b),
        [opening[0].version + 1, opening[0].version + 2],
      )
      const semis = await read()
      for (const [i, state] of semis.entries()) {
        assert.equal(state.view.seq, opening[i].view.seq + 1)
        assert.equal(state.view.battle!.turn, opening[i].view.battle!.turn + 1)
        assert.notEqual(state.view.battle!.priority, opening[i].view.battle!.priority)
      }
      await players[active[0]].act(opening[active[0]], { type: 'concede' }, 409)
      const eliminated = rounds.map((m) => semis.findIndex((t) => t.view.me === m.a))
      await Promise.all(eliminated.map((i) => players[i].act(semis[i], { type: 'concede' })))
      const finalists = [0, 1, 2, 3].filter((i) => !eliminated.includes(i))
      const final = await players[finalists[0]].table(code)
      assert.equal(final.view.round, 2)
      await players[finalists[0]].act(semis[finalists[0]], { type: 'concede' }, 409)
      const last = await players[finalists[0]].act(final, { type: 'concede' })
      assert.equal(last.view.stage, 'complete')
      assert.equal(last.view.champion, semis[finalists[1]].view.me)
    },
  )
  await t.test(
    'A compact cursor saves bytes on picks and polls without granting a seat or overriding a revision',
    async () => {
      const a = new Client(origin),
        b = new Client(origin),
        stranger = new Client(origin)
      await Promise.all([a, b, stranger].map((c) => c.call('guest', {})))
      const { code } = await a.call<Game>('rooms', { worldId: FEATURED_ID })
      const path = origin + '/api/rooms/' + code
      await b.call('rooms/' + code + '/join', {})
      const first = await a.act(await a.table(code), { type: 'start' })
      const other = await b.table(code)
      const header = cursor(first)
      const request = async (client: Client, status: number, post = false, since = first.version) => {
        const response = await fetch(path + (post ? '' : '?since=' + since), {
          method: post ? 'POST' : 'GET',
          headers: {
            origin,
            cookie: client.cookie,
            'content-type': 'application/json',
            [cursorHeader]: header,
          },
          body: post
            ? JSON.stringify({
                version: first.version,
                seq: first.view.seq,
                action: { type: 'pick', index: 0 },
              })
            : undefined,
        })
        assert.equal(response.status, status)
        assert.match(response.headers.get('cache-control') || '', /no-store/)
        if (status !== 200) assert.equal(response.headers.get(cursorHeader), null)
        return response
      }
      // Membership must be checked even for a caller who knows the current revision.
      await request(new Client(origin), 401)
      await request(stranger, 404)
      await request(stranger, 404, true)
      assert.deepEqual(await (await request(a, 200)).json(), { unchanged: true })
      const picked = await request(a, 200, true)
      assert.equal(picked.headers.get(cursorHeader), '1')
      const waiting = expand(await picked.text(), first)
      assert.deepEqual(waiting, await a.table(code))
      assert.equal(waiting.view.pack.length, 0)
      assert.equal(waiting.view.pool.length, 1)
      await request(a, 409, true)
      // Another legitimate seat supplying the host cursor still receives only its own full view.
      const mismatched = await request(b, 200)
      assert.equal(mismatched.headers.get(cursorHeader), null)
      const bFull = await b.table(code)
      assert.deepEqual(await mismatched.json(), bFull)
      assert.equal(bFull.view.pool.length, 0)
      assert.deepEqual(bFull.view.pack, other.view.pack)

      await b.act(other, { type: 'pick', index: 0 })
      const updated = await request(a, 200)
      assert.equal(updated.headers.get(cursorHeader), '1')
      const body = await updated.text()
      const full = await a.table(code)
      assert.ok(Buffer.byteLength(body) < Buffer.byteLength(JSON.stringify(full)) / 5)
      assert.deepEqual(expand(body, first), full)
      assert.deepEqual(full.view.pack, other.view.pack.slice(1))
      await a.call('logout', {})
      await request(a, 401, false, full.version)
    },
  )
  await t.test(
    'Actions require a private session, valid origin, seat, world access and revision.',
    async () => {
      const a = new Client(origin),
        b = new Client(origin)
      await b.call('rooms', {}, 401)
      const crossSite = await fetch(origin + '/api/guest', {
        method: 'POST',
        body: '{}',
        headers: {
          'content-type': 'application/json',
          origin: 'https://invalid.example',
        },
      })
      assert.equal(crossSite.status, 403)
      await a.call('guest', {})
      await b.call('guest', {})
      const initial = await a.call<{ code: string; version: number; view: View }>('rooms', { solo: true })
      const id = initial.view.world!.id
      await b.call('worlds/' + id, undefined, 404)
      await b.call('rooms', { solo: true, worldId: id }, 404)
      await b.call('rooms', { solo: true, remixIds: [id] }, 404)
      await b.act(initial, { type: 'pick', index: 0 }, 404)
      await a.act(initial, { type: 'pick', index: 70 }, 400)
      const moves = await Promise.all(
        [0, 1].map((index) =>
          fetch(origin + '/api/rooms/' + initial.code, {
            method: 'POST',
            headers: { origin, cookie: a.cookie, 'content-type': 'application/json' },
            body: JSON.stringify({
              version: initial.version,
              seq: initial.view.seq,
              action: { type: 'pick', index },
            }),
          }),
        ),
      )
      assert.deepEqual(moves.map((r) => r.status).sort(), [200, 409])
      assert.equal((await a.table(initial.code)).view.pool.length, 1)
      await a.call('coaching-check', undefined, 404)
      await a.call('coaching-check/live', { caseId: 'demagogue' }, 404)
      await a.call('rooms/' + initial.code + '/coach', { candidateIndex: 0 }, 404)
    },
  )
})
