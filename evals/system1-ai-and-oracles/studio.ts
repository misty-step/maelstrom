import sets from './sets.json'
import { selfPlay, sixBySix } from './fast.json'
import { ledger, gaps, specimens } from './audit.json'
import { pairs, scores, runtime } from './scores.json'
import positions from './.local/positions.json'
import { fight, duelView, UNDERTOW, type Unit, type Duel } from '../../src/duel'
import { mechanicText } from '../../src/mechanic'
import { cardRules, costLabel } from '../../src/rules'
import { evaluate, factors, legal, chooseFast, type Move } from './policies'
import { fork } from './game'

const $ = (id: string) => document.getElementById(id)!
const select = (id: string) => $(id) as HTMLSelectElement
const button = (id: string) => $(id) as HTMLButtonElement
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const num = (n: number) => n.toLocaleString('en-US')
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const pct = (n: number) => (n * 100).toFixed(1) + '%'
const icon = (path: string) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'
const check = icon('M4 13l5 5L20 6')
const warning = icon('M12 3 2 21H22ZM12 10v4m0 3v.2')
const options = (list: string[]) => list.map((x) => '<option>' + esc(x) + '</option>').join('')
function theme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  $('theme').innerHTML = dark
    ? icon(
        'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
      ) + 'Paper'
    : icon('M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z') + 'Obsidian'
}
let dark = matchMedia('(prefers-color-scheme: dark)').matches
try {
  dark = JSON.parse(localStorage.getItem('obsidian') ?? String(dark))
} catch {}
theme(dark)
$('theme').onclick = () => {
  theme((dark = !dark))
  try {
    localStorage.setItem('obsidian', String(dark))
  } catch {}
}
const games = scores.reduce((n, s) => n + s.games, 0) / 2
const good = ledger.filter((x) => x.ok).length
const issues = gaps.filter((g) => g.checks.some((c) => !c.ok))
$('total').textContent = num(games)
$('good').textContent = String(good)
$('finding').textContent =
  issues.length === 4 ? 'Four cards left out a rule.' : issues.length + ' card wording gaps'
$('examples').innerHTML = sets
  .map(
    (row) => `<section class="example">
 <div class="tag ${row.ok ? 'good' : 'red'}">${esc(row.set)} / ${row.ok ? 'Passed' : 'Review'}</div>
 <h3>${esc(row.card)}</h3><blockquote>${esc(row.text)}</blockquote><p>${esc(row.scenario)}</p>
 <div class="cites">${row.refs.map((x) => '<code>' + esc(x) + '</code>').join('')}</div>
 ${row.checks
   .filter((c) => c.label !== 'print' || !c.ok)
   .map(
     (c) =>
       `<div class="metric check"><span>${esc(c.label)}</span><b class="${c.ok ? 'good' : 'red'}">${esc(c.got)}${c.ok ? '' : ' (expected ' + esc(c.want) + ')'}</b></div>`,
   )
   .join('')}
 </section>`,
  )
  .join('')
const wick = sets.find((s) => s.card === 'Wickwing' && s.set === 'The Lantern Marsh (lab)')
$('moth').textContent = wick?.ok
  ? 'It stopped after one extra Moth. Your life rose from 10 to 12 and the opponent’s fell from 20 to 18. The ability stayed quiet when life was tied and after the first payout.'
  : 'The Wickwing example needs review.'
$('summary').textContent =
  num(ledger.reduce((n, r) => n + r.checks.length, 0)) +
  ' Edition II checks. Select a row to compare the rule with play.'
