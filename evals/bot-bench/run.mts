import { createOpenRouterDecisionsClient } from './client'
import { auditBenchmarkResults, writeBenchmarkOutputs } from './report'
import { DEFAULT_BENCH_SEED, runBenchmark } from './runner'

function parseArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag)
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback
}

async function main() {
  const cmd = process.argv[2] ?? 'help'
  if (cmd === 'live') {
    const totalGames = Number(parseArg('--games', '36'))
    const seed = Number(parseArg('--seed', String(DEFAULT_BENCH_SEED)))
    const outDir = parseArg('--out', 'evals/bot-bench/results')
    const client = createOpenRouterDecisionsClient()
    const output = await runBenchmark({
      totalGames,
      seed,
      client,
      onProgress: (msg) => console.log(`[bot-bench] ${msg}`),
    })
    writeBenchmarkOutputs(outDir, output)
    const audit = await auditBenchmarkResults(outDir)
    console.log('\n=== VERDICT ===')
    console.log(output.summary.verdict.recommendation, '—', output.summary.verdict.headline)
    for (const r of output.summary.verdict.rationale) console.log(' ', r)
    console.log('\n=== AUDIT ===')
    for (const c of audit.checks) console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`)
    if (!audit.ok) process.exit(1)
    return
  }

  if (cmd === 'audit') {
    const outDir = process.argv[3] ?? 'evals/bot-bench/results'
    const audit = await auditBenchmarkResults(outDir)
    for (const c of audit.checks) console.log(`[${c.pass ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`)
    if (!audit.ok) process.exit(1)
    return
  }

  console.log(`Usage:
  node --import tsx evals/bot-bench/run.mts live [--games 36] [--seed 20261220] [--out evals/bot-bench/results]
  node --import tsx evals/bot-bench/run.mts audit [evals/bot-bench/results]`)
}

await main()
