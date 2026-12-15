// Eight isolated guest sessions. Each sees only what its own browser can see.
// Pick and cast in parallel to exercise the room revision and per-seat checks.
import assert from 'node:assert/strict'
import { Client } from './api-driver.ts'
import { bellBot } from '../src/bell'
import { draftChoice } from '../src/strategy'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:8787')
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Remote playtests require HTTPS.')
const names = ['Clover', 'Willow', 'Rain', 'Reed', 'Briar', 'Laurel', 'Jade', 'Ash']
const studio = process.argv.includes('--studio')
if (studio && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Use the isolated local service for the generated test.')
const count = process.argv.includes('--pair') ? 2 : 8
const players = names.slice(0, count).map(() => new Client(url.origin))
type State = Awaited<ReturnType<Client['table']>>
try {
  const users = await Promise.all(players.map((c) => c.call('guest', {})))
  const ids = users.map((u) => u.user!.id)
  assert.equal(new Set(ids).size, count)
  const { code } = await players[0].call<State>('rooms', {
    ...(studio ? { studio: true, idea: 'Singing snails on a moonlit railway' } : { worldId: 'bell' }),
    nickname: names[0],
  })
  await Promise.all(
    players
      .slice(1)
      .map((c, i) =>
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
    await players[0].call('rooms/' + code, { forge: true })
  }
  const reload = () => Promise.all(players.map((c) => c.table(code)))
  let states = await reload()
  const world = states[0].view.world!
  assert.equal(world.cards.length, 120)
  if (studio) assert.equal(world.ideas.length, count)
  assert.ok(states.every((s) => s.view.world?.id === world.id))
  for (let n = 0; n < 45; n++) {
    const picks = await Promise.all(
      states.map((state, i) => {
        const v = state.view
        assert.equal(v.me, ids[i])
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
    if (n % 15 === 14) console.log('Everyone finished pack', (n + 1) / 15)
  }
  await Promise.all(
    players.map((c, i) => c.act(states[i], { type: 'deck', indices: states[i].view.recommended })),
  )
  let moves = 0,
    casts = 0
  for (;;) {
    const slate = await players[0].table(code)
    const v = slate.view
    if (v.stage === 'complete') {
      assert.equal(v.bracket.length, count - 1)
      assert.equal(v.round, Math.log2(count))
      assert.ok(v.bracket.every((m) => m.winner))
      assert.ok((await reload()).every((s) => s.view.champion === v.champion))
      assert.ok(casts > 0)
      const archived = await players[0].call<{ world: typeof world }>('worlds/' + world.id)
      assert.deepEqual(archived.world, world)
      const again = await players[0].call<State>('rooms', { solo: true, worldId: world.id })
      assert.deepEqual(again.view.world, world)
      console.log({
        sessions: count,
        botSeats: 0,
        picks: count * 45,
        rounds: v.round,
        duels: v.bracket.length,
        moves,
        casts,
        championAgreed: true,
      })
      break
    }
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
} finally {
  await Promise.allSettled(players.filter((c) => c.cookie).map((c) => c.call('logout', {})))
}