const notes: Record<string, string[]> = {
  frost: [
    'Freeze excludes frozen creatures',
    'Cast Wick Gale twice on the same enemy, with enough blue mana for both. The first cast freezes it for two turns. The second loses its target even with no other spell pending.',
    'Include the word “unfrozen” from the battle hint on the card.',
  ],
  blast: [
    'No enemy, no bonus draw',
    'Play a red land, then try Flare Deluge. With one enemy creature, it deals damage and draws one card. With none, the engine refuses the entire cast, including the draw.',
    'State that the opponent must control a creature, or allow the cast on an empty field.',
  ],
  rally: [
    'No ally, no bonus draw',
    'Play a green land before Fern Horizon. With an ally, you draw one card. With no allies, the engine refuses the spell even though the draw has a qualifying land.',
    'State that you must control a creature, or let the draw resolve on its own.',
  ],
  legend: [
    'The face drops an entry bonus',
    'Give the Colossus a signature through the set designer. Its compact face loses the entry clause. The full rules keep it, and the same 1/5 ally becomes 2/6 in both versions.',
    'Keep the entry bonus on the compact face alongside the signature.',
  ],
}
type Checks = (typeof ledger)[number]['checks']
type Row = {
  id: string
  title: string
  sub: string
  text: string
  checks: Checks
  refs: string[]
  kind?: string
  t?: string
  c?: string
  r?: string
  scenario?: string
  group: number
}
const rows: Row[] = [
  ...sets.map((r, i) => ({ ...r, id: 'B' + (i + 1), title: r.card, sub: r.set, group: 5 })),
  ...gaps.map((g, i) => ({ id: 'C0' + (i + 1), title: g.card, sub: notes[g.kind][0], ...g, group: 1 })),
  ...ledger.map((m, i) => ({
    id: String(i + 1).padStart(3, '0'),
    title: [m.t, m.c, m.r].map(cap).join(' / '),
    sub: '',
    ...m,
    group: 2,
  })),
  ...specimens.map((s, i) => ({
    id: 'S' + (i + 1),
    title: s.card,
    sub: s.price,
    ...s,
    refs: [],
    group: 3,
  })),
]
const filters = ['timing', 'condition', 'reward']
const fields = ['t', 'c', 'r'] as const
$('scope').innerHTML = options([
  'Audit overview',
  'Card gaps',
  'Edition II rules',
  '115 card casts',
  'All failures',
  'Set examples',
])
filters.forEach(
  (id, i) =>
    ($(id).innerHTML = options(['Any ' + id, ...[...new Set(ledger.map((r) => r[fields[i]]))].map(cap)])),
)
let page = 0,
  chosen = rows.find((row) => row.group === 1)!
const fail = (r: Row) => r.checks.some((c) => !c.ok)
function evidence(r: Row) {
  const note = r.kind ? notes[r.kind] : null
  const issue = fail(r)
  const type =
    r.group === 5
      ? 'Set example'
      : r.group === 1
        ? 'Card wording'
        : r.group === 2
          ? 'Mechanic'
          : 'Generated card'
  $('evidence').innerHTML =
    `<div class="tag ${issue ? 'red' : 'good'}">${type} &nbsp; / &nbsp; ${r.id} &nbsp; / &nbsp; ${issue ? 'Review' : 'Matched'}</div>
 <h3>${note ? note[0] : esc(r.title)}</h3>
 ${note ? '<b>' + esc(r.title) + '</b> &nbsp; <span class="small">' + (r.kind === 'legend' ? 'Compact face' : 'Full card text') + '</span>' : ''}
 <blockquote>${esc(r.text || 'No rules text')}</blockquote>
 ${
   note
     ? `<p>${note[1]}</p><p class="note"><b>Suggested edit</b> &nbsp;${note[2]}</p>`
     : r.scenario
       ? '<p>' + esc(r.scenario) + '</p>'
       : r.group === 2
         ? `<p>We checked when the rule fired, then added four creatures with growth, Shield, damage with Lifelink and healing.</p><p class="note">Boundary, spent and chain rows give the trigger count followed by changes to life, rival life, cards drawn, hand and mana. Costs and base spell effects are included.</p>`
         : '<p>Seed 9003, one friendly and one opposing creature. The world rule waits for a block, so card effects can be measured alone.</p>'
 }
 ${r.refs.length ? '<div class="tag">Print &amp; engine sources</div><div class="cites">' + r.refs.map((x) => '<code>' + esc(x) + '</code>').join('') + '</div>' : ''}
 <details ${issue ? 'open' : ''}><summary>Execution record &nbsp; ${r.checks.filter((c) => c.ok).length} / ${r.checks.length}</summary>${r.checks.map((c) => `<div class="check ${c.ok ? '' : 'red'}">${esc(c.label)}<span class="small">Expected &nbsp;${esc(c.want)}</span><span class="small ${c.ok ? 'good' : 'red'}">Observed &nbsp;${esc(c.got)}</span></div>`).join('')}</details>`
}
function render() {
  const q = select('query').value.toLowerCase().trim(),
    scope = select('scope').selectedIndex
  const matched = rows.filter(
    (r) =>
      (scope === 0 ? r.group === 1 || r.group === 2 || q : scope === 4 ? fail(r) : scope === r.group) &&
      filters.every(
        (id, i) => !select(id).selectedIndex || select(id).value.toLowerCase() === r[fields[i]],
      ) &&
      [r.id, r.title, r.sub, r.scenario, r.text, ...r.refs].join(' ').toLowerCase().includes(q),
  )
  const list = matched.slice(page * 8, page * 8 + 8)
  $('found').textContent = matched.length + ' records'
  $('pages').textContent = list.length ? page + 1 + ' / ' + Math.ceil(matched.length / 8) : '0 / 0'
  button('prev').disabled = !page
  button('next').disabled = (page + 1) * 8 >= matched.length
  if (!list.includes(chosen)) chosen = list[0]
  $('rows').innerHTML = list
    .map(
      (r, i) =>
        `<button data-index="${i}" class="row" aria-pressed="${r === chosen}"><span class="num">${r.id}</span><span class="name">${esc(r.title)}${r.sub ? '<small>' + esc(r.sub) + '</small>' : ''}</span><span class="result ${fail(r) ? 'gap' : 'good'}">${fail(r) ? warning + ' Gap' : check + ' Pass'}</span></button>`,
    )
    .join('')
  $('rows')
    .querySelectorAll('button')
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          chosen = list[i]
          evidence(chosen)
          $('rows')
            .querySelectorAll('button')
            .forEach((el, j) => el.setAttribute('aria-pressed', String(i === j)))
          if (innerWidth <= 750) {
            $('evidence').focus({ preventScroll: true })
            $('evidence').scrollIntoView()
          }
        }),
    )
  if (chosen) evidence(chosen)
  else $('evidence').innerHTML = 'No matching records. Reset filters to see the full ledger.'
}
for (const id of ['query', 'scope', ...filters])
  $(id).oninput = () => {
    if (filters.includes(id) && select(id).selectedIndex) select('scope').selectedIndex = 2
    if (id === 'scope' && select(id).selectedIndex !== 2)
      filters.forEach((f) => (select(f).selectedIndex = 0))
    page = 0
    render()
  }
