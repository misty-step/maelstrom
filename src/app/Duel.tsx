import { useEffect, useMemo, useState } from 'react'
import type { GameView, CardView, Color } from '../mtg/types'
import { COLORS } from '../mtg/types'
import type { GameAction } from '../mtg/engine'
import { COLOR_NAME, CardFace } from './Card'

const STEP_LABEL: Record<string, string> = {
  untap: 'Untap',
  upkeep: 'Upkeep',
  draw: 'Draw',
  main1: 'Main phase',
  beginCombat: 'Beginning of combat',
  declareAttackers: 'Declare attackers',
  declareBlockers: 'Declare blockers',
  combatDamage: 'Combat damage',
  endCombat: 'End of combat',
  main2: 'Second main',
  end: 'End step',
  cleanup: 'Cleanup',
}

function nameOf(view: GameView, iid: string): string {
  return view.battlefield.find((card) => card.iid === iid)?.name ?? iid
}

function ManaPoolView({ mana }: { mana: Record<Color, number> }) {
  const present = COLORS.filter((color) => mana[color] > 0)
  return (
    <span className="mana-pool">
      {present.length ? present.map((color) => (
        <span key={color} className={'mana-pip ' + color.toLowerCase()}>{color}</span>
      )) : <span className="muted">no floating mana</span>}
    </span>
  )
}

