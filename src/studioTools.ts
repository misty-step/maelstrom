import { CommissionError } from './commissionError'
import { processes } from './printing'
import type { StudioState } from './studioAgent'

// The durable context is the work itself, plus the designer's public decisions.
// Rebuild it at each tool boundary. No provider-side session or raw transcript
// is required to recover the same Game Master after an interrupted request.
export function session(s: StudioState) {
  return {
    id: s.id,
    turn: s.turn,
    ideas: s.ideas,
    decisions: s.log.slice(),
    recent: s.memory,
    validation: s.error,
    tests: s.tests,
    callsLeft: 16 - s.calls,
    editsLeft: Math.max(0, 5 - s.round),
  }
}
const string = { type: 'string' }
const integer = { type: 'integer' }
const list = (items: object) => ({ type: 'array', items })
const strings = list(string)
function record(properties: Record<string, object>, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false }
}
function operation(description: string, parameters: object) {
  return { description, parameters }
}
const note = { type: 'string', description: 'A short public decision and its effect on this set.' }
const decision = record({ note })
const printing = {
  process: {
    type: 'string',
    enum: Object.keys(processes),
    description:
      'Print family for the art, card backs and table. Invent a distinct palette and technique within it in style.',
  },
  spot: { type: 'string', description: 'One signature ink in six-digit hex including #.' },
}
const families = list(record({ name: string, when: string, condition: string, story: string }))
const setFields = {
  name: string,
  lore: string,
  concepts: strings,
  decision: string,
  hook: string,
  law: string,
  families,
  motifs: strings,
  ...printing,
  style: string,
  factions: strings,
  regions: strings,
  tokens: strings,
  tokenScenes: strings,
  scout: string,
  lanes: strings,
}
export const toolkit = {
  design_edition: operation(
    'Choose a world, its mechanics and six independent illustration briefs.',
    record({
      ...setFields,
      process: { type: 'string', enum: Object.keys(processes), description: 'Wrapper and table only.' },
      illustrators: strings,
    }),
  ),
  design_set: operation(
    'Choose a world after comparing the decisions its players would make. Define shared abilities on cards.',
    record(setFields),
  ),
  design_world: operation(
    'Commit the chosen world, compared rules, cast, strategies and art direction for this table.',
    record({
      name: string,
      lore: string,
      concepts: strings,
      decision: string,
      ruleOptions: list(record({ event: string, reward: string, story: string })),
      event: string,
      reward: string,
      law: string,
      motifs: strings,
      ...printing,
      style: string,
      factions: strings,
      regions: strings,
      tokens: strings,
      tokenScenes: strings,
      scout: string,
      lanes: strings,
    }),
  ),
  write_cards: operation(
    'Add the next 24 cards to your set. Carry forward one decision that matters to the next chapter.',
    record({ rows: strings, note }),
  ),
  inspect: operation(
    'Check the final printed text, costs, art and abilities for selected draft slots.',
    record({ slots: list(integer), note }),
  ),
  playtest: operation('Play a fresh sample of drafts and duels using the current cards.', decision),
  restore: operation('Undo the last revision. Retest the previous file before any decision.', decision),
  refine: operation(
    'Revise this file and verify ten player-facing lane tips against the resulting cards. Supply complete replacement rows only for changed slots. Keep unchanged timings by omitting families.',
    record(
      {
        changes: list(record({ slot: integer, row: string })),
        families,
        hook: string,
        lanes: strings,
        law: string,
        lore: string,
        ...printing,
        style: string,
        note,
      },
      ['lanes', 'note'],
    ),
  ),
  revise: operation(
    'Revise this set atomically, then recompile and simulate again. Use complete replacement rows.',
    record(
      {
        changes: list(record({ slot: integer, row: string })),
        event: string,
        reward: string,
        story: string,
        lore: string,
        ...printing,
        style: string,
        law: string,
        note,
      },
      ['note'],
    ),
  ),
  publish: operation(
    'Approve the exact tested design and commission its illustrations. No simultaneous edits.',
    decision,
  ),
  decline: operation(
    'Withhold the design if serious problems remain. Explain the specific blocker in your note.',
    decision,
  ),
  inspect_proofs: operation(
    'Review your paintings. Select card numbers to repaint within the stated limit for this sheet.',
    record({
      slots: list(integer),
      changes: list(record({ slot: integer, direction: string })),
      note,
    }),
  ),
}
export type ToolName = keyof typeof toolkit
export function functions(allowed: ToolName[]) {
  return allowed.map((name) => ({ type: 'function', function: { name, ...toolkit[name] } }))
}
export type Call = { function?: { name: string; arguments: string } }
// The provider can return valid JSON that violates a nested field of the tool schema.
function validate(value: unknown, schema: object) {
  const spec = schema as ReturnType<typeof record> & { items: object; enum?: string[] }
  switch (spec.type) {
    case 'array':
      if (!Array.isArray(value)) throw new CommissionError('Invalid list')
      for (const item of value) validate(item, spec.items)
      break
    case 'object':
      if (!value || Array.isArray(value) || typeof value !== 'object')
        throw new CommissionError('Invalid arguments')
      if (spec.required.some((key) => !Object.hasOwn(value, key)))
        throw new CommissionError('Missing field')
      for (const [key, item] of Object.entries(value)) {
        if (!Object.hasOwn(spec.properties, key)) throw new CommissionError('Unknown field')
        validate(item, spec.properties[key])
      }
      break
    case 'integer':
      if (!Number.isSafeInteger(value)) throw new CommissionError('Invalid integer')
      break
    case 'string':
      if (typeof value !== 'string' || (spec.enum && !spec.enum.includes(value)))
        throw new CommissionError('Invalid string')
      break
    default:
      throw new CommissionError('Invalid schema')
  }
}
// Do not execute or record partial output, extra calls or tools outside this step.
export function readCall(allowed: ToolName[], calls?: Call[]) {
  const fn = calls?.[0]?.function
  if (
    !fn ||
    calls?.length !== 1 ||
    !allowed.includes(fn.name as ToolName) ||
    typeof fn.arguments !== 'string' ||
    fn.arguments.length > 50000
  )
    throw new CommissionError('Invalid tool call')
  const data = JSON.parse(fn.arguments)
  validate(data, toolkit[fn.name as ToolName].parameters)
  if (
    fn.name === 'write_cards' &&
    (typeof data.note !== 'string' || !data.note.trim() || data.note.length > 900)
  )
    throw new CommissionError('Invalid chapter note')
  if (data.changes !== undefined) {
    const slots = data.changes.map((c: { slot: number }) => c.slot)
    if (new Set(slots).size !== slots.length) throw new CommissionError('Invalid duplicate edit')
    data.changes = data.changes.map((c: { slot: number; direction?: string; row?: string }) => [
      c.slot,
      fn.name === 'revise' || fn.name === 'refine' ? c.row : c.direction,
    ])
  }
  if (['inspect', 'playtest', 'revise', 'refine', 'restore', 'publish', 'decline'].includes(fn.name))
    data.tool = fn.name
  return JSON.stringify(data)
}
