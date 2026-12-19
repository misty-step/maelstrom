// Final benchmark artifacts, not raw CLI responses. Restore only complete drafts;
// never infer missing attempts or issue new calls to replace an archived answer.
import assert from 'node:assert/strict'
import { hash, type Arm, type Call, type Usage } from './cli'
import { defects, plan, initial, seed, ideas, type Check } from './design'
import { play } from './draft'
import type { Run } from './report'
import type { Review, Entry } from './judge'

export type Edition = {
  file: { plan: unknown; rows: string[]; seed: number; ideas: string[] }
  history: Entry['history']
  checks: Check[]
  usage: Usage[]
}
export type Ballots = { reviews: Review[]; judgeUsage: Usage[] }

export async function restore({ file, history, checks, usage }: Edition, arm: Arm): Promise<Run> {
  assert.deepEqual(file.ideas, ideas)
  assert.equal(file.seed, seed)
  assert.ok(usage.every((u) => u.model === arm || (arm === 'C' && u.model === 'H')))
  if (arm === 'C')
    assert.ok(
      usage.some((u) => u.model === 'H'),
      'No delegation',
    )
  else assert.equal(usage[0].digest, hash(initial))
  const { world, issues } = defects(plan(file.plan), file.rows)
  assert.deepEqual(issues, [])
  assert.ok(world)
  const turns = checks.filter((c) => c.step.startsWith('turn'))
  const recorded = usage.slice(-turns.length)
  let i = 0
  const replayed = await play(
    world,
    async (key, prompt) => {
      assert.equal(key, 'turn' + (i + 1) + '-0')
      // Without delegates there is one call per attempt. Verify accepted prompt
      // hashes until a retry (whose rejected text is deliberately not exported).
      if (arm !== 'C' && turns.length === 15)
        assert.equal(hash(prompt), recorded[i].digest, key + ' prompt changed')
      return JSON.stringify(history[i++])
    },
    [],
    { legacy: true },
  )
  assert.deepEqual(JSON.parse(JSON.stringify(replayed)), JSON.parse(JSON.stringify(history)))
  return { checks, calls: usage, entry: { world, history: replayed } }
}

export function reuseReviews({ reviews, judgeUsage }: Ballots, calls: Usage[], next: Call): Call {
  assert.equal(reviews.length, judgeUsage.length, 'Expected one call per saved reading')
  return async (model, label, prompt) => {
    const i = reviews.findIndex((r) => label === 'review-' + r.order.join('') + '-0')
    if (i === -1) return next(model, label, prompt)
    const review = reviews[i]
    const usage = judgeUsage[i]
    assert.equal(model, review.judge)
    assert.equal(model, usage.model)
    assert.equal(usage.digest, hash(prompt), label + ' exhibits changed')
    calls.push(usage)
    return JSON.stringify({ first: review.grades[0], second: review.grades[1] })
  }
}
