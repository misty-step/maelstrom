import { useState, useEffect } from 'react'
import { BookOpen, Hourglass, Flag, Swords, Shield, Heart, Crown, X, ChevronRight } from 'lucide-react'
import { Art, CardFace, Detail, Modal, hues, SchoolIcon, Rule } from './ui'
import type { Face, Board, Play } from './bell/index'
import { cardType } from './edition'
import type { TableProps } from './Table'
import { chime } from './audio'
import { Routes } from './Studio'
type Panel = 'record' | 'concede' | 'me' | 'foe' | 'rules'

export function BellTable({
  v,
  busy,
  act,
  inspect,
  showBracket,
}: TableProps & { showBracket: () => void }) {
  const d = v.bell!
  const [reading, read] = useState('')
  const [panel, show] = useState<Panel | null>(null)
  const [focus, select] = useState('')
  const [hover, aim] = useState<number | null>(null)
  const { me, foe, legal, hand } = d
  const mine = me.id === d.priority
  const opening = d.phase === 'Opening'
  const all = [...hand, ...me.field, ...foe.field, ...me.grave, ...me.exile, ...foe.grave, ...foe.exile]
  const lookup = (id: string) => all.find((f) => f.id === id)
  const detail = lookup(reading)
  const active = focus ? lookup(focus) : null
  const pass = legal.find((l) => l.kind === 'pass')
  const options = legal.filter((l) => l !== pass && (!active || l.source === focus || !l.source))
  const zone = panel === 'me' ? me : panel === 'foe' ? foe : null
  const targets = hover === null ? [] : (legal[hover]?.targets ?? [])
  useEffect(() => {
    select('')
    aim(null)
  }, [v.seq])
  useEffect(() => {
    if (mine) chime('soft')
  }, [mine])
  function commit(move: Play) {
    if (busy || !mine) return
    act({ type: 'bell', index: move.index })
  }
  function point(f: Face) {
    const choices = legal.filter((p) => p.source === f.id)
    if (!choices.length || focus === f.id) return read(f.id)
    select(f.id)
  }
  function status(b: Board) {
    const lands = b.field.filter((f) => cardType(f.card) === 'Land')
    return (
      <div className={'bell-seat ' + (d.priority === b.id ? 'lit' : '')}>
        <span className="life">
          <Heart size={18} />
          {b.life}
        </span>
        <strong>{b.id === me.id ? 'You' : b.name}</strong>
        <small>
          {b.hand} in hand · {b.library} left
        </small>
        <div className="land-row" aria-label={lands.filter((f) => !f.tapped).length + ' available lands'}>
          {lands.map((f) => (
            <button
              key={f.id}
              className={(f.tapped ? 'spent ' : '') + (targets.includes(f.id) ? 'targeted' : '')}
              onClick={() => inspect(f.card)}
              title={f.card.name + (f.tapped ? ' · tapped' : ' · ready')}
            >
              <SchoolIcon school={f.card.school} size={17} />
            </button>
          ))}
        </div>
        {b.mana > 0 && (
          <b className="time-mana">
            <Hourglass size={15} /> +{b.mana}
          </b>
        )}
        <button className="grave" onClick={() => show(b.id === me.id ? 'me' : 'foe')}>
          Grave {b.grave.length} · Exile {b.exile.length}
        </button>
      </div>
    )
  }
  function field(b: Board) {
    const units = b.field.filter((f) => cardType(f.card) !== 'Land')
    return (
      <section className="bell-field" aria-label={b.name + ' battlefield'}>
        {!units.length && (
          <span>
            {opening ? (b.id === me.id ? 'Your field' : b.name + '’s field') : 'No cards on the field'}
          </span>
        )}
        {units.map((f) => {
          const c = f.card
          const flags = [
            f.tapped ? 'Tapped' : '',
            f.sick && c.kind === 'creature' ? 'New' : '',
            f.attack ? (f.blocked ? 'Blocked' : 'Attacking') : '',
            ...f.blocks.map((id) => 'Stops ' + (lookup(id)?.card.name ?? 'attacker')),
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <button
              key={f.id}
              onClick={() => point(f)}
              title={[c.name, flags, ...f.traits, c.text].filter(Boolean).join(' · ')}
              className={
                'bell-unit ' +
                (f.attack || f.blocks.length ? 'fighting ' : '') +
                (f.tapped ? 'exhausted ' : '') +
                (legal.some((l) => l.source === f.id) ? 'ready ' : '') +
                (targets.includes(f.id) || f.id === focus ? 'targeted' : '')
              }
              style={{ '--school': hues[c.school] } as React.CSSProperties}
            >
              <Art card={c} />
              {flags && <small>{flags}</small>}
              <strong>{c.name}</strong>
              {f.counters > 0 && <em>+{f.counters}</em>}
              {c.kind === 'creature' && (
                <b className={f.damage ? 'hurt' : ''}>
                  <Swords size={12} />
                  {f.power} <Shield size={12} />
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
        <b>{move.label}</b>
        <ChevronRight size={14} />
      </button>
    )
  }
  return (
    <main className={'bell-board ' + (opening ? 'opening' : '')}>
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
          </div>
        ) : (
          <>
            {field(foe)}
            <div className="bell-divider">
              <span>
                {d.active === me.id ? 'Your turn' : foe.name + '’s turn'} · {d.turn}
              </span>
              <strong>{d.phase}</strong>
              <span>{me.spells} spells this turn</span>
            </div>
            {field(me)}
          </>
        )}
        {status(me)}
        <section className="bell-hand" aria-label="Your hand">
          {!hand.length && <span>Your hand is empty</span>}
          {hand.map((f) => (
            <button
              className={
                (legal.some((l) => l.source === f.id) ? 'ready ' : '') + (focus === f.id ? 'chosen' : '')
              }
              key={f.id}
              aria-label={f.card.name}
              onClick={() => point(f)}
            >
              <CardFace card={f.card} />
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
          <button title="Duel record" onClick={() => show('record')}>
            <BookOpen />
          </button>
          <button title="Concede duel" onClick={() => show('concede')}>
            <Flag />
          </button>
        </nav>
        <div className="bell-prompt" aria-live="polite">
          <small>
            {mine ? 'YOUR DECISION' : 'WAITING'} · {d.turn ? 'TURN ' + d.turn : 'OPENING'}
          </small>
          <h2>{d.prompt}</h2>
        </div>
        {d.stack.length > 0 && (
          <div className="bell-stack">
            <small>STACK · NEXT FIRST</small>
            {[...d.stack].reverse().map((s, i) => (
              <button key={i} onClick={() => inspect(s.card)}>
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
          {!mine && <p className="muted">You can inspect cards while {foe.name} decides.</p>}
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
                detail.tapped ? 'Tapped' : 'Ready',
                detail.sick ? 'Summoning sickness' : '',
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
      {panel === 'rules' && (
        <Modal title={v.world!.name} close={() => show(null)}>
          <Rule world={v.world!} />
          <Routes world={v.world!} />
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
                {z === 'grave' ? 'Graveyard' : 'Exile'} · {zone[z].length}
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
