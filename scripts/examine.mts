// Inspect a private design checkpoint without calling either provider.
import fs from 'node:fs'
import { compileFile } from '../src/designFile'
import { quality } from '../src/quality'
import { simulate } from '../src/simulation'
import type { World } from '../src/world'
const [games = '1024', seed = '90741', ...paths] = process.argv.slice(2)
if (!paths.length) throw Error('Supply games, seed and at least one checkpoint or receipt path')
const earlier: World[] = []
for (const path of paths) {
  const f = JSON.parse(fs.readFileSync(path, 'utf8'))
  const input = f.entry?.world ?? f.world ?? (f.cards ? f : null)
  const { world, issues } = input ? { world: input, issues: [] } : compileFile(f)
  if (!world) {
    console.log(JSON.stringify({ path, issues }))
    continue
  }
  const sim = simulate(world, Number(games), Number(seed))
  const q = quality(world, earlier)
  console.log(JSON.stringify({ path, title: world.name, law: world.ruleName, sim, q }))
  earlier.unshift(world)
}