$('clear').onclick = () => {
  select('query').value = ''
  ;['scope', ...filters].forEach((id) => (select(id).selectedIndex = 0))
  page = 0
  render()
}
$('prev').onclick = () => {
  page--
  render()
}
$('next').onclick = () => {
  page++
  render()
}
render()

const scenes = positions as unknown as { label: string; g: Duel }[]
$('scene').innerHTML = options(scenes.map((x) => x.label + ' / Turn ' + x.g.turn))
let g: Duel,
  history: Duel[] = [],
  weights = [1, 1, 1, 1],
  limit = 16
function restart() {
  g = fork(scenes[select('scene').selectedIndex].g)
  history = []
  limit = 16
  inspect()
}
$('scene').onchange = restart
$('restart').onclick = restart
$('undo').onclick = () => {
  g = history.pop()!
  inspect()
}
function sliders() {
  $('weights').innerHTML = factors
    .map(
      (name, i) =>
        `<label><span class="metric">${name}<output id="factor${i}">1.0</output></span><input type="range" min="0" max="3" value="1" step=".1" aria-label="${name}"></label>`,
    )
    .join('')
  $('weights')
    .querySelectorAll('input')
    .forEach(
      (el, i) =>
        (el.oninput = () => {
          weights[i] = Number(el.value)
          $('factor' + i).textContent = weights[i].toFixed(1)
          inspect()
        }),
    )
}
$('resetWeights').onclick = () => {
  weights = [1, 1, 1, 1]
  sliders()
  inspect()
}
function inspect() {
  button('undo').disabled = !history.length
  button('play').disabled = !!g.winner
  $('more').innerHTML = ''
  if (g.winner) {
    $('board').textContent = (g.winner === 'a' ? 'North' : 'South') + ' wins on turn ' + g.turn
    $('choices').textContent = 'Undo or restart to explore another move.'
    $('recommend').textContent = 'Duel complete'
    return
  }
  const v = duelView(g, g.priority)
  const units = [...v.you.units, ...v.foe.units]
  const name = (id: string) =>
    units.find((u) => u.id === id)?.card.name ??
    (id === UNDERTOW ? 'counter ' + v.stack!.at(-1)!.card.name : v.foe.name)
  function label(m: Move) {
    if (m.type === 'cast') return v.hand[m.index].name + (m.target ? ' on ' + name(m.target) : '')
    if (m.type === 'attack')
      return m.attackers.length ? 'Attack with ' + m.attackers.map(name).join(', ') : 'End turn'
    if (m.type === 'block')
      return (
        Object.entries(m.blocks)
          .map(([a, b]) => name(b) + ' blocks ' + name(a))
          .join(', ') || 'No blocks'
      )
    return 'Pass priority'
  }
  const unit = (u: Unit) =>
    esc(u.card.name) +
    ' ' +
    u.attack +
    '/' +
    u.health +
    (u.tapped ? ' spent' : '') +
    (u.sick ? ' new' : '') +
    (u.ward ? ' shielded' : '') +
    (u.frozen ? ' frozen' : '') +
    (v.attackers.includes(u.id) ? ' attacking' : '')
  const moves = legal(v)
    .map((m) => ({ m, ...evaluate(v, m, weights) }))
    .sort((a, b) => b.score - a.score)
  const top = moves[0],
    sum = moves.reduce((a, x) => a + Math.exp((x.score - top.score) / 3), 0)
  const castShares = new Map<number, number>()
  for (const { m, score } of moves)
    if (m.type === 'cast')
      castShares.set(m.index, (castShares.get(m.index) ?? 0) + Math.exp((score - top.score) / 3) / sum)
  const execute = (m: Move) => {
    history.push(fork(g))
    fight(g, g.priority, m)
    limit = 16
    inspect()
  }
  $('board').innerHTML =
    `<div class="tag red">Turn ${g.turn} &nbsp; / &nbsp; ${v.you.name} to act &nbsp; / &nbsp; ${g.afterCombat ? 'Second main' : g.phase}</div>
 <div class="seats">${[v.you, v.foe].map((s) => `<div><b>${s.name} &nbsp; ${s.life} life &nbsp; ${s.mana}/${s.maxMana} mana</b><div>${s.units.map(unit).join(', ') || 'No creatures'}</div></div>`).join('')}</div>
 ${g.stack?.length ? '<b>Pending</b> &nbsp; ' + g.stack.map((x) => esc(x.card.name)).join(', ') + '<br>' : ''}
 <span class="muted">${mechanicText(g.mechanic!)} ${v.you.mechanicUsed ? 'Already used.' : ''}</span>
 ${castShares.size ? `<details><summary>Legal cards by combined share</summary>${[...castShares].map(([index, p]) => `<div class="metric"><span>${esc(v.hand[index].name)} (slot ${index + 1})</span><b>${pct(p)}</b></div>`).join('')}<p class="note">Each hand slot combines its legal targets. Combat and pass actions take the remaining share.</p></details>` : ''}`
  const recommended = chooseFast(v, weights)
  $('recommend').textContent = label(recommended)
  $('play').onclick = () => execute(recommended)
  $('choices').innerHTML =
    '<div class="listHead tag"><span>' +
    moves.length +
    ' legal moves</span><span>Score / Share</span></div>' +
    moves
      .slice(0, limit)
      .map(({ m, score, parts }, i) => {
        const share = pct(Math.exp((score - top.score) / 3) / sum)
        const card = m.type === 'cast' ? v.hand[m.index] : null
        return `<button class="action ${i ? '' : 'topmove'}"><span class="metric"><span>${esc(label(m))}</span><span class="result">${score.toFixed(2)} / ${share}</span></span>${card ? '<small>' + esc(costLabel(card) + ' ' + (card.kind === 'creature' ? card.power + '/' + card.health + ' ' : '') + cardRules(card)) + '</small>' : ''}<span class="raw">${parts.map((x, j) => factors[j] + ' ' + +x.toFixed(2)).join(' / ')}</span><span class="bar"><span style="width:${share}"></span></span></button>`
      })
      .join('')
  $('choices')
    .querySelectorAll('button')
    .forEach((b, i) => (b.onclick = () => execute(moves[i].m)))
  if (moves.length > limit) {
    $('more').innerHTML = '<button>Show more moves</button>'
    $('more').firstElementChild!.addEventListener('click', () => {
      limit += 30
      inspect()
    })
  }
}
sliders()
restart()
const fast = scores[0]
const sorted = [...scores].sort((a, b) => b.elo - a.elo)
const head = pairs.filter((p) => p.i === 0)
const vsSearch = head.find((p) => p.j === 3)!
$('matchHeadline').textContent =
  'System 1 beat two-ply in ' +
  pct(vsSearch.win / (vsSearch.win + vsSearch.loss + vsSearch.draw)) +
  ' of games.'
