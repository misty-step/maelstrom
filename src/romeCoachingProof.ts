import armAObs from '../evals/gm-rome-bench/observations/A-set.json'
import armBObs from '../evals/gm-rome-bench/observations/B-set.json'
import armCObs from '../evals/gm-rome-bench/observations/C-set.json'
import groundedSnapshot from './romeGroundedSnapshot.json'
import { compileFile, validatePlan } from './designFile'
import type { Plan } from './director'
import {
  auditDraftAdvice,
  canonicalCard,
  canonicalMechanics,
  canonicalTokens,
  type CanonicalCard,
  type CanonicalMechanic,
  type CanonicalToken,
  type DraftTurnInput,
  type RuleViolation,
} from './draftCoaching'
import type { Card, World } from './world'

export type RomeArmId = 'A' | 'B' | 'C'
export type SpotlightId = 'demagogue' | 'go-home' | 'tithe-warden'

type RawHistoryBeat = {
  turn: number
  offered: number[]
  pick: number
  wildcard?: string
  story: string
  advice: string
  callback: number | null
  card: string
}

type RawObservation = {
  file: { plan: unknown; rows: string[]; seed: number; ideas: string[] }
  history: RawHistoryBeat[]
}

type GroundedArmData = {
  world: string
  medianMs: number | null
  p95Ms: number | null
  history: RawHistoryBeat[]
}

const OBSERVATIONS: Record<RomeArmId, RawObservation> = {
  A: armAObs as RawObservation,
  B: armBObs as RawObservation,
  C: armCObs as RawObservation,
}

const GROUNDED = groundedSnapshot as Record<RomeArmId, GroundedArmData>

const ARM_LABELS: Record<RomeArmId, string> = {
  A: 'Ides of the Republic',
  B: 'Rome Divided',
  C: 'The Sundered Laurel',
}

const compiledCache = new Map<RomeArmId, World>()

export function compileRomeArm(arm: RomeArmId): World {
  const cached = compiledCache.get(arm)
  if (cached) return cached
  const { file } = OBSERVATIONS[arm]
  const validated = validatePlan({ ...(file.plan as Plan), event: 'cards', reward: 'cards' }, false, true)
  const { world, issues } = compileFile({
    format: 'authored',
    artVersion: 3,
    plan: validated,
    rows: file.rows,
    id: `rome-${arm.toLowerCase()}`,
    seed: file.seed,
    ideas: file.ideas,
  })
  if (!world || issues.length) {
    throw Error(`Could not compile Ancient Rome set ${arm}: ${JSON.stringify(issues)}`)
  }
  compiledCache.set(arm, world)
  return world
}

function buildTurnInput(world: World, history: RawHistoryBeat[], turn: number): DraftTurnInput {
  const byBell = new Map(world.cards.map((c) => [c.bell!, c]))
  const current = history.find((h) => h.turn === turn)
  if (!current) throw Error(`Missing turn ${turn} in ${world.name}`)
  return {
    turn: current.turn,
    picked: byBell.get(current.pick)!,
    drafted: history
      .filter((h) => h.turn < turn)
      .map((h) => ({ turn: h.turn, card: byBell.get(h.pick)! })),
    pack: current.offered.map((bell) => byBell.get(bell)!),
    history: history.filter((h) => h.turn < turn),
    wildcard: current.wildcard,
  }
}

export type SpotlightConfig = {
  id: SpotlightId
  arm: RomeArmId
  turn: number
  title: string
  ruleFocus: string
  suggestedQuestion: string
  relatedCardNames: string[]
}

export const ROME_SPOTLIGHTS: readonly SpotlightConfig[] = [
  {
    id: 'demagogue',
    arm: 'A',
    turn: 10,
    title: 'Demagogue & Bread Line',
    ruleFocus:
      'Acclaim triggers when any creature token enters under your control while you control at least three creatures—Augural Sparrows count just like Citizens.',
    suggestedQuestion: 'Do the two Augural Sparrows from Bread Line trigger Demagogue’s Acclaim?',
    relatedCardNames: ['Bread Line', 'Demagogue'],
  },
  {
    id: 'go-home',
    arm: 'B',
    turn: 2,
    title: 'Go Home & Wellside Midwife',
    ruleFocus:
      'Go Home only returns target creature an opponent controls to its owner’s hand—it cannot bounce or replay your own Wellside Midwife.',
    suggestedQuestion: 'Can I use Turn 1’s Go Home to bounce my own Wellside Midwife and gain 2 life again?',
    relatedCardNames: ['Wellside Midwife', 'Go Home'],
  },
  {
    id: 'tithe-warden',
    arm: 'C',
    turn: 12,
    title: 'Tithe Warden',
    ruleFocus:
      'Tithe Warden costs 2 generic plus 1 black AND 1 white (2BW)—every colored mana symbol is required, never hybrid mana.',
    suggestedQuestion: 'Is Tithe Warden hybrid mana, or do I need both black and white lands to cast it?',
    relatedCardNames: ['Tithe Warden'],
  },
] as const

