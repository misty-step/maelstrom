import cases from './briefs.json'

// Signed scores are always oriented to the challenger after unblinding.
export type Ratings = { strategy: number; original: number; brief: number; craft: number }
type Ballot = { A: Ratings; B: Ratings }
export type Pair = {
  id: string
  disqualified: boolean
  incumbent: { completed: number; games: number }
  challenger: { completed: number; games: number }
  outcome:
    | { missing: 'challenger' | 'incumbent' | 'both' }
    | { firstChallenger: 'A' | 'B'; ballots: [Ballot, Ballot] }
}
function score(r: Ratings) {
  if (![r.strategy, r.original, r.brief, r.craft].every((v) => [0, 1, 2].includes(v)))
    throw Error('Expected anchored ratings from 0 through 2')
  return 2 * r.strategy + 2 * r.original + r.brief + r.craft
}
export function decide(input: Pair[]) {
  const byId = new Map(input.map((p) => [p.id, p]))
  if (byId.size !== input.length || input.some((p) => !cases.some((c) => c.id === p.id)))
    throw Error('Unexpected case')
  const results = cases.map((c) => {
    const p = byId.get(c.id)
    if (!p) return { id: c.id, split: c.split, verdict: 'unrun' }
    const o = p.outcome
    if ('missing' in o) {
      if (!['incumbent', 'challenger', 'both'].includes(o.missing)) throw Error('Invalid absence')
      return {
        id: c.id,
        split: c.split,
        verdict: o.missing === 'both' ? 'tie' : o.missing === 'challenger' ? 'loss' : 'win',
      }
    }
    if (!['A', 'B'].includes(o.firstChallenger) || o.ballots.length !== 2)
      throw Error('Expected both orders')
    const deltas = o.ballots.map(
      (b, i) => (score(b.A) - score(b.B)) * ((o.firstChallenger === 'A') === (i === 0) ? 1 : -1),
    )
    return {
      id: c.id,
      split: c.split,
      deltas,
      verdict: deltas.every((d) => d >= 2) ? 'win' : deltas.every((d) => d <= -2) ? 'loss' : 'tie',
    }
  })
  const count = (v: string, split?: string) =>
    results.filter((r) => r.verdict === v && (!split || r.split === split)).length
  const complete = count('unrun') === 0
  const checked = input.every((p) => {
    const a = p.incumbent,
      b = p.challenger
    return (
      p.disqualified === false &&
      a.games === b.games &&
      Number.isSafeInteger(a.games) &&
      a.games > 0 &&
      [a, b].every(
        (v) => Number.isSafeInteger(v.completed) && v.completed >= 0 && v.completed <= v.games,
      ) &&
      b.completed >= a.completed
    )
  })
  const advance =
    complete &&
    checked &&
    count('win', 'dev') >= 2 &&
    count('win') > count('loss') &&
    count('win', 'holdout') >= count('loss', 'holdout')
  return {
    results,
    wins: count('win'),
    losses: count('loss'),
    ties: count('tie'),
    complete,
    checked,
    advance,
  }
}
