import { hash, type Arm, type Usage } from './cli'
import { initial, ideas, seed, type Check } from './design'
import { arms, axes, paired, type Entry, type Review } from './judge'

const names = { A: 'Opus 5.5', B: 'GPT-6.3 Astra', C: 'Gemini 4 Neon' }

function explain(c: Check) {
  const label = c.step.startsWith('school')
    ? 'Chapter ' + (Number(c.step.slice(6)) + 1)
    : c.step === 'plan'
      ? 'World plan'
      : c.step === 'compile'
        ? 'Complete set'
        : 'Response'
  const issue =
    c.step === 'compile'
      ? JSON.parse(c.error!)
          .map((e: { slot: number; problem: string }) => 'Card ' + e.slot + ': ' + e.problem)
          .join('; ')
      : c.error!
  return label + ' (attempt ' + (c.attempt + 1) + '): ' + escape(issue)
}

export type Run = { checks: Check[]; calls: Usage[]; entry?: Entry; error?: string }
export function measures(calls: Usage[]) {
  const times = calls.map((c) => c.ms).sort((a, b) => a - b)
  const total = (key: 'tokens' | 'usd' | 'ms') =>
    !calls.length || calls.some((c) => c[key] == null) ? null : calls.reduce((n, c) => n + c[key]!, 0)
  const pct = (q: number) => times[Math.ceil(times.length * q) - 1] ?? null
  return {
    n: times.length,
    p50: pct(0.5),
    p95: pct(0.95),
    ms: total('ms'),
    tokens: total('tokens'),
    usd: total('usd'),
  }
}
const escape = (s: string) =>
  s.replace(/[\r\n]+/g, ' ').replace(/[<>&|\[\]*_!`\\]/g, (c) => '&#' + c.charCodeAt(0) + ';')
const seconds = (ms: number | null) => (ms === null ? '—' : (ms / 1000).toFixed(1) + ' s')
export function report(runs: Record<Arm, Run>, reviews: Review[], judging: Usage[], judgeError?: string) {
  const complete = arms.every((a) => runs[a].entry && paired(reviews, a).length === 4)
  const lines = [
    '# Ancient Rome · Game Master comparison',
    '',
    complete
      ? 'Three commissioned sets, one draft each. Treat this as a case study, not a ranking.'
      : '**Incomplete comparison.** Do not choose a winner from these results. Missing scores are not losses.',
    '',
    'One player policy, one opening pack, 15 picks. The table brief: “' + ideas[0] + '”.',
    '',
    '| Measure | Opus 5.5 | GPT-6.3 Astra | Neon + Helium |',
    '|---|---|---|---|',
  ]
  function row(label: string, cell: (r: Run, a: Arm) => string | number | null | undefined) {
    lines.push('| ' + label + ' | ' + arms.map((a) => String(cell(runs[a], a) ?? '—')).join(' | ') + ' |')
  }
  row('Outcome', (r) => escape(r.entry?.world.name ?? r.error ?? 'Not run'))
  for (const step of ['plan', 'compile']) {
    row(step === 'plan' ? 'World schema' : 'Full set legality', (r) => {
      const attempts = r.checks.filter((c) => c.step === step)
      return !attempts.length
        ? null
        : attempts.at(-1)?.error
          ? 'Rejected'
          : attempts.length === 1
            ? 'First pass'
            : step === 'plan' && attempts.length === 4
              ? 'Diagnostic rescue'
              : attempts.length === 2
                ? 'Pass after one retry'
                : 'Pass after ' + (attempts.length - 1) + ' retries'
    })
  }
  row('Initial chapter schemas accepted', (r) => {
    const chapters = r.checks.filter((c) => c.step.startsWith('school') && !c.attempt)
    return chapters.length ? chapters.filter((c) => !c.error).length + '/' + chapters.length : null
  })
  row('Initial compiler issues', (r) => {
    const c = r.checks.find((c) => c.step === 'compile')
    return c ? (c.error ? JSON.parse(c.error).length : 0) : null
  })
  row(
    'Legendary creatures',
    (r) => r.entry?.world.cards.filter((c) => c.subtype?.startsWith('Legendary ')).length,
  )
  row(
    'Cards costing 1 → 8 mana',
    (r) =>
      r.entry &&
      Array.from(
        { length: 8 },
        (_, i) => r.entry!.world.cards.filter((c) => c.cost === i + 1).length,
      ).join(' / '),
  )
  row(
    'Legal picks with accepted narration',
    (r) => r.checks.filter((c) => !c.error && c.step.startsWith('turn')).length || null,
  )
  row('Rejected responses or files', (r) =>
    r.calls.length ? r.checks.filter((c) => c.error).length : null,
  )
  row('Model calls', (r) => r.calls.length || null)
  row('Of which delegated', (r) =>
    r.calls.length ? r.calls.filter((c) => c.model === 'H').length : null,
  )
  row('Call time, median / 95th percentile', (r) => {
    const m = measures(r.calls)
    return m.n ? seconds(m.p50) + ' / ' + seconds(m.p95) : null
  })
  row('Cumulative call time', (r) => seconds(measures(r.calls).ms))
  row('Total tokens', (r) => measures(r.calls).tokens?.toLocaleString('en-US'))
  row('CLI cost estimate, USD', (r) => {
    const usd = measures(r.calls).usd
    return usd == null ? null : '$' + usd.toFixed(3)
  })
  row('Blind readings in complete pairs', (_, a) => paired(reviews, a).length || null)
  const labels = [
    'World voice',
    'Flavor originality',
    'Draft depth',
    'Draft readability',
    'Archetype clarity',
    'Callbacks',
    'Wildcard handling',
    'Factual contradictions',
    'Mechanical contradictions',
  ]
  ;([...axes, 'factual', 'mechanical'] as const).forEach((k, i) =>
    row(labels[i] + (i < 7 ? ' / 5' : ' per reading'), (_, a) => {
      const values = paired(reviews, a).map((g) =>
        typeof g[k] === 'number' ? g[k] : (g[k] as string[]).length,
      )
      return values.length ? (values.reduce((n, v) => n + v, 0) / values.length).toFixed(2) : null
    }),
  )
  lines.push(
    '',
    'A dash means unavailable. Times are nearest-rank wall times per CLI call, not percentiles across sets. Totals include design, repairs, delegates and narration, excluding independent judging and idle time. Tokens include reported cache usage. Missing prices stay unknown, never zero. Subscription estimates are not invoices. No painting or production commission was requested.',
    '',
    '## What happened',
  )
  for (const a of arms) {
    const { checks, entry } = runs[a]
    if (!entry) continue
    const { world, history } = entry
    lines.push(
      '',
      '### ' + escape(world.name),
      '',
      escape(world.lore),
      '',
      'Factions: ' + world.design!.factions!.map(escape).join(', ') + '.',
      '',
      ...world.design!.families!.map((f) => '- **' + escape(f.name) + '** — ' + escape(f.story)),
    )
    const legend = world.cards.find((c) => c.subtype?.startsWith('Legendary '))!
    lines.push(
      '',
      '**' + escape(legend.name) + '** · ' + escape(legend.text),
      '',
      '> ' + escape(legend.flavor!),
      '',
      'Art direction: ' + escape(world.design!.illustrators![0]),
    )
    const errors = checks.filter((c) => c.error)
    if (errors.length) lines.push('', 'What needed a retry:', '', ...errors.map((c) => '- ' + explain(c)))
    for (const h of history.filter((h) => h.wildcard))
      lines.push(
        '',
        '**Pick ' +
          h.turn +
          ' · ' +
          escape(h.card) +
          '** — ' +
          h.wildcard +
          ' ' +
          escape(h.story) +
          ' ' +
          escape(h.advice),
      )
  }
  lines.push(
    '',
    '## Blind review',
    '',
    'For each pair the third family judges both orders in separate sessions, without routing labels. Scores average complete pairs only. Contradictions are alleged by each judge, not independently established facts. No held-out human calibration. A rating of 1 means broken or absent, 3 competent, 5 exceptional.',
  )
  if (judgeError) lines.push('', escape(judgeError))
  for (const review of reviews) {
    lines.push(
      '',
      '### ' + review.order.map((a) => names[a]).join(' then ') + ' · read by ' + names[review.judge],
    )
    review.grades.forEach((g, i) =>
      lines.push(
        '',
        names[review.order[i]] +
          ' · ' +
          axes.map((k, i) => labels[i] + ' ' + g[k]).join(', ') +
          '. ' +
          escape(g.evidence),
        ...g.factual.map((x) => '- Factual: ' + escape(x)),
        ...g.mechanical.map((x) => '- Mechanical: ' + escape(x)),
      ),
    )
  }
  lines.push(
    '',
    '## How to read this trial',
    '',
    'The real authored-set compiler checks five chapters of 24 cards, signature mechanics, prices, scripts and art briefs. A plan gets two ordinary retries; a final originality diagnostic is reported separately. Other responses get two retries and the file gets two repair rounds. A failed set does not enter the draft.',
    '',
    'Eight local seats use the game’s draft policy. The Game Master sees the fixed seat’s pick and history each turn, not future packs. Turns 5, 10 and 15 introduce the same surprises. This tests draft decisions and narrative continuity, not duel balance.',
    '',
    'Seed ' +
      seed +
      ' · initial prompt SHA-256: `' +
      hash(initial) +
      '`. Judge calls: ' +
      judging.length +
      '. [Protocol and offline replay](../evals/gm-rome-bench/README.md).',
    '',
  )
  return lines.join('\n')
}
