import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Set authors bring their own observations, including the complete printed
// wording. No enumeration of keywords, effects or production game types.
type Fact = string | boolean | number | readonly Fact[] | { [key: string]: Fact }
type Facts = { print: string; [label: string]: Fact }
export interface Example {
  set: string
  card: string
  scenario: string
  sources: [string, string][]
  expect: Facts
  observe: () => Facts
}
function cite([path, needle]: [string, string]) {
  const lines = readFileSync('../../' + path, 'utf8').split('\n')
  const i = lines.findIndex((line) => line.includes(needle))
  assert(i >= 0, 'Missing citation for ' + path + ' ' + needle)
  return path + ':' + (i + 1)
}
export function runExample(e: Example) {
  const { set, card, scenario, sources, expect } = e
  assert(
    set && card && scenario && sources.length > 0 && expect.print && Object.keys(expect).length >= 2,
    'Incomplete set example',
  )
  const observed = e.observe()
  const labels = new Set([...Object.keys(expect), ...Object.keys(observed)])
  const show = (v: Fact) => (typeof v === 'string' ? v : (JSON.stringify(v) ?? 'missing'))
  const checks = Array.from(labels, (label) => {
    const want = expect[label],
      got = observed[label]
    return {
      label,
      want: show(want),
      got: show(got),
      ok: Object.hasOwn(expect, label) && Object.hasOwn(observed, label) && isDeepStrictEqual(want, got),
    }
  })
  return {
    set,
    card,
    scenario,
    text: observed.print ?? '(missing print)',
    refs: sources.map(cite),
    checks,
    ok: checks.every((c) => c.ok),
  }
}
