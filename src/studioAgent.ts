import { costLabel } from './rules'
import { session } from './studioTools'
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
  type Lens,
} from './director'
import { quality } from './quality'
import { simulate } from './simulation'
import { cleanIdeas, SCHOOLS, type World } from './world'
import type { Trace } from './trace'

export interface StudioState extends Meter {
  id: string
  seed: number
  ideas: string[]
  memory?: Lens[]
  plan?: Plan
  rows: string[]
  round: number
  log: string[]
  revised: boolean
  declined?: boolean
  inspection?: number[]
  tests?: { round: number; duels: number; drafts: number }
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
  if (p.ruleOptions && (a.story !== undefined || a.event !== undefined || a.reward !== undefined)) {
    if (
      ((a.event && a.event !== p.event) || (a.reward && a.reward !== p.reward)) &&
      (!a.story || !a.lore)
    )
      throw Error('Missing new story and lore to match changed rule')
    const target =
      p.ruleOptions.find((o) => o.event === a.event) ?? p.ruleOptions.find((o) => o.event === p.event)
    if (a.story) p.decision = a.story
    p.ruleOptions = p.ruleOptions.map((o) =>
      o === target
        ? { event: a.event ?? p.event, reward: a.reward ?? p.reward, story: a.story ?? o.story }
        : o,
    )
  }
  for (const k of ['event', 'reward', 'law', 'style', 'lore'] as const) if (a[k]) p[k] = a[k]!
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
  if (file.plan.ruleOptions && q.overlap.slice(1).some((match) => match.sameLaw))
    issues.push({
      slot: 0,
      problem: 'This trigger and payoff repeat a recent set. Change the rule and story.',
    })
  const ok =
    !issues.length &&
    !sim.failed &&
    !!sim.law.games &&
    (!file.plan.ruleOptions || sim.law.commonChoiceGames > 0) &&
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
export async function designTurn(
  s: StudioState,
  ask: Ask,
  prior: World[],
  trace?: Trace,
  games?: number,
) {
  const round = s.round
  s.turn++
  s.memory ??= prior.slice(0, 2).map(remember)
  if (!s.plan) {
    const input = { ...invent(s.ideas, s.memory, s.seed), session: session(s) }
    if (s.error) Object.assign(input, { validation: s.error })
    const plan = validatePlan(await ask('Worlds · ' + s.turn, input, 14000, [], ['design_world']), true)
    if (prior.some((w) => w.bellLaw?.event === plan.event && w.bellLaw?.reward === plan.reward))
      throw Error('Invalid rule. Choose a different trigger and reward combination from recent tables.')
    s.plan = plan
    delete s.error
    await trace?.step('World chosen', s.plan.decision, 'ok', s.plan.concepts)
    return
  }
  // One chapter is a single durable tool call. Older partial jobs can have
  // holes after a lost request. Fill only a missing chapter in that case.
  const i = SCHOOLS.findIndex((_, i) => !s.rows[i * 24])
  if (i !== -1) {
    const chapter = { ...writeFile(s.plan, i, s.rows.filter(Boolean)), session: session(s) }
    const out = (await ask(SCHOOLS[i] + ' · ' + s.turn, chapter, 16000, [], ['write_cards'])) as {
      rows: string[]
      note?: string
    }
    if (
      !Array.isArray(out?.rows) ||
      out.rows.length !== 24 ||
      !out.rows.every((v) => typeof v === 'string' && !!v.trim() && v.length <= 860)
    )
      throw Error('Incomplete school')
    for (const [j, row] of out.rows.entries()) s.rows[i * 24 + j] = row
    delete s.error
    const summary = chapter.color + ' · ' + (out.note || '24 cards written')
    s.log.push(summary)
    await trace?.step('Tool · write_cards', summary, 'ok')
    return
  }
  const file = { ...s, plan: s.plan }
  // The last edit still needs an independent test and a decision. Never let
  // a last-minute revision silently exhaust the review budget or auto-publish.
  const final = round >= 5
  const { world, feedback, ok } = evidence(file, prior, games ?? (final ? 512 : 256), s.seed + round)
  const sim = feedback.simulation
  if (sim) s.tests = { round: round + 1, duels: sim.completed, drafts: sim.drafts }
  else delete s.tests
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
    .map((c) =>
      s.inspection?.includes(c.bell!)
        ? {
            slot: c.bell,
            name: c.name,
            cost: costLabel(c),
            type: c.subtype,
            stats: c.kind === 'creature' ? c.power + '/' + c.health : undefined,
            text: c.text,
            scene: c.subject,
          }
        : [c.bell, c.text],
    )
  const canPublish = ok && s.revised
  if (final && !canPublish) {
    s.declined = true
    await trace?.step('Final review', 'The last revision failed the publication checks.', 'invalid')
    return
  }
  const request = review(
    s.plan,
    s.rows,
    {
      ...feedback,
      printed,
      canPublish,
      validation: s.error,
      ...(s.plan.ruleOptions
        ? {
            ideas: s.ideas,
            requirements:
              'Fix every compiler issue. At least one simulated game must offer a real alternate reward from a common. Reconsider low support at common, narrow menus and similar prior editions.',
          }
        : {}),
    },
    s.log,
    round,
  )
  const pick = (await ask(
    'Editor · ' + s.turn,
    { ...request, session: session(s) },
    17000,
    [],
    final
      ? ['publish', 'decline']
      : canPublish
        ? ['revise', 'inspect', 'playtest', 'publish']
        : ['revise', 'inspect', 'playtest'],
  )) as Action
  if (!pick || typeof pick.note !== 'string' || !pick.note.trim() || pick.note.length > 1800)
    throw Error('Missing editorial note')
  if (final && pick.tool !== 'publish' && pick.tool !== 'decline') throw Error('Invalid final decision')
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
    case 'decline':
      s.declined = true
      break
    case 'publish':
      if (
        !canPublish ||
        pick.changes?.length ||
        pick.event ||
        pick.law ||
        pick.reward ||
        pick.style ||
        pick.story ||
        pick.lore
      )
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
    !!s.stopped ||
    !!s.declined ||
    s.turn >= 15 ||
    s.round >= 6 ||
    s.calls >= 16 ||
    s.unknown >= 4 ||
    s.nano >= 2200000000
  )
}
