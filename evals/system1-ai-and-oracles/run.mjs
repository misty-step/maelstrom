import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
const entry = process.argv[2]
if (!['audit', 'positions', 'tournament', 'stress', 'fast', 'verify'].includes(entry))
  throw Error('Choose a lab entry point')
mkdirSync('.local', { recursive: true })
const outfile = '.local/' + entry + '.mjs'
await build({ entryPoints: [entry + '.ts'], platform: 'node', bundle: true, format: 'esm', outfile })
await import('./' + outfile)
