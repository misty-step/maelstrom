import assert from 'node:assert/strict'
import test from 'node:test'
import { beginBell, bellView } from '../src/bell'
import { bellWorld } from '../src/bellSet'
import type { Moment } from '../src/bell/model'
import { caption, headline, scenes, timeline } from '../src/bellReplay'
import { cardDrop, formationDrop } from '../src/cardDrop'

const world = bellWorld()
const player = (id: string) => ({ id, name: id, deck: Array(40).fill(world.extras![0]) })
function table() {
  const duel = beginBell(player('A'), player('B'), world)
  duel.phase = 'First main'
  duel.turn = 4
  return bellView(duel, 'A', world)
}
test('Combat reveals the formation, a simultaneous trade and the departures before returning the live menu', () => {
  const prior = table()
  const moments: Moment[] = [
    { seq: 1, kind: 'attack', ids: ['a'] },
    { seq: 2, kind: 'block', pairs: [['b', 'a']] },
    { seq: 3, kind: 'hit', id: 'a', source: 'b', amount: 2 },
    { seq: 4, kind: 'hit', id: 'b', source: 'a', amount: 2 },
    { seq: 5, kind: 'leave', id: 'a', seat: 'A', n: 2, how: 'die' },
    { seq: 6, kind: 'leave', id: 'b', seat: 'B', n: 2, how: 'die' },
  ]
  const frames = [1, 2, 4, 6].map((seq) => ({
    ...prior,
    log: [String(seq)],
    moments: [moments[seq - 1]],
  }))
  const live = { ...prior, frames, moments, winner: 'A' }
  const replay = scenes(prior, live)
  assert.deepEqual(
    replay.map((s) => headline(s).kind),
    ['attack', 'block', 'hit', 'leave'],
  )
  assert.deepEqual(
    replay.map((s) => s.board.log.at(-1)),
    ['1', '2', '4', '6'],
  )
  for (const s of replay) {
    assert.equal(s.board.winner, null)
    assert.equal(s.board.legal.length, 0)
    assert.equal(s.board.frames, undefined)
    assert.ok(s.duration >= 650)
  }
  assert.ok(live.legal.length)
  assert.equal(live.winner, 'A')
  assert.equal(replay[2].events.length, 2)
  assert.deepEqual(
    timeline(replay[2].events, 'normal').map((x) => x.at),
    [0, 0],
  )
  assert.equal(scenes(prior, { ...live, moments: moments.slice(2) }).length, 0)
  assert.equal(scenes(live, live).length, 0)
  assert.equal(scenes(prior, { ...live, foe: { ...live.foe, id: 'C' } }).length, 0)
})
test('Long bot turns keep their rhythm and routine draws and entrances share a beat', () => {
  const old = table()
  const moments: Moment[] = [
    { seq: 1, kind: 'turn', seat: 'B' },
    { seq: 2, kind: 'draw', seat: 'B' },
    { seq: 3, kind: 'cast', seat: 'B', n: 2, stackId: '1', targets: [] },
    { seq: 4, kind: 'resolve', seat: 'B', n: 2, stackId: '1', targets: [] },
    { seq: 5, kind: 'enter', seat: 'B', n: 2, id: 'u' },
    { seq: 6, kind: 'ability', seat: 'B', n: 2, stackId: '2', targets: ['u'] },
    { seq: 7, kind: 'resolve', seat: 'B', n: 2, stackId: '2', targets: ['u'] },
    { seq: 8, kind: 'hit', source: 'u', id: 'A', amount: 2 },
  ]
  const live = { ...old, moments, me: { ...old.me, life: 18 } }
  const steps = scenes(old, live)
  assert.deepEqual(
    steps.map((s) => headline(s).kind),
    ['turn', 'cast', 'enter', 'ability', 'resolve', 'hit'],
  )
  assert.equal(caption(steps[2], world), 'Wick Acrobat enters play')
  assert.match(caption(steps[4], world), /Ability resolves/)
  assert.equal(steps.at(-2)!.board.me.life, 20)
  assert.equal(steps.at(-1)!.board.me.life, 18)
  const polled = scenes(old, {
    ...live,
    moments: [...moments, { seq: 9, kind: 'leave', seat: 'B', id: 'u', n: 2, how: 'die' }],
  })
  assert.equal(polled.at(-2)!.board.me.life, 18)
  assert.equal(old.me.life, 20)
  const end = (pace: Parameters<typeof timeline>[1]) => timeline(moments, pace).at(-1)!.at
  // The table runs one timer per visible scene. The timeline is only
  // for effects within a scene, including overlapping turn and draw cues.
  assert.ok(steps.reduce((ms, s) => ms + s.duration, 0) > 4000)
  assert.equal(timeline([...moments, ...moments], 'normal')[7].at, end('normal'))
  assert.ok(end('quick') < end('normal') && end('detailed') > end('normal'))
  assert.equal(end('instant'), 0)
  assert.deepEqual(
    scenes(old, { ...old, moments: [{ seq: 1, kind: 'enter', id: 'x', n: 25, seat: 'A' }] }),
    [],
  )
})
test('Only legal drops commit. Missing targets prompt a decision, wrong targets never substitute a different move.', () => {
  assert.equal(cardDrop(undefined, [], false).state, 'cancel')
  assert.equal(cardDrop(undefined, [], true).state, 'play')
  assert.equal(cardDrop(undefined, ['a', 'b'], true).state, 'choose')
  assert.equal(cardDrop(undefined, ['a', 'b'], true, 'c').state, 'blocked')
  assert.equal(cardDrop(undefined, ['a', 'b'], false, 'b').target, 'b')
  assert.deepEqual(cardDrop('Need 1 red mana', ['a'], true, 'a'), {
    state: 'blocked',
    message: 'Need 1 red mana',
  })
  assert.equal(formationDrop('attack', [], 'rival').state, 'play')
  assert.equal(formationDrop('attack', [], 'home').state, 'cancel')
  assert.equal(formationDrop('withdraw', [], 'home').state, 'play')
  assert.equal(formationDrop('block', ['a'], 'rival', 'b').state, 'blocked')
  assert.equal(formationDrop('block', ['a'], 'rival', 'a').target, 'a')
})
