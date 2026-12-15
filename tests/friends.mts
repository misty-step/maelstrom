// Eight isolated guest sessions. Each sees only what its own browser can see.
// Pick and cast in parallel to exercise the room revision and per-seat checks.
import assert from 'node:assert/strict'
import { Client } from './api-driver.ts'
import { botMove, draftChoice } from '../src/strategy'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:8787')
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw Error('Remote playtests require HTTPS.')
const names = ['Clover', 'Willow', 'Rain', 'Reed', 'Briar', 'Laurel', 'Jade', 'Ash']
const players = names.map(() => new Client(url.origin))
type State = Awaited<ReturnType<Client['table']>>
try {
  const users = await Promise.all(players.map((c) => c.call('guest', {})))
  const ids = users.map((u) => u.user!.id)
  assert.equal(new Set(ids).size, 8)
  const { code } = await players[0].call<State>('rooms', { worldId: 'moonfall', nickname: names[0] })
  await Promise.all(
    players.slice(1).map((c, i) => c.call('rooms/' + code + '/join', { nickname: names[i + 1] })),
  )
  const host = await players[0].table(code)
  assert.equal(host.view.players.length, 8)
  assert.equal(host.view.players.filter((p) => p.bot).length, 0)
  await players[0].act(host, { type: 'transfer', id: ids[1] })
  await players[1].act(await players[1].table(code), { type: 'start' })
  const reload = () => Promise.all(players.map((c) => c.table(code)))
  let states = await reload()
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
    assert.equal(new Set(picks.map((s) => s.version)).size, 8)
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
      assert.equal(v.bracket.length, 7)
      assert.equal(v.round, 3)
      assert.ok(v.bracket.every((m) => m.winner))
      assert.ok((await reload()).every((s) => s.view.champion === v.champion))
      assert.ok(casts > 0)
      console.log({
        sessions: 8,
        botSeats: 0,
        picks: 360,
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
        while (current.view.round === round && !current.view.battle!.winner) {
          const onTurn = current.view.battle!.priority
          const c = players[ids.indexOf(onTurn)]
          if (current.view.me !== onTurn) current = await c.table(code)
          const duel = current.view.battle!
          assert.equal(current.view.me, duel.priority)
          assert.ok(!('hand' in duel.foe) && !('deck' in duel.foe))
          const action = botMove(duel)
          assert.notEqual(action.type, 'concede')
          if (action.type === 'cast') casts++
          assert.ok(++moves < 2500)
          current = await c.act(current, action)
        }
      }),
    )
  }
} finally {
  await Promise.allSettled(players.filter((c) => c.cookie).map((c) => c.call('logout', {})))
}
