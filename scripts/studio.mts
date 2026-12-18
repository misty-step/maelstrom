import { parseArgs, isDeepStrictEqual } from 'node:util'
import { readFileSync, writeFileSync, mkdirSync, realpathSync, existsSync } from 'node:fs'
import { join, resolve, dirname, sep } from 'node:path'
import assert from 'node:assert/strict'
import { commission, checkReceipt } from './studio/commission.mts'
import { proofData, buildProof } from './edition-proof.mts'
import { traceReport } from './studio/trace.mts'
import { evaluate, pigments, standardSeeds, versions } from './studio/study.mts'
import { render, type Review } from './studio/report.mts'
import type { Entry, LedgerItem } from '../src/ledger'

const usage = `Use a new private directory outside the checkout for each trial.
  npm run studio -- new DIR --studio-funds "Your idea"  (one live commission)
  npm run studio -- collect DIR                        (resume this table only)
  npm run studio -- review DIR [--against OTHER_DIR]   (offline)
  npm run studio -- study DIR                        (offline, failed visual review only)
  npm run studio -- trace DIR                         (offline, including failed sets)
Options: --games 1024 per seed, --seeds 172026,172027,172028,172029, --out PATH for a new report directory.
Only new and collect sign in. New and collect automatically review the completed edition.`
const read = (dir: string, file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
function outside(path: string) {
  const root = realpathSync(join(import.meta.dirname, '..'))
  const base = realpathSync(existsSync(path) ? path : dirname(path))
  assert(base !== root && !base.startsWith(root + sep), 'Keep private trials outside the checkout')
}
export function validateTrial(
  entry: Entry,
  world: ReturnType<typeof proofData>['world'],
  item?: LedgerItem,
  incomplete = false,
) {
  assert(isDeepStrictEqual(entry.world, world), 'Trace and edition do not match')
  const count = incomplete ? 5 : 6
  const agent = traceReport(entry)
  const { writing, art, turns } = agent
  const calls = turns.filter((t) => t.service)
  assert(!writing.missing && !art.missing, 'Unknown spend in trace')
  assert(
    calls.every((t) => t.status !== 'open' && t.model && t.seconds !== null),
    'Incomplete trace',
  )
  assert(
    entry.sheets.length === count &&
      new Set(entry.sheets.map((s) => s.sheet)).size === count &&
      entry.sheets.every((s) => s.result === 'ready') &&
      art.calls === count,
    'Missing delivered art',
  )
  const expected = Math.max(...entry.steps.map((s) => s.request.expected ?? 0))
  if (incomplete) {
    assert(item, 'Failed study requires the original receipt')
    const last = calls.at(-1)
    assert(
      last?.stage === 'Visual review' && last.status === 'invalid',
      'Expected a failed visual review',
    )
  }
  assert.equal(
    writing.calls,
    expected + Number(incomplete),
    'Writing calls do not match the recorded handoff',
  )
  const chosen = calls.filter((t) => t.status === 'ok').map((t) => t.choice)
  assert(
    chosen.includes(world.design?.independentArt ? 'design_edition' : 'design_set') &&
      chosen.filter((t) => t === 'write_cards').length >= 5 &&
      chosen.includes('publish') &&
      chosen.includes('inspect_proofs') === !incomplete,
    'Missing design, writing, publishing or proof review call',
  )
  if (item) {
    checkReceipt(item, incomplete)
    assert(
      (incomplete ? item.id === item.generation && item.seed === world.seed : item.id === world.id) &&
        item.calls === calls.length &&
        item.artCalls === art.calls &&
        item.art === art.nano &&
        item.writing === writing.nano &&
        item.input === writing.input &&
        item.output === writing.output,
      'Receipt disagrees with edition or trace',
    )
  }
  return agent
}

export async function main(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      'studio-funds': { type: 'boolean' },
      games: { type: 'string' },
      seeds: { type: 'string' },
      against: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help || !args.length) return console.log(usage)
  const [command, path, idea] = positionals
  assert(
    ['new', 'collect', 'review', 'study', 'trace'].includes(command) &&
      path &&
      positionals.length === (command === 'new' ? 3 : 2),
    usage,
  )
  assert(
    (command === 'new') === Boolean(values['studio-funds']),
    'Use --studio-funds only with new. This authorizes one paid set.',
  )
  const dir = resolve(path)
  if (command === 'trace') {
    console.log(JSON.stringify(traceReport(read(dir, 'detail.json')), null, 2))
    return
  }
  const games = Number(values.games ?? 1024)
  const seeds =
    values.seeds === undefined
      ? standardSeeds
      : values.seeds.split(',').map((n) => (/^\d+$/.test(n) ? Number(n) : NaN))
  assert(
    games > 0 && games <= 10000 && games % 16 === 0,
    'Use a positive multiple of 16 games up to 10000',
  )
  assert(
    seeds.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff) &&
      new Set(seeds).size === seeds.length,
    'Use distinct unsigned 32-bit seeds',
  )
  outside(dir)
  const out = values.out
    ? resolve(values.out)
    : join(dir, 'review-' + new Date().toISOString().replaceAll(':', '-'))
  if (values.out) outside(out)
  assert(!existsSync(out), 'Report directory already exists')
  const prior = values.against ? proofData(resolve(values.against), '') : undefined
  const incomplete = command === 'study'
  if (command === 'new' || command === 'collect') await commission(dir, idea)
  const entry: Entry = read(dir, 'detail.json')
  const proof = proofData(dir, '', '', incomplete)
  const { world } = proof
  const agent = validateTrial(
    entry,
    world,
    existsSync(join(dir, 'receipt.json')) ? read(dir, 'receipt.json') : undefined,
    incomplete,
  )
  const edition = buildProof(dir, world.ideas.join(' '), '', incomplete)
  const art = await pigments(dir, proof)
  console.log('Playing', games * seeds.length, 'games per edition across', seeds.length, 'seeds')
  const study = evaluate(world, seeds, games, prior ? [prior.world] : [])
  const review: Review = { agent, study, art, versions: versions(entry, study) }
  if (prior) {
    const compare = evaluate(prior.world, seeds, games)
    const { same, chance } = await pigments(resolve(values.against!), prior)
    review.prior = { world: compare.world, colors: compare.colors, art: { same, chance }, seeds, games }
  }
  const html = render(dir, proof, entry, review)
  mkdirSync(out, { mode: 0o700 })
  for (const [file, data] of [
    ['Edition.html', edition],
    ['evidence.json', JSON.stringify(review)],
    ['index.html', html],
  ]) {
    writeFileSync(join(out, file), data, { flag: 'wx', mode: 0o600 })
  }
  console.log(world.name, study.colors.map((c) => c.name + ' ' + c.points + '/' + c.games).join(' · '))
  console.log(
    incomplete ? 'Unpublished study · Visual review failed' : 'Private review',
    join(out, 'index.html'),
  )
}
if (import.meta.main) {
  process.umask(0o077)
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    console.error('Studio trial stopped.', error instanceof Error ? error.message : 'Unknown error')
    process.exitCode = 1
  }
}
