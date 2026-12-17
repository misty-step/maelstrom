// Only use application-authored diagnostics here. Provider payloads, headers
// and arbitrary exception messages must never enter the operator ledger.
export class CommissionError extends Error {}
