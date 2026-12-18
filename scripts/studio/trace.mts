import assert from 'node:assert/strict'
import type { Entry, Stage } from '../../src/ledger'

// Parse the stored request, never the current toolkit. A historical model
// could only select a function it was given on that particular turn.
function turn(s: Stage) {
  const { instructions = '', prompt = '' } = s.request
  const writing = s.service === 'writing'
  const index = writing ? instructions.lastIndexOf('\n[') : -1
  const tools: string[] =
    index < 0
      ? []
      : JSON.parse(instructions.slice(index + 1)).map(
          (t: { function: { name: string } }) => t.function.name,
        )
  const selected = writing && s.result?.selected?.[0]
  const action = selected ? JSON.parse(selected) : undefined
  const choice: string | undefined =
    action && (action.tool ?? (tools.length === 1 ? tools[0] : undefined))
  if (choice) assert(tools.includes(choice), 'Unexpected tool in ' + s.stage)
  const input = writing && prompt ? JSON.parse(prompt) : undefined
  const feedback = input?.feedback
  const edits =
    choice === 'refine' || choice === 'revise'
      ? action.changes?.map(([slot, after]: [number, string]) => {
          const before = input.file.find(([n]: [number]) => n === slot)?.[1]
          assert(typeof before === 'string', 'Missing pre-edit row for ' + slot)
          return { slot, before, after }
        })
      : undefined
  return {
    stage: s.stage,
    at: s.at,
    service: s.service,
    model: s.request.model,
    configuration: s.request.summary,
    maxTokens: s.request.maxTokens,
    tools,
    choice,
    input: s.input,
    output: s.output,
    nano: s.nano,
    seconds: s.result?.duration === undefined ? null : s.result.duration / 1000,
    status: s.result?.status ?? s.request.status ?? 'open',
    note: action?.note ?? action?.decision ?? s.result?.summary ?? s.request.summary,
    games: feedback?.simulation?.completed,
    issues: feedback?.issues,
    edits,
  }
}
export function traceReport(entry: Entry) {
  const turns = entry.steps.map(turn)
  const calls = turns.filter((t) => t.service)
  const totals = (service: 'writing' | 'art') => {
    const rows = calls.filter((s) => s.service === service)
    return {
      calls: rows.length,
      models: [...new Set(rows.map((r) => r.model))],
      nano: rows.reduce((n, r) => n + (r.nano ?? 0), 0),
      missing: rows.filter((r) => !Number.isSafeInteger(r.nano) || r.nano! < 0).length,
      input: rows.reduce((n, r) => n + (r.input ?? 0), 0),
      output: rows.reduce((n, r) => n + (r.output ?? 0), 0),
    }
  }
  return { writing: totals('writing'), art: totals('art'), turns }
}
