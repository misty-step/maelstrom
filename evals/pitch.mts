// A single predeclared opening turn, without writing or painting cards.
import fs from 'node:fs'
import { provider } from '../src/director'
import { openStudio, designTurn } from '../src/studioAgent'
import { challenge } from './variety'
const [brief, dest, seed, arm = 'baseline'] = process.argv.slice(2)
if (
  !['baseline', 'challenge'].includes(arm) ||
  !brief ||
  !dest ||
  !process.env.NEON_KEY ||
  !/^\d+$/.test(seed) ||
  +seed > 4294967295
)
  throw Error('Supply NEON_KEY, a JSON array of player ideas, a new receipt path and an unsigned seed.')
const state = openStudio(JSON.parse(fs.readFileSync(brief, 'utf8')), +seed)
const fd = fs.openSync(dest, 'wx', 0o600)
const start = Date.now()
try {
  const ask = provider(process.env.NEON_KEY, state)
  await designTurn(state, arm === 'challenge' ? challenge(ask) : ask, [])
} catch (e) {
  state.error = e instanceof Error ? e.message.slice(0, 120) : 'Failed'
  process.exitCode = 1
} finally {
  fs.writeFileSync(fd, JSON.stringify({ elapsed: Date.now() - start, state }))
  fs.closeSync(fd)
}
