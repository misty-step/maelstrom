import { readdirSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
function nearMiss(v) {
  if (typeof v === 'number') return v + 1
  if (typeof v === 'boolean') return !v
  if (typeof v === 'string') return v + ' again'
  if (Array.isArray(v)) return v.length ? [nearMiss(v[0]), ...v.slice(1)] : [1]
  const first = Object.keys(v)[0]
  return first === undefined ? { extra: true } : { ...v, [first]: nearMiss(v[first]) }
}
const files = readdirSync('sets')
  .filter((f) => f.endsWith('.ts'))
  .sort()
assert(files.length, 'No set examples found')
const rows = []
mkdirSync('.local', { recursive: true })
await build({
  entryPoints: ['contract.ts'],
  platform: 'node',
  bundle: true,
  format: 'esm',
  outfile: '.local/contract.mjs',
})
const { runExample } = await import('./.local/contract.mjs')
for (const [i, name] of files.entries()) {
  const outfile = './.local/case-' + i + '.mjs'
  await build({ entryPoints: ['sets/' + name], platform: 'node', bundle: true, format: 'esm', outfile })
  const examples = (await import(outfile)).default
  assert(Array.isArray(examples) && examples.length, 'Missing examples for ' + name)
  for (const example of examples) {
    const row = runExample(example)
    assert(!rows.some((r) => r.set === row.set && r.card === row.card && r.scenario === row.scenario))
    rows.push(row)
    console.log(row.card, row.ok ? 'matched' : row.checks.filter((c) => !c.ok))
    assert.deepEqual(runExample(example), row)
    // Mutate one observation at a time, keeping its shape. Check omissions too.
    const observed = example.observe()
    for (const key of Object.keys(observed)) {
      const altered = { ...observed, [key]: nearMiss(observed[key]) }
      assert(!runExample({ ...example, observe: () => altered }).ok)
      delete altered[key]
      assert(!runExample({ ...example, observe: () => altered }).ok)
    }
  }
}
if (process.argv.includes('--check'))
  assert.deepEqual(rows, JSON.parse(readFileSync('sets.json', 'utf8')))
else writeFileSync('sets.json', JSON.stringify(rows, null, 2) + '\n')
if (rows.some((r) => !r.ok)) process.exitCode = 1
