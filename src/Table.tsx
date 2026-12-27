import { manaText } from './Mana'
import { manaNotation, ruleNotation } from './manaCost'
import { SealedPacks } from './Sealed'
import { remember, saved } from './briefStore'
import { PACK_SIZE } from './formats'
import { color, colorName } from './colors'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  Check,
  Layers,
  Shuffle,
  Sparkles,
  Swords,
  ScrollText,
  Crown,
  Plus,
  Minus,
  ChartColumn,
  LayoutGrid,
  List,
  SlidersHorizontal,
  TriangleAlert,
  ArrowDownWideNarrow,
  Eye,
} from 'lucide-react'
import { SCHOOLS, type Card, type School } from './world'
import { autoLands, cardType, basic, minimumSources, symbolsOf } from './edition'
import { recommend } from './strategy'
import { battleHistory } from './history'
import {
  Art,
  CardFace,
  CardRow,
  CardRules,
  cardRuleSegments,
  Chart,
  Detail,
  ManaCost,
  Modal,
  Sigil,
  Rule,
  SchoolIcon,
  cardRules,
  useCardPreview,
  costLabel,
  hues,
  inkFor,
} from './ui'
import { chime } from './audio'
import { Coronation, DraftLens } from './DraftNight'
import { DuelFeedback } from './DuelFeedback'
import { ChampionDeck } from './ChampionDeck'
import { ManaburnSelect } from './ManaburnSelect'
import type { View, Action } from './engine'
export type TableProps = { v: View; act: (a: Action) => void; busy: boolean; inspect: (c: Card) => void }
export function Bracket({ v }: { v: View }) {
  const name = (id: string | null) => (id === null ? 'Bye' : v.players.find((p) => p.id === id)?.name)
  return (
    <div className="bracket">
      {Array.from(new Set(v.bracket.map((m) => m.round))).map((round) => (
        <div key={round}>
          <h3>Round {round}</h3>
          {v.bracket
            .filter((m) => m.round === round)
            .map((m) => (
              <div key={m.a} className="pair">
                {[m.a, m.b].map((id, i) => (
                  <span key={i} className={id && m.winner === id ? 'gold' : ''}>
                    {m.winner && m.winner === id && <Crown size={16} />} {name(id)}
                    {id === v.me && name(id) !== 'You' ? ' (you)' : ''}
                  </span>
                ))}{' '}
              </div>
            ))}
        </div>
      ))}
    </div>
  )
}
function readyCount(v: View) {
  return v.players.filter((p) => p.ready).length + ' of ' + v.players.length + ' ready'
}

function Roster({ v }: { v: View }) {
  return (
    <ul className="draft-roster" aria-label="Players at the table">
      {v.players.map((p) => (
        <li key={p.id} className={p.ready ? 'locked' : ''}>
          <span>
            {p.name}
            {p.id === v.me ? (p.name === 'You' ? '' : ' (you)') : p.bot ? ' · Bot' : ''}
          </span>
          <b>
            {p.ready && <Check size={15} />}
            {p.ready ? 'Ready' : v.stage === 'build' ? 'Building' : 'Choosing'}
          </b>
        </li>
      ))}
    </ul>
  )
}

function ReadyCount({ v }: { v: View }) {
  const [open, setOpen] = useState(false)
  if (!v.players.some((p) => !p.bot && p.id !== v.me)) return null
  return (
    <>
      <button className="table-ready" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Check size={16} />
        {readyCount(v)}
      </button>
      {open && (
        <Modal title="Around the table" close={() => setOpen(false)}>
          <Roster v={v} />
        </Modal>
      )}
    </>
  )
}

function PassGuide({ v }: { v: View }) {
  const last = v.pick === (v.edition === 2 ? 15 : 10)
  if (last)
    return (
      <span className="pass-guide">
        {v.round === 3 ? 'Next · Build your deck' : 'Next · Pack ' + (v.round + 1)}
      </span>
    )
  // Packs travel to the next seat, reversing direction for the middle pack.
  const me = v.players.findIndex((p) => p.id === v.me)
  const right = v.round === 2
  const to = v.players[(me + (right ? -1 : 1) + v.players.length) % v.players.length]
  return (
    <span className="pass-guide">
      {right ? 'Pass right to ' : 'Pass left to '}
      <b>{to.name}</b>
    </span>
  )
}

