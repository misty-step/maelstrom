// Eight isolated guest sessions. Each sees only what its own browser can see.
// Pick and cast in parallel to exercise the room revision and per-seat checks.
import assert from 'node:assert/strict'
import { Client } from './api-driver.ts'
import { bellBot } from '../src/bell'
import { draftChoice } from '../src/strategy'
import type { World } from '../src/world'
import { parseArgs } from 'node:util'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { world: { type: 'string' }, studio: { type: 'boolean' }, pair: { type: 'boolean' } },
})
const url = new URL(positionals[0] ?? 'http://127.0.0.1:8787')
const worldId = values.world ?? 'bell'
if (positionals.length > 1 || !/^[\w-]{1,64}$/.test(worldId) || (values.studio && values.world))
  throw Error('Usage: bell-friends.mts [origin] [--world ID | --studio] [--pair]')
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Remote playtests require HTTPS.')
const names = ['Clover', 'Willow', 'Rain', 'Reed', 'Briar', 'Laurel', 'Jade', 'Ash']
const studio = values.studio
if (studio && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Use the isolated local service for the generated test.')
const count = values.pair ? 2 : 8
const players = names.slice(0, count).map(() => new Client(url.origin))
type State = Awaited<ReturnType<Client['table']>>
const start = Date.now()
try {
  // Check the public projection with no login before creating any accounts.
  const published = studio ? null : (await players[0].call<{ world: World }>('worlds/' + worldId)).world
  if (published) {
    assert.equal(published.id, worldId)
    assert.ok(published.bell, 'Use a published Bell or generated edition.')
    assert.deepEqual(published.ideas, [])
    assert.deepEqual(published.parents, [])
  }
  const users = await Promise.all(players.map((c) => c.call('guest', {})))
  const ids = users.map((u) => u.user!.id)
  assert.equal(new Set(ids).size, count)
  const { code } = await players[0].call<State>('rooms', {
    ...(studio ? { studio: true, idea: 'Singing snails on a moonlit railway' } : { worldId }),
    rehearsal: true,
    nickname: names[0],
  })
  await Promise.all(
    players.slice(1).map((c, i) =>
      c.call('rooms/' + code + '/join', {
        nickname: names[i + 1],
        idea: 'A garden of luminous pearls ' + (i + 1),
      }),
    ),
  )
  const host = await players[0].table(code)
  assert.equal(host.view.players.length, count)
  assert.equal(host.view.players.filter((p) => p.bot).length, 0)
  await players[0].act(host, { type: 'transfer', id: ids[1] })
  await players[1].act(await players[1].table(code), { type: 'start' })
  if (studio) {
    assert.equal((await players[0].table(code)).view.stage, 'lobby')
    assert.deepEqual(await players[0].call('rooms/' + code, { forge: true }), { ok: false })
    for (const player of players) {
      const result = await player.call<State & { failure: string }>('rooms/' + code)
      assert.equal(result.failure, 'Set design')
      assert.equal(result.view.stage, 'lobby')
      assert.ok(!result.view.world)
    }
    console.log('Studio failure visible to all players. The table remains open.')
  } else {
    const reload = () => Promise.all(players.map((c) => c.table(code)))
    let states = await reload()
    const world = states[0].view.world!
    assert.equal(world.cards.length, 120)
    if (published) assert.deepEqual(world, published)
    assert.ok(states.every((s) => s.view.world?.id === world.id))
    const draft = Date.now()
    const passTimes: number[] = []
    for (let n = 0; n < 45; n++) {
      const pass = Date.now()
      const picks = await Promise.all(
        states.map((state, i) => {
          const v = state.view
          assert.equal(v.me, ids[i])
          assert.ok(!('winningDeck' in v))
          assert.equal(v.pack.length, 15 - (n % 15))
          assert.equal(v.pool.length, n)
          assert.ok(!v.players.some((p) => 'pack' in p || 'deck' in p || 'pool' in p))
          return players[i].act(state, {
            type: 'pick',
            index: draftChoice(v.pack, v.pool, v.world!.rule, v.edition, v.world!.mechanic),
          })
        }),
      )
      assert.equal(new Set(picks.map((s) => s.version)).size, count)
      states = await reload()
      passTimes.push(Date.now() - pass)
      if (n % 15 === 14) console.log('Everyone finished pack', (n + 1) / 15)
    }
    const build = Date.now()
    assert.ok(
      states.every(
        ({ view }) => view.stage === 'build' && view.pool.length === 45 && view.recommended.length === 23,
      ),
    )
    await Promise.all(
      players.map((c, i) => c.act(states[i], { type: 'deck', indices: states[i].view.recommended })),
    )
    const battle = Date.now()
    let moves = 0,
      casts = 0
    for (;;) {
      const slate = await players[0].table(code)
      const v = slate.view
      if (v.stage === 'complete') {
        const finish = Date.now()
        assert.equal(v.bracket.length, count - 1)
        assert.equal(v.round, Math.log2(count))
        assert.ok(v.bracket.every((m) => m.winner))
        assert.ok(v.champion && ids.includes(v.champion))
        assert.equal(v.winningDeck?.length, 40)
        for (const { view } of await reload()) {
          assert.equal(view.champion, v.champion)
          assert.deepEqual(view.winningDeck, v.winningDeck)
          assert.ok(view.players.every((p) => !p.bot))
        }
        assert.ok(casts > 0)
        const archived = await players[0].call<{ world: typeof world }>('worlds/' + world.id)
        assert.deepEqual(archived.world, world)
        const again = await players[0].call<State>('rooms', {
          solo: true,
          worldId: world.id,
          rehearsal: true,
        })
        assert.deepEqual(again.view.world, world)
        console.log(
          JSON.stringify({
            automated: true,
            world: world.name,
            publicEdition: published?.id,
            sessions: count,
            elapsedMs: {
              setup: draft - start,
              draft: build - draft,
              slowestPass: Math.max(...passTimes),
              build: battle - build,
              duels: finish - battle,
            },
            botSeats: 0,
            picks: count * 45,
            rounds: v.round,
            duels: v.bracket.length,
            moves,
            casts,
            championAgreed: true,
            winningDeckCards: v.winningDeck?.length,
            redraftVerified: true,
          }),
        )
        break
      }
      assert.ok(!('winningDeck' in v))
      const round = v.round
      const matches = v.bracket.filter((m) => m.round === round && !m.winner)
      assert.ok(matches.length > 0)
      await Promise.all(
        matches.map(async (m) => {
          let current = await players[ids.indexOf(m.a)].table(code)
          while (current.view.round === round && !current.view.bell!.winner) {
            const onTurn = current.view.bell!.priority
            const c = players[ids.indexOf(onTurn)]
            if (current.view.me !== onTurn) current = await c.table(code)
            const duel = current.view.bell!
            assert.equal(current.view.me, duel.priority)
            assert.equal(typeof duel.foe.hand, 'number')
            assert.equal(typeof duel.foe.library, 'number')
            assert.ok(!('deck' in duel.foe))
            const action = bellBot(duel)
            assert.notEqual(action.type, 'concede')
            if (action.type === 'bell' && duel.legal[action.index].kind === 'cast') casts++
            assert.ok(++moves < 2500)
            current = await c.act(current, action)
          }
        }),
      )
    }
  }
} finally {
  await Promise.allSettled(players.filter((c) => c.cookie).map((c) => c.call('logout', {})))
}
