import { compileFile, validatePlan, type FileState } from './designFile'
import {
  invent,
  writeFile,
  review,
  remember,
  type Action,
  type Meter,
  type Ask,
  type Plan,
} from './director'
import { quality } from './quality'
import { simulate } from './simulation'
import { cleanIdeas, SCHOOLS, type World } from './world'
import type { Trace } from './trace'

export interface StudioState extends Meter {
  id: string
  seed: number
  ideas: string[]
  plan?: Plan
  rows: string[]
  round: number
  log: string[]
  revised: boolean
  inspection?: number[]
  error?: string
  turn: number
}
export function openStudio(
  ideas: string[],
  seed = crypto.getRandomValues(new Uint32Array(1))[0],
): StudioState {
  return {
    id: crypto.randomUUID(),
    seed,
    ideas: cleanIdeas(ideas),
    rows: [],
    log: [],
    round: 0,
    revised: false,
    turn: 0,
    calls: 0,
    nano: 0,
    unknown: 0,
  }
}
export function describeStudio(s: StudioState) {
  if (!s.plan) return 'Comparing worlds and ten draft strategies'
  if (s.rows.filter(Boolean).length < 120) return 'Designing cards, abilities and illustrations'
  return s.revised
    ? 'Testing the revised cards · Round ' + (s.round + 1)
    : 'Drafting, playing and reviewing the first edition'
}
export function applyEdit(s: StudioState, a: Action) {
  const edits = a.changes ?? []
  if (!Array.isArray(edits) || edits.length > 120) throw Error('Invalid edits')
  const next = s.rows.slice()
  for (const pair of edits) {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error('Use [slot, row] for each edit')
    const [n, v] = pair
    if (
      !Number.isInteger(n) ||
      n < 1 ||
      n > 124 ||
      n % 25 === 0 ||
      typeof v !== 'string' ||
      !v.trim() ||
      v.length > 860
    )
      throw Error('Unknown slot or row')
    next[n - 1 - Math.floor(n / 25)] = v
  }
  const p = { ...s.plan! }
  for (const k of ['event', 'reward', 'law', 'style'] as const) if (a[k]) p[k] = a[k]!
  if (JSON.stringify(p) === JSON.stringify(s.plan) && JSON.stringify(next) === JSON.stringify(s.rows))
    throw Error('Revision contained no change')
  s.plan = validatePlan(p)
  s.rows = next
  s.revised = true
  return edits.map(([n]) => n)
}
export function evidence(file: FileState, prior: World[], games: number, seed: number) {
  const { world, issues } = compileFile(file, prior)
  if (!world) return { feedback: { issues }, world, ok: false }
  const q = quality(world, prior)
  const sim = simulate(world, games, seed)
  const ok =
    !sim.failed &&
    !!sim.law.games &&
    q.scripted === 120 &&
    !q.repeatedNames &&
    !q.art.repeatedScenes &&
    !q.art.repeatedAssets &&
    q.uniquePlans === 10
  return { world, feedback: { simulation: sim, quality: q, issues }, ok }
}
// A turn reads just the current file, prior decisions and fresh tool results.
// Its checkpoint contains inert data. The only mutation tools are bounded edits
// and an explicit publish of the exact file that survived play.
export async function designTurn(s: StudioState, ask: Ask, prior: World[], trace?: Trace, games = 128) {
  const round = s.round
  s.turn++
  if (!s.plan) {
    const input = invent(s.ideas, prior.map(remember), s.seed)
    if (s.error) Object.assign(input, { validation: s.error })
    s.plan = validatePlan(await ask('Worlds · ' + s.turn, input, 14000))
    await trace?.step('World chosen', s.plan.decision, 'ok', s.plan.concepts)
    return
  }
  if (s.rows.filter(Boolean).length !== 120) {
    const missing = SCHOOLS.map((_, i) => i).filter((i) => !s.rows[i * 24])
    const written = await Promise.allSettled(
      missing.map(async (i) => {
        const out = (await ask(SCHOOLS[i] + ' · ' + s.turn, writeFile(s.plan!, i), 16000)) as {
          rows: string[]
        }
        if (
          !Array.isArray(out?.rows) ||
          out.rows.length !== 24 ||
          !out.rows.every((v) => typeof v === 'string' && !!v.trim() && v.length <= 860)
        )
          throw Error('Incomplete school')
        return { i, rows: out.rows }
      }),
    )
    for (const r of written)
      if (r.status === 'fulfilled')
        for (const [j, v] of r.value.rows.entries()) s.rows[r.value.i * 24 + j] = v
    if (s.rows.filter(Boolean).length < 120) {
      throw Error('Incomplete school')
    }
    return
  }
  const file = { ...s, plan: s.plan }
  const { world, feedback, ok } = evidence(file, prior, games, s.seed + round)
  const sim = feedback.simulation
  await trace?.step(
    'Playtest ' + (round + 1),
    sim
      ? sim.completed +
          ' of ' +
          sim.games +
          ' games completed across ' +
          sim.drafts +
          ' drafts. ' +
          sim.cards.cast +
          ' cards cast. ' +
          sim.law.choices +
          ' choices of reward.'
      : feedback.issues.length + ' card issues to repair.',
    ok ? 'ok' : 'invalid',
    sim
      ? [
          ...sim.warnings,
          'Turn count · median ' +
            sim.turns.median +
            ' · first seat won ' +
            sim.firstSeat.wins +
            ' of ' +
            sim.completed,
          'World rule · ' +
            sim.law.triggers +
            ' triggers in ' +
            sim.law.games +
            ' games · ' +
            sim.law.alternatives +
            ' alternate payouts',
          ...sim.pairs.map(
            (p) => p.lane + ' · ' + p.decks + ' decks · ' + p.wins + ' wins in ' + p.games + ' games',
          ),
          JSON.stringify(sim),
          JSON.stringify(feedback.quality),
        ]
      : feedback.issues.map((i) => i.slot + ' · ' + i.problem),
  )
  const printed = world?.cards
    .filter((c) => s.inspection?.includes(c.bell!) || c.invocation)
    .map((c) => [c.bell, c.text])
  const canPublish = ok && s.revised
  const request = review(
    s.plan,
    s.rows,
    { ...feedback, printed, canPublish, validation: s.error },
    s.log,
    round,
  )
  const pick = (await ask('Editor · ' + s.turn, request, 17000)) as Action
  if (!pick || typeof pick.note !== 'string' || !pick.note.trim() || pick.note.length > 1800)
    throw Error('Missing editorial note')
  delete s.error
  delete s.inspection
  s.round++
  let info: string[] = []
  switch (pick.tool) {
    case 'revise':
      info = ['Updated slots · ' + applyEdit(s, pick).join(', ')]
      break
    case 'inspect':
      if (
        !Array.isArray(pick.slots) ||
        !pick.slots.every((n) => Number.isInteger(n) && n > 0 && n <= 124 && n % 25)
      )
        throw Error('Inspect valid draft slots')
      s.inspection = pick.slots.slice(0, 120)
      break
    case 'playtest':
      break
    case 'publish':
      if (!canPublish || pick.changes?.length || pick.event || pick.law || pick.reward || pick.style)
        throw Error('Publish requires successful tests after a revision and no simultaneous edits')
      break
    default:
      throw Error('Invalid tool selection')
  }
  s.log.push(pick.tool + ' · ' + pick.note)
  await trace?.step('Tool · ' + pick.tool, pick.note, 'ok', info)
  if (pick.tool === 'publish') return world
}
export function exhausted(s: StudioState) {
  return (
    !!s.stopped || s.turn >= 10 || s.round >= 5 || s.calls >= 16 || s.unknown >= 4 || s.nano >= 2200000000
  )
}
