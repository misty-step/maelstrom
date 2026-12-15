import type { Card, World } from './world'
import type { Allowance } from './allowance'
import type { Evidence } from './trace'
export const designMinimum = 1.8
export const sheetCents = 14
export const sheetCount = 6
export const artMinimum = (sheetCents * sheetCount) / 100
export type LedgerItem = {
  id: string
  title: string
  ruleName: string
  seed: number
  generation: string | null
  sample: Card | null
  family: 'Studio' | 'Classic' | 'Published'
  opened: number | null
  finished: number | null
  drafting: number
  cards: number
  tables: number
  held: number
  sheets: number
  ready: number
  warnings: number
  calls: number
  artCalls: number
  neonCalls?: number
  priced: number
  writing: number
  art: number
  input: number
  output: number
  expected: number | null
  source: string | null
  measured: number
}
export interface Index {
  items: LedgerItem[]
  more: boolean
  balances?: { design: Allowance; art: Allowance }
  sessionMs: number
  unlinked: number
  unlinkedNano: number
}
export type Stage = {
  at: number
  stage: string
  service: 'art' | 'writing' | null
  input: number | null
  output: number | null
  nano: number | null
  request: Evidence
  result: Evidence | null
}
export interface Entry {
  world: World | null
  steps: Stage[]
  sheets: { sheet: number; created: number; result: string }[]
}
export function coverage(v: LedgerItem) {
  if (v.drafting) return 'In progress'
  if (v.family === 'Published') return 'Published'
  if (!v.measured) return 'Historical'
  if (
    v.expected == null ||
    v.expected !== v.calls - v.artCalls ||
    v.priced !== v.calls ||
    v.sheets !== v.artCalls ||
    (v.held > 0 && v.sheets !== 6)
  )
    return 'Partial'
  if (!v.calls) return 'Local'
  return v.calls === v.artCalls + (v.neonCalls ?? 0) ? 'Reported' : 'Estimated'
}
export function dollars(n: number) {
  return '$' + (n / 1e9).toFixed(n && n < 10000 ? 9 : n % 1e7 === 0 ? 2 : 6)
}
export function total(v: LedgerItem) {
  const status = coverage(v)
  if (status === 'Published') return 'Prebuilt'
  if (status === 'Historical' || (!v.priced && status !== 'Local')) return 'Unknown'
  return (
    (v.calls > v.artCalls + (v.neonCalls ?? 0) && v.writing > 0 ? '≈ ' : '') +
    dollars(v.writing + v.art) +
    (status === 'Partial' || status === 'In progress' ? ' + ?' : '')
  )
}
