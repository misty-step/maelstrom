import { manaText } from './Mana'
import { memo, useState, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  BookOpen,
  Hourglass,
  Flag,
  Swords,
  Shield,
  Gem,
  Crown,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  FastForward,
  Pause,
  Play as Resume,
} from 'lucide-react'
import { Art, CardFace, Detail, Modal, Sigil, Rule, useCardPreview, cardRules } from './ui'
import type { Card } from './world'
import type { Face, Board, Play } from './bell/index'
import {
  Seat,
  TurnDial,
  Marks,
  ManaGuide,
  Paid,
  handStatus,
  Forecast,
  schoolStyle,
  land,
} from './BellPieces'
import { useTableMotion, Connections } from './BellMotion'
import { useCardDrag } from './useCardDrag'
import { caption, lastMoment, headline, type Scene } from './bellReplay'
import type { TableProps } from './Table'

import { Routes, TokenGuide } from './Studio'
const emptyTargets: string[] = []
type Panel = 'record' | 'concede' | 'me' | 'foe' | 'rules' | 'mana'

const ChoiceArt = memo(function ChoiceArt({ card }: { card: Card }) {
  const preview = useCardPreview(card)
  return (
    <span ref={preview}>
      <Art card={card} />
    </span>
  )
})

function Highlights({ scene, cards }: { scene: Scene; cards: Card[] }) {
  const { board: d, events } = scene
  const byID = (id: string) => [...d.me.field, ...d.foe.field].find((f) => f.id === id)?.card
  const print = (n: number) => cards.find((c) => c.bell === n)
  const head = headline(scene)
  const rows: { card?: Card; name: string; detail: string }[] = []
  for (const e of events) {
    if (e.kind === 'attack') {
      for (const id of e.ids) {
        const card = byID(id)
        if (card) rows.push({ card, name: card.name, detail: 'Attacking' })
      }
    } else if (e.kind === 'block') {
      for (const [b, a] of e.pairs) {
        const card = byID(b)
        if (card)
          rows.push({ card, name: card.name, detail: 'Blocking ' + (byID(a)?.name ?? 'an attacker') })
      }
    } else if ('amount' in e && 'id' in e) {
      const card = byID(e.id)
      const name = card?.name ?? (e.id === d.me.id ? 'You' : e.id === d.foe.id ? d.foe.name : '')
      const delta = { hit: '−', heal: '+', guard: 'Prevented ', boost: '+' }[e.kind] + e.amount
      const source = e.kind === 'hit' && e.source ? byID(e.source) : undefined
      const note = source ? ' from ' + source.name : e.kind === 'boost' ? ' power and health' : ''
      if (name) rows.push({ card: card ?? source, name, detail: delta + note })
    } else if ('n' in e && (e.kind !== 'resolve' || e === head)) {
      const card = print(e.n)
      if (card)
        rows.push({ card, name: card.name, detail: e.kind === 'leave' ? 'Left play' : cardRules(card) })
    }
  }
  if (!rows.length) return null
  if (rows.length === 1 && rows[0].card && 'n' in head)
    return (
      <div className="bell-reveal" key={rows[0].card.id}>
        <CardFace card={rows[0].card} />
      </div>
    )
  return (
    <div className="bell-clash">
      {rows.map(({ card, name, detail }, i) => (
        <div key={i}>
          {card && (
            <span>
              <Art card={card} />
            </span>
          )}
          <div>
            <strong>{name}</strong>
            <p>{manaText(detail)}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function OpeningHand({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const [behind, previous] = useState(false)
  const [ahead, next] = useState(false)
  useLayoutEffect(() => {
    const row = ref.current!
    function measure() {
      previous(row.scrollLeft > 1)
      next(row.scrollWidth - row.scrollLeft > row.clientWidth + 1)
    }
    measure()
    const size = new ResizeObserver(measure)
    size.observe(row)
    row.addEventListener('scroll', measure)
    return () => {
      size.disconnect()
      row.removeEventListener('scroll', measure)
    }
  }, [])
  function page(direction: number) {
    const row = ref.current!
    const [a, b] = row.querySelectorAll('button')
    if (!b) return
    const width = b.offsetLeft - a.offsetLeft
    const count = Math.max(1, Math.floor(row.clientWidth / width))
    row.scrollBy({ left: direction * count * width })
  }
  return (
    <div className={'opening-cards' + (behind || ahead ? ' overflow' : '')}>
      <button
        className="hand-page"
        aria-label="Previous cards in hand"
        disabled={!behind}
        onClick={() => page(-1)}
      >
        <ChevronLeft />
      </button>
      <section ref={ref} data-piece="hand" className="bell-hand" aria-label="Your hand">
        {children}
      </section>
      <button
        className="hand-page"
        aria-label="Next cards in hand"
        disabled={!ahead}
        onClick={() => page(1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}

export function BellTable({
  v,
  busy,
  act,
  inspect,
  showBracket,
  onSettled,
}: TableProps & { showBracket: () => void; onSettled: () => void }) {
  const [aimedAt, setAimedAt] = useState('')
  const drag = useCardDrag({
    version: [v.code, v.round, v.seq, v.bell!.priority, v.bell!.phase, lastMoment(v.bell!)].join('/'),
    disabled: busy || !!v.bell!.winner,
    play: drop,
  })
  const root = drag.root
  const { d, scene, skip, paused, pause, step, count, pace, changePace, reduced } = useTableMotion(
    root,
    v.bell!,
    v.world!,
    onSettled,
  )
  const [reading, read] = useState('')
  const [panel, show] = useState<Panel | null>(null)
  const [focus, select] = useState('')
  const [hover, aim] = useState<number | null>(null)
  const { me, foe, legal, hand } = d
  const [over, preview] = useState('')
  const mine = !scene && me.id === d.priority && !d.winner
  const opening = d.phase === 'Opening'
  const top = d.stack.at(-1)
  const all = [...hand, ...me.field, ...foe.field, ...me.grave, ...me.exile, ...foe.grave, ...foe.exile]
  const lookup = (id: string) => all.find((f) => f.id === id)
  function statusText(f: Face) {
    return [
      f.tapped ? 'Exhausted' : 'Ready',
      f.sick && f.card.kind === 'creature' ? 'Summoning sickness' : '',
      f.attack ? (f.blocked ? 'Blocked' : 'Attacking') : '',
      top?.targets.includes(f.id) ? 'Target of ' + top.card.name : '',
      ...f.blocks.map((id) => 'Blocking ' + (lookup(id)?.card.name ?? 'an attacker')),
      f.freeze ? 'Skips next refresh' : '',
      f.noBlock ? 'Cannot block' : '',
      f.holding ? 'Holding a banished card' : '',
      f.shield ? 'Prevent the next ' + f.shield + ' damage' : '',
      f.used.includes('shield') ? 'Shield broken' : '',
      d.incoming?.[f.id] ? d.incoming[f.id] + ' incoming damage before responses' : '',
      f.card.kind === 'creature'
        ? f.power + ' power · ' + f.health + ' health · ' + f.damage + ' damage'
        : '',
      ...f.traits.map(
        (t) => (t === 'Guard' ? 'Reach' : t) + (f.temporary.includes(t) ? ' this turn' : ''),
      ),
      f.counters ? f.counters + (f.counters === 1 ? ' counter' : ' counters') : '',
      f.used.includes('activate') ? 'Activated this turn' : '',
      ...(f.card.script?.rules ?? []).flatMap(({ when, family }) => {
        const name = family === undefined ? undefined : v.world!.design?.families?.[family]?.name
        return name && f.used.includes(when) ? [name + ' triggered this turn'] : []
      }),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function detailInfo(f: Face) {
    if (me.field.includes(f) || foe.field.includes(f))
      return { status: statusText(f), keywords: f.traits }
    if (hand.includes(f)) {
      if (scene) return { cost: f.cost, status: 'Replay paused' }
      const ready = legal.some((move) => move.source === f.id)
      return { cost: f.cost, status: opening ? undefined : handStatus(f, me, ready).hint }
    }
  }
  const detail = lookup(reading)
  const active = focus ? lookup(focus) : null
  const pass = legal.find((l) => l.kind === 'pass')
  const matchesAim = (m: Play) => !aimedAt || !!m.targets?.includes(aimedAt)
  const offered = legal.filter(
    (l) => l !== pass && (!active || (l.source === focus && matchesAim(l)) || !l.source),
  )
  // Two copies of a card in hand offer the same play. One row says how many there are.
  const twins = new Map<string, Play[]>()
  for (const move of offered) {
    const held = hand.find((f) => f.id === move.source)
    const key = held
      ? JSON.stringify([held.card.name, held.cost, move.kind, move.label, move.targets, move.payment])
      : String(move.index)
    twins.set(key, [...(twins.get(key) ?? []), move])
  }
  const options = [...twins.values()].map(([move]) => move)
  const copies = new Map([...twins.values()].map((same) => [same[0].index, same.length]))
  const zone = panel === 'me' ? me : panel === 'foe' ? foe : null
  // Pointing at a legal action previews that exact play. Selecting a source
  // with several recipients must not silently aim at the first one.
  const sourceMoves = legal.filter((m) => m.source === (focus || over) && matchesAim(m))
  const aimed =
    focus && over && focus !== over ? sourceMoves.filter((m) => m.targets?.includes(over)) : []
  const previews = aimed.length ? aimed : sourceMoves
  const candidate = hover !== null ? legal[hover] : previews[0]
  const alternateTargets =
    hover === null && previews.some((m) => m.targets?.join() !== candidate?.targets?.join())
  const paying = candidate?.payment
  const targets = alternateTargets ? emptyTargets : (candidate?.targets ?? emptyTargets)
  const blocks =
    d.phase === 'Blockers' && focus && hover === null
      ? sourceMoves.filter((m) => m.kind === 'block').flatMap((m) => m.targets ?? [])
      : []
  const recipients = new Set(
    focus && sourceMoves.length
      ? sourceMoves
          .filter((m) => m.kind === 'cast' || m.kind === 'activate')
          .flatMap((m) => m.targets ?? [])
      : [],
  )
  const source = candidate?.source
  const targetName = (id: string) =>
    id === me.id
      ? 'You'
      : id === foe.id
        ? foe.name
        : (lookup(id)?.card.name ?? d.stack.find((s) => s.id === id)?.card.name)
  const attack = d.phase === 'Attackers'
  const block = d.phase === 'Blockers'
  useLayoutEffect(() => {
    select('')
    setAimedAt('')
    aim(null)
    preview('')
  }, [v.seq, d.priority, !!scene])
  function commit(move: Play) {
    if (busy || !mine) return
    act({ type: 'bell', index: move.index })
  }
  function plays(key: string) {
    return legal.filter((m) => m.source === key && (m.kind === 'play' || m.kind === 'cast'))
  }
  function drop(key: string, target?: string, prior?: string) {
    if (!mine || busy) return
    const combat = legal.filter((m) => m.source === key && (m.kind === 'attack' || m.kind === 'block'))
    if (combat.length) {
      const match = combat.find((m) => m.kind === 'attack' || (target && m.targets?.includes(target)))
      if (match) return commit(match)
      select(key)
      return
    }
    const moves = plays(key).filter((m) => !prior || m.targets?.includes(prior))
    const matches = target ? moves.filter((m) => m.targets?.includes(target)) : moves
    if (!matches.length) return drag.reject(key, 'That play is no longer available')
    if (matches.length === 1 && (target || !matches[0].targets?.length)) return commit(matches[0])
    select(key)
    setAimedAt(prior ?? target ?? '')
    aim(null)
    preview('')
    root.current?.querySelector('.bell-desk')?.scrollTo(0, 0)
    // A phone duel scrolls the page, so bring the new choices up to the thumb.
    if (matchMedia('(max-width: 900px) and (orientation: portrait)').matches)
      root.current?.querySelector('.bell-prompt')?.scrollIntoView({ block: 'start', behavior: 'auto' })
  }
  function point(f: Face) {
    if (scene) {
      pause(true)
      return read(f.id)
    }
    if (focus && recipients.has(f.id) && plays(focus).length)
      return drop(focus, f.id, aimedAt || undefined)
    setAimedAt('')
    if (block && focus) {
      const link = legal.find(
        (m) => m.kind === 'block' && m.source === focus && m.targets?.includes(f.id),
      )
      if (link) return commit(link)
    }
    const choices = legal.filter((p) => p.source === f.id)
    if (attack && choices.length === 1 && choices[0].kind === 'attack') return commit(choices[0])
    if (!choices.length && !opening && hand.includes(f)) drag.reject(f.id, handStatus(f, me, false).hint)
    if (!choices.length || focus === f.id) return read(f.id)
    select(f.id)
  }
  function status(b: Board) {
    return (
      <Seat
        d={d}
        b={b}
        paying={b === me ? paying : undefined}
        targets={targets}
        details={(f) => (b === me && legal.some((m) => m.source === f.id) ? point(f) : read(f.id))}
        zone={() => show(b === me ? 'me' : 'foe')}
        guide={() => show('mana')}
      />
    )
  }
  function field(b: Board) {
    const units = b.field.filter((f) => !land(f))
    const friendly = b === me
    return (
      <section
        data-drop-zone={friendly ? 'home' : 'rival'}
        className={'bell-field ' + (friendly ? 'friendly' : 'rival')}
        aria-label={b.name === 'You' ? 'Your battlefield' : b.name + ' battlefield'}
      >
        {!units.length && (
          <span className="empty-circle" aria-label="Empty field">
            <Sigil size={74} />
          </span>
        )}
        {units.map((f) => {
          const c = f.card
          const ready = legal.some((m) => m.source === f.id)
          const fighters = legal.filter(
            (m) => m.source === f.id && (m.kind === 'attack' || m.kind === 'block'),
          )
          const fighting = f.attack || f.blocks.length > 0
          const state = statusText(f)
          const mod = f.power - c.power - f.counters || f.health - c.health - f.counters
          return (
            <button
              key={f.id}
              data-piece={f.id}
              data-drop-target={f.id}
              data-drop-name={f.card.name}
              {...(friendly && mine && (attack || block) && c.kind === 'creature'
                ? drag.bind({
                    key: f.id,
                    card: c,
                    targets: fighters.flatMap((m) => m.targets ?? []),
                    formation: attack ? (f.attack ? 'withdraw' : 'attack') : 'block',
                    blocked: fighters.length
                      ? undefined
                      : f.tapped
                        ? 'This creature is exhausted'
                        : attack && f.sick
                          ? 'This creature just arrived'
                          : block
                            ? 'No attacker this creature can block'
                            : 'This creature can’t attack',
                  })
                : {})}
              data-school={c.school}
              onClick={() => point(f)}
              onMouseEnter={() => preview(f.id)}
              onMouseLeave={() => preview('')}
              onFocus={() => preview(f.id)}
              onBlur={() => preview('')}
              aria-label={c.name + ' · ' + state}
              className={[
                'bell-unit',
                f.attack ? 'charging' : '',
                f.blocked ? 'stopped' : '',
                f.blocks.length ? 'bracing' : '',
                f.tapped ? 'exhausted' : '',
                f.freeze ? 'frost' : '',
                ready ? 'ready' : '',
                paying?.taps.includes(f.id) ? 'using' : '',
                targets.includes(f.id) || f.id === focus ? 'targeted' : '',
                blocks.includes(f.id) ? 'can-stop' : '',
                alternateTargets && recipients.has(f.id) && f.id !== focus ? 'can-aim' : '',
                top?.targets.includes(f.id) ? 'pending-target' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={schoolStyle(c)}
            >
              <Art card={c} />
              <Marks f={f} status={state} />
              {fighting && (
                <span className="battle-crest" aria-hidden="true">
                  {f.attack ? <ChevronsUp /> : <Shield />}
                </span>
              )}
              <Forecast d={d} id={f.id} />
              <strong>{c.name}</strong>
              {!!f.counters && <em>+{f.counters}</em>}
              {c.kind === 'creature' && (
                <b className={f.damage ? 'hurt' : mod ? 'modified' : ''}>
                  <Swords size={12} />
                  {f.power}
                  <Shield size={12} />
                  {f.health - f.damage}
                </b>
              )}
            </button>
          )
        })}
      </section>
    )
  }
  function choice(move: Play) {
    const item = (move.source && lookup(move.source)) || null
    const c = move.card ?? item?.card
    return (
      <button
        key={move.index}
        type="button"
        data-move={move.index}
        className={'bell-option ' + move.kind}
        onMouseEnter={() => aim(move.index)}
        onFocus={() => aim(move.index)}
        onMouseLeave={() => aim(null)}
        onBlur={() => aim(null)}
        disabled={busy}
        onClick={() => commit(move)}
      >
        {c && <ChoiceArt card={c} />}
        <b>
          {manaText(move.label
            .split(' · ')
            .map((t) => (t === me.name ? 'You' : t))
            .join(' · '))}
          {(copies.get(move.index) ?? 0) > 1 && ' · ' + copies.get(move.index) + ' in hand'}
          {/* A label that already prints the mana doesn't get a second row of it. */}
          {move.payment && !move.label.includes('{') && move.payment.hours + move.payment.taps.length > 0 && (
            <Paid me={me} plan={move.payment} />
          )}
        </b>
        <ChevronRight size={14} />
      </button>
    )
  }
  const cards = hand.map((f) => {
    const ready = legal.some((l) => l.source === f.id)
    const moves = plays(f.id)
    const state = opening || scene ? null : handStatus(f, me, ready)
    return (
      <button
        className={(ready ? 'ready ' : '') + (focus === f.id ? 'chosen' : '')}
        key={f.id}
        data-piece={f.id}
        {...(scene
          ? drag.bind({
              key: f.id,
              card: f.card,
              targets: [],
              blocked: 'Wait for your decision or skip replay',
            })
          : state &&
            drag.bind({
              key: f.id,
              card: f.card,
              targets: moves.flatMap((m) => m.targets ?? []),
              blocked: moves.length
                ? undefined
                : (f.unplayable ?? (ready ? 'Choose an action below' : state.hint)),
              hint: moves.length > 1 ? 'Release to choose a play' : undefined,
            }))}
        data-hint={state?.hint}
        onMouseEnter={() => preview(f.id)}
        onMouseLeave={() => preview('')}
        onFocus={() => preview(f.id)}
        onBlur={() => preview('')}
        aria-label={f.card.name}
        aria-description={state?.hint}
        onClick={() => point(f)}
      >
        <CardFace card={f.card} cost={f.cost} />
        {state && (
          <span className={ready ? 'can-play' : 'short'} aria-hidden="true">
            {state.mark}
          </span>
        )}
      </button>
    )
  })
  return (
    <main
      ref={root}
      className={'bell-board ' + (opening ? 'opening ' : '') + (pace === 'instant' ? 'still' : '')}
      data-pace={pace}
      data-replaying={scene && headline(scene).kind}
    >
      {drag.layer}
      <Connections root={root} d={d} from={source} paying={paying} targets={targets} top={top} />
      <div className="bell-motion" aria-hidden="true" />
      <div className="bell-felt">
        {status(foe)}
        {opening ? (
          <div className="opening-inscription">
            <span>
              ROUND {v.round} · {v.world!.name}
            </span>
            <h1>Opening hand</h1>
            <p>
              {d.active === me.id ? 'You play first.' : foe.name + ' plays first.'} Redraw seven, then put
              one card on the bottom for each redraw.
            </p>
            <button className="learn-mana" onClick={() => show('mana')}>
              <Gem size={16} /> Each land gives 1 mana · Lands & mana
            </button>
          </div>
        ) : (
          <>
            {field(foe)}
            <TurnDial d={d} />
            {field(me)}
          </>
        )}
        {status(me)}
        {!opening && (
          <section data-piece="hand" className="bell-hand" aria-label="Your hand">
            {!hand.length && <span>Your hand is empty</span>}
            {cards}
          </section>
        )}
      </div>
      {opening && <OpeningHand key={hand.map((f) => f.id).join('/')}>{cards}</OpeningHand>}
      <aside className="bell-desk">
        <nav>
          <button title="Round and bracket" onClick={showBracket}>
            <Crown /> R{v.round}
          </button>
          <button title="Set notes" onClick={() => show('rules')}>
            <Hourglass />
          </button>
          <button title="How mana works" aria-label="How mana works" onClick={() => show('mana')}>
            <Gem />
          </button>
          <button
            disabled={reduced}
            title={reduced ? 'Reduced motion' : 'Playback · ' + pace}
            aria-label={'Playback · ' + pace}
            onClick={changePace}
          >
            <FastForward />
            <span className="pace-light">
              {pace === 'instant' ? '0' : pace === 'quick' ? '2×' : pace === 'normal' ? '1×' : '⅔×'}
            </span>
          </button>
          <button title="Duel record" onClick={() => show('record')}>
            <BookOpen />
          </button>
          <button disabled={!!d.winner || !!scene} title="Concede duel" onClick={() => show('concede')}>
            <Flag />
          </button>
        </nav>
        {/* On a phone only this part scrolls; the turn buttons and icons below never move. */}
        <div className="bell-deciding">
        {v.world!.design?.families?.length && !opening ? (
          <button className="duel-law" onClick={() => show('rules')}>
            <strong>Set mechanics</strong>
          </button>
        ) : (
          v.world!.design?.commission &&
          v.world!.bellLaw &&
          !opening && (
            <button
              className="duel-law"
              onClick={() => show('rules')}
              aria-label={v.world!.ruleName + ' · ' + (me.lawUsed ? 'Used' : 'Available') + ' this turn'}
            >
              <strong>{v.world!.ruleName}</strong>
              <span>
                <i className={me.lawUsed ? 'used' : ''} /> You · {me.lawUsed ? 'Used' : 'Ready'}
              </span>
              <span>
                <i className={foe.lawUsed ? 'used' : ''} /> Rival · {foe.lawUsed ? 'Used' : 'Ready'}
              </span>
            </button>
          )
        )}
        <div data-piece="decision" className="bell-prompt" aria-live="polite">
          {scene ? (
            <>
              <small>
                TURN {d.turn} · {step} / {count}
              </small>
              <h2>{caption(scene, v.world!)}</h2>
              <div className="bell-progress" aria-hidden="true">
                <i style={{ width: (step / count) * 100 + '%' }} />
              </div>
              <div className="bell-controls">
                <button
                  className="bell-skip"
                  aria-label={paused ? 'Resume replay' : 'Pause replay'}
                  onClick={() => pause(!paused)}
                >
                  {paused ? <Resume size={16} /> : <Pause size={16} />}
                </button>
                <button className="bell-skip" onClick={skip}>
                  <FastForward size={16} /> Skip replay
                </button>
              </div>
            </>
          ) : (
            <>
              <small>
                {d.winner ? 'DUEL OVER' : mine ? 'YOUR DECISION' : 'WAITING'} ·{' '}
                {d.turn ? 'TURN ' + d.turn : 'OPENING'}
              </small>
              <h2>{d.winner === me.id ? 'You win' : d.prompt}</h2>
              {mine && !opening && (
                <div className="decision-help">
                  {attack
                    ? 'Drag attackers across the line or select them. Select again to withdraw.'
                    : block
                      ? 'Drag a blocker onto an attacker or select them in order.'
                      : aimedAt
                        ? 'Choose how to play on ' + (targetName(aimedAt) ?? 'this target') + '.'
                        : recipients.size
                          ? 'Choose a target from the actions below.'
                          : legal.some((m) => m.kind === 'play')
                            ? 'Drag a card onto the field or choose a play below.'
                            : paying && paying.hours + paying.taps.length > 0
                              ? 'The highlighted sources will pay for this.'
                              : null}
                </div>
              )}
            </>
          )}
        </div>
        {d.stack.length > 0 && (
          <div className="bell-stack" aria-label="Pending spells and abilities">
            <small>STACK · NEXT FIRST</small>
            {[...d.stack].reverse().map((s, i) => {
              const names = s.targets.map(targetName).filter(Boolean).join(', ')
              return (
                <button
                  key={s.id}
                  data-piece={s.id}
                  data-drop-target={s.id}
                  data-drop-name={s.card.name}
                  onClick={() => inspect(s.card)}
                >
                  <ChoiceArt card={s.card} />
                  <span className="stack-copy">
                    <strong>
                      {i + 1}. {s.card.name}
                    </strong>
                    {s.controller === me.id ? 'You' : foe.name}
                    {s.label !== s.card.name && s.label !== names && <> · {manaText(s.label)}</>}
                    {names && (s.label === names || !s.label.includes(names)) && ' → ' + names}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        {active && (
          <div className="bell-focus">
            <button onClick={() => read(active.id)}>
              <b>{active.card.name}</b> · Inspect
            </button>
            <button
              aria-label="All choices"
              onClick={() => {
                select('')
                setAimedAt('')
              }}
            >
              <X size={17} />
            </button>
            <p>{manaText(cardRules(active.card))}</p>
          </div>
        )}
        {d.projection.length > 0 && (
          <details className="forecast" open>
            <summary>Projected damage</summary>
            {d.projection.map((text, i) => (
              <p key={i}>{text.replace('to ' + me.name, 'to you')}</p>
            ))}
          </details>
        )}
        <div
          className="bell-choices"
          key={v.seq + '-' + focus + '-' + aimedAt}
          aria-label="Legal actions"
        >
          {scene && <Highlights scene={scene} cards={[...v.world!.cards, ...(v.world!.extras ?? [])]} />}
          {options.map(choice)}
          {!scene && !mine && !d.winner && (
            <p className="muted">You can inspect cards while {foe.name} decides.</p>
          )}
        </div>
        </div>
        <div className="bell-turn">
        {pass && mine && d.canPassQuiet && (
          <button
            className="quiet-pass"
            type="button"
            disabled={busy}
            title="Stop at a new play, combat choice or turn"
            onClick={() => act({ type: 'bell', index: pass.index, quiet: true })}
          >
            <FastForward size={15} /> Pass quiet phases
          </button>
        )}
        {pass && (
          <button
            className="btn primary"
            data-move={pass.index}
            disabled={busy}
            onClick={() => commit(pass)}
          >
            {pass.label}
            <ChevronRight size={18} />
          </button>
        )}
        </div>
        <button className="bell-last" onClick={() => show('record')}>
          {d.log.at(-1)}
        </button>
      </aside>
      {detail && <Detail card={detail.card} live={detailInfo(detail)} close={() => read('')} />}
      {panel === 'record' && (
        <Modal title="Duel record" close={() => show(null)}>
          {[...d.log].reverse().map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </Modal>
      )}
      {panel === 'mana' && (
        <Modal title="Lands & mana" close={() => show(null)}>
          <ManaGuide me={me} world={v.world!} />
          <a
            href={'/how-to-play?table=' + v.code + '#mana'}
            target="_blank"
            rel="noopener"
            className="link"
          >
            Read the mana guide
          </a>
        </Modal>
      )}
      {panel === 'rules' && (
        <Modal title={v.world!.name} close={() => show(null)}>
          <Rule world={v.world!} inspect={inspect} />
          <TokenGuide world={v.world!} />
          <Routes world={v.world!} />
          <a
            href={'/how-to-play?table=' + v.code + '#combat'}
            target="_blank"
            rel="noopener"
            className="link"
          >
            Read the combat guide
          </a>
        </Modal>
      )}
      {panel === 'concede' && (
        <Modal title="Concede this duel?" close={() => show(null)}>
          <p>{foe.name} will win this round. Your draft and results stay saved.</p>
          <button
            className="btn primary full"
            disabled={busy || !!scene || !!d.winner}
            onClick={() => {
              show(null)
              act({ type: 'concede' })
            }}
          >
            Concede duel
          </button>
          <button className="link full" onClick={() => show(null)}>
            Keep playing
          </button>
        </Modal>
      )}
      {zone && (
        <Modal title={zone.name + ' · Public cards'} close={() => show(null)}>
          {(['grave', 'exile'] as const).map((z) => (
            <section key={z}>
              <h3>
                {z === 'grave' ? 'Discard pile' : 'Void'} · {zone[z].length}
              </h3>
              {zone[z].map((f) => (
                <button key={f.id} className="bell-option" onClick={() => inspect(f.card)}>
                  <ChoiceArt card={f.card} />
                  {f.card.name}
                </button>
              ))}
            </section>
          ))}
        </Modal>
      )}
    </main>
  )
}
