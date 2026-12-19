import { restore, reuseReviews } from './archive'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { client, gm, type Arm } from './cli'
import { design, type Check } from './design'
import { play } from './draft'
import { arms, compare, type Entry, type Review } from './judge'
import { report, type Run } from './report'

const [mode, path, ...options]: string[] = process.argv.slice(2)
if (
  !['live', 'judge', 'replay'].includes(mode) ||
  !path ||
  options.some((o) => !['A', 'B', 'C', '--allow-helium'].includes(o))
)
  throw Error('Usage: run.mts live|judge|replay DIRECTORY [A B C --allow-helium]')
const live = mode === 'live'
const selected = arms.filter((a) => options.includes(a))
if (live && (!selected.length || (selected.includes('C') && !options.includes('--allow-helium'))))
  throw Error('Select explicit arms; C requires prior authorization and --allow-helium')
process.umask(0o077)
const dir = resolve(path)
if (live && !existsSync(dir)) mkdirSync(dir, { mode: 0o700 })
const runs = {} as Record<Arm, Run>
const entries: Partial<Record<Arm, Entry>> = {}
const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
const archived = existsSync(join(dir, 'reviews.json'))
async function commission(a: Arm) {
  if (existsSync(join(dir, a + '-set.json'))) {
    if (live) throw Error('Already commissioned: ' + a)
    runs[a] = await restore(read(a + '-set.json'), a)
    entries[a] = runs[a].entry
    console.log(a, entries[a]?.world.name, 'archive verified')
    return
  }
  const { call, calls } = client(dir, live, !live || options.includes('--allow-helium'))
  const run: Run = (runs[a] = { checks: [], calls })
  if (
    !live &&
    !existsSync(join(dir, a + '-plan-0.json.started')) &&
    !existsSync(join(dir, a + '-plan-0.json'))
  ) {
    run.error = 'Not run'
    return
  }
  const ask = gm(a, call)
  try {
    const { world } = await design(ask, run.checks)
    const history = await play(world, ask, run.checks)
    entries[a] = run.entry = { world, history }
    console.log(a, world.name, history.length, 'turns')
  } catch (e) {
    run.error = (e as Error).message
    console.error(a, run.error)
    process.exitCode = 1
  }
}
await Promise.all((live ? selected : arms).map(commission))
if (!live) {
  const judge = client(dir, mode === 'judge')
  const checks: Check[] = []
  const reviews: Review[] = []
  let error
  try {
    await compare(
      entries,
      archived ? reuseReviews(read('reviews.json'), judge.calls, judge.call) : judge.call,
      checks,
      reviews,
    )
  } catch (e) {
    error = (e as Error).message
  }
  if (error || reviews.length !== 6) process.exitCode = 1
  const evidence = { runs, checks, reviews, judgeCalls: judge.calls, error }
  writeFileSync(join(dir, 'results.json'), JSON.stringify(evidence, null, 2))
  writeFileSync(join(dir, 'report.md'), report(runs, reviews, judge.calls, error))
  console.log(reviews.length, 'of 6 readings. Report:', join(dir, 'report.md'))
}
