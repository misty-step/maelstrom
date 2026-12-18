import assert from 'node:assert/strict'
import { sheetCards } from '../../src/gamemasterArt'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Entry } from '../../src/ledger'
import { proofCSS, type proofData } from '../edition-proof.mts'
import { traceReport } from './trace.mts'
import { ratio, type versions, type evaluate, type pigments } from './study.mts'

type Study = ReturnType<typeof evaluate>
type Art = Awaited<ReturnType<typeof pigments>>
type Proof = ReturnType<typeof proofData>
type Prior = {
  world: string
  colors: Study['colors']
  art: Pick<Art, 'same' | 'chance'>
  games: number
  seeds: number[]
}
export type Review = {
  study: Study
  art: Art
  agent: ReturnType<typeof traceReport>
  versions: ReturnType<typeof versions>
  prior?: Prior
}

const pct = (n: number | null) => (n === null ? '—' : (n * 100).toFixed(1) + '%')
const money = (n: number | null) => (n === null ? 'unpriced' : '$' + (n / 1e9).toFixed(4))
const h = (s: unknown) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const stat = (n: unknown, key: string) => `<div><big>${h(n)}</big><small>${key}</small></div>`
const text = (data: unknown) =>
  `<pre tabindex="0">${h(typeof data === 'string' ? data : JSON.stringify(data, null, 2))}</pre>`
const details = (title: string, content: string, meta = '') =>
  `<details><summary>${h(title)} <small>${h(meta)}</small></summary>${content}</details>`
const table = (keys: string[], rows: unknown[][]) =>
  `<div class="scroll" tabindex="0"><table><thead><tr>${keys.map((k) => '<th>' + h(k) + '</th>').join('')}</tr></thead><tbody>${rows.map((r) => '<tr>' + r.map((x) => '<td>' + h(x) + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`
const title = (id: string, no: string, label: string, name: string) =>
  `<section id="${id}"><div class="row"><span class="cap">${no} &nbsp; / &nbsp; ${label}</span><a href="#top">Top ↑</a></div><h2>${name}</h2>`
