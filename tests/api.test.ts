import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { Client, checkAccounts, playthrough } from './api-driver'
import type { View } from '../src/engine'
import { cursor, cursorHeader, expand, type Game } from '../src/snapshot'
import { FEATURED_ID, featuredWorld } from '../src/featured'
import type { World } from '../src/world'

test('Wild Magic API with an isolated Workers runtime and real local D1 migrations', async (t) => {
  const server = createTestHarness({
    workers: [
      {
        config: {
          name: 'wildmagic-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'wildmagic-test',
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

  await t.test(
    'Guest upgrade retains the archive and rotates the session. Logout revokes it.',
    async () => {
      await checkAccounts(origin)
    },
  )
  await t.test(
    'Recovery requires the password to issue, rotates, is consumed once and revokes all old sessions.',
    async () => {
      const a = new Client(origin),
        b = new Client(origin),
        stranger = new Client(origin)
      const profile = { name: 'Wanderer', password: crypto.randomUUID() }
      const next = { name: 'wanderer', password: crypto.randomUUID() }
      await a.call('recovery-code', profile, 401)
      await a.call('guest', {})
      await a.call('recovery-code', profile, 403)
      const guestRoom = await a.call<{ code: string }>('rooms', { solo: true })
      const account = await a.call('signup', profile)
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
      const semis = await read()
      const rounds = semis[0].view.bracket
      assert.equal(rounds.length, 2)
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
    },
  )
})