function Waiting({ v, label, children }: { v: View; label: string; children?: ReactNode }) {
  const pick = v.stage === 'draft' ? v.pool.at(-1) : null
  return (
    <div className="page-center">
      <section className="panel waiting">
        <div className="locked-seal">{pick ? <Art card={pick} /> : <Check size={36} />}</div>
        <h2>{label}</h2>
        {pick && <p className="locked-choice">{pick.name}</p>}
        <p role="status">{readyCount(v)}</p>
        <Roster v={v} />
        <p className="muted">
          {pick
            ? 'Plan your deck while the others choose. The draft continues automatically.'
            : 'Your deck is saved. Duels begin when everyone is ready.'}
        </p>
        {children}
      </section>
    </div>
  )
}
export function Result({
  v,
  home,
  redraft,
  guest,
  save,
}: {
  v: View
  home: () => void
  redraft: () => void
  guest: boolean
  save: () => void
}) {
  const done = v.stage === 'complete',
    won = v.champion === v.me,
    out = v.players.find((p) => p.id === v.me)?.eliminated
  const [log, showLog] = useState(false)
  useEffect(() => {
    if (done) chime(won ? 'win' : 'loss')
  }, [done, won])
  return (
    <div className="page-center">
      <section className={'panel result' + (done ? ' finale' : '')}>
        {done ? (
          <Coronation v={v} />
        ) : (
          <>
            <Sigil size={62} />
            <h1>
              {out
                ? 'Eliminated'
                : (v.bell ?? v.battle)?.winner === v.me
                  ? 'Duel won'
                  : 'Waiting for your duel'}
            </h1>
            <p>
              {out ? 'Follow the remaining duels below.' : 'Your next duel starts when this round ends.'}
            </p>
          </>
        )}
        <div className="row center wrap">
          <button className="btn" onClick={home}>
            Main menu
          </button>
          {done && (
            <button className="btn primary" onClick={redraft}>
              <Shuffle /> {v.format === 'sealed' ? 'Play again' : 'Redraft world'}
            </button>
          )}
        </div>
        <Bracket v={v} />
        {done && <ChampionDeck v={v} />}
        <DuelFeedback v={v} />
        {(v.bell || v.battle) && (
          <button className="link" onClick={() => showLog(true)}>
            <ScrollText /> View final moves
          </button>
        )}
        {guest && (
          <p>
            <button className="link" onClick={save}>
              Create an account to keep this world
            </button>
          </p>
        )}
        {log && (
          <Modal title="Duel record" close={() => showLog(false)}>
            {v.bell?.log.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
            {v.battle && battleHistory(v.battle).map((l, i) => <p key={i}>{l}</p>)}
          </Modal>
        )}
      </section>
    </div>
  )
}
// Each physical copy has its own position in the private pool. Its card ID can
// repeat, so never store a set of IDs or a position in the sorted gallery.
type Plan = { seen: number; indices: number[]; lands?: School[] }
const volatilePlans = new Map<string, string>()
export function planKey(v: View) {
  return ['maelstrom', 'picks', v.code, v.me, v.world?.seed].join(':')
}
function loadPlan(key: string) {
  if (volatilePlans.has(key)) return volatilePlans.get(key)
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function planFor(v: View, raw?: string | null) {
  const modern = v.edition === 2
  const target = modern ? 23 : 20
  let saved: Plan | undefined
  if (raw) {
    try {
      const p: Plan = JSON.parse(raw)
      if (
        Number.isInteger(p.seen) &&
        p.seen >= 0 &&
        p.seen <= v.pool.length &&
        Array.isArray(p.indices) &&
        p.indices.every((i) => Number.isInteger(i) && i >= 0 && i < p.seen) &&
        new Set(p.indices).size === p.indices.length &&
        (p.lands === undefined ||
          (Array.isArray(p.lands) && p.lands.length <= 17 && p.lands.every((s) => SCHOOLS.includes(s))))
      )
        saved = p
    } catch {
      // An interrupted or incompatible save can always be rebuilt from the pool.
    }
  }
  let indices: number[]
  if (saved) {
    indices = [...saved.indices]
    // Existing choices stay fixed. Only picks made since the last edit fill vacancies.
    for (let i = saved.seen; i < v.pool.length && indices.length < target; i++) indices.push(i)
  } else if (v.stage === 'build') indices = v.recommended
  else
    indices =
      v.pool.length <= target
        ? v.pool.map((_, i) => i)
        : recommend(v.pool, v.world!.rule, target, v.world!.mechanic)
  const active = indices.map((i) => v.pool[i])
  const custom = modern ? saved?.lands : undefined
  const lands = custom ?? (modern && active.length ? autoLands(active) : [])
  return { modern, target, indices, active, custom, lands, manual: !!saved }
}

function usePlan(v: View) {
  const key = planKey(v)
  const [state, setState] = useState(() => ({ key, raw: loadPlan(key) }))
  const raw = state.key === key ? state.raw : loadPlan(key)
  const plan = useMemo(() => planFor(v, raw), [v, raw])
  function update(next?: Plan) {
    const raw = next ? JSON.stringify(next) : null
    setState({ key, raw })
    try {
      if (raw) window.localStorage.setItem(key, raw)
      else window.localStorage.removeItem(key)
      volatilePlans.delete(key)
    } catch {
      // Private browsing can deny writes. Preserve the plan across stage changes.
      volatilePlans.set(key, raw ?? '')
    }
  }
  function toggle(i: number) {
    const indices = plan.indices.includes(i) ? plan.indices.filter((k) => k !== i) : [...plan.indices, i]
    update({ seen: v.pool.length, indices, lands: plan.custom })
    chime()
  }
  function setLands(lands?: School[]) {
    update({ seen: v.pool.length, indices: plan.indices, lands })
  }
  return {
    ...plan,
    toggle,
    setLands,
    reset: () => update(),
    clear: () => update({ seen: v.pool.length, indices: [] }),
  }
}
type Planner = ReturnType<typeof usePlan>

export function manaWarning(cards: Card[], lands: School[]) {
  const weak: School[] = []
  for (const s of SCHOOLS) {
    const costs = cards.filter((c) => symbolsOf(c, s) > 0)
    if (!costs.length) continue
    const needed = Math.max(...costs.map((c) => symbolsOf(c, s)))
    const have = lands.filter((l) => l === s).length
    if (have < needed)
      return (
        'Some cards need ' +
        manaNotation(0, Array.from({ length: needed }, () => s)) +
        '. You have ' +
        have +
        ' ' +
        color(s) +
        ' ' +
        (have === 1 ? 'land.' : 'lands.')
      )
    if (have < minimumSources(costs, s)) weak.push(s)
  }
  return weak.length
    ? 'Low on ' +
        new Intl.ListFormat('en').format(weak.map(color)) +
        ' lands. Those cards may be slow to cast.'
    : ''
}

function LandSummary({ plan, edit }: { plan: Planner; edit?: () => void }) {
  const warning = manaWarning(plan.active, plan.lands)
  return (
    <div className="mana-summary">
      {edit && (
        <button className="link" onClick={edit}>
          <SlidersHorizontal size={18} />
          {plan.custom ? 'Edit' : 'Adjust'} lands · {plan.lands.length} / 17
        </button>
      )}
      <div className="land-counts" aria-label="Basic lands">
        {SCHOOLS.map((s) => (
          <span key={s} title={colorName(s) + ' lands'}>
            <SchoolIcon school={s} size={16} />
            {plan.lands.filter((l) => l === s).length}
          </span>
        ))}
      </div>
      {warning && (
        <small className="mana-warning">
          <TriangleAlert size={15} />
          {manaText(warning)}
        </small>
      )}
    </div>
  )
}

function Lands({ v, plan, close }: { v: View; plan: Planner; close: () => void }) {
  const { lands, setLands, active } = plan
  const [inspect, setInspect] = useState<Card | null>(null)
  const warning = manaWarning(active, lands)
  return (
    <Modal title="Basic lands" close={close}>
      <div className="land-editor">
        <p>
          Play one land each turn. Match each colored symbol with a land of that color. Any land can pay
          the numbered part.
        </p>
        <div className="row space">
          <b aria-live="polite">{lands.length} / 17 lands</b>
          <button className="link" onClick={() => setLands()}>
            <Sparkles />
            Auto lands
          </button>
        </div>
        {SCHOOLS.map((s) => {
          const count = lands.filter((l) => l === s).length
          const costs = active.filter((c) => symbolsOf(c, s) > 0)
          const land = basic(v.world!, s)
          return (
            <div className="land-line" key={s}>
              <button
                className="land-portrait"
                onClick={() => setInspect(land)}
                aria-label={'Inspect ' + land.name}
              >
                <span className="mini">
                  <Art card={land} />
                </span>
                <span>
                  <b style={{ color: inkFor(s) }}>{colorName(s)}</b>
                  <small>
                    {costs.length} {costs.length === 1 ? 'card' : 'cards'} ·{' '}
                    {costs.reduce((sum, c) => sum + symbolsOf(c, s), 0)} symbols
                  </small>
                </span>
              </button>
              <button
                className="icon"
                disabled={!count}
                aria-label={'Remove ' + color(s) + ' land'}
                onClick={() => setLands(lands.filter((_, i) => i !== lands.indexOf(s)))}
              >
                <Minus />
              </button>
              <b>{count}</b>
              <button
                className="icon"
                disabled={lands.length === 17}
                aria-label={'Add ' + color(s) + ' land'}
                onClick={() => setLands([...lands, s])}
              >
                <Plus />
              </button>
            </div>
          )
        })}
        <p className="land-tip">
          {lands.length === 17
            ? 'Remove a land to make room for another color.'
            : 'Choose ' + (17 - lands.length) + ' more to complete your deck.'}
        </p>
        {warning && (
          <small className="mana-warning">
            <TriangleAlert size={16} />
            {manaText(warning)}
          </small>
        )}
        <button className="btn primary full" disabled={lands.length !== 17} onClick={close}>
          <Check />
          Done
        </button>
      </div>
      {inspect && <Detail card={inspect} close={() => setInspect(null)} />}
    </Modal>
  )
}

type Layout = 'Gallery' | 'List' | 'Curve'
type Zone = 'All' | 'Deck' | 'Bench'
type Sort = 'Cost' | 'School' | 'Pick'
type PickFilter = { zone: Zone; school: School | 'All'; cost: number; sort: Sort }
const defaultFilter: PickFilter = { zone: 'All', school: 'All', cost: 0, sort: 'Cost' }
const costGroup = (c: Card) => Math.min(c.cost, 7)
const costName = (value: number) => (value === 7 ? '7+ mana' : value + ' mana')

function loadView(key: string): { layout: Layout; filter: PickFilter } {
  try {
    const { layout, filter } = JSON.parse(saved(key))
    return { layout, filter: { ...defaultFilter, ...filter } }
  } catch {
    return { layout: 'Gallery', filter: defaultFilter }
  }
}

export function poolChoices(pool: Card[], indices: number[], filter: PickFilter) {
  const deck = new Set(indices)
  return pool
    .map((card, i) => ({ card, i, inDeck: deck.has(i) }))
    .filter(
      ({ card, inDeck }) =>
        (filter.zone === 'All' || (filter.zone === 'Deck') === inDeck) &&
        (filter.school === 'All' || symbolsOf(card, filter.school) > 0) &&
        (!filter.cost || filter.cost === costGroup(card)),
    )
    .sort(({ card: a, i }, { card: b, i: j }) => {
      const bySchool = SCHOOLS.indexOf(a.school) - SCHOOLS.indexOf(b.school)
      const byCost = a.cost - b.cost
      return filter.sort === 'Pick'
        ? i - j
        : (filter.sort === 'Cost' ? byCost || bySchool : bySchool || byCost) || i - j
    })
}

function Pool({ v, plan }: { v: View; plan: Planner }) {
  // The view survives a reload of this tab, like the deck itself.
  const viewKey = planKey(v) + ':view'
  const [{ layout, filter }, setView] = useState(() => loadView(viewKey))
  function view(next: { layout?: Layout; filter?: PickFilter }) {
    const state = { layout, filter, ...next }
    remember(viewKey, JSON.stringify(state))
    setView(state)
  }
  const setLayout = (layout: Layout) => view({ layout })
  const setFilter = (filter: PickFilter) => view({ filter })
  const [show, inspect] = useState<number | null>(null)
  const { indices, toggle } = plan
  const sealed = v.format === 'sealed'
  const choices = poolChoices(v.pool, indices, filter)
  const groups: Record<Zone, number> = {
    All: v.pool.length,
    Deck: indices.length,
    Bench: v.pool.length - indices.length,
  }
  const layouts = { Gallery: LayoutGrid, List, Curve: ChartColumn }
  const costs = Array.from({ length: 7 }, (_, i) => i + 1)
  function renderChoice({ card, i, inDeck }: (typeof choices)[number]) {
    const copy = sealed
      ? ' · pack ' + (Math.floor(i / PACK_SIZE) + 1) + ' · card ' + ((i % PACK_SIZE) + 1)
      : ' · pick ' + (i + 1)
    const label = (inDeck ? 'Remove ' : 'Add ') + card.name + copy
    const toggleProps = {
      'aria-label': label,
      'aria-pressed': inDeck,
      onClick: () => toggle(i),
    }
    const icon = inDeck ? <Check /> : <Plus />
    if (layout !== 'Gallery')
      return (
        <div className="pick-row" key={i}>
          <button className="icon" {...toggleProps}>
            {icon}
          </button>
          <CardRow card={card} click={() => inspect(i)} selected={inDeck} />
        </div>
      )
    return (
      <div className={'build-option ' + (inDeck ? 'included' : '')} key={i}>
        <button
          {...toggleProps}
          className="deck-toggle"
          onContextMenu={(e) => {
            e.preventDefault()
            inspect(i)
          }}
        >
          <CardFace card={card} />
          <span className="check">{icon}</span>
        </button>
        <button className="preview" onClick={() => inspect(i)} aria-label={'Inspect ' + card.name + copy}>
          <Eye size={18} />
        </button>
      </div>
    )
  }
  return (
    <div className="pick-pool">
      <div className="pick-tools">
        <div className="pick-switch" role="group" aria-label={sealed ? 'Cards to show' : 'Picks to show'}>
          {(Object.keys(groups) as Zone[]).map((zone) => (
            <button
              key={zone}
              aria-pressed={filter.zone === zone}
              onClick={() => setFilter({ ...filter, zone })}
            >
              {zone} <b>{groups[zone]}</b>
            </button>
          ))}
        </div>
        <div className="pick-switch" role="group" aria-label={sealed ? 'View cards' : 'View picks'}>
          {(Object.keys(layouts) as Layout[]).map((k) => {
            const Icon = layouts[k]
            return (
              <button key={k} aria-pressed={layout === k} onClick={() => setLayout(k)}>
                <Icon size={16} />
                {k}
              </button>
            )
          })}
        </div>
      </div>
      <div className="pick-filters">
        <ManaburnSelect
          aria-label="Filter by color"
          value={filter.school}
          onValueChange={(school) => setFilter({ ...filter, school: school as PickFilter['school'] })}
        >
          <option value="All">All colors</option>
          {SCHOOLS.map((s) => (
            <option key={s} value={s}>
              {colorName(s)}
            </option>
          ))}
        </ManaburnSelect>
        <ManaburnSelect
          aria-label="Filter by cost"
          value={String(filter.cost)}
          onValueChange={(cost) => setFilter({ ...filter, cost: Number(cost) })}
        >
          <option value="0">Any cost</option>
          {costs.map((cost) => (
            <option key={cost} value={String(cost)}>
              {costName(cost)}
            </option>
          ))}
        </ManaburnSelect>
        <label className="pick-sort">
          <ArrowDownWideNarrow size={15} />
          <ManaburnSelect
            aria-label={sealed ? 'Sort cards by' : 'Sort picks by'}
            value={filter.sort}
            onValueChange={(sort) => setFilter({ ...filter, sort: sort as Sort })}
          >
            <option value="Cost">Cost</option>
            <option value="School">Color</option>
            <option value="Pick">{sealed ? 'Pack order' : 'Pick order'}</option>
          </ManaburnSelect>
        </label>
        <small aria-live="polite">
          {choices.length} of {v.pool.length} {sealed ? 'cards' : 'picks'}
        </small>
      </div>
      {choices.length === 0 ? (
        <div className="pick-empty">
          <Sigil size={36} />
          <p>No cards match these filters.</p>
          <button className="link" onClick={() => setFilter(defaultFilter)}>
            Show all cards
          </button>
        </div>
      ) : layout === 'Curve' ? (
        <div className="pick-curve">
          <Chart cards={choices.map((c) => c.card)} />
          {costs.map((cost) => {
            const group = choices.filter((c) => costGroup(c.card) === cost)
            return group.length ? (
              <section key={cost}>
                <h3>
                  {costName(cost)} · {group.length}
                </h3>
                {group.map(renderChoice)}
              </section>
            ) : null
          })}
        </div>
      ) : (
        <div className={layout === 'Gallery' ? 'deck-cards' : 'pick-list'}>
          {choices.map(renderChoice)}
        </div>
      )}
      {show !== null && v.pool[show] && (
        <Detail card={v.pool[show]} close={() => inspect(null)}>
          <button
            className="btn primary full"
            onClick={() => {
              toggle(show)
              inspect(null)
            }}
          >
            {indices.includes(show) ? 'Move to bench' : 'Add to deck'}
          </button>
        </Detail>
      )}
    </div>
  )
}

function Pile({ v, close }: { v: View; close: () => void }) {
  const plan = usePlan(v)
  return (
    <Modal title={'Your picks · ' + v.pool.length} close={close} wide>
      {v.pool.length === 0 ? (
        <div className="pick-empty">
          <Sigil size={50} />
          <h3>Your first pick awaits</h3>
          <p>Choose a card to start planning your deck.</p>
          <button className="btn" onClick={close}>
            Back to pack
          </button>
        </div>
      ) : (
        <div className="picks-book">
          <div className="pick-plan">
            <div>
              <b>
                {plan.indices.length} / {plan.target} in deck
              </b>
              <span> · {plan.active.filter((c) => c.kind === 'creature').length} creatures</span>
              <p>
                {plan.manual
                  ? 'New picks fill open slots. Extras go to the bench.'
                  : 'Select a card to move it between deck and bench.'}{' '}
                Your plan carries into deckbuilding.
              </p>
            </div>
            <DraftLens cards={plan.active} modern={plan.modern} />
            {plan.modern && plan.active.length > 0 && (
              <div className="land-preview">
                <small>Suggested lands</small>
                <LandSummary plan={plan} />
              </div>
            )}
          </div>
          <Pool v={v} plan={plan} />
          <div className="picks-return">
            <button className="link" onClick={plan.reset}>
              <Sparkles />
              Auto-build
            </button>
            <small aria-live="polite" className="pool-total">
              <span>Deck </span>
              {plan.indices.length} / {plan.target}
            </small>
            <button className="btn" onClick={close}>
              {v.pack.length ? 'Back to pack' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

const packKeys = '1234567890qwert'
export function Draft({ v, act, busy, inspect }: TableProps) {
  const [guide, setGuide] = useState(false)
  const [flight, setFlight] = useState<{ card: Card; style: CSSProperties } | null>(null)
  const last = v.pool.at(-1)
  const packId = v.round + '-' + v.pick
  const [choice, choose] = useState({ packId, index: -1 })
  const selected = choice.packId === packId ? choice.index : -1
  const [pile, showPile] = useState(false)
  const [detail, more] = useState(false)
  const modern = v.edition === 2
  const packSize = modern ? 15 : 10
  const progress = v.round - 1 + v.pick / packSize
  const index = v.pack.length === 1 ? 0 : selected
  const card = v.pack[index]
  const preview = useCardPreview(card)
  const select = (i: number) => {
    if (!busy && v.pack[i]) {
      choose({ packId, index: i })
      chime()
    }
  }
  function commit(i: number) {
    if (!busy && v.pack[i]) {
      act({ type: 'pick', index: i })
      more(false)
      if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
      const face = document.querySelector('.draft .option.chosen')?.getBoundingClientRect()
      const tray = document.querySelector('.draft .stage-head .btn')?.getBoundingClientRect()
      if (!face || !tray) return
      setFlight({
        card: v.pack[i],
        style: {
          left: face.left,
          top: face.top,
          width: face.width,
          '--x': tray.left + tray.width / 2 - (face.left + face.width / 2) + 'px',
          '--y': Math.max(18, tray.top + tray.height / 2) - (face.top + face.height / 2) + 'px',
          '--glow': hues[v.pack[i].school],
        } as CSSProperties,
      })
    }
  }
  useEffect(() => {
    more(false)
    window.scrollTo(0, 0)
  }, [v.round, v.pick])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open]') ||
        busy ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      const k = e.key.toLowerCase()
      if (k === 'p') showPile(true)
      if (k === 'i' && card) more(true)
      if (k === 'escape') choose({ packId, index: -1 })
      if (
        k === 'enter' &&
        card &&
        (!(e.target instanceof HTMLButtonElement) || e.target.classList.contains('chosen'))
      ) {
        e.preventDefault()
        commit(index)
      }
      const pack = document.querySelectorAll<HTMLButtonElement>('.draft .option')
      if (!pack.length) return
      let next = k.length === 1 ? packKeys.indexOf(k) : -1
      if (k.startsWith('arrow')) {
        const from = Math.max(0, index)
        const cols = Array.from(pack).findIndex((btn) => btn.offsetTop > pack[0].offsetTop)
        const step = cols < 0 ? pack.length : cols
        const delta: Record<string, number> = {
          arrowleft: -1,
          arrowright: 1,
          arrowup: -step,
          arrowdown: step,
        }
        next = index === -1 ? 0 : Math.max(0, Math.min(pack.length - 1, from + delta[k]))
      }
      if (pack[next]) {
        e.preventDefault()
        select(next)
        pack[next].focus({ preventScroll: true })
        pack[next].scrollIntoView({ block: 'nearest' })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const flying = flight && (
    <div
      aria-hidden
      className="pick-flight"
      style={flight.style}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) setFlight(null)
      }}
    >
      <Art card={flight.card} />
    </div>
  )
  const picks = (
    <button className="btn" onClick={() => showPile(true)} aria-keyshortcuts="P">
      <Layers />
      Picks · {v.pool.length}
    </button>
  )
  const modal = pile && <Pile v={v} close={() => showPile(false)} />
  if (!v.pack.length)
    return (
      <>
        {flying}
        <Waiting v={v} label="Pick locked in">
          {picks}
        </Waiting>
        {modal}
      </>
    )
  function label(c: Card) {
    const kind = modern ? cardType(c) : c.kind
    const stats = c.kind === 'creature' ? c.power + ' power, ' + c.health + ' health, ' : ''
    return (
      'Select ' +
      c.name +
      ', cost ' +
      (modern ? costLabel(c) : c.cost) +
      ', ' +
      colorName(c.school) +
      ' ' +
      kind +
      ', ' +
      stats +
      ruleNotation(cardRules(c, modern, !!v.responses))
    )
  }
  const segments = card ? cardRuleSegments(card, v.world, modern, !!v.responses) : []
  return (
    <>
      {flying}
      <main className="draft">
        <div className="stage-head">
          <div className="pack-progress">
            <div className="progress-label">
              <span>
                Pack <b>{v.round}</b> / 3
              </span>
              <i />
              <span>
                Pick <b>{v.pick}</b> / {packSize}
              </span>
            </div>
            <div className="pack-meter" aria-hidden="true">
              {[0, 1, 2].map((pack) => (
                <span key={pack}>
                  <i style={{ width: Math.min(1, Math.max(0, progress - pack)) * 100 + '%' }} />
                </span>
              ))}
            </div>
          </div>
          <h1>Choose a card</h1>
          {picks}
        </div>
        <div className="draft-ribbon">
          <PassGuide v={v} />
          <div className="draft-schools">
            {SCHOOLS.map((s) => (
              <span key={s} title={colorName(s) + ' picks'}>
                <SchoolIcon school={s} size={16} />
                {v.pool.filter((c) => symbolsOf(c, s) > 0).length}
              </span>
            ))}
            {v.world?.design?.commission ? (
              <button className="read-law" onClick={() => setGuide(true)}>
                <Sparkles size={14} />{' '}
                {v.world.design?.families?.length ? 'Set mechanics' : v.world.ruleName}
              </button>
            ) : (
              <span className="ribbon-rule">{v.world?.ruleName}</span>
            )}
            {guide && v.world && (
              <Modal title={v.world.ruleName} close={() => setGuide(false)}>
                <Rule world={v.world} inspect={inspect} />
                {!v.world.design?.families?.length && (
                  <p>
                    Look for the gold rule name on creatures. When the rule triggers, choose the normal
                    reward or one alternative from a creature you control.
                  </p>
                )}
              </Modal>
            )}
          </div>
          <ReadyCount v={v} />
        </div>
        <div
          key={packId}
          className={v.pick === 1 ? 'pack opening' : 'pack'}
          style={{ '--columns': Math.max(5, Math.ceil(v.pack.length / 2)) } as CSSProperties}
        >
          {v.pick === 1 && (
            <span className="pack-seal" aria-hidden>
              <i className="print-back" />
            </span>
          )}
          {v.pack.map((c, i) => (
            <button
              key={i + '-' + c.id}
              className={'option ' + (index === i ? 'chosen' : '')}
              style={
                { '--n': i, '--tilt': (i % 2 === 0 ? -1 : 1) * (3 + (i % 3)) + 'deg' } as CSSProperties
              }
              aria-keyshortcuts={packKeys[i]}
              aria-pressed={index === i}
              aria-label={label(c)}
              onClick={() => {
                if (i === index) more(true)
                else select(i)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                select(i)
                more(true)
              }}
            >
              <CardFace card={c} />
              <kbd aria-hidden>{packKeys[i]}</kbd>
              {index === i && (
                <span className="check">
                  <Check />
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="draft-foot">
          <DraftLens cards={v.pool} modern={modern} candidate={card} draft />
          {card ? (
            <button
              className="pick-reading"
              onClick={() => more(true)}
              aria-label={'Inspect ' + card.name}
              aria-keyshortcuts="I"
            >
              <span className="pick-title" ref={preview}>
                <Eye size={18} />
                <b>{card.name}</b>
                <ManaCost card={card} modern={modern} compact />
              </span>
              <span key={card.id} className="pick-ability" aria-live="polite">
                {segments.length ? (
                  <CardRules segments={segments} />
                ) : card.kind === 'creature' ? (
                  card.power + ' power · ' + card.health + ' health · No abilities'
                ) : (
                  manaText(card.text)
                )}
              </span>
            </button>
          ) : (
            <div className="pick-hint">
              {last ? (
                <div className="last-pick" role="status" key={v.pool.length}>
                  <span className="mini">
                    <Art card={last} />
                  </span>
                  <span>
                    Picked <b>{last.name}</b>
                  </span>
                </div>
              ) : (
                <>
                  <p>Choose a card, then pass the pack.</p>
                  <small>
                    {modern ? 'Each colored symbol needs matching mana.' : 'Match colors to earn a discount.'}
                  </small>
                </>
              )}
              <small className="key-hint">Arrows to select · Enter to lock · P for picks</small>
            </div>
          )}
          <button className="btn primary" disabled={!card || busy} onClick={() => commit(index)}>
            <Check />
            {busy ? 'Locking…' : 'Lock pick'}
          </button>
        </div>
        {detail && card && (
          <Detail card={card} close={() => more(false)}>
            <button className="btn primary full" disabled={busy} onClick={() => commit(index)}>
              Lock pick
            </button>
          </Detail>
        )}
      </main>
      {modal}
    </>
  )
}

export function Builder({ v, act, busy, inspect }: TableProps) {
  const sealed = v.format === 'sealed'
  const opened = planKey(v) + ':opened'
  const [viewing, showPacks] = useState(() => sealed && !saved(opened))
  function switchView(packs: boolean) {
    remember(opened, packs ? '' : 'yes')
    showPacks(packs)
    window.scrollTo(0, 0)
    chime(packs ? 'deal' : 'pick')
  }
  const plan = usePlan(v)
  const { indices, active, modern, target, lands } = plan
  const [editing, edit] = useState(false)
  const creatures = active.filter((c) => c.kind === 'creature').length
  const short = target - indices.length
  const missing = modern && lands.length !== 17
  const warn = modern && manaWarning(active, lands)
  if (v.players.find((p) => p.id === v.me)?.ready)
    return (
      <Waiting label="Deck ready" v={v}>
        <LockedDeck v={v} />
      </Waiting>
    )
  if (viewing)
    return (
      <SealedPacks
        progressKey={planKey(v) + ':packs'}
        pool={v.pool}
        inspect={inspect}
        build={() => switchView(false)}
      />
    )
  return (
    <main className="builder">
      <div className="build-intro">
        <div className="build-title">
          <h1>Build your deck</h1>
          {sealed && (
            <button className="link" onClick={() => switchView(true)}>
              <Layers />
              Review packs
            </button>
          )}
          <ReadyCount v={v} />
        </div>
        <p>
          {sealed
            ? 'Sealed · Choose 23 of 90 cards and 17 basic lands.'
            : modern
              ? 'Choose 23 picks and 17 basic lands.'
              : 'Choose 20 picks.'}{' '}
          Select a card to move it. Use the eye to inspect.
        </p>
      </div>
      <aside className="build-summary">
        <div className="row space">
          <h2 aria-live="polite">
            {indices.length} / {target}
          </h2>
          <button className="link" onClick={plan.reset}>
            <Sparkles />
            Auto-build
          </button>
        </div>
        <p>
          {creatures} creatures · {indices.length - creatures} spells
        </p>
        <DraftLens cards={active} modern={modern} />
        {modern ? (
          <>
            <LandSummary plan={plan} edit={() => edit(true)} />
            <button
              className={'mobile-lands link' + (warn || missing ? ' weak' : '')}
              onClick={() => edit(true)}
            >
              {warn || missing ? <TriangleAlert /> : <SlidersHorizontal />}
              {lands.length} lands{warn ? ' · Check mana' : ''}
            </button>
            <p className="muted">
              Each colored symbol needs one matching land. Two red symbols need two red lands.
            </p>
          </>
        ) : (
          <p className="muted">Two creatures of the same color make cards of that color cost one less.</p>
        )}
        <button
          className="btn primary full"
          disabled={busy || short !== 0 || missing}
          onClick={() => act({ type: 'deck', indices, ...(modern ? { lands } : {}) })}
        >
          <Swords />
          {short > 0
            ? 'Add ' + short + ' more'
            : short < 0
              ? 'Remove ' + -short
              : missing
                ? 'Add ' + (17 - lands.length) + ' lands'
                : 'Ready to duel'}
        </button>
        <button className="link clear" onClick={plan.clear}>
          Clear deck
        </button>
      </aside>
      <div className="bench">
        <Pool v={v} plan={plan} />
        <button className="link mobile-clear" onClick={plan.clear}>
          Clear deck
        </button>
      </div>
      {editing && <Lands v={v} plan={plan} close={() => edit(false)} />}
    </main>
  )
}

function LockedDeck({ v }: { v: View }) {
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState<Card | null>(null)
  const cards = v.recommended.map((i) => v.pool[i])
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        <Layers /> Review deck
      </button>
      {open && (
        <Modal title="Your locked deck" close={() => setOpen(false)}>
          <Chart cards={cards} />
          <div>
            {cards.map((card, i) => (
              <CardRow key={i} card={card} click={() => setFocus(card)} />
            ))}
          </div>
          {focus && <Detail card={focus} close={() => setFocus(null)} />}
        </Modal>
      )}
    </>
  )
}
