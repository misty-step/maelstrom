import { useEffect, useMemo, useState } from 'react'
import type { Color } from '../mtg/types'
import type { RoomView } from '../mtg/room'
import type { Action } from '../mtg/room'
import { COLORS } from '../mtg/types'
import { CardFace, MiniCard, COLOR_NAME } from './Card'

export function Lobby({
  table,
  onAction,
  busy,
}: {
  table: { view: RoomView }
  onAction: (action: Action) => void
  busy: boolean
}) {
  const view = table.view
  const [idea, setIdea] = useState('')
  const host = view.me === view.host
  return (
    <section className="lobby">
      <div className="lobby-main">
        <span className="eyebrow">Invite code</span>
        <h1 className="invite">{view.code}</h1>
        <p className="muted">Share the code. Up to eight players. Each player can add one idea for the world.</p>
        <div className="players">
          {view.players.map((player) => (
            <div key={player.id} className={'player-row' + (player.bot ? ' bot' : '')}>
              <span className="player-name">{player.name}</span>
              {player.bot && <span className="tag">Bot</span>}
              {player.idea && <span className="player-idea">“{player.idea}”</span>}
            </div>
          ))}
        </div>
        <div className="idea-form">
          <input
            value={idea}
            onChange={(event) => setIdea(event.target.value)}
            placeholder="Add an idea for this world"
            maxLength={160}
          />
          <button className="btn" disabled={busy || !idea.trim()} onClick={() => onAction({ type: 'idea', idea })}>
            Save idea
          </button>
        </div>
        {host && (
          <div className="lobby-actions">
            <button className="btn" disabled={busy} onClick={() => onAction({ type: 'bot' })}>
              Add bot
            </button>
            <button className="btn primary" disabled={busy || view.players.length < 2} onClick={() => onAction({ type: 'start' })}>
              Start the draft
            </button>
          </div>
        )}
        {!host && <p className="muted">Waiting for the host to start.</p>}
      </div>
      <aside className="lobby-side">
        {view.set ? (
          <>
            <span className="eyebrow">The world</span>
            <h2>{view.set.name}</h2>
            <p>{view.set.lore}</p>
            <div className="factions">
              {COLORS.map((color) => (
                <span key={color} className={'faction ' + color}>
                  <b>{COLOR_NAME[color]}</b> {view.set!.factions[color]}
                </span>
              ))}
            </div>
            <div className="mechanics">
              {view.set.mechanics.map((mechanic) => (
                <div key={mechanic.id} className="mechanic">
                  <b>{mechanic.name}</b>
                  <span>{mechanic.reminder}</span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">The world is being written.</p>
        )}
      </aside>
    </section>
  )
}

export function Draft({
  table,
  onAction,
  busy,
}: {
  table: { view: RoomView }
  onAction: (action: Action) => void
  busy: boolean
}) {
  const view = table.view
  const [selected, setSelected] = useState(-1)
  useEffect(() => setSelected(-1), [view.pick, view.round])
  const pack = view.pack
  const chosen = selected >= 0 ? pack[selected] : undefined
  return (
    <section className="draft">
      <header className="draft-head">
        <div>
          <span className="eyebrow">Pack {view.round} of 3 · Pick {view.pick} of 15</span>
          <h1>{view.set?.name}</h1>
        </div>
        <div className="draft-progress">
          <span>{view.pool.length} picks</span>
          <span className="muted">Pass {view.round === 2 ? 'right' : 'left'}</span>
        </div>
      </header>
      <div className="draft-body">
        <div className="pack">
          {pack.length ? pack.map((card, index) => (
            <CardFace
              key={card.id + index}
              card={card}
              small
              selected={selected === index}
              onClick={() => setSelected(index)}
            />
          )) : <p className="muted">Waiting for the other players to pick.</p>}
        </div>
        <aside className="draft-side">
          <div className="picked-preview">
            {chosen ? (
              <>
                <span className="eyebrow">Your pick</span>
                <CardFace card={chosen} />
                <button className="btn primary full" disabled={busy} onClick={() => onAction({ type: 'pick', index: selected })}>
                  Lock pick
                </button>
              </>
            ) : (
              <p className="muted">Choose a card. The pack passes when every seat has picked.</p>
            )}
          </div>
          <div className="pool-summary">
            <span className="eyebrow">Your picks</span>
            <PoolCounts pool={view.pool} />
            <p className="muted">
              Aim for about 15 creatures. Two colors is a good start. The deck builder will suggest 23 cards and 17 lands.
            </p>
          </div>
        </aside>
      </div>
    </section>
  )
}

function PoolCounts({ pool }: { pool: RoomView['pool'] }) {
  const counts = useMemo(() => {
    const out: Record<Color, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
    for (const card of pool) for (const color of card.identity.length ? card.identity : card.colors) out[color]++
    return out
  }, [pool])
  return (
    <div className="pool-counts">
      {COLORS.map((color) => (
        <span key={color} className={'pool-count ' + color}>
          {color} <b>{counts[color]}</b>
        </span>
      ))}
    </div>
  )
}

export function Builder({
  table,
  onAction,
  busy,
}: {
  table: { view: RoomView }
  onAction: (action: Action) => void
  busy: boolean
}) {
  const view = table.view
  const [deck, setDeck] = useState<number[]>(view.recommended.deck)
  const [lands, setLands] = useState<Record<Color, number>>(view.recommended.lands)
  const [peek, setPeek] = useState<number | null>(null)
  const selected = new Set(deck)
  const landTotal = COLORS.reduce((total, color) => total + (lands[color] ?? 0), 0)
  const toggle = (index: number) => {
    const next = new Set(deck)
    if (next.has(index)) next.delete(index)
    else if (next.size < 23) next.add(index)
    setDeck([...next])
  }
  const adjust = (color: Color, amount: number) => {
    const next = { ...lands, [color]: Math.max(0, (lands[color] ?? 0) + amount) }
    const total = COLORS.reduce((sum, key) => sum + next[key], 0)
    if (total > 17) return
    setLands(next)
  }
  return (
    <section className="builder">
      <header className="builder-head">
        <div>
          <span className="eyebrow">Deck building</span>
          <h1>{view.set?.name}</h1>
        </div>
        <div className="builder-actions">
          <button className="btn" disabled={busy} onClick={() => { setDeck(view.recommended.deck); setLands(view.recommended.lands) }}>
            Use recommended
          </button>
          <button className="btn primary" disabled={busy || deck.length !== 23 || landTotal !== 17} onClick={() => onAction({ type: 'deck', indices: deck, lands })}>
            Lock deck · {deck.length}/23 · {landTotal}/17
          </button>
        </div>
      </header>
      <div className="builder-body">
        <div className="pool-grid">
          {view.pool.map((card, index) => (
            <CardFace
              key={card.id + index}
              card={card}
              small
              selected={selected.has(index)}
              onClick={() => { toggle(index); setPeek(index) }}
            />
          ))}
        </div>
        <aside className="builder-side">
          {peek != null && view.pool[peek] && (
            <div className="builder-peek">
              <CardFace card={view.pool[peek]} />
            </div>
          )}
          <span className="eyebrow">Basic lands</span>
          <p className="muted">Seventeen lands. The suggested mix follows your picked colors.</p>
          <div className="lands">
            {COLORS.map((color) => (
              <div key={color} className="land-row">
                <span className={'land-name ' + color}>{COLOR_NAME[color]}</span>
                <button className="step" onClick={() => adjust(color, -1)}>−</button>
                <b>{lands[color] ?? 0}</b>
                <button className="step" onClick={() => adjust(color, 1)}>+</button>
              </div>
            ))}
          </div>
          <span className="eyebrow">Your deck</span>
          <div className="deck-list">
            {[...selected].map((index) => (
              <MiniCard key={index} card={view.pool[index]} />
            ))}
          </div>
        </aside>
      </div>
    </section>
  )
}
