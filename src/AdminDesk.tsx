import type { Overview } from './signals'
import type { Ticket } from './support'
import { Appearance } from './Appearance'
import { ManaburnSelect } from './ManaburnSelect'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Download,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
  BookOpen,
  Coins,
  ScrollText,
  GitCompareArrows,
  Feather,
  Palette,
  Layers3,
} from 'lucide-react'
import { Art, PreviewArt, CardContext, Detail, Rule, Sigil, coverArt, artPath } from './ui'
import { familyKey } from './families'
import { SetLibrary } from './SetLibrary'
import {
  artMinimum,
  designMinimum,
  coverage,
  operations,
  deliveredMargin,
  fromCents,
  dollars,
  total,
  type Entry,
  type LedgerItem,
  type Index,
  type Stage,
} from './ledger'
import type { Allowance } from './allowance'
import type { NightReport } from './nightReport'
import type { Card, World } from './world'
import './admin.css'

const date = (ms: number | null) =>
  ms
    ? new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Date unavailable'
const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB')
function elapsed(ms: number) {
  if (ms < 1000) return ms + ' ms'
  if (ms < 60000) return (ms / 1000).toFixed(1) + ' s'
  return Math.floor(ms / 60000) + 'm ' + Math.floor((ms % 60000) / 1000) + 's'
}
const num = (n: number) => n.toLocaleString('en-US')
const cards = (w: World) => [...w.cards, ...(w.extras ?? [])]
const tokens = (w: World) => w.extras?.filter((c) => c.bell! > 125) ?? []
const plates = (w: World) =>
  w.design?.preview
    ?.map((id) => w.cards.find((c) => c.id === id)!)
    .filter(Boolean)
    .slice(0, 3)
const cover = (w: World) =>
  plates(w)?.length === 3
    ? plates(w)!
    : [w.cards[0], w.cards[Math.floor(w.cards.length / 3)], w.cards[w.cards.length - 1]].filter(Boolean)
const attention = (s: LedgerItem) =>
  s.funding === 'unverified' || s.sheets > s.ready || s.warnings > 0 || coverage(s) === 'Partial'
