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
  receiptCents: number | null
  funding: 'paid' | 'studio' | 'released' | 'unverified' | 'none'
  sample: Card | null
  family: 'Studio' | 'Classic' | 'Published'
  opened: number | null
  finished: number | null
  failure?: string | null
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
export type Sales = {
  openOrders: number
  expiredOrders: number
  delivered: number
  making: number
  unused: number
  deliveredCents: number
  makingCents: number
  unusedCents: number
}
export type Spend = {
  calls: number
  priced: number
  artCalls: number
  artPriced: number
  writingNano: number
  artNano: number
}
export interface Index {
  sales: Sales
  spend: Spend
  items: LedgerItem[]
  more: boolean
  balances?: { design: Allowance; art: Allowance }
  access?: 'key' | 'account'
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

// Convert once and subtract integer nanodollars before formatting any values.
export const fromCents = (cents: number) => cents * 10_000_000

export function deliveredMargin(item: LedgerItem) {
  if (!item.receiptCents || !['Reported', 'Estimated', 'Local'].includes(coverage(item))) return null
  const receipts = fromCents(item.receiptCents)
  return (receipts - item.art - item.writing) / receipts
}

export function operations({ sales, spend, items }: Index) {
  const outstanding = sales.making + sales.unused
  const outstandingNano = fromCents(sales.makingCents + sales.unusedCents)
  const deliveredNano = fromCents(sales.deliveredCents)
  const gross = outstandingNano + deliveredNano
  const costs = spend.writingNano + spend.artNano
  const historical = items.filter((item) => coverage(item) === 'Historical').length
  const partial = items.filter((item) => coverage(item) === 'Partial').length
  const unknown =
    !spend.priced && !!(spend.calls || historical || partial || items.some((item) => item.drafting))
  // The register can span pages. Don't show a ratio if a claim changed while
  // paging or any delivery is missing its final cost. Weight by paid amount.
  const delivered = items.filter((item) => item.receiptCents && !item.drafting)
  const complete =
    sales.delivered > 0 &&
    delivered.length === sales.delivered &&
    delivered.reduce((sum, item) => sum + (item.receiptCents ?? 0), 0) === sales.deliveredCents &&
    delivered.every((item) => deliveredMargin(item) !== null)
  const deliveredCost = delivered.reduce((sum, item) => sum + item.art + item.writing, 0)
  return {
    paid: sales.delivered + outstanding,
    gross,
    outstandingNano,
    costs: unknown ? null : costs,
    difference: unknown ? null : gross - costs,
    deliveredNano,
    margin: complete ? (deliveredNano - deliveredCost) / deliveredNano : null,
    historical,
    partial,
  }
}