export function Duel({
  view,
  onAction,
  busy,
}: {
  view: GameView
  onAction: (action: GameAction) => void
  busy: boolean
}) {
  const [attackers, setAttackers] = useState<Set<string>>(new Set())
  const [blockPairs, setBlockPairs] = useState<{ blocker: string; attacker: string }[]>([])
  const [inspect, setInspect] = useState<CardView | null>(null)
  useEffect(() => {
    setAttackers(new Set())
    setBlockPairs([])
  }, [view.pending?.kind, view.pending?.player, view.stack.length, view.step])
  const me = view.you.id
  const pending = view.pending
  const mine = pending?.player === me
  const attackable = new Set(view.legal.attacks)
  const legalBlocks = view.legal.blocks.filter((pair) => !blockPairs.some((chosen) => chosen.blocker === pair.blocker))
  const yourTurn = view.priority === me && !pending

  const toggleAttacker = (iid: string) => {
    const next = new Set(attackers)
    if (next.has(iid)) next.delete(iid)
    else next.add(iid)
    setAttackers(next)
  }
  const toggleBlock = (pair: { blocker: string; attacker: string }) => {
    if (blockPairs.some((chosen) => chosen.blocker === pair.blocker && chosen.attacker === pair.attacker)) {
      setBlockPairs(blockPairs.filter((chosen) => !(chosen.blocker === pair.blocker && chosen.attacker === pair.attacker)))
      return
    }
    if (blockPairs.some((chosen) => chosen.blocker === pair.blocker)) return
    setBlockPairs([...blockPairs, pair])
  }

  return (
    <section className="duel">
      <header className="duel-head">
        <div>
          <span className="eyebrow">Turn {view.turn} · {STEP_LABEL[view.step] ?? view.step}</span>
          <h1>{view.opponent.name}</h1>
        </div>
        <div className="life-pair">
          <span className="life you">{view.you.life}</span>
          <span className="life-divider">vs</span>
          <span className="life foe">{view.opponent.life}</span>
        </div>
        <div className={'priority ' + (view.priority === me ? 'mine' : 'theirs')}>
          {view.winner ? 'Duel complete' : view.priority === me ? 'Your priority' : 'Opponent priority'}
        </div>
      </header>

      <div className="duel-board">
        <div className="foe-row">
          <span className="player-chip">{view.opponent.name}</span>
          <span>{view.opponent.hand.length} cards</span>
          <span>{view.opponent.library} library</span>
          <span>{view.opponent.graveyard.length} grave</span>
          <span className="mana"><ManaPoolView mana={view.opponent.mana} /></span>
        </div>

        <div className="battlefield">
          {view.battlefield.map((card) => (
            <CardFace
              key={card.iid}
              card={card}
              small
              selected={!!card.iid && (attackers.has(card.iid) || blockPairs.some((pair) => pair.blocker === card.iid))}
              dim={card.controller !== me && !card.attacking}
              note={card.attacking ? 'Attacking' : card.blocking ? 'Blocking' : card.controller === me ? (attackable.has(card.iid!) ? 'Ready' : '') : ''}
              onClick={
                card.iid && attackable.has(card.iid)
                  ? () => toggleAttacker(card.iid!)
                  : () => setInspect(card)
              }
            />
          ))}
          {!view.battlefield.length && <p className="muted">The battlefield is empty.</p>}
        </div>

        <div className="stack">
          <span className="eyebrow">The stack</span>
          {view.stack.length ? (
            view.stack.map((object) => (
              <div key={object.id} className="stack-object">
                <span className={object.kind}>{object.kind === 'spell' ? 'Spell' : 'Ability'}</span>
                <b>{object.card?.name ?? object.text}</b>
                {object.targets.length > 0 && <span className="muted">→ {object.targets.map((t) => t.name).join(', ')}</span>}
              </div>
            ))
          ) : (
            <span className="muted">Nothing is pending.</span>
          )}
        </div>

        <div className="you-row">
          <span className="player-chip">{view.you.name}</span>
          <span>{view.you.library} library</span>
          <span>{view.you.graveyard.length} grave</span>
          <span className="mana"><ManaPoolView mana={view.you.mana} /></span>
        </div>
      </div>

      <div className="duel-bottom">
        <div className="hand">
          {view.you.hand.map((card) => (
            <CardFace key={card.iid} card={card} small onClick={() => setInspect(card)} />
          ))}
        </div>
        <div className="actions">
          {view.winner ? (
            <div className="result">
              <h2>{view.winner === me ? 'You win.' : 'You lose.'}</h2>
              <p className="muted">The table will advance when every duel is complete.</p>
            </div>
          ) : pending?.kind === 'attackers' && mine ? (
            <>
              <span className="eyebrow">Choose attackers</span>
              <div className="action-grid">
                {view.legal.attacks.map((iid) => (
                  <button key={iid} className={'btn' + (attackers.has(iid) ? ' primary' : '')} onClick={() => toggleAttacker(iid)}>
                    {nameOf(view, iid)}
                  </button>
                ))}
              </div>
              <button className="btn primary full" disabled={busy} onClick={() => onAction({ type: 'attack', attackers: [...attackers] })}>
                {attackers.size ? 'Attack with ' + attackers.size : 'No attack'}
              </button>
            </>
          ) : pending?.kind === 'blockers' && mine ? (
            <>
              <span className="eyebrow">Choose blockers</span>
              <div className="action-grid">
                {legalBlocks.map((pair) => (
                  <button key={pair.blocker + pair.attacker} className="btn" onClick={() => toggleBlock(pair)}>
                    {nameOf(view, pair.blocker)} blocks {nameOf(view, pair.attacker)}
                  </button>
                ))}
              </div>
              <button className="btn" disabled={busy || !blockPairs.length} onClick={() => { setBlockPairs([]); onAction({ type: 'block', blocks: {} }) }}>
                No blocks
              </button>
              <button className="btn primary full" disabled={busy} onClick={() => {
                const blocks: Record<string, string[]> = {}
                for (const pair of blockPairs) (blocks[pair.attacker] ??= []).push(pair.blocker)
                onAction({ type: 'block', blocks })
              }}>
                Confirm blocks
              </button>
            </>
          ) : pending?.kind === 'discard' && mine ? (
            <>
              <span className="eyebrow">Discard to seven</span>
              <div className="action-grid">
                {view.you.hand.map((card) => (
                  <button key={card.iid} className="btn" onClick={() => onAction({ type: 'discard', card: card.iid! })}>
                    {card.name}
                  </button>
                ))}
              </div>
            </>
          ) : yourTurn ? (
            <>
              <span className="eyebrow">Your priority</span>
              <div className="action-grid">
                {view.legal.lands.map((iid) => (
                  <button key={iid} className="btn" disabled={busy} onClick={() => onAction({ type: 'playLand', card: iid })}>
                    Play {view.you.hand.find((card) => card.iid === iid)?.name ?? 'land'}
                  </button>
                ))}
                {view.legal.casts.map((cast) => (
                  <button key={cast.card + (cast.kicked ? 'k' : '') + (cast.flashback ? 'f' : '')} className="btn" disabled={busy} onClick={() => onAction({ type: 'cast', card: cast.card, kicked: cast.kicked, flashback: cast.flashback })}>
                    Cast {view.you.hand.find((card) => card.iid === cast.card)?.name ?? view.you.graveyard.find((card) => card.iid === cast.card)?.name ?? 'spell'}
                    {cast.kicked ? ' · kicked' : ''}{cast.flashback ? ' · flashback' : ''}
                  </button>
                ))}
                {view.legal.abilities.map((ability) => (
                  <button key={ability.permanent + ability.ability} className="btn" disabled={busy} onClick={() => onAction({ type: 'activate', permanent: ability.permanent, ability: ability.ability })}>
                    Activate {view.battlefield.find((card) => card.iid === ability.permanent)?.name ?? 'ability'}
                  </button>
                ))}
                {view.legal.cycles.map((iid) => (
                  <button key={iid} className="btn" disabled={busy} onClick={() => onAction({ type: 'cycle', card: iid })}>
                    Cycle {view.you.hand.find((card) => card.iid === iid)?.name ?? 'card'}
                  </button>
                ))}
                <button className="btn primary" disabled={busy} onClick={() => onAction({ type: 'pass' })}>
                  Pass
                </button>
              </div>
            </>
          ) : (
            <p className="muted">Waiting for the opponent.</p>
          )}
        </div>
      </div>

      <div className="duel-log">
        <span className="eyebrow">Log</span>
        {view.log.slice(-14).map((entry) => (
          <p key={entry.seq}>{entry.text}</p>
        ))}
      </div>

      {inspect && (
        <div className="inspect" onClick={() => setInspect(null)}>
          <div onClick={(event) => event.stopPropagation()}>
            <CardFace card={inspect} />
            <button className="btn full" onClick={() => setInspect(null)}>Close</button>
          </div>
        </div>
      )}
    </section>
  )
}
