import { writeFileSync } from 'node:fs'
import { run } from './oracles'
const { ledger, gaps, specimens } = run()
const failed = ledger.filter((row) => !row.ok)
const broken = specimens.filter((s) => s.checks.some((c) => !c.ok))
console.log({
  recipes: ledger.length,
  checks: ledger.flatMap((row) => row.checks).length,
  failed: failed.length,
  cards: specimens.length,
  cardChecks: specimens.flatMap((s) => s.checks).length,
  failedCards: broken.length,
})
for (const r of [...failed, ...broken, ...gaps]) {
  for (const c of r.checks.filter((c) => !c.ok)) {
    console.log('card' in r ? r.card : r.text, c.label, 'expected', c.want, 'observed', c.got)
  }
}
writeFileSync('audit.json', JSON.stringify({ ledger, gaps, specimens }) + '\n')
if (failed.length || broken.length) process.exitCode = 1
