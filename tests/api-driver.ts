import assert from 'node:assert/strict'
import { botMove, draftChoice } from '../src/strategy'
import type { Action, View } from '../src/engine'
import type { World } from '../src/world'
import type { User } from '../src/auth'

type Home = {
  user: User | null
  rooms: { code: string; phase: string; format: string }[]
  worlds: { id: string; seed: number }[]
}
type Snapshot = { code: string; version: number; view: View }
export class Client {
  cookie = ''
  constructor(readonly origin: string) {}

  async call<T = Home>(path: string, body?: unknown, status = 200): Promise<T> {
    const response = await fetch(this.origin + '/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', origin: this.origin, cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
    const set = response.headers.get('set-cookie')
    if (set) {
      assert.match(set, /HttpOnly/i)
      assert.match(set, /SameSite=Lax/i)
      if (this.origin.startsWith('https:')) {
        assert.match(set, /; Secure/i)
        assert.ok(set.startsWith('__Host-'))
      }
      this.cookie = set.split(';')[0]
    }
    assert.match(response.headers.get('cache-control') || '', /no-store/)
    const data = (await response.json()) as { error?: string }
    assert.equal(response.status, status, path + ' HTTP ' + response.status + ' ' + (data.error || ''))
    return data as T
  }

  table(code: string) {
    return this.call<Snapshot>('rooms/' + code)
  }

  act(snapshot: Snapshot, action: Action, status = 200) {
    return this.call<Snapshot>(
      'rooms/' + snapshot.code,
      {
        action,
        version: snapshot.version,
        seq: snapshot.view.seq,
      },
      status,
    )
  }
}

export async function checkAccounts(origin: string) {
  const a = new Client(origin)
  const profile = { name: 'Tester-' + crypto.randomUUID().slice(0, 12), password: crypto.randomUUID() }
  const guest = await a.call('guest', {})
  assert.equal(guest.user?.guest, true)
  const old = new Client(origin)
  old.cookie = a.cookie
  const trial = await a.call<Snapshot>('rooms', { solo: true })
  const account = await a.call('signup', profile)
  assert.equal(account.user?.id, guest.user?.id)
  assert.equal(account.user?.guest, false)
  assert.equal(account.worlds[0].id, trial.view.world!.id)
  assert.equal(account.worlds[0].seed, trial.view.world!.seed)
  assert.equal((await old.call('me')).user, null)
  old.cookie = a.cookie
  await a.call('logout', {})
  assert.equal((await old.call('me')).user, null)
  await a.call('login', { ...profile, password: crypto.randomUUID() }, 401)
  const login = await a.call('login', { ...profile, name: profile.name.toUpperCase() })
  assert.equal(login.user?.id, guest.user?.id)
  assert.equal((await a.table(trial.code)).view.world!.id, trial.view.world!.id)
  await a.call('logout', {})
}

export async function playthrough(origin: string) {
  // Two independent guest sessions using only the visible card choices and legal moves.
  const clients = [new Client(origin), new Client(origin)]
  const [a, b] = clients
  const users = await Promise.all(clients.map((c) => c.call('guest', {})))
  assert.notEqual(users[0].user!.id, users[1].user!.id)
  const lobby = await a.call<Snapshot>('rooms', { idea: 'Moon divers' })
  const code = lobby.code
  await b.call('rooms/' + code, undefined, 404)
  const joined = await b.call<Snapshot>('rooms/' + code + '/join', { idea: 'Lantern constellations' })
  await b.act(joined, { type: 'start' }, 400)
  const first = await a.act(await a.table(code), { type: 'start' })
  let snapshots = [first, await b.table(code)]
  const world = first.view.world!
  assert.deepEqual(snapshots[1].view.world, world)
  assert.deepEqual(world.ideas, ['Moon divers', 'Lantern constellations'])
  assert.deepEqual(await a.call('rooms/' + code + '?since=' + first.version), { unchanged: true })
  const advance = async (actions: Action[]) => {
    const results = await Promise.all(clients.map((c, i) => c.act(snapshots[i], actions[i])))
    const version = Math.max(...results.map((s) => s.version))
    assert.equal(version, snapshots[0].version + 2)
    snapshots = await Promise.all(
      results.map((s, i) => (s.version === version ? s : clients[i].table(code))),
    )
  }
  for (let n = 0; n < 45; n++) {
    await advance(
      snapshots.map(({ view }) => {
        assert.equal(view.stage, 'draft')
        assert.equal(view.pack.length, 15 - (n % 15))
        assert.equal(view.pool.length, n)
        if (n % 15 === 0) {
          assert.ok(['rare', 'mythic'].includes(view.pack[0].rarity))
          assert.ok(view.pack.slice(1, 4).every((c) => c.rarity === 'uncommon'))
          assert.ok(view.pack.slice(4).every((c) => c.rarity === 'common'))
        }
        assert.ok(view.players.every((p) => !('pool' in p) && !('pack' in p)))
        return { type: 'pick', index: draftChoice(view.pack, view.pool, world.rule, view.edition) }
      }),
    )
    if (n === 0) await a.act(first, { type: 'pick', index: 0 }, 409)
  }
  await advance(
    snapshots.map(({ view }) => {
      assert.equal(view.stage, 'build')
      assert.equal(view.pool.length, 45)
      assert.equal(view.recommended.length, 23)
      return { type: 'deck', indices: view.recommended }
    }),
  )
  let last = snapshots[0]
  let moves = 0,
    casts = 0
  while (last.view.stage === 'battle') {
    assert.ok(++moves <= 400, 'Duel failed to end')
    const next = users.findIndex((h) => h.user!.id === last.view.battle!.priority)
    const player = clients[next]
    if (last.view.me !== last.view.battle!.priority) last = await player.table(code)
    const game = last.view.battle!
    assert.equal(game.you.id, game.priority)
    assert.ok(!('hand' in game.foe) && !('deck' in game.foe))
    const action = botMove(game)
    assert.notEqual(action.type, 'concede')
    if (action.type === 'cast') casts++
    last = await player.act(last, action)
  }
  assert.equal(last.view.stage, 'complete')
  assert.ok(casts > 0)
  assert.ok(last.view.champion && users.some((h) => h.user!.id === last.view.champion))
  for (const c of clients) {
    const home = await c.call('me')
    assert.equal(home.rooms[0].phase, 'complete')
    assert.equal(home.worlds[0].id, world.id)
    assert.equal((await c.table(code)).view.champion, last.view.champion)
  }
  const archive = await b.call<{ world: World }>('worlds/' + world.id)
  assert.deepEqual(archive.world, world)
  const redraft = await b.call<Snapshot>('rooms', { solo: true, worldId: world.id })
  assert.deepEqual(redraft.view.world, world)
  assert.equal(redraft.view.pack.length, 15)
  assert.notEqual(redraft.code, code)
  const remix = await a.call<Snapshot>('rooms', { solo: true, remixIds: [world.id] })
  assert.notEqual(remix.view.world!.id, world.id)
  assert.deepEqual(remix.view.world!.parents, [world.id])
  await Promise.all(clients.map((c) => c.call('logout', {})))
  return {
    players: 2,
    world: world.name,
    simultaneousPicks: 45,
    casts,
    moves,
    turns: last.view.battle!.turn,
    championSeat: 1 + users.findIndex((h) => h.user!.id === last.view.champion),
    redraft: true,
    remix: true,
  }
}
