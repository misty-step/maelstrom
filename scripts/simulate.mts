import { readFileSync } from 'node:fs'
import { simulate } from '../src/simulation'
import { bellWorld } from '../src/bellSet'

// Usage: node --import tsx scripts/simulate.mts [world.json|-|bell] [games] [seed]
const [file = 'bell', games = '20', seed = '491'] = process.argv.slice(2)
const data = file === 'bell' ? bellWorld() : JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8'))
const result = simulate(data.entry?.world ?? data.world ?? data, Number(games), Number(seed))
console.log(JSON.stringify(result, null, 2))
if (result.failed) process.exitCode = 1
