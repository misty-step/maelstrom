// Run one billed, writing-only trial. The caller owns a provider-capped key.
// Never give the designer access to this process, the rubric or other trials.
import fs from 'node:fs'
import { challenge } from './variety'
import { provider, goal } from '../src/director'
import { openStudio, openSet, designTurn, exhausted } from '../src/studioAgent'
import { validatePlan } from '../src/designFile'
import { quality } from '../src/quality'
import { simulate } from '../src/simulation'
const [brief, out, pitch] = process.argv.slice(2)
const key = process.env.NEON_KEY
if (!key || !brief || !out)
  throw Error('Supply NEON_KEY, path to JSON player ideas array and fresh output directory.')
fs.mkdirSync(out, { mode: 0o700 })
const save = (name: string, x: unknown) =>
  fs.writeFileSync(out + '/' + name + '.json', JSON.stringify(x), { mode: 0o600, flag: 'wx' })
const s = (pitch || process.env.PITCH_VARIANT ? openStudio : openSet)(
  JSON.parse(fs.readFileSync(brief, 'utf8')),
  2505695731,
)
if (pitch) {
  const receipt = JSON.parse(fs.readFileSync(pitch, 'utf8'))
  s.plan = validatePlan(JSON.parse(receipt.content))
  s.turn = s.calls = 1
  s.nano = Math.round(receipt.usage.cost * 1e9)
  save('initial', receipt)
}
const standard = provider(key, s, undefined, goal, (stage, x) => save(s.turn + '-' + stage, x))
if (pitch && process.env.PITCH_VARIANT === 'challenge') throw Error('Challenge requires a fresh opening.')
const ask = process.env.PITCH_VARIANT === 'challenge' ? challenge(standard) : standard
const started = Date.now()
while (!exhausted(s)) {
  try {
    const w = await designTurn(s, ask, [])
    save('turn' + s.turn, s)
    console.log(s.turn, s.calls, s.nano / 1e9, s.plan?.name, s.log.at(-1)?.slice(0, 180))
    if (w) {
      const sim = simulate(w, 512, s.seed)
      save('result', {
        world: w,
        sim,
        quality: quality(w),
        meter: { cost: s.nano / 1e9, calls: s.calls, unknown: s.unknown },
        elapsed: Date.now() - started,
      })
      console.log('Released', w.name, sim.completed)
      process.exit(0)
    }
  } catch (e) {
    s.error = e instanceof Error ? e.message.slice(0, 120) : 'Failed'
    console.log(s.turn, s.error, s.calls, s.nano / 1e9)
    save('error' + s.turn, s)
  }
}
throw Error('Exhausted')