const message = (e: unknown) => (e instanceof Error ? e.message : 'Connection interrupted.')
class Locked extends Error {}
async function api<T>(path = '', body?: Record<string, string>): Promise<T> {
  const response = await fetch('/api/admin' + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (response.status === 401) throw new Locked('Unlock the generation ledger.')
  if (!response.ok)
    throw Error(((await response.json()) as { error?: string }).error || 'Ledger unavailable.')
  return response.json()
}

function Unlock({ open }: { open: () => void }) {
  const [pending, setPending] = useState(false),
    [error, show] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const key = String(new FormData(form).get('key') || '').trim()
    if (!key || pending) return
    setPending(true)
    show('')
    try {
      await api('/unlock', { key })
      history.replaceState(null, '', '/admin')
      form.reset()
      open()
    } catch (e) {
      show(e instanceof Locked ? 'Check your operator key and try again.' : message(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="wm-unlock">
      <form onSubmit={submit} autoComplete="off">
        <Appearance />
        <Sigil size={68} />
        <div className="ld-label">Maelstrom · Private archive</div>
        <h1>Generation ledger</h1>
        <a className="owner-login" href="/settings">Sign in with an authorized account</a>
        <label>
          Operator key
          <input
            name="key"
            type="password"
            autoComplete="current-password"
            required
            spellCheck={false}
            placeholder="Enter your private key"
          />
        </label>
        <button disabled={pending}>
          {pending ? 'Unlocking…' : 'Unlock ledger'} <ArrowRight size={18} />
        </button>
        {error && <p role="alert">{error}</p>}
        <small>
          <ShieldCheck size={16} /> Operator access for eight hours
        </small>
        <p>Unlocking while signed in also lets this player session use studio funds for a new set.</p>
        <a href="/">Return to Maelstrom</a>
      </form>
    </div>
  )
}

function Budget({ label, balance, floor }: { label: string; balance?: Allowance; floor: number }) {
  const available = balance?.status === 'ready' ? balance : null
  if (!available)
    return (
      <div>
        <label>{label}</label>
        <strong>{balance?.status === 'offline' ? 'Offline' : 'Unavailable'}</strong>
        <small>{balance?.status === 'uncapped' ? 'Set a key limit to resume' : 'Paid work paused'}</small>
      </div>
    )
  const period = available.reset ? 'Resets ' + available.reset + ' · UTC' : 'No automatic reset'
  return (
    <div>
      <label>{label} left</label>
      <strong>
        ${available.left.toFixed(2)} <span>of ${available.cap.toFixed(2)}</span>
      </strong>
      <progress aria-label={label + ' remaining'} value={available.left} max={available.cap || 1} />
      <small>
        {available.left < floor && <b className="ld-warning">Low · </b>}
        {period}
      </small>
    </div>
  )
}

const money = (nano: number | null) =>
  nano == null
    ? 'Unknown'
    : (nano / 1e9).toLocaleString('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: Math.abs(nano) < 10_000_000 ? 9 : 2,
      })
const recorded = (amount: number, calls: number, priced: number) =>
  !calls ? 'No calls' : !priced ? 'Unknown' : dollars(amount) + (calls !== priced ? ' + ?' : '')
const percent = (fraction: number) => (100 * fraction).toFixed(1) + '%'
const shade = (value: number | null) => (value == null ? '' : value < 0 ? 'ld-warning' : 'ld-positive')

function DraftNight({ lock, epoch }: { lock: () => void; epoch: number }) {
  const [open, setOpen] = useState(false)
  const [report, setReport] = useState<NightReport>()
  const [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    let current = true
    fail('')
    api<NightReport>('/draft-night')
      .then((r) => {
        if (current) setReport(r)
      })
      .catch((e) => {
        if (!current) return
        if (e instanceof Locked) lock()
        else fail(message(e))
      })
    return () => {
      current = false
    }
  }, [epoch, lock, open])
  const replies = report?.replies ?? []
  const count = (value: string) => replies.filter((r) => r.experience === value).length
  return (
    <details className="ld-breakdown ld-overview" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <b>Game night</b>
        <span>Table pace &amp; private duel feedback</span>
      </summary>
      {open &&
        (error ? (
          <p role="alert">{error}</p>
        ) : !report ? (
          <p>Opening report…</p>
        ) : (
          <div>
            <section>
              <h3>Recent multiplayer tables</h3>
              <p>
                Draft wait time runs from the first pick to the last in a pass. Sealed includes opening
                packs in build time. Times include breaks.
              </p>
              {!report.tables.length && <p>No measured tables yet.</p>}
              {report.tables.map((t, i) => (
                <dl key={i}>
                  <dt>
                    <b>
                      {t.rehearsal && 'Automated · '}
                      {t.title}
                    </b>{' '}
                    · {t.sealed ? 'Sealed' : 'Draft'} · {t.seats} players · {t.day} UTC
                  </dt>
                  {!t.sealed && (
                    <div>
                      <dt>Longest wait · {t.passes} passes</dt>
                      <dd>{t.longestWait === null ? 'Pending' : elapsed(t.longestWait)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{!t.sealed && 'Draft · '}Build · Duels</dt>
                    <dd>
                      {(t.sealed ? [t.build, t.battle] : [t.draft, t.build, t.battle])
                        .map((ms) => (ms === null ? '—' : elapsed(ms)))
                        .join(' · ')}
                    </dd>
                  </div>
                </dl>
              ))}
            </section>
            <section style={{ overflowWrap: 'anywhere' }}>
              <h3>Private feedback</h3>
              {replies.length ? (
                <p>
                  Latest {replies.length} replies · {count('smooth')} smooth · {count('slow')} slow ·{' '}
                  {count('confusing')} confusing
                </p>
              ) : (
                <p>No replies yet.</p>
              )}
              {replies.map((r, i) => (
                <div key={i} style={{ marginBlock: 12 }}>
                  <b>
                    {r.title} · {r.experience}
                  </b>
                  <p>
                    {r.day} UTC · {r.seats} seats · Round {r.round}
                  </p>
                  {r.note && <p dir="auto">{r.note}</p>}
                </div>
              ))}
            </section>
          </div>
        ))}
    </details>
  )
}

function Totals({ data }: { data: Index }) {
  const { sales, spend } = data
  const result = operations(data)
  const active = data.items.filter((item) => item.drafting).length
  const saved = data.items.length - active
  return (
    <div className="ld-overview">
      <section className="ld-stats ld-finance" aria-label="All-time receipts and spending in US dollars">
        <div>
          <label>Stripe receipts</label>
          <strong>{money(result.gross)}</strong>
          <small>
            {num(result.paid)} paid · {num(sales.delivered)} delivered
          </small>
        </div>
        <div>
          <label>Recorded spend</label>
          <strong>{money(result.costs)}</strong>
          <small className={spend.priced !== spend.calls ? 'ld-warning' : ''}>
            {num(spend.priced)} of {num(spend.calls)} {spend.calls === 1 ? 'call' : 'calls'} priced
          </small>
        </div>
        <div>
          <label>Receipts less spend</label>
          <strong className={shade(result.difference)}>{money(result.difference)}</strong>
          <small>Before fees and refunds</small>
        </div>
        <div>
          <label>Generation margin</label>
          <strong className={shade(result.margin)}>
            {result.margin == null ? '—' : percent(result.margin)}
          </strong>
          <small>
            {!sales.delivered
              ? 'No paid deliveries'
              : result.margin == null
                ? 'Incomplete delivery costs'
                : 'Paid deliveries only'}
          </small>
        </div>
      </section>
      <section className="ld-stats ld-inventory" aria-label="All editions and provider budgets">
        <div>
          <label>Saved sets</label>
          <strong>{num(saved)}</strong>
          <small>
            {active} active · {data.items.filter(attention).length} to review
          </small>
        </div>
        <div>
          <label>Awaiting delivery</label>
          <strong>{money(result.outstandingNano)}</strong>
          <small>
            {sales.making} in progress · {sales.unused} unused
          </small>
        </div>
        <Budget label="Design" balance={data.balances?.design} floor={designMinimum} />
        <Budget label="Illustration" balance={data.balances?.art} floor={artMinimum} />
      </section>
      <details className="ld-breakdown">
        <summary>
          <b>Orders &amp; spending</b>
          <span>
            All time · USD · {num(sales.openOrders)} open {sales.openOrders === 1 ? 'order' : 'orders'}
          </span>
        </summary>
        <div>
          <section>
            <h3>Stripe payments</h3>
            <dl>
              <div>
                <dt>Delivered · {sales.delivered}</dt>
                <dd>{money(result.deliveredNano)}</dd>
              </div>
              <div>
                <dt>In progress · {sales.making}</dt>
                <dd>{money(fromCents(sales.makingCents))}</dd>
              </div>
              <div>
                <dt>Unused · {sales.unused}</dt>
                <dd>{money(fromCents(sales.unusedCents))}</dd>
              </div>
              <div>
                <dt>Gross receipts · {result.paid}</dt>
                <dd>{money(result.gross)}</dd>
              </div>
            </dl>
            <p>
              Only verified payments count. {sales.openOrders} open and {sales.expiredOrders} expired
              orders are excluded. A failed generation returns its purchase to unused.
            </p>
          </section>
          <section>
            <h3>Generation expenses</h3>
            <dl>
              <div>
                <dt>Writing &amp; design</dt>
                <dd>
                  {recorded(
                    spend.writingNano,
                    spend.calls - spend.artCalls,
                    spend.priced - spend.artPriced,
                  )}
                </dd>
              </div>
              <div>
                <dt>Illustration</dt>
                <dd>{recorded(spend.artNano, spend.artCalls, spend.artPriced)}</dd>
              </div>
              <div>
                <dt>Total recorded</dt>
                <dd>{result.costs === null ? 'Unknown' : dollars(result.costs)}</dd>
              </div>
            </dl>
            <p>
              Historical sets without costs · {result.historical}. Partial records · {result.partial}.
              Totals include failed attempts, work in progress and earlier studio runs. Missing charges
              and reservations are excluded.
            </p>
            {!!data.unlinked && (
              <p>
                Attempts without a saved table · {data.unlinked}. Recorded cost included above ·{' '}
                {dollars(data.unlinkedNano)}.
              </p>
            )}
          </section>
        </div>
        <p>
          Receipts less spend includes payments for undelivered sets. Generation margin compares only
          delivered purchases with their own generation costs. Figures include provider charges and any
          writing estimates. They exclude refunds, disputes, payment fees, taxes and hosting.
        </p>
      </details>
    </div>
  )
}

function Sale({ item }: { item: LedgerItem }) {
  if (!item.receiptCents) {
    const description = {
      studio: 'Studio funded · No Stripe payment',
      released: 'Purchase released · No payment applied to this set',
      unverified: 'No verified payment for this order',
      none: 'No Stripe payment linked to this set',
      paid: 'Payment amount unavailable',
    }[item.funding]
    return <p className={item.funding === 'unverified' ? 'ld-warning' : 'ld-sub'}>{description}</p>
  }
  const gross = fromCents(item.receiptCents)
  const margin = deliveredMargin(item)
  const difference = margin == null && !item.priced ? null : gross - item.writing - item.art
  return (
    <section className="ld-sale" aria-label="Payment for this set">
      <div>
        <small>Stripe payment</small>
        <b>{money(gross)}</b>
      </div>
      <div>
        <small>Payment less cost</small>
        <b className={shade(difference)}>{money(difference)}</b>
      </div>
      <div>
        <small>Generation margin</small>
        <b className={shade(margin)}>
          {margin == null ? (item.drafting ? 'In progress' : 'Incomplete') : percent(margin)}
        </b>
      </div>
    </section>
  )
}

function Register({ data, active, pick }: { data: Index; active?: string; pick: (id: string) => void }) {
  const [q, search] = useState(''),
    [filter, setFilter] = useState('All sets')
  const shown = data.items.filter(
    (i) =>
      (filter === 'All sets' ||
        filter === i.family ||
        filter === coverage(i) ||
        (filter === 'Needs review' && attention(i)) ||
        (filter === 'Paid sets' && i.funding === 'paid') ||
        (filter === 'Released' && i.funding === 'released') ||
        (filter === 'Tracked' && i.measured)) &&
      [i.title, i.ruleName, i.id].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  )
  return (
    <aside className="ld-register" aria-label="Set register">
      <div className="ld-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="Search title or rule"
            value={q}
            onChange={(e) => search(e.target.value)}
            placeholder="Search sets or rules"
          />
        </label>
        <div>
          <ManaburnSelect aria-label="Filter sets" value={filter} onValueChange={setFilter}>
            {[
              'All sets',
              'Paid sets',
              'Released',
              'Studio',
              'Classic',
              'Published',
              'Tracked',
              'Historical',
              'Needs review',
              'In progress',
            ].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </ManaburnSelect>
          <span aria-live="polite">
            {shown.length} of {data.items.length}
          </span>
        </div>
      </div>
      <div className="ld-list">
        {!shown.length && (
          <div className="ld-empty">
            No matching sets.
            <button
              onClick={() => {
                search('')
                setFilter('All sets')
              }}
            >
              Clear filters
            </button>
          </div>
        )}
        {shown.map((item) => (
          <button
            className="ld-entry"
            aria-current={item.id === active ? 'true' : undefined}
            key={item.id}
            onClick={() => pick(item.id)}
          >
            <span className="ld-sample">
              {item.sample ? (
                <Art card={item.sample} />
              ) : (
                <img loading="lazy" width="52" height="62" alt="" src={coverArt(item.seed)} />
              )}
            </span>
            <span>
              <b>{item.title}</b>
              <small>
                {item.funding === 'paid'
                  ? 'Paid'
                  : item.funding === 'released'
                    ? 'Released'
                    : item.family}{' '}
                · {date(item.opened || item.finished)}
              </small>
              <span className={attention(item) ? 'ld-warning' : ''}>
                {attention(item) ? 'Review · ' : ''}
                {coverage(item)}
                {item.measured
                  ? ' · ' + total(item)
                  : item.held
                    ? ' · ' + item.ready + '/' + item.sheets + ' sheets'
                    : ''}
              </span>
            </span>
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
    </aside>
  )
}

function Hero({
  item,
  world,
  inspect,
}: {
  item: LedgerItem
  world: World | null
  inspect: (c: Card) => void
}) {
  return (
    <section className="ld-hero">
      <div>
        <div className="ld-label">
          {item.family === 'Studio'
            ? 'Game Master'
            : item.family === 'Classic'
              ? 'Quick Classic'
              : 'Published set'}{' '}
          <span>✦</span> {date(item.opened || item.finished)}
        </div>
        <h2>{item.title}</h2>
        <p>
          {item.failure ? item.failure + ' failed' : item.drafting ? 'In progress' : item.ruleName}
          {item.cards ? ' · ' + item.cards + ' designs' : ''} · {item.tables}{' '}
          {item.tables === 1 ? 'table' : 'tables'}
          {item.opened && item.finished ? ' · ' + elapsed(item.finished - item.opened) : ''}
        </p>
      </div>
      {world && (
        <div className="ld-triptych">
          {cover(world).map((c) => (
            <button key={c.id} onClick={() => inspect(c)} aria-label={'Inspect ' + c.name}>
              <PreviewArt card={c} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function Pricing() {
  return (
    <details className="ld-explain">
      <summary>How costs are calculated</summary>
      <p>
        OpenRouter reports the cost of each Gemini 4 Neon design turn and Nano Banana 3 sheet. Each image
        receipt already includes its prompt and image tokens. A reservation only limits what the studio
        may attempt. Balances come from separate production keys and may lag active calls. New designs
        need ${designMinimum.toFixed(2)} available. Six sheets need ${artMinimum.toFixed(2)} after other
        reservations. Below those levels, new commissions stop. These limits exclude Workers AI.
      </p>
      <p>
        For Llama 3.3 70B on Workers AI we estimate costs from stored rates of $0.293 per million input
        tokens and $2.253 per million output tokens, before shared allowances. Hosting, image conversion
        and database overhead are outside this calculation.
      </p>
      <p>
        The payment comparison subtracts this set’s recorded generation cost from the verified Stripe
        payment. It excludes payment fees, refunds, disputes, taxes and overhead. Missing receipts remain
        unknown, even on a failed sheet. A redraft reuses the edition. The original generation counts
        once.
      </p>
      <a
        href="https://developers.cloudflare.com/workers-ai/platform/pricing/"
        target="_blank"
        rel="noreferrer"
      >
        Workers AI pricing ↗
      </a>{' '}
      ·{' '}
      <a
        href="https://openrouter.ai/docs/cookbook/administration/usage-accounting"
        target="_blank"
        rel="noreferrer"
      >
        OpenRouter usage ↗
      </a>
    </details>
  )
}

function Sheets({ entry }: { entry: Entry }) {
  if (!entry.sheets.length) return null
  return (
    <section className="ld-sheets">
      <h3>Art sheets</h3>
      <div>
        {entry.sheets.map((s) => (
          <div key={s.sheet} data-ok={s.result === 'ready'}>
            <small>Sheet {s.sheet + 1}</small>
            <b>
              {s.result === 'ready'
                ? 'Saved'
                : s.result === 'started'
                  ? 'Unconfirmed'
                  : s.result.startsWith('failed-')
                    ? 'Failed'
                    : 'Fallback'}
            </b>
            <small>
              {s.result.startsWith('failed-')
                ? s.result.slice(7)
                : s.result.startsWith('fallback-')
                  ? s.result.slice(9)
                  : clock(s.created)}
            </small>
          </div>
        ))}
      </div>
    </section>
  )
}

function Costs({ item, entry, trace }: { item: LedgerItem; entry: Entry; trace: () => void }) {
  const w = entry.world
  const status = coverage(item)
  const fresh = w ? cards(w).filter((c) => c.sheet).length : 0
  const art = entry.steps.filter((e) => e.service === 'art'),
    text = entry.steps.filter((e) => e.service === 'writing')
  const priced = (steps: Stage[]) => steps.filter((e) => e.nano !== null).length
  const amount = (steps: Stage[], n: number, expected: number | null) =>
    priced(steps)
      ? dollars(n) +
        (steps.length > priced(steps) || (expected !== null && expected > steps.length) ? ' + ?' : '')
      : steps.length || expected !== 0 || !item.measured || item.drafting
        ? 'Unknown'
        : '$0.00'
  const missing = text.some((t) => t.input === null || t.output === null)
  return (
    <div className="ld-section">
      <div className="ld-line">
        <div>
          <div className="ld-label">Set generation</div>
          <strong className="ld-sum">{total(item)}</strong>
        </div>
        <span className="ld-badge">{status}</span>
      </div>
      <Sale item={item} />
      {status === 'Published' ? (
        <p>
          This edition was published before play. Opening another table reuses its cards and paintings.
        </p>
      ) : (
        <>
          {status === 'Historical' && (
            <p className="ld-note">
              This set predates per-call tracking. Its saved rule, cards and{' '}
              {item.sheets ? 'sheet records remain available.' : 'art remain available.'} Writing usage
              and provider charges were never recorded.
            </p>
          )}
          {status === 'Partial' && (
            <p className="ld-note">
              Some usage is missing. The subtotal includes only priced calls. Failed requests can still
              incur a charge.
            </p>
          )}
          {status === 'Local' && (
            <p>This run used local writing and existing art. No generation providers were called.</p>
          )}
          {status === 'In progress' && (
            <p>Costs are still arriving. This view refreshes while the edition is being made.</p>
          )}
          {item.writing > 0 && item.art > 0 && (
            <div className="ld-mix">
              <div>
                <span style={{ width: (100 * item.writing) / (item.writing + item.art) + '%' }} />
              </div>
              <small>
                Writing {((100 * item.writing) / (item.writing + item.art)).toFixed(1)}% · Illustration{' '}
                {((100 * item.art) / (item.writing + item.art)).toFixed(1)}% of known cost
              </small>
            </div>
          )}
          <div className="ld-cost">
            <div>
              <Feather />
              <span>
                <b>Writing &amp; design</b>
                <small>
                  {item.measured
                    ? text.length
                      ? num(item.input) +
                        ' in · ' +
                        num(item.output) +
                        ' out' +
                        (missing ? ' · partial counts' : '') +
                        ' · ' +
                        text.length +
                        (text.length === 1 ? ' call' : ' calls')
                      : 'No writing calls recorded'
                    : 'Token counts unavailable'}
                </small>
              </span>
              <span>
                <b>{amount(text, item.writing, item.expected)}</b>
                <small>
                  {priced(text)
                    ? item.neonCalls
                      ? item.neonCalls === text.length
                        ? 'Provider receipts'
                        : 'Reported and estimated'
                      : 'List price'
                    : text.length
                      ? 'Usage missing'
                      : item.measured
                        ? 'Local'
                        : 'Untracked'}
                </small>
              </span>
            </div>
            <div>
              <Palette />
              <span>
                <b>Illustration</b>
                <small>
                  {item.sheets
                    ? item.ready + ' of ' + item.sheets + ' sheets saved · ' + fresh + ' new paintings'
                    : item.drafting
                      ? 'Awaiting sheets'
                      : 'archive paintings'}
                </small>
              </span>
              <span>
                <b>{amount(art, item.art, item.sheets)}</b>
                <small>
                  {priced(art)
                    ? 'Reported'
                    : item.sheets
                      ? 'No receipts'
                      : item.measured
                        ? 'Reused'
                        : 'Untracked'}
                </small>
              </span>
            </div>
          </div>
          {!!item.held && (
            <p className="ld-sub">
              {dollars(item.held * 1e7)} reserved for art. Reservations are excluded from the total.
            </p>
          )}
          <Sheets entry={entry} />
          <button className="ld-next" onClick={trace}>
            Inspect agent trace <ArrowRight size={16} />
          </button>
        </>
      )}
      {item.family !== 'Published' && (
        <details className="ld-explain">
          <summary>How this set was made</summary>
          {item.family === 'Studio' ? (
            <>
              <p>
                {entry.world?.cards.some((c) => c.script) ||
                (item.drafting && !!item.neonCalls) ||
                item.failure
                  ? 'Gemini 4 Neon compares concepts, designs the ten draft plans, writes executable cards and directs their illustrations. The engine compiles the printed abilities and plays seeded eight-seat drafts. The editor can inspect the results, revise cards and replay before publication.'
                  : 'This edition adapts a shared pool of 120 designs. The game engine validates the writer’s suggestions and sets the timing, stats, keywords and costs locally.'}
              </p>
              <p>
                Five chapters each cover 24 draft cards. Open the trace for the decisions, test results
                and any failed steps.
              </p>
              <p>
                When the studio is funded, one call paints 24 scenes at a time. Five sheets cover the
                draft. The sixth covers five lands, any tokens the set uses and selected repaints. A
                failure stops publication and releases any purchase. The finished set is saved once for
                every player.
              </p>
            </>
          ) : (
            <p>
              Quick Classic can ask a writer for one proposal. The engine composes the rules and cards
              locally, then chooses existing paintings. Older editions may use earlier rules. Redrafts
              reopen the original set.
            </p>
          )}
        </details>
      )}
      <Pricing />
    </div>
  )
}

function EvidenceText({ text }: { text: string }) {
  if (text.trimStart().startsWith('{')) {
    try {
      const data = JSON.parse(text)
      const label = data.simulatorVersion
        ? 'Match results'
        : data.scriptCoverage
          ? 'Card and illustration checks'
          : data.rows
            ? 'Card designs'
            : data.tool
              ? 'Editorial action'
              : 'Structured record'
      return (
        <details>
          <summary>{label}</summary>
          <pre>{JSON.stringify(data, null, 2)}</pre>
        </details>
      )
    } catch {
      /* Earlier editions stored plain text. */
    }
  }
  return <p>{text}</p>
}
function Event({ e, base }: { e: Stage; base: number }) {
  const isCall = !!e.service
  const result = isCall ? e.result : e.request
  const label = result?.status || 'pending'
  const detail = e.request
  const timing = base <= e.at ? '+' + elapsed(e.at - base) : clock(e.at)
  return (
    <details className="ld-event" data-status={label}>
      <summary>
        <span>
          <b>{e.stage}</b>{' '}
          <i>
            {label === 'ok'
              ? 'Complete'
              : label === 'pending'
                ? 'Unconfirmed'
                : label === 'fallback'
                  ? 'Fallback'
                  : label}
          </i>
          <small>{result?.summary || 'The request started. No receipt yet.'}</small>
        </span>
        <span>
          <b>
            {isCall
              ? e.nano === null
                ? 'Unknown'
                : (detail.rates ? '≈ ' : '') + dollars(e.nano)
              : timing}
          </b>
          <small>{result?.duration != null ? elapsed(result.duration) : isCall ? timing : ''}</small>
        </span>
      </summary>
      <div>
        <p>
          {clock(e.at)} · {timing}
          {detail.model ? ' · ' + detail.model : ''}
        </p>
        {isCall && (
          <>
            <p>{detail.summary}</p>
            <p>
              {e.input ?? 'Unknown'} input tokens · {e.output ?? 'Unknown'} output tokens
              {detail.maxTokens
                ? ' · ' +
                  detail.maxTokens +
                  ' token limit' +
                  (detail.temperature != null
                    ? ' · temperature ' + detail.temperature
                    : ' · medium reasoning')
                : ''}
            </p>
          </>
        )}
        {detail.rates && (
          <p>
            Per million tokens · ${detail.rates[0]} input · ${detail.rates[1]} output
          </p>
        )}
        {detail.selected?.map((s, i) => (
          <EvidenceText key={i} text={s} />
        ))}
        {e.result?.selected?.length ? (
          <details>
            <summary>Proposed content</summary>
            {e.result.selected.map((s, i) => (
              <EvidenceText key={i} text={s} />
            ))}
          </details>
        ) : null}
        {detail.instructions && (
          <details>
            <summary>Instructions</summary>
            <p>{detail.instructions}</p>
          </details>
        )}
        {detail.prompt && (
          <details>
            <summary>Creative input</summary>
            <pre>{detail.prompt}</pre>
          </details>
        )}
      </div>
    </details>
  )
}
function Timeline({ item, entry }: { item: LedgerItem; entry: Entry }) {
  return (
    <div className="ld-section">
      <h3>Agent trace</h3>
      <p>
        {entry.steps.length
          ? 'Open a step for inputs, timing, usage and validation. One Game Master carries its decisions from each chapter to the next.'
          : item.drafting
            ? 'Waiting for the first step.'
            : item.family === 'Published'
              ? 'Published edition. No inference ran when a table opened.'
              : 'Only the saved edition and any sheet records survive. This run predates tracing.'}
      </p>
      <div className="ld-timeline">
        {entry.steps.map((e, i) => (
          <Event key={i} e={e} base={item.opened ?? entry.steps[0].at} />
        ))}
        {item.finished && (
          <div className="ld-end">
            <b>Saved to archive</b> · {date(item.finished)} · {clock(item.finished)}
          </div>
        )}
      </div>
      <Sheets entry={entry} />
    </div>
  )
}

function Edition({ world: w, inspect }: { world: World; inspect: (c: Card) => void }) {
  const [show, choose] = useState<'Set' | 'Gallery'>('Set')
  return (
    <div className="ld-section">
      <div className="ld-line">
        <h3>{show === 'Set' ? 'Design notes' : cards(w).length + ' designs'}</h3>
        <button className="ld-next" onClick={() => choose(show === 'Set' ? 'Gallery' : 'Set')}>
          {show === 'Set' ? 'Browse all cards' : 'Design notes'} <ArrowRight size={16} />
        </button>
      </div>
      {show === 'Gallery' ? (
        <div className="ld-gallery">
          <SetLibrary world={{ ...w, cards: cards(w) }} inspect={inspect} />
        </div>
      ) : (
        <>
          <div className="ld-brief">
            {w.ideas.length ? (
              w.ideas.map((idea, i) => <p key={i}>“{idea}”</p>)
            ) : (
              <p>No player ideas recorded.</p>
            )}
          </div>
          <p>{w.lore}</p>
          <h3>{w.ruleName}</h3>
          {w.design?.families?.length ? <Rule world={w} inspect={inspect} /> : <p>{w.ruleText}</p>}
          {w.design?.style && (
            <>
              <h3>Art direction</h3>
              <p>{w.design.style}</p>
            </>
          )}
          {w.design?.motifs && <p className="ld-sub">{w.design.motifs.join(' · ')}</p>}
          {!!w.extras?.length && (
            <>
              <h3>Tokens &amp; lands</h3>
              <div className="ld-cast">
                {w.extras.map((c) => (
                  <button key={c.id} onClick={() => inspect(c)}>
                    <span>
                      <PreviewArt card={c} />
                    </span>
                    {c.name}
                  </button>
                ))}
              </div>
            </>
          )}
          {!!w.design?.lanes?.length && (
            <>
              <h3>Draft plans</h3>
              <ol className="ld-plans">
                {w.design.lanes.map((plan, i) => (
                  <li key={i}>{plan}</li>
                ))}
              </ol>
            </>
          )}
          <p className="ld-sub">
            Seed {w.seed} · Edition {w.id}
          </p>
        </>
      )}
    </div>
  )
}

function identity(w: World) {
  return w.bellLaw
    ? [w.bellLaw.event, w.bellLaw.reward].join('/')
    : w.mechanic
      ? [w.mechanic.timing, w.mechanic.condition, w.mechanic.reward].join('/')
      : w.bell
        ? w.ruleText
        : w.rule
}
const normalized = (s: string) => s.trim().toLocaleLowerCase()
const shared = (a: string[], b: string[]) => {
  const set = new Set(b.map(normalized))
  return [...new Set(a.filter((s) => set.has(normalized(s))))]
}
function painting(c: Card) {
  return artPath(c) + (c.sheet ? '#' + c.sheet.tile : '')
}
function Overlap({ a, b }: { a: World; b: World }) {
  const match = (fn: (w: World) => string[]) => shared(fn(a), fn(b))
  const commonArt = match((w) => cards(w).map(painting))
  const commonNames = match((w) => w.cards.map((c) => c.name))
  const commonTokens = match((w) => tokens(w).map((c) => c.name))
  const commonPlans = match((w) => w.design?.lanes ?? [])
  const repeats = cards(a).length - new Set(cards(a).map(painting)).size
  const same = identity(a) === identity(b)
  const hasFamilies = !!(a.design?.families?.length || b.design?.families?.length)
  const triggers = match((w) => w.design?.families?.map(familyKey) ?? [])
  return (
    <>
      <div className="ld-pair">
        {[a, b].map((w) => (
          <div key={w.id}>
            <div>
              {cover(w).map((c) => (
                <span key={c.id}>
                  <Art card={c} />
                </span>
              ))}
            </div>
            <h3>{w.name}</h3>
            <p>
              <b>{w.ruleName}</b> · {w.ruleText}
            </p>
            {!!w.design?.families?.length && (
              <p className="ld-sub">{w.design.families.map((f) => f.name).join(' · ')}</p>
            )}
            {tokens(w).length > 0 && (
              <p className="ld-sub">
                {tokens(w)
                  .map((c) => c.name)
                  .join(' · ')}
              </p>
            )}
          </div>
        ))}
      </div>
      <div className="ld-similar">
        {hasFamilies ? (
          <p>
            <b>
              {triggers.length} shared card {triggers.length === 1 ? 'mechanic' : 'mechanics'}
            </b>{' '}
            · Compares triggers and conditions across named abilities. Effects can differ.
          </p>
        ) : (
          <p>
            <b>{same ? 'Same rule' : 'Different rules'}</b> · Compares triggers and rewards across named
            rules.
          </p>
        )}
        <p>
          <b>{commonArt.length} shared painting IDs</b> · {repeats} duplicate assignments inside {a.name}.
        </p>
        <p>
          <b>{commonNames.length} shared card names</b>
          {commonNames.length
            ? ' · ' + commonNames.slice(0, 10).join(', ') + (commonNames.length > 10 ? '…' : '')
            : ''}
        </p>
        {!!tokens(a).length && !!tokens(b).length && (
          <p>
            <b>{commonTokens.length} shared token names</b>
            {commonTokens.length ? ' · ' + commonTokens.join(', ') : ''}
          </p>
        )}
        {a.design?.lanes && b.design?.lanes && (
          <details>
            <summary>{commonPlans.length} matching draft plans</summary>
            {commonPlans.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </details>
        )}
      </div>
      <p className="ld-sub">
        Painting matches use exact print or sheet tile IDs. Similar scenes with different files can escape
        this check.
      </p>
    </>
  )
}
function Compare({ world: w, items, lock }: { world: World; items: LedgerItem[]; lock: () => void }) {
  const options = items.filter((i) => i.id !== w.id && !i.drafting)
  const [id, pick] = useState(
    options.find((i) => i.family === (w.bell ? 'Studio' : 'Classic'))?.id ?? options[0]?.id,
  )
  const [other, set] = useState<World | null>(null),
    [error, fail] = useState('')
  useEffect(() => {
    let valid = true
    set(null)
    fail('')
    if (id)
      void api<Entry>('/sets/' + id)
        .then((d) => {
          if (valid) set(d.world)
        })
        .catch((e) => {
          if (valid) {
            if (e instanceof Locked) lock()
            else fail(message(e))
          }
        })
    return () => {
      valid = false
    }
  }, [id, lock])
  return (
    <div className="ld-section">
      <h3>Compare editions</h3>
      {options.length ? (
        <>
          <ManaburnSelect aria-label="Compare with" value={id} onValueChange={pick}>
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title} · {date(x.finished)} · {x.id.slice(0, 5)}
              </option>
            ))}
          </ManaburnSelect>
          {other ? <Overlap a={w} b={other} /> : <p>{error || 'Opening comparison…'}</p>}
        </>
      ) : (
        <p>A second saved edition is needed for comparison.</p>
      )}
    </div>
  )
}
function save(item: LedgerItem, entry: Entry) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ item, entry }, null, 2)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'maelstrom-' + item.id + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const tabs = [
  ['Costs', Coins],
  ['Agent trace', ScrollText],
  ['Set', BookOpen],
  ['Compare', GitCompareArrows],
] as const
function Book({
  data,
  item,
  back,
  lock,
  epoch,
}: {
  data: Index
  item: LedgerItem
  back: () => void
  lock: () => void
  epoch: number
}) {
  const [entry, open] = useState<Entry>(),
    [error, fail] = useState('')
  const [tab, select] = useState('Costs')
  const [card, inspect] = useState<Card>()
  const [retry, bump] = useState(0)
  const mounted = useRef(true)
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  async function download() {
    try {
      const current = await api<Entry>('/sets/' + item.id)
      if (mounted.current) save(item, current)
    } catch (e) {
      if (e instanceof Locked) lock()
      else fail(message(e))
    }
  }
  useEffect(() => {
    let current = true
    fail('')
    api<Entry>('/sets/' + item.id)
      .then((d) => {
        if (current) open(d)
      })
      .catch((e) => {
        if (current) {
          if (e instanceof Locked) lock()
          else fail(message(e))
        }
      })
    return () => {
      current = false
    }
  }, [item.id, epoch, retry, lock])
  const w = entry?.world
  return (
    <article className="ld-book">
      <button className="ld-back" onClick={back}>
        <ArrowLeft size={18} /> All sets
      </button>
      {error ? (
        <div className="ld-empty" role="alert">
          {error}
          <button onClick={() => bump(retry + 1)}>Retry</button>
        </div>
      ) : !entry ? (
        <div className="ld-empty" role="status">
          Opening edition…
        </div>
      ) : (
        <CardContext.Provider
          value={{ world: w, modern: !!(w?.bell || w?.mechanic || w?.cards.length === 115) }}
        >
          <Hero item={item} world={entry.world} inspect={inspect} />
          <nav className="ld-tabs" aria-label="Edition details">
            {tabs.map(([name, Icon]) => (
              <button
                key={name}
                disabled={!w && (name === 'Set' || name === 'Compare')}
                onClick={() => select(name)}
                aria-pressed={tab === name}
              >
                <Icon size={16} />
                {name}
              </button>
            ))}
            <button
              aria-label="Download private set and trace as JSON"
              title="Download private set and trace as JSON"
              onClick={download}
            >
              <Download size={17} />
            </button>
          </nav>
          {tab === 'Costs' ? (
            <Costs item={item} entry={entry} trace={() => select('Agent trace')} />
          ) : tab === 'Agent trace' ? (
            <Timeline item={item} entry={entry} />
          ) : (
            w &&
            (tab === 'Set' ? (
              <Edition world={w} inspect={inspect} />
            ) : (
              <Compare world={w} items={data.items} lock={lock} />
            ))
          )}
          {card && <Detail card={card} close={() => inspect(undefined)} />}
        </CardContext.Provider>
      )}
    </article>
  )
}

function Pulse({ epoch, lock }: { epoch: number; lock: () => void }) {
  const [revision, bump] = useState(0)
  const [status, show] = useState<Overview>(),
    [failure, fail] = useState(''),
    [inbox, view] = useState(false)
  useEffect(() => {
    let live = true
    async function read() {
      try {
        const next = await api<Overview>('/signals')
        if (live) {
          show(next)
          fail('')
        }
      } catch (e) {
        if (live) {
          if (e instanceof Locked) lock()
          else fail(message(e))
        }
      }
    }
    void read()
    const t = setInterval(read, 60000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [lock, epoch, revision])
  return (
    <section className="studio-pulse">
      <header>
        <h2>Last 24 hours</h2>
        <button onClick={() => view(!inbox)} aria-expanded={inbox}>
          Support inbox {status?.waiting ?? ''}
        </button>
      </header>
      {failure ? (
        <p role="alert">{failure}</p>
      ) : (
        status && (
          <>
            <p role="status">
              <strong>{status.alerts.map((alert) => alert.replaceAll('_', ' ')).join(' · ')}</strong>
            </p>
            <div className="pulse-checks">
              <div>
                Stripe receipts <b>{dollars(fromCents(status.paid))}</b>
              </div>
              <div>
                Background jobs{' '}
                <b>{status.last ? new Date(status.last).toLocaleTimeString() : 'Awaiting heartbeat'}</b>
              </div>
              {status.links.map(({ name, status: state, checked }) => (
                <div key={name}>
                  {name}
                  <b>
                    {state} {checked && new Date(checked).toLocaleTimeString()}
                  </b>
                </div>
              ))}
            </div>
            <details>
              <summary>
                Activity · {status.unsent} events and {status.errors} error reports unexported
              </summary>
              <table>
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Last 24h</th>
                    <th>Previous 24h</th>
                  </tr>
                </thead>
                <tbody>
                  {status.rows.map((row) => (
                    <tr key={row.event}>
                      <td>{row.event.replaceAll('_', ' ')}</td>
                      <td>{row.recent}</td>
                      <td>{status.baseline ? row.previous : 'Partial'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!status.rows.length && <p>No recorded activity.</p>}
            </details>
          </>
        )
      )}
      {inbox && <Requests lock={lock} refresh={() => bump((n) => n + 1)} />}
    </section>
  )
}

function Requests({ lock, refresh }: { lock: () => void; refresh: () => void }) {
  const [tickets, load] = useState<Ticket[]>(),
    [error, fail] = useState(''),
    [pending, wait] = useState(false)
  useEffect(() => {
    let live = true
    void api<Ticket[]>('/support')
      .then((rows) => {
        if (live) load(rows)
      })
      .catch((e) => {
        if (live) {
          if (e instanceof Locked) lock()
          else fail(message(e))
        }
      })
    return () => {
      live = false
    }
  }, [lock])
  return (
    <div className="pulse-inbox">
      {error && <p role="alert">{error}</p>}
      {tickets?.length === 0 && <p>No open requests.</p>}
      {tickets?.map((t) => (
        <details key={t.id}>
          <summary>
            {date(t.created)} · {t.topic} · {t.id.slice(0, 8)}
          </summary>
          <p>{t.message}</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (pending) return
              const reply = String(new FormData(e.currentTarget).get('reply'))
              wait(true)
              fail('')
              try {
                load(await api<Ticket[]>('/support', { id: t.id, reply }))
                refresh()
              } catch (err) {
                if (err instanceof Locked) lock()
                else fail(message(err))
              } finally {
                wait(false)
              }
            }}
          >
            <label>
              Private reply in the player’s Settings
              <textarea name="reply" required maxLength={2000} />
            </label>
            <button disabled={pending}>Send reply and close</button>
          </form>
        </details>
      ))}
    </div>
  )
}

export function AdminDesk() {
  const [data, set] = useState<Index | null>(),
    [error, fail] = useState('')
  const [active, pick] = useState(''),
    [narrow, focus] = useState(false)
  const [epoch, refresh] = useState(0),
    [busy, spin] = useState(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const revision = useRef(0),
    scroll = useRef(0)
  const lock = useCallback(() => {
    revision.current++
    set(null)
    pick('')
    focus(false)
    fail('')
    spin(false)
  }, [])
  const read = useCallback(async () => {
    const rev = ++revision.current
    spin(true)
    fail('')
    try {
      const result = await api<Index>()
      while (result.more && rev === revision.current) {
        const page = await api<Index>('?offset=' + result.items.length)
        result.items.push(...page.items)
        result.more = page.more
      }
      if (rev === revision.current) {
        result.items = Array.from(new Map(result.items.map((i) => [i.id, i])).values())
        set(result)
        refresh((v) => v + 1)
      }
    } catch (e) {
      if (rev === revision.current) {
        if (e instanceof Locked) lock()
        else fail(message(e))
      }
    } finally {
      if (rev === revision.current) spin(false)
    }
  }, [lock])
  useEffect(() => {
    const requestingKey = () => new URLSearchParams(location.search).has('unlock')
    if (requestingKey()) lock()
    else void read()
    function restore(e: PageTransitionEvent) {
      if (e.persisted) {
        lock()
        void read()
      }
    }
    function check() {
      if (!document.hidden && !requestingKey()) void read()
    }
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('wm-ledger-session')
      channel.current.onmessage = (e) => {
        lock()
        if (e.data === 'player-out') void read()
      }
    }
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', check)
    return () => {
      channel.current?.close()
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', check)
    }
  }, [lock, read])
  useEffect(() => {
    if (!data) return
    // Account sessions can exceed the browser's signed 32-bit timeout.
    if (data.sessionMs > 2_147_483_647) return
    const timer = setTimeout(lock, data.sessionMs)
    return () => clearTimeout(timer)
  }, [data, lock])
  const running = data?.items.some((i) => i.drafting)
  useEffect(() => {
    if (!data) return
    const timeout = setTimeout(
      () => {
        if (!document.hidden && !busy) void read()
      },
      running ? 9000 : 120000,
    )
    return () => clearTimeout(timeout)
  }, [data, read, running, busy])
  async function logout() {
    try {
      await api('/lock', {})
      lock()
      channel.current?.postMessage('locked')
    } catch {
      fail('Could not lock this session. Reconnect and try again.')
    }
  }
  const item = data?.items.find((i) => i.id === active || i.generation === active) ?? data?.items[0]
  function choose(id: string) {
    scroll.current = window.scrollY
    pick(id)
    focus(true)
    window.scrollTo(0, 0)
  }
  function back() {
    focus(false)
    requestAnimationFrame(() => window.scrollTo(0, scroll.current))
  }
  return (
    <main className="wm-ledger">
      {data === null && !error ? (
        <Unlock open={read} />
      ) : (
        <div className={'ld-wrap' + (narrow ? ' ld-focused' : '')}>
          <header>
            <div>
              <Sigil size={52} />
              <div>
                <div className="ld-label">Maelstrom</div>
                <h1>Generation ledger</h1>
              </div>
            </div>
            <div>
              <Appearance />
              <button onClick={() => void read()} disabled={busy} aria-label="Refresh ledger">
                <RefreshCw size={17} />
                <span>Refresh</span>
              </button>
              {data?.access === 'account' ? (
                <button aria-label="Back to Settings" onClick={() => location.assign('/settings')}>
                  <ArrowLeft size={16} /> <span>Settings</span>
                </button>
              ) : (
                data && (
                  <button onClick={logout}>
                    <LockKeyhole size={16} /> Lock
                  </button>
                )
              )}
            </div>
          </header>
          {error && (
            <p className="ld-note" role="alert">
              {error} <button onClick={() => void read()}>Retry</button>
            </p>
          )}
          {data ? (
            <>
              <Totals data={data} />
              <Pulse epoch={epoch} lock={lock} />
              <DraftNight epoch={epoch} lock={lock} />
              <div className="ld-layout">
                <Register active={item?.id} data={data} pick={choose} />
                {item ? (
                  <Book key={item.id} item={item} data={data} epoch={epoch} back={back} lock={lock} />
                ) : (
                  <div className="ld-empty">
                    <Layers3 />
                    No editions yet. Create one at a draft table.
                  </div>
                )}
              </div>
            </>
          ) : (
            !error && <div className="ld-empty">Opening the ledger…</div>
          )}
        </div>
      )}
    </main>
  )
}
