import { useState, useLayoutEffect, useRef } from 'react'
import {
  BookOpen,
  Hourglass,
  Flag,
  Swords,
  Shield,
  Gem,
  Crown,
  X,
  ChevronRight,
  ChevronsUp,
  FastForward,
} from 'lucide-react'
import { Art, CardFace, Detail, Modal, Sigil, Rule } from './ui'
import type { Face, Board, Play } from './bell/index'
import {
  Seat,
  TurnDial,
  Marks,
  ManaGuide,
  Paid,
  HandState,
  Forecast,
  schoolStyle,
  land,
} from './BellPieces'
import { useTableMotion, Connections } from './BellMotion'
import type { TableProps } from './Table'

import { Routes, TokenGuide } from './Studio'
const emptyTargets: string[] = []
type Panel = 'record' | 'concede' | 'me' | 'foe' | 'rules' | 'mana'

export function BellTable({
  v,
  busy,
  act,
  inspect,
  showBracket,
  onSettled,
}: TableProps & { showBracket: () => void; onSettled: () => void }) {
  const d = v.bell!
  const [reading, read] = useState('')
  const [panel, show] = useState<Panel | null>(null)
  const [focus, select] = useState('')
  const [hover, aim] = useState<number | null>(null)
  const { me, foe, legal, hand } = d
  const [over, preview] = useState('')
  const root = useRef<HTMLElement>(null)
  const { pace, changePace, reduced } = useTableMotion(root, d, v.world!, onSettled)
  const mine = me.id === d.priority && !d.winner
  const opening = d.phase === 'Opening'
  const all = [...hand, ...me.field, ...foe.field, ...me.grave, ...me.exile, ...foe.grave, ...foe.exile]
  const lookup = (id: string) => all.find((f) => f.id === id)
  const detail = lookup(reading)
  const active = focus ? lookup(focus) : null
  const pass = legal.find((l) => l.kind === 'pass')
  const options = legal.filter((l) => l !== pass && (!active || l.source === focus || !l.source))
  const zone = panel === 'me' ? me : panel === 'foe' ? foe : null
  const hovered = over && legal.find((m) => m.source === over)
  const candidate = hover !== null ? legal[hover] : hovered || legal.find((m) => m.source === focus)
  const paying = candidate?.payment
  const targets = candidate?.targets ?? emptyTargets
  const blocks =
    d.phase === 'Blockers' && focus && hover === null
      ? legal.filter((m) => m.kind === 'block' && m.source === focus).flatMap((m) => m.targets ?? [])
      : []
  const source = candidate?.source
  const top = d.stack.at(-1)
  const attack = d.phase === 'Attackers'
  const block = d.phase === 'Blockers'
  useLayoutEffect(() => {
    select('')
    aim(null)
    preview('')
  }, [v.seq, d.priority])
  function commit(move: Play) {
    if (busy || !mine) return
    act({ type: 'bell', index: move.index })
  }
  function point(f: Face) {
    if (block && focus) {
      const link = legal.find(
        (m) => m.kind === 'block' && m.source === focus && m.targets?.includes(f.id),
      )
      if (link) return commit(link)
    }
    const choices = legal.filter((p) => p.source === f.id)
    if (attack && choices.length === 1 && choices[0].kind === 'attack') return commit(choices[0])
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
        details={(f) => read(f.id)}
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
        className={'bell-field ' + (friendly ? 'friendly' : 'rival')}
        aria-label={b.name + ' battlefield'}
      >
        {!units.length && (
          <span className="empty-circle" aria-label="Empty field">
            <Sigil size={74} />
          </span>
        )}
        {units.map((f) => {
          const c = f.card
          const ready = legal.some((m) => m.source === f.id)
          const fighting = f.attack || f.blocks.length > 0
          const flags = [
            f.tapped ? 'Exhausted' : '',
            f.sick && c.kind === 'creature' ? 'New' : '',
            f.attack ? (f.blocked ? 'Blocked' : 'Attacking') : '',
            ...f.blocks.map((id) => 'Stops ' + (lookup(id)?.card.name ?? 'attacker')),
            f.noBlock ? 'Cannot block' : '',
            f.freeze ? 'Frozen' : '',
            ...f.traits,
          ].filter(Boolean)
          const mod = f.power - c.power - f.counters || f.health - c.health - f.counters
          return (
            <button
              key={f.id}
              data-piece={f.id}
              data-school={c.school}
              onClick={() => point(f)}
              onMouseEnter={() => preview(f.id)}
              onMouseLeave={() => preview('')}
              title={[c.name, ...flags, c.text].filter(Boolean).join(' · ')}
              aria-label={[
                c.name,
                ...flags,
                c.kind === 'creature' ? f.power + ' / ' + (f.health - f.damage) : '',
              ]
                .filter(Boolean)
                .join(' · ')}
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
              ]
                .filter(Boolean)
                .join(' ')}
              style={schoolStyle(c)}
            >
              <Art card={c} />
              <Marks f={f} />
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
        {c && (
          <span>
            <Art card={c} />
          </span>
        )}
        <b>
          {move.label
            .split(' · ')
            .map((t) => (t === me.name ? 'You' : t))
            .join(' · ')}
          {move.payment && move.payment.hours + move.payment.taps.length > 0 && (
            <Paid me={me} plan={move.payment} />
          )}
        </b>
        <ChevronRight size={14} />
      </button>
    )
  }
  return (
    <main
      ref={root}
      className={'bell-board ' + (opening ? 'opening ' : '') + (pace === 'instant' ? 'still' : '')}
      data-pace={pace}
    >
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
              <Gem size={16} /> Each land pays one Flux · Lands & Flux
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
        <section data-piece="hand" className="bell-hand" aria-label="Your hand">
          {!hand.length && <span>Your hand is empty</span>}
          {hand.map((f) => (
            <button
              className={
                (legal.some((l) => l.source === f.id) ? 'ready ' : '') + (focus === f.id ? 'chosen' : '')
              }
              key={f.id}
              data-piece={f.id}
              onMouseEnter={() => preview(f.id)}
              onMouseLeave={() => preview('')}
              onFocus={() => preview(f.id)}
              onBlur={() => preview('')}
              aria-label={f.card.name}
              onClick={() => point(f)}
            >
              <CardFace card={f.card} cost={f.cost} />
              {!opening && <HandState f={f} b={me} ready={legal.some((l) => l.source === f.id)} />}
            </button>
          ))}
        </section>
      </div>
      <aside className="bell-desk">
        <nav>
          <button title="Round and bracket" onClick={showBracket}>
            <Crown /> R{v.round}
          </button>
          <button title="Set notes" onClick={() => show('rules')}>
            <Hourglass />
          </button>
          <button title="How Flux works" aria-label="How Flux works" onClick={() => show('mana')}>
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
              {pace === 'instant' ? '0' : pace === 'quick' ? '2×' : '1×'}
            </span>
          </button>
          <button title="Duel record" onClick={() => show('record')}>
            <BookOpen />
          </button>
          <button disabled={!!d.winner} title="Concede duel" onClick={() => show('concede')}>
            <Flag />
          </button>
        </nav>
        {v.world!.design?.commission && !opening && (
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
        )}
        <div data-piece="decision" className="bell-prompt" aria-live="polite">
          <small>
            {d.winner ? 'DUEL OVER' : mine ? 'YOUR DECISION' : 'WAITING'} ·{' '}
            {d.turn ? 'TURN ' + d.turn : 'OPENING'}
          </small>
          <h2>{d.winner === me.id ? 'You win' : d.prompt}</h2>
          {mine && !opening && (
            <div className="decision-help">
              {attack
                ? 'Exhaust creatures to send or withdraw them.'
                : block
                  ? 'Select a blocker, then its attacker.'
                  : legal.some((m) => m.kind === 'play')
                    ? 'One land per turn. It can pay for a spell right away.'
                    : paying && paying.hours + paying.taps.length > 0
                      ? 'The highlighted sources will pay for this.'
                      : null}
            </div>
          )}
        </div>
        {d.stack.length > 0 && (
          <div className="bell-stack">
            <small>STACK · NEXT FIRST</small>
            {[...d.stack].reverse().map((s) => (
              <button key={s.id} data-piece={s.id} onClick={() => inspect(s.card)}>
                <span>
                  <Art card={s.card} />
                </span>
                {s.controller === me.id ? 'You' : foe.name} · {s.label}
              </button>
            ))}
          </div>
        )}
        {active && (
          <div className="bell-focus">
            <button onClick={() => read(active.id)}>
              <b>{active.card.name}</b> · Inspect
            </button>
            <button aria-label="All choices" onClick={() => select('')}>
              <X size={17} />
            </button>
            <p>{active.card.text}</p>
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
        <div className="bell-choices" key={v.seq + '-' + focus} aria-label="Legal actions">
          {options.map(choice)}
          {!mine && !d.winner && <p className="muted">You can inspect cards while {foe.name} decides.</p>}
        </div>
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
        <button className="bell-last" onClick={() => show('record')}>
          {d.log.at(-1)}
        </button>
      </aside>
      {detail && (
        <Detail card={detail.card} close={() => read('')}>
          {(me.field.includes(detail) || foe.field.includes(detail)) && (
            <p className="field-status">
              {[
                detail.tapped ? 'Exhausted' : 'Ready',
                detail.sick && detail.card.kind === 'creature' ? 'Summoning sickness' : '',
                detail.attack ? (detail.blocked ? 'Blocked' : 'Attacking') : '',
                ...detail.blocks.map((id) => 'Blocking ' + (lookup(id)?.card.name ?? 'an attacker')),
                detail.freeze ? 'Skips next refresh' : '',
                detail.noBlock ? 'Cannot block' : '',
                detail.holding ? 'Holding an banished card' : '',
                detail.shield ? 'Prevent ' + detail.shield + ' damage' : '',
                detail.card.kind === 'creature'
                  ? detail.power + ' power · ' + detail.health + ' health · ' + detail.damage + ' damage'
                  : '',
                ...detail.traits,
                detail.counters ? detail.counters + ' counters' : '',
                detail.used.includes('activate') ? 'Activated this turn' : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </Detail>
      )}
      {panel === 'record' && (
        <Modal title="Duel record" close={() => show(null)}>
          {[...d.log].reverse().map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </Modal>
      )}
      {panel === 'mana' && (
        <Modal title="Lands & Flux" close={() => show(null)}>
          <ManaGuide me={me} world={v.world!} />
          <a
            href={'/how-to-play?table=' + v.code + '#flux'}
            target="_blank"
            rel="noopener"
            className="link"
          >
            Read the Flux guide
          </a>
        </Modal>
      )}
      {panel === 'rules' && (
        <Modal title={v.world!.name} close={() => show(null)}>
          <Rule world={v.world!} />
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
            disabled={busy}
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
                  <span>
                    <Art card={f.card} />
                  </span>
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
