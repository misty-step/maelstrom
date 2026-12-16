import test from 'node:test'
import assert from 'node:assert/strict'
import { bellWorld } from '../src/bellSet'
import { invent, challenge } from '../evals/variety'
import { remember, type Lens } from '../src/director'
import { rewards } from '../src/gamemasterGame'
import { designTurn, openStudio } from '../src/studioAgent'
import { plan } from './designer-fixture'

test('The pitch challenge varies by brief and seed, and steers away from recent payouts', () => {
  const history: Lens[] = [
    { name: 'Older', cast: [], rule: '' },
    { name: 'Cove', cast: [], rule: '', mechanics: { event: 'loss', reward: 'hour' } },
    { name: 'Barrow', cast: [], rule: '', mechanics: { event: 'raid', reward: 'summon' } },
  ]
  const briefs = ['Rivers', 'Cliff', 'Lodge', 'Cave', 'Gardens', 'Heavens']
  const choices = briefs.map((idea) => invent([idea], [], 47).challenge.reward)
  assert.ok(new Set(choices).size > 1)
  const options = new Set<string>()
  for (let seed = 0; seed < 128; seed++) {
    const pitch = invent(['Rivers'], history, seed)
    assert.deepEqual(pitch.rewards, rewards)
    options.add(pitch.challenge.reward)
  }
  assert.deepEqual(options, new Set(Object.keys(rewards).filter((r) => !['hour', 'summon'].includes(r))))
})

test('A resumed Game Master sees the same challenge and can choose a different legal pitch', async () => {
  const previous = bellWorld()
  previous.ideas = ['Private earlier suggestion']
  previous.bellLaw = { event: 'loss', reward: 'study' }
  const state = openStudio(['A singing coral reef'], 47)
  const expected = invent(state.ideas, [remember(previous)], state.seed)
  const proposed = {
    ...plan,
    ruleOptions: [
      { event: 'hit', reward: 'study', story: 'Reaching the shore reveals another verse.' },
      { event: 'solo', reward: expected.challenge.reward, story: 'A lone singer collects the prize.' },
    ],
  }
  assert.notEqual(expected.challenge.reward, proposed.reward)
  const check = (msg: object) => {
    assert.deepEqual((msg as typeof expected).challenge, expected.challenge)
    assert.doesNotMatch(JSON.stringify(msg), /Private earlier suggestion/)
  }
  await assert.rejects(
    designTurn(
      state,
      challenge(async (_, msg) => {
        check(msg)
        throw Error('Interrupted')
      }),
      [previous],
    ),
    /Interrupted/,
  )
  const resumed: typeof state = JSON.parse(JSON.stringify(state))
  await designTurn(
    resumed,
    challenge(async (_, msg) => {
      check(msg)
      return proposed
    }),
    [],
  )
  assert.deepEqual(resumed.plan, proposed)
})