export function getRomeSpotlightContext(id: string): {
  config: SpotlightConfig
  world: World
  input: DraftTurnInput
  relatedCards: CanonicalCard[]
  mechanics: CanonicalMechanic[]
  tokens: CanonicalToken[]
} | null {
  const config = ROME_SPOTLIGHTS.find((s) => s.id === id)
  if (!config) return null
  const world = compileRomeArm(config.arm)
  const history = GROUNDED[config.arm].history
  const input = buildTurnInput(world, history, config.turn)
  const byName = new Map(world.cards.map((c) => [c.name, c]))
  const relatedCards = config.relatedCardNames
    .map((name) => byName.get(name))
    .filter((c): c is Card => !!c)
    .map((c) => canonicalCard(c, world))
  return {
    config,
    world,
    input,
    relatedCards,
    mechanics: canonicalMechanics(world),
    tokens: canonicalTokens(world),
  }
}

export type AuditedTurnView = {
  turn: number
  card: string
  wildcard: string | null
  callback: number | null
  baselineAdvice: string
  baselineViolations: RuleViolation[]
  groundedStory: string
  groundedAdvice: string
  groundedViolations: RuleViolation[]
}

export type RomeSetAudit = {
  arm: RomeArmId
  name: string
  lore: string
  mechanics: CanonicalMechanic[]
  tokens: CanonicalToken[]
  picksChecked: number
  baselineViolations: number
  groundedViolations: number
  medianTurnMs: number | null
  p95TurnMs: number | null
  turns: AuditedTurnView[]
}

export type RomeSpotlightView = {
  id: SpotlightId
  arm: RomeArmId
  setName: string
  turn: number
  title: string
  ruleFocus: string
  suggestedQuestion: string
  cards: CanonicalCard[]
  tokens: CanonicalToken[]
  before: {
    advice: string
    violations: RuleViolation[]
  }
  after: {
    story: string
    advice: string
    callback: number | null
    violations: RuleViolation[]
  }
}

export type RomeCoachingAuditReport = {
  checkedAt: string
  totalPicks: number
  totalBaselineViolations: number
  totalGroundedViolations: number
  zeroContradictions: boolean
  sets: RomeSetAudit[]
  spotlights: RomeSpotlightView[]
}

/** Run the deterministic card-rule grounding check live over all 3 compiled Ancient Rome sets (45 baseline vs 45 grounded picks). */
export function runRomeCoachingAudit(): RomeCoachingAuditReport {
  const sets: RomeSetAudit[] = (['A', 'B', 'C'] as const).map((arm) => {
    const world = compileRomeArm(arm)
    const baselineHistory = OBSERVATIONS[arm].history
    const groundedData = GROUNDED[arm]
    const turns: AuditedTurnView[] = baselineHistory.map((baseBeat, idx) => {
      const groundBeat = groundedData.history[idx]
      const baseInput = buildTurnInput(world, baselineHistory, baseBeat.turn)
      const groundInput = buildTurnInput(world, groundedData.history, groundBeat.turn)
      return {
        turn: baseBeat.turn,
        card: baseBeat.card,
        wildcard: baseBeat.wildcard ?? null,
        callback: groundBeat.callback,
        baselineAdvice: baseBeat.advice,
        baselineViolations: auditDraftAdvice(world, baseInput, baseBeat),
        groundedStory: groundBeat.story,
        groundedAdvice: groundBeat.advice,
        groundedViolations: auditDraftAdvice(world, groundInput, groundBeat),
      }
    })
    return {
      arm,
      name: ARM_LABELS[arm],
      lore: world.lore,
      mechanics: canonicalMechanics(world),
      tokens: canonicalTokens(world),
      picksChecked: turns.length,
      baselineViolations: turns.reduce((n, t) => n + t.baselineViolations.length, 0),
      groundedViolations: turns.reduce((n, t) => n + t.groundedViolations.length, 0),
      medianTurnMs: groundedData.medianMs,
      p95TurnMs: groundedData.p95Ms,
      turns,
    }
  })

  const spotlights: RomeSpotlightView[] = ROME_SPOTLIGHTS.map((config) => {
    const setAudit = sets.find((s) => s.arm === config.arm)!
    const turnAudit = setAudit.turns.find((t) => t.turn === config.turn)!
    const ctx = getRomeSpotlightContext(config.id)!
    return {
      id: config.id,
      arm: config.arm,
      setName: setAudit.name,
      turn: config.turn,
      title: config.title,
      ruleFocus: config.ruleFocus,
      suggestedQuestion: config.suggestedQuestion,
      cards: ctx.relatedCards,
      tokens: ctx.tokens,
      before: {
        advice: turnAudit.baselineAdvice,
        violations: turnAudit.baselineViolations,
      },
      after: {
        story: turnAudit.groundedStory,
        advice: turnAudit.groundedAdvice,
        callback: turnAudit.callback,
        violations: turnAudit.groundedViolations,
      },
    }
  })

  const totalPicks = sets.reduce((n, s) => n + s.picksChecked, 0)
  const totalBaselineViolations = sets.reduce((n, s) => n + s.baselineViolations, 0)
  const totalGroundedViolations = sets.reduce((n, s) => n + s.groundedViolations, 0)

  return {
    checkedAt: new Date().toISOString(),
    totalPicks,
    totalBaselineViolations,
    totalGroundedViolations,
    zeroContradictions: totalGroundedViolations === 0,
    sets,
    spotlights,
  }
}