$('winChart').innerHTML += head
  .map((p) => {
    const rate = pct(p.win / (p.win + p.loss + p.draw))
    return `<div class="win"><span>vs ${scores[p.j].name}</span><div class="bar"><span style="width:${rate}"></span></div><b>${rate}</b></div>`
  })
  .join('')
$('tradeoff').textContent =
  `System 1 missed ${fast.misses} of ${num(fast.chances)} chances to win in one move. Two-ply missed ${scores[3].misses} of ${num(scores[3].chances)}. A missed chance can still lead to a win later.`
$('speed').textContent =
  `System 1 usually picked a move in under a millisecond. It took longer on ${fast.slow} of ${num(fast.moves)} decisions. After we sped up the comparison of blockers, ${num(selfPlay.n + sixBySix.n - selfPlay.slow - sixBySix.slow)} of ${num(selfPlay.n + sixBySix.n)} follow-up decisions finished under a millisecond.`
function standings() {
  $('standings').innerHTML =
    `<div class="heading"><h2>Bot standings</h2><p>${num(games / 2)} matched pairs in Edition II</p></div>
 <div class="split">
 <div><h3>Win rate &amp; Elo</h3>${sorted
   .map(
     (
       s,
     ) => `<div class="rank ${s === fast ? 'accent' : ''}"><div class="metric"><b>${s.name}</b><span class="small">${pct(s.w / s.games)} &nbsp; / &nbsp; ${s.elo} Elo</span></div>
 <div class="bar"><span style="width:${pct(s.w / s.games)}"></span></div>
 <p>${num(s.w)} wins in ${num(s.games)} &nbsp; / &nbsp; ${(s.turns / s.games).toFixed(1)} turns per game</p>
 <p class="note">${s.p50.toFixed(3)} ms median &nbsp; / &nbsp; ${s.p95.toFixed(3)} ms p95<br>
 ${num(s.misses)} of ${num(s.chances)} immediate wins missed (${pct(s.misses / s.chances)})</p></div>`,
   )
   .join('')}
 <details><summary>Where the time went</summary><p class="note">The median is the middle time. The p95 is the time by which 95% of decisions finished. We timed reading the board, listing legal moves and choosing one. ${fast.slow} of ${num(fast.moves)} System 1 decisions took at least 1 ms. The longest took ${fast.max.toFixed(2)} ms. Node ${runtime} wall times include runtime pauses.</p>
 <p><b>Fast selection follow-up</b></p>
 <p class="note">The inspector’s fast selector scores blocker pairs once and builds just the winning formation. It agreed on all ${num(selfPlay.n)} decisions across 192 self-play games. Its p95 was ${selfPlay.p95.toFixed(3)} ms. With six attackers and six blockers, p95 was ${sixBySix.p95.toFixed(3)} ms over ${num(sixBySix.n)} repeats. Across both tests, ${selfPlay.slow + sixBySix.slow} decisions reached 1 ms. The standings retain the original tournament timings.</p></details>
 </div>
 <article><div class="tag red">Paired results</div><h3>Head to head</h3><p class="note">Each row shows wins for the left and right bot. Select a matchup for the seat swaps.</p>
 ${pairs
   .map((p) => {
     const n = p.win + p.loss + p.draw,
       x = (p.win + 0.5 * p.draw) / n
     return `<details ${p.i === 0 && p.j === 3 ? 'open' : ''}><summary>${scores[p.i].name} vs ${scores[p.j].name}</summary>
 <p class="note">${scores[p.i].name} took both seats in ${p.sweeps} pairs. ${scores[p.j].name} took both in ${p.swept}. They split ${p.split}. Mean length was ${(p.turns / n).toFixed(1)} turns. Approximate 95% interval for ${scores[p.i].name} across the tested rules runs from ${pct(Math.max(0, x - 1.96 * p.se))} to ${pct(Math.min(1, x + 1.96 * p.se))}.</p></details>
 <div class="match"><b class="red">${num(p.win)}</b><div><div class="bar"><span style="width:${pct(x)}"></span></div><small>${pct(x)} vs ${pct(1 - x)}</small></div><b>${num(p.loss)}</b></div>`
   })
   .join('')}</article>
 </div>
 <details><summary>How to read the comparison</summary>
 <p>Each of four seeded deals per mechanic supplies the same two 40-card decks twice, swapping seats. Batch Elo fits all six matchup scores with a mean of 1500. These ratings apply only to this field.</p>
 <p>Random samples legal actions uniformly. Greedy favors immediate stats and damage. System 1 adds trade, trigger, resource and lethal estimates. Two-ply simulates a move and the next priority decision. It maximizes its own follow-up or minimizes the rival’s reply. Hidden cards are unplayable in its forecast, so responses can surprise it.</p>
 <p>In the pilot, a tie break sometimes favored a projected win over an immediate win. The published tournament ranks an immediate finish first. Decks, seeds and all other policies stayed fixed.</p><p>The referee tests wins after one legal action, including automatic passes, on the true state. Only positions with a choice count. A bot can miss a win it cannot know is certain. The count excludes longer combinations.</p></details>`
}
standings()