function trace(entry: Entry, agent: Review['agent']) {
  const { writing, art, turns } = agent
  const cost = writing.nano + art.nano
  const missing = writing.missing + art.missing
  return `<p>${h(writing.models.join(', '))} · ${h(art.models.join(', '))}</p>
 <div class="stats">${stat(money(cost), missing ? 'Known spend · ' + missing + ' unpriced' : 'Provider spend') + stat(writing.calls, 'Game Master calls') + stat(art.calls, 'Painting calls') + stat(writing.output.toLocaleString('en-US'), 'Reported output tokens')}</div>
 <p>Open a turn for its model, available tools, exact instructions, prompt and recorded output. Times measure individual requests. A single required tool is identified by its schema. Private reasoning is excluded.</p>
 ${turns
   .map((t, i) => {
     const s = entry.steps[i]
     const metadata = t.service
       ? [t.status, t.seconds === null ? 'pending' : Math.round(t.seconds) + ' s', money(t.nano)].join(
           ' · ',
         )
       : t.status
     const lines = [t.stage, t.choice].filter(Boolean).join(' → ')
     const edit =
       t.edits
         ?.map((change: { slot: number; before: string; after: string }) =>
           details(
             '#' + change.slot + ' · ' + change.after.split('|')[0],
             text('Before\n' + change.before + '\n\nProposed\n' + change.after),
           ),
         )
         .join('') ?? ''
     return details(
       lines,
       `<p>${h(t.note)}</p>${edit}${s.service ? text({ model: t.model, configuration: t.configuration, tools: t.tools, maxTokens: t.maxTokens, input: t.input, output: t.output, editorGames: t.games, issues: t.issues }) : ''}
 ${s.request.instructions ? details('Instructions and tool definitions', text(s.request.instructions)) : ''}
 ${s.request.prompt ? details('Prompt', text(s.service === 'writing' ? JSON.parse(s.request.prompt) : s.request.prompt)) : ''}
 ${s.result?.selected ? details('Recorded response', text(s.service === 'writing' ? JSON.parse(s.result.selected[0]) : s.result.selected)) : ''}
 ${s.request.selected ? text(s.request.selected) : ''}`,
       metadata,
     )
   })
   .join('')}`
}
export function render(dir: string, proof: Proof, entry: Entry, review: Review) {
  const { study: s, art, agent, prior } = review
  const { cards, pack, hands, incomplete } = proof.data
  const lead = incomplete ? art.counts.map((_, i) => cards.find((c) => c.image === i)!.n) : pack
  const reviewTurn = agent.turns.find((t) => t.stage === 'Visual review')
  const label = incomplete ? 'Unpublished card study' : 'Illustrated edition'
  const sims = s.batches.map((b) => b.sim)
  const card = (n: number) => cards.find((c) => c.n === n)!
  const figure = (c: (typeof cards)[number], caption: string) => {
    const pos = `${(c.tile % 6) * 20}% ${(Math.floor(c.tile / 6) * 100) / 3}%`
    return `<figure><span role="img" aria-label="${h(c.name)}" title="${h(c.name)}" class="art art${c.image}" style="background-position:${pos}"></span>${caption ? `<figcaption>${h(caption)}</figcaption>` : ''}</figure>`
  }
  const image = (n: number, caption = true) => {
    const c = card(n)
    return figure(c, caption ? [c.name, c.signs?.join('')].join(' · ') : '')
  }
  const repaints = () => {
    if (incomplete) return ''
    const saved = entry.steps.find((t) => t.stage === 'Visual review' && t.result?.status === 'ok')
      ?.result?.selected?.[0]
    assert(saved, 'No saved visual decision')
    const { changes }: { changes: [number, string][] } = JSON.parse(saved)
    const originals = new Map<number, { image: number; tile: number }>()
    for (let sheet = 0; sheet < 5; sheet++)
      sheetCards(proof.world, sheet).forEach((c, tile) => originals.set(c.bell!, { image: sheet, tile }))
    const rows = changes.map(([slot, request]) => {
      const c = card(slot)
      const original = originals.get(slot)
      assert(original && c?.image === 5, 'Repaint does not match delivered sheet')
      return `<article class="retake"><div class="grid" style="--n:2">${figure({ ...c, ...original }, 'Original')}${figure(c, 'Repaint')}</div><div><h3>${h(c.name)}</h3><p>${h(c.subject)}</p><p><strong>Direction</strong> · ${h(request)}</p></div></article>`
    })
    if (!rows.length) return '<p>The reviewer requested no repaints.</p>'
    return `<h3 id="repaints">Did the repaints work?</h3><p>Compare the first painting and the delivered replacement with the brief and the reviewer’s direction. The reviewer saw only the first painting.</p>${details('Inspect all ' + rows.length + ' repaints', rows.join(''))}`
  }
  const rateTable = (rows: Study['colors']) =>
    table(
      ['Deck', 'Win rate', '95% range', 'Games', ...s.seeds.map(String)],
      rows.map((r) => [
        r.name,
        pct(r.rate),
        r.se === null || r.rate === null
          ? '—'
          : pct(Math.max(0, r.rate - 1.96 * r.se)) + ' – ' + pct(Math.min(1, r.rate + 1.96 * r.se)),
        r.games,
        ...r.perSeed.map((seed) => pct(seed.rate)),
      ]),
    )
  const ability = s.comparison.scriptCoverage
  const diff = s.comparison.overlap[1]
  const css = readFileSync(join(import.meta.dirname, 'report.css'), 'utf8')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>${h(s.world)} · Studio review</title><style>${css}\n${proofCSS(dir, proof.sheets)}</style>
 <body id="top"><header><span>Maelstrom &nbsp; / &nbsp; Studio review</span><span>Private · Draft ${h(proof.world.seed)}</span></header>
 <nav><a href="Edition.html">${label} ↗</a><a href="#balance">Balance</a><a href="#mechanics">Mechanics</a><a href="#art">Art</a><a href="#cards">Cards</a><a href="#trace">Agent trace</a></nav>
 <h1>${h(s.world)}</h1><blockquote>${h(proof.world.ideas.join(' '))}</blockquote>
 ${incomplete ? `<p><strong>Unpublished · Visual review failed</strong> · ${h(reviewTurn?.note)} · ${h(reviewTurn?.output)} of ${h(reviewTurn?.maxTokens)} output tokens. ${money(agent.writing.nano + agent.art.nano)} spent. Five sheets completed. No opening pack, lands or tokens.</p>` : ''}
 <div class="grid hero">${lead
   .slice(0, 5)
   .map((n) => image(n))
   .join('')}</div>
 <p>${h(proof.world.lore)}</p>
 ${title('balance', '01', 'Balance', 'At the draft table')}
 <div class="stats">${stat(s.total.toLocaleString('en-US'), 'Bot games') + stat(s.drafts, 'Draft pods') + stat(pct(s.first), 'First player wins') + stat(s.draws, 'Draws')}</div>
 <p>Each row counts games with that color or pair on exactly one side. Colors follow the two largest land groups. Draws count half. Approximate ranges cluster games by draft. Dashes mark missing samples or too few pods.</p>
 ${rateTable(s.colors)}${rateTable(s.pairs)}
 ${
   review.versions.length
     ? `<h3>Did the edits help?</h3><p>Each column replays the first appearance of a distinct playable card file at the named editor turn. The same seeds produce fresh drafts for each file. Several cards can change together.</p>
 ${table(
   ['Deck', ...review.versions.map((v) => v.stage), incomplete ? 'Last file' : 'Published'],
   ['colors', 'pairs'].flatMap((k) => {
     const key = k as 'colors' | 'pairs'
     return s[key].map((c, i) => [
       c.name,
       ...review.versions.map((v) => pct(v[key][i].rate)),
       pct(c.rate),
     ])
   }),
 )}`
     : ''
 }
 ${table(
   ['Seed', 'Turns, median', 'Turns, p90', 'Low sources', 'No cast by T6', 'Pick changed'],
   sims.map((b) => [
     b.seed,
     b.turns.median,
     b.turns.p90,
     pct(ratio(b.decks.lowSources, b.decks.total)),
     pct(b.decisions.noCastByTurnSix),
     pct(ratio(b.pickTension.changed, b.pickTension.tested)),
   ]),
 )}
 <p>Pick changes measure how often the same pack gets a different pick when the bot sees another drafter’s pool. The low source count tracks decks below the suggested mana floor.</p>
 ${details('Simulator observations', text(s.warnings), String(s.warnings.length))}
 ${
   prior
     ? `<h3>Compared with ${h(prior.world)}</h3>
 <p>Same seeds and game counts. The editions share ${diff.builds} complete mechanical designs and ${diff.titles} card names. The comparison includes the differences in premise and authorship.</p>
 ${table(
   ['Color', prior.world, s.world],
   s.colors.map((c, i) => [c.name, pct(prior.colors[i].rate), pct(c.rate)]),
 )}`
     : ''
 }</section>
 ${title('mechanics', '02', 'Mechanics', 'What actually fired?')}
 <p>Each replay removes the shared ability from the busiest card in each family together. Compare the same games before and after. A different card may lead each seed.</p>
 ${table(
   [
     'Ability',
     'Slots used',
     'Commons printed',
     'In games',
     'Triggers',
     'Top card',
     'Share',
     'Before → after',
   ],
   s.mechanics.map((m) => [
     m.name,
     m.used + ' / ' + m.printed,
     m.commons,
     pct(m.triggeredGames / s.total),
     m.triggers,
     m.leader ?? '—',
     pct(m.share),
     m.before + ' → ' + m.after + ' of ' + m.replays,
   ]),
 )}
 ${(proof.world.design?.families ?? []).map((f) => details(f.name, `<p>${h(f.story)}</p>` + text(sims.map((b) => ({ seed: b.seed, ...b.families.find((g) => g.name === f.name) }))), f.when + ' · ' + f.condition)).join('')}
 ${details('Two-color draft plans', text(proof.world.design?.lanes))}</section>
 ${title('art', '03', 'Illustration', incomplete ? 'Five draft sheets' : 'Six hands, one set')}
 <p>${incomplete ? '' : 'The opening pack includes ' + art.packStyles + ' art directions. '}Of all 120 cards, ${pct(art.same)} have their closest color match on the same sheet. Random pairing would give ${pct(art.chance)}.${prior ? ' ' + h(prior.world) + ' measured ' + pct(prior.art.same) + ' against ' + pct(prior.art.chance) + ' by chance.' : ''}</p>
 ${repaints()}
 <p>These four pairs have the closest color distributions across different sheets. Look for shared lighting, poses and scale. Similar colors alone can also connect very different compositions.</p>
 <div class="grid" style="--n:4">${art.similar.map((r) => image(r.a) + image(r.b)).join('')}</div>
 ${art.counts
   .map(
     (
       n,
       i,
     ) => `<h3>${i + 1}. ${h(hands?.[i]?.label ?? 'Sheet ' + (i + 1))}</h3><p>${h(hands?.[i]?.brief)}</p>
 <div class="reel">${cards
   .filter((c) => c.image === i)
   .map((c) => image(c.n, false))
   .join('')}</div>`,
   )
   .join('')}
 ${details('How color was measured', text('Each image was sampled on a 64 × 64 grid, excluding a three-pixel rim. Nearest neighbors minimize Hellinger distance across 64 RGB bins. The chance rate accounts for unequal sheet sizes. Lands and tokens are excluded from the comparisons.'))}
 </section>
 ${title('cards', '04', 'Card file', 'From pick to play')}
 <div class="stats">${stat(s.cards.filter((c) => c.casts).length + ' / 120', 'Cast in testing') + stat(s.comparison.uniqueRules, 'Distinct rules texts') + stat(ability.modalCards, 'Cards with modes') + stat(ability.effects, 'Effect types')}</div>
 <p>Cards are ordered by the number of decks that included them. Deck wins describe the decks that chose a card. They cannot establish the card’s individual effect.</p>
 ${details(
   'Printed costs',
   table(
     ['Cost', 'Cards'],
     Object.entries(s.costs).map(([c, n]) => [c, n]),
   ),
 )}
 ${table(
   ['Card', 'Cost', 'Rarity', 'Decks', 'Casts', 'Deck wins'],
   [...s.cards]
     .sort((a, b) => b.decks - a.decks)
     .map((c) => [c.name, c.cost, c.rarity, c.decks, c.casts, pct(ratio(c.wins, c.games))]),
 )}</section>
 ${title('trace', '05', 'Private record', 'Inside the workshop')}
 ${trace(entry, agent)}</section>
 <p><a href="evidence.json">Full measurements</a> · <a href="Edition.html">${label}</a></p></body></html>`
}
