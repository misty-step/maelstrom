import { CommissionError } from './commissionError'
import { inferProcess, processes } from './printing'
import { costLabel } from './rules'
import { session, type ToolName } from './studioTools'
import { compileFile, legendTypes, validatePlan, type FileState } from './designFile'
import {
  invent,
  inventSet,
  sceneGoal,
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
  format?: FileState['format']
  editionVersion?: 2
  requireLegends?: boolean
  sceneDirection?: 'subject'
  artVersion?: 2 | 3
  testSeed?: number
  previous?: { plan: Plan; rows: string[]; revised: boolean; report?: ReturnType<typeof snapshot> }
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
// The absence of a version on a saved job selects its original tool contract.
export function openSet(ideas: string[], seed?: number, version: 1 | 2 = 2): StudioState {
  return {
    ...openStudio(ideas, seed),
    format: 'authored',
    ...(version === 2 ? { editionVersion: version } : {}),
    requireLegends: true,
    sceneDirection: 'subject',
    artVersion: 3,
  }
}
export function applyEdit(s: StudioState, a: Action) {
  const edits = a.changes ?? []
  if (!Array.isArray(edits) || edits.length > 120) throw new CommissionError('Invalid edits')
  const next = s.rows.slice()
  for (const pair of edits) {
    if (!Array.isArray(pair) || pair.length !== 2)
      throw new CommissionError('Use [slot, row] for each edit')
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
      throw new CommissionError('Unknown slot or row')
    next[n - 1 - Math.floor(n / 25)] = v
  }
  const p = { ...s.plan! }
  if (p.families) {
    if (a.event !== undefined || a.reward !== undefined || a.story !== undefined)
      throw new CommissionError('Invalid world edit. Revise families instead.')
    if (a.families !== undefined) p.families = a.families
    if (a.hook !== undefined) p.hook = a.hook
    if (a.lanes !== undefined) p.lanes = a.lanes
  } else if (a.families || a.hook || a.lanes) throw new CommissionError('Invalid edit on an older set.')
  if (p.ruleOptions && (a.story !== undefined || a.event !== undefined || a.reward !== undefined)) {
    if (
      ((a.event && a.event !== p.event) || (a.reward && a.reward !== p.reward)) &&
      (!a.story || !a.lore)
    )
      throw new CommissionError('Missing new story and lore to match changed rule')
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
  if (a.process !== undefined) p.process = a.process
  if (a.spot !== undefined) p.spot = a.spot
  if (JSON.stringify(p) === JSON.stringify(s.plan) && JSON.stringify(next) === JSON.stringify(s.rows))
    throw new CommissionError('Revision contained no change')
  s.plan = validatePlan(p, false, s.format === 'authored', s.editionVersion)
  s.rows = next
  s.revised = true
  return edits.map(([n]) => n)
}
// Keep a compact comparison from the last test. The unredacted old file stays
// inside the checkpoint, outside the model prompt and outside the player feed.
function snapshot(sim: ReturnType<typeof simulate>) {
  return {
    seed: sim.seed,
    games: sim.completed,
    failed: sim.failed,
    turns: sim.turns.median,
    colorsWithoutMirrors: sim.colorsWithoutMirrors,
    mechanisms: sim.families.map((f) => ({
      name: f.name,
      games: f.games,
      slots: f.slots,
      top: f.busiestShare,
      remaining: f.withoutBusiest.games,
    })),
    choices: sim.pickTension.changed,
    cardsCast: sim.cards.cast,
    slow: sim.decisions.noCastByTurnSix,
    withoutDecks: sim.pairs.filter((p) => !p.decks).map((p) => p.lane),
  }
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
  if (file.plan.families) {
    for (const f of sim.families) {
      if (!f.commonSlots || f.slots < 2)
        issues.push({
          slot: f.busiestSlot ?? 0,
          problem:
            f.name +
            ' needs two sources seen in play, including a common. Check timing, cost, targets and enablers.',
        })
      if (f.withoutBusiest.failed)
        issues.push({ slot: f.busiestSlot ?? 0, problem: 'Replay failed. Check the simulation errors.' })
    }
    if (q.overlap.slice(1).some((o) => o.sameLaw && o.scriptPatterns === 120))
      issues.push({
        slot: 0,
        problem:
          'All ability patterns and shared triggers repeat a recent set. Change the actual decisions.',
      })
  }
  const ok =
    !issues.length &&
    !sim.failed &&
    (file.plan.families ? !!sim.families.length : !!sim.law.games) &&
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
  const authored = s.format === 'authored'
  const cards = authored || s.format === 'cards'
  s.memory ??= prior
    .slice(0, 2)
    .map(remember)
    .map((lens) =>
      cards
        ? {
            name: 'prior edition',
            process: lens.process,
            spot: lens.spot,
            rule: '',
            cast: [],
            patterns:
              lens.patterns ??
              (lens.mechanics ? [lens.mechanics.event + '.' + lens.mechanics.reward] : []),
          }
        : lens,
    )
  if (!s.plan) {
    const input = {
      ...(cards
        ? inventSet(s.ideas, s.seed, authored, s.artVersion, s.editionVersion)
        : invent(s.ideas, s.memory, s.seed)),
      session: session(s),
      printProcesses: processes,
    }
    if (s.error) Object.assign(input, { validation: s.error })
    const pitch = await ask(
      'Worlds · ' + s.turn,
      input,
      14000,
      [],
      [authored ? 'design_edition' : cards ? 'design_set' : 'design_world'],
    )
    const plan = validatePlan(
      cards ? { ...(pitch as object), event: 'cards', reward: 'cards' } : pitch,
      true,
      authored,
      s.editionVersion,
    )
    if (prior.some((w) => w.bellLaw?.event === plan.event && w.bellLaw?.reward === plan.reward))
      throw new CommissionError(
        'Invalid rule. Choose a different trigger and reward combination from recent tables.',
      )
    plan.process ??= inferProcess(plan.style, s.seed)
    s.plan = plan
    delete s.error
    await trace?.step('World chosen', s.plan.decision, 'ok', s.plan.concepts)
    return
  }
  // One chapter is a single durable tool call. Older partial jobs can have
  // holes after a lost request. Fill only a missing chapter in that case.
  const i = SCHOOLS.findIndex((_, i) => !s.rows[i * 24])
  if (i !== -1) {
    // Rotate responsibilities so no color always gets the land. Preserve saved requests.
    const highlight = legendTypes[(s.seed + i) % SCHOOLS.length] ?? 'Creature'
    const chapter = {
      ...(authored && s.requireLegends
        ? {
            highlight: `Write a rare or mythic Legendary ${highlight} in rows 19–22. Make it a unique part of this world. Reward a specific strategy supported at common with a distinct repeatable ability. Price the payoff for limited play; on a land, make it compete with using the land for mana.`,
          }
        : {}),
      ...writeFile(
        s.plan,
        i,
        s.rows.filter(Boolean),
        s.sceneDirection,
        authored,
        authored && s.artVersion ? s.seed : undefined,
        s.artVersion,
      ),
      session: session(s),
    }
    const out = (await ask(
      SCHOOLS[i] + ' · ' + s.turn,
      chapter,
      16000,
      [],
      ['write_cards'],
      s.sceneDirection ? sceneGoal : undefined,
    )) as {
      rows: string[]
      note?: string
    }
    if (
      !Array.isArray(out?.rows) ||
      out.rows.length !== 24 ||
      !out.rows.every((v) => typeof v === 'string' && !!v.trim() && v.length <= 860)
    )
      throw new CommissionError('Incomplete school')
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
  const { world, feedback, ok } = evidence(
    file,
    prior,
    games ?? (final ? 512 : 256),
    cards ? (s.testSeed ?? s.seed) : s.seed + round,
  )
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
          (cards
            ? sim.families.reduce((n, f) => n + f.triggers, 0) + ' card abilities observed.'
            : sim.law.choices + ' choices of reward.')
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
          ...(cards
            ? sim.families.map(
                (f) =>
                  f.name +
                  ' · ' +
                  f.packs +
                  '/' +
                  sim.packs +
                  ' packs · ' +
                  f.slots +
                  ' sources in play · without leading abilities ' +
                  f.withoutBusiest.games +
                  ' games vs ' +
                  f.withoutBusiest.baselineGames +
                  ' before',
              )
            : [
                'World rule · ' +
                  sim.law.triggers +
                  ' triggers in ' +
                  sim.law.games +
                  ' games · ' +
                  sim.law.alternatives +
                  ' alternate payouts',
              ]),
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
      ...(cards && sim
        ? {
            beforeRevision: s.previous?.report,
            commonSupport: world?.cards
              .filter((c) => c.rarity === 'common')
              .map((c) => [c.bell, c.lanes?.[0], c.script?.rules.map((r) => r.when)]),
            simulation: {
              ...sim,
              law: undefined,
              // Single-card win rates mainly measure the decks that took them.
              // Include them only when the editor asks for another sample.
              cards:
                s.testSeed === undefined
                  ? { ...sim.cards, highestDeckWinRates: undefined, lowestDeckWinRates: undefined }
                  : sim.cards,
              families: sim.families.map((f) => ({ ...f, bySlot: f.bySlot.slice(0, 4) })),
            },
          }
        : {}),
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
    authored,
    s.editionVersion,
  )
  const allowed: ToolName[] = final
    ? ['publish', 'decline']
    : [
        cards ? 'refine' : 'revise',
        'inspect',
        'playtest',
        ...(canPublish ? ['publish' as const] : []),
        ...(cards && s.previous && (s.previous.revised || round < 4) ? ['restore' as const] : []),
      ]
  const pick = (await ask(
    'Editor · ' + s.turn,
    { ...request, session: session(s) },
    17000,
    [],
    allowed,
  )) as Action
  if (!pick || typeof pick.note !== 'string' || !pick.note.trim() || pick.note.length > 1800)
    throw new CommissionError('Missing editorial note')
  if (final && pick.tool !== 'publish' && pick.tool !== 'decline')
    throw new CommissionError('Invalid final decision')
  delete s.error
  delete s.inspection
  s.round++
  let info: string[] = []
  switch (pick.tool) {
    case 'refine': {
      if (!cards || !pick.lanes) throw new CommissionError('Missing verified draft tips')
      const before = {
        plan: s.plan,
        rows: s.rows,
        revised: s.revised,
        report: sim ? snapshot(sim) : undefined,
      }
      info = ['Updated slots · ' + applyEdit(s, pick).join(', ')]
      s.previous = before
      break
    }
    case 'restore': {
      if (!s.previous || !allowed.includes('restore')) throw new CommissionError('Invalid restore')
      const { plan, rows, revised, report } = s.previous
      Object.assign(s, { plan, rows, revised, testSeed: report?.seed })
      delete s.previous
      break
    }
    case 'revise':
      if (cards) throw new CommissionError('Use refine for this set')
      info = ['Updated slots · ' + applyEdit(s, pick).join(', ')]
      break
    case 'inspect':
      if (
        !Array.isArray(pick.slots) ||
        !pick.slots.every((n) => Number.isInteger(n) && n > 0 && n <= 124 && n % 25)
      )
        throw new CommissionError('Inspect valid draft slots')
      s.inspection = pick.slots.slice(0, 120)
      break
    case 'playtest':
      if (cards) s.testSeed = s.seed + s.round
      break
    case 'decline':
      s.declined = true
      break
    case 'publish':
      if (
        !canPublish ||
        pick.changes?.length ||
        pick.families ||
        pick.hook ||
        pick.lanes ||
        pick.event ||
        pick.law ||
        pick.reward ||
        pick.style ||
        pick.process !== undefined ||
        pick.spot !== undefined ||
        pick.story ||
        pick.lore
      )
        throw new CommissionError(
          'Publish requires successful tests after a revision and no simultaneous edits',
        )
      break
    default:
      throw new CommissionError('Invalid tool selection')
  }
  if (pick.tool === 'publish') {
    if (cards && world) {
      // Never show this stream while revising. Noise in win rates cannot block
      // a set. A real engine failure must be repaired or the job must stop.
      const check = simulate(world, games ?? 128, (s.seed ^ 0x9e3779b9) >>> 0)
      const failed = check.failed || check.families.some((f) => f.withoutBusiest.failed)
      await trace?.step(
        'Independent pod check',
        check.completed + ' of ' + check.games + ' games completed.',
        failed ? 'invalid' : 'ok',
        [JSON.stringify(snapshot(check))],
      )
      if (failed) {
        s.log.push('Check failed · ' + (check.failures[0]?.reason ?? 'A replay failed'))
        s.revised = false
        s.error = 'Independent games failed. Repair the design before publishing.'
        if (final) s.declined = true
        return
      }
    }
    delete s.previous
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
