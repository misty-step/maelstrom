import { useEffect, useState, type CSSProperties } from 'react'
import {
  BookOpen,
  Check,
  Clipboard,
  Layers,
  UserPlus,
  Shuffle,
  Sparkles,
  Swords,
  ScrollText,
  Crown,
  Plus,
  Eye,
} from 'lucide-react'
import { SCHOOLS, type Card } from './world'
import { CardFace, CardRow, Chart, Detail, Modal, Sigil, SchoolIcon } from './ui'
import { chime } from './audio'
import type { View, Action } from './engine'
export type TableProps = { v: View; act: (a: Action) => void; busy: boolean; inspect: (c: Card) => void }
export function Lobby({
  v,
  act,
  busy,
  sourceTitle,
  redraft,
}: {
  v: View
  act: TableProps['act']
  busy: boolean
  sourceTitle?: string
  redraft?: boolean
}) {
  const mine = v.players.find((p) => p.id === v.me)!
  const [idea, setIdea] = useState(mine.idea),
    [copied, setCopied] = useState(false)
  const host = v.host === v.me
  const invite = globalThis.location?.origin + '/?join=' + v.code
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite)
      setCopied(true)
      setTimeout(() => setCopied(false), 2400)
    } catch {
      window.prompt('Copy this link', invite)
    }
  }
  return (
    <div className="page-center">
      <section className="panel lobby">
        <h1>Gather your party</h1>
        <p className="muted">Invite up to seven friends with this code.</p>
        <div className="invite">
          <b>{v.code}</b>
          <button className="btn" onClick={copy}>
            {copied ? <Check /> : <Clipboard />}
            {copied ? 'Copied' : 'Copy invite'}
          </button>
        </div>
        {sourceTitle && (
          <p>
            <BookOpen size={18} /> {redraft ? 'Drafting' : 'Remixing'} · {sourceTitle}
          </p>
        )}
        <div className="seat-list">
          {v.players.map((p) => (
            <div className="seat" key={p.id}>
              <Sigil size={28} />
              <div>
                <b>{p.name}</b>
                {p.id === v.me ? ' (you)' : ''}
                {p.idea && <p>{p.idea}</p>}
              </div>
              <small>{p.id === v.host ? 'Host' : p.bot ? 'Bot' : 'Joined'}</small>
            </div>
          ))}
        </div>
        {redraft ? (
          <p className="muted">Everyone will draft from the same saved set.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setIdea(idea.trim())
              act({ type: 'idea', idea: idea.trim() })
            }}
          >
            <label htmlFor="lobby-idea">An idea for this world</label>
            <div className="row">
              <input
                id="lobby-idea"
                value={idea}
                maxLength={160}
                placeholder="A forest of sleeping giants…"
                onChange={(e) => setIdea(e.target.value)}
              />
              <button className="btn" disabled={busy || idea.trim() === mine.idea}>
                Save
              </button>
            </div>
            <small className="idea-hint">
              Everyone at the table can see your idea. AI may help write the story.
            </small>
          </form>
        )}
        {host ? (
          <div className="row center wrap">
            <button
              className="btn"
              disabled={busy || v.players.length >= 8}
              onClick={() => act({ type: 'bot' })}
            >
              <UserPlus /> Add bot
            </button>
            <button
              className="btn primary"
              disabled={busy || v.players.length < 2 || (!redraft && idea.trim() !== mine.idea)}
              onClick={() => act({ type: 'start' })}
            >
              <Sparkles />
              {busy ? 'Preparing…' : 'Start draft'}
            </button>
          </div>
        ) : (
          <p className="muted">Waiting for the host to start…</p>
        )}
      </section>
    </div>
  )
}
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
                    {id === v.me ? ' (you)' : ''}
                  </span>
                ))}{' '}
              </div>
            ))}
        </div>
      ))}
    </div>
  )
}
function Waiting({ v, label }: { v: View; label: string }) {
  return (
    <div className="page-center">
      <section className="panel waiting">
        <div className="spin">
          <Sigil size={66} />
        </div>
        <h2>{label}</h2>
        <p>
          Waiting for{' '}
          {v.players
            .filter((p) => !p.ready)
            .map((p) => p.name)
            .join(', ')}
          …
        </p>
        <p className="muted">Your progress is saved.</p>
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
  const champ = v.players.find((p) => p.id === v.champion)?.name
  const [log, showLog] = useState(false)
  useEffect(() => {
    if (done) chime(won ? 'win' : 'loss')
  }, [done, won])
  return (
    <div className="page-center">
      <section className="panel result">
        {won ? <Crown size={64} className="gold" /> : <Sigil size={62} />}
        <h1>
          {won
            ? 'Victory'
            : done
              ? out && v.players.length === 2
                ? 'Defeat'
                : 'Tournament complete'
              : out
                ? 'Eliminated'
                : v.battle?.winner === v.me
                  ? 'Duel won'
                  : 'Waiting for your duel'}
        </h1>
        <p>
          {done
            ? won
              ? 'You are the champion of ' + v.world!.name + '.'
              : champ + ' wins the draft of ' + v.world!.name + '.'
            : out
              ? 'Follow the remaining duels below.'
              : 'Your next duel starts when this round ends.'}
        </p>
        <Bracket v={v} />
        {v.battle && (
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
        <div className="row center wrap">
          <button className="btn" onClick={home}>
            Main menu
          </button>
          {done && (
            <button className="btn primary" onClick={redraft}>
              <Shuffle /> Redraft world
            </button>
          )}
        </div>
        {log && (
          <Modal title="Duel record" close={() => showLog(false)}>
            {v.battle?.log.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </Modal>
        )}
      </section>
    </div>
  )
}
function Pile({ v, close, inspect }: { v: View; close: () => void; inspect: TableProps['inspect'] }) {
  return (
    <Modal title={'Your picks · ' + v.pool.length} close={close}>
      <Chart cards={v.pool} />
      {!v.pool.length && <p>Choose your first card to begin.</p>}
      {[...v.pool]
        .sort((a, b) => a.cost - b.cost)
        .map((c, i) => (
          <CardRow key={i} card={c} click={() => inspect(c)} />
        ))}
    </Modal>
  )
}
export function Draft({ v, act, busy, inspect }: TableProps) {
  const [selected, set] = useState(-1),
    [pile, showPile] = useState(false),
    [detail, more] = useState(false)
  const index = v.pack.length === 1 ? 0 : selected
  const card = v.pack[index]
  const select = (i: number) => {
    if (!busy) {
      set(i)
      chime()
    }
  }
  function commit(i: number) {
    if (!busy && v.pack[i]) {
      act({ type: 'pick', index: i })
      set(-1)
      more(false)
    }
  }
  useEffect(() => {
    set(-1)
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
        e.repeat
      )
        return
      if (/^[0-9]$/.test(e.key)) {
        const i = (Number(e.key) + 9) % 10
        if (v.pack[i]) select(i)
      }
      if (e.key === 'Enter' && card && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        commit(index)
      }
      if (e.key === 'Escape') set(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!v.pack.length) return <Waiting v={v} label="Pick locked in" />
  return (
    <main className="draft">
      <div className="stage-head">
        <div className="progress-label">
          <span>
            Pack <b>{v.round}</b> / 3
          </span>
          <i />{' '}
          <span>
            Pick <b>{v.pick}</b> / 10
          </span>
        </div>
        <h1>Choose a card</h1>
        <button className="btn" onClick={() => showPile(true)}>
          <Layers /> Picks · {v.pool.length}
        </button>
      </div>
      <div className="draft-ribbon">
        {SCHOOLS.map((s) => (
          <span key={s} title={s}>
            <SchoolIcon school={s} size={16} />
            {v.pool.filter((c) => c.school === s).length}
          </span>
        ))}
        <span className="ribbon-rule">{v.world?.ruleName}</span>
      </div>
      <div key={v.round + '-' + v.pick} className="pack">
        {v.pack.map((c, i) => (
          <button
            key={c.id}
            className={'option ' + (index === i ? 'chosen' : '')}
            style={{ '--n': i } as CSSProperties}
            aria-pressed={index === i}
            aria-label={
              'Select ' +
              c.name +
              ', cost ' +
              c.cost +
              ', ' +
              c.school +
              ' ' +
              c.kind +
              ', ' +
              (c.kind === 'creature' ? c.power + ' power, ' + c.health + ' health, ' : '') +
              (c.keyword || '') +
              ' ' +
              c.text
            }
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
            {index === i && (
              <span className="check">
                <Check />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="draft-foot">
        {card ? (
          <button className="chosen-name" onClick={() => more(true)}>
            <Eye size={19} />
            <span>{card.name}</span>
          </button>
        ) : (
          <p>Take one card, then pass the pack.</p>
        )}
        <button className="btn primary" disabled={!card || busy} onClick={() => commit(index)}>
          <Check />
          Lock pick
        </button>
      </div>
      {pile && <Pile v={v} close={() => showPile(false)} inspect={inspect} />}
      {detail && card && (
        <Detail card={card} close={() => more(false)}>
          <button className="btn primary full" disabled={busy} onClick={() => commit(index)}>
            Lock pick
          </button>
        </Detail>
      )}
    </main>
  )
}
export function Builder({ v, act, busy, inspect }: TableProps) {
  const [deck, set] = useState<number[]>(v.recommended)
  const [group, filter] = useState('All')
  const [show, setShow] = useState<number | null>(null)
  const active = deck.map((i) => v.pool[i])
  const creatures = active.filter((c) => c.kind === 'creature').length
  const toggle = (i: number) => set((old) => (old.includes(i) ? old.filter((k) => k !== i) : [...old, i]))
  const choices = v.pool
    .map((c, i) => ({ c, i }))
    .filter(
      ({ c, i }) =>
        group === 'All' ||
        group === c.school ||
        (group === 'Bench' && !deck.includes(i)) ||
        (group === 'Deck' && deck.includes(i)),
    )
    .sort((a, b) => a.c.cost - b.c.cost)
  if (v.players.find((p) => p.id === v.me)?.ready) return <Waiting label="Deck ready" v={v} />
  return (
    <main className="builder">
      <div className="build-intro">
        <h1>Build your deck</h1>
        <p>We chose a starting twenty. Tap a card to swap it. Use the eye to inspect it.</p>
      </div>
      <aside className="build-summary">
        <div className="row space">
          <h2>{deck.length} / 20</h2>
          <button className="link" onClick={() => set(v.recommended)}>
            <Sparkles /> Auto-build
          </button>
        </div>
        <p>
          {creatures} creatures · {deck.length - creatures} spells
        </p>
        <Chart cards={active} />
        <p className="muted">Two creatures of the same school make its cards cost one less.</p>
        <button
          className="btn primary full"
          disabled={busy || deck.length !== 20}
          onClick={() => act({ type: 'deck', indices: deck })}
        >
          <Swords />
          {deck.length === 20
            ? 'Ready to duel'
            : deck.length < 20
              ? 'Add ' + (20 - deck.length) + ' more'
              : 'Remove ' + (deck.length - 20)}
        </button>
        <button className="link clear" onClick={() => set([])}>
          Clear deck
        </button>
      </aside>
      <div className="bench">
        <div className="filters">
          {['All', 'Deck', 'Bench', ...SCHOOLS].map((g) => (
            <button key={g} onClick={() => filter(g)} aria-pressed={g === group}>
              {g}
            </button>
          ))}
        </div>
        <div className="deck-cards">
          {choices.map(({ c, i }) => (
            <div className={'build-option ' + (deck.includes(i) ? 'included' : '')} key={i}>
              <button
                aria-label={(deck.includes(i) ? 'Remove ' : 'Add ') + c.name}
                aria-pressed={deck.includes(i)}
                className="deck-toggle"
                onClick={() => {
                  toggle(i)
                  chime()
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setShow(i)
                }}
              >
                <CardFace card={c} />
                <span className="check">{deck.includes(i) ? <Check /> : <Plus />}</span>
              </button>
              <button className="preview" onClick={() => setShow(i)} aria-label={'Inspect ' + c.name}>
                <Eye size={18} />
              </button>
            </div>
          ))}
        </div>
        {!choices.length && <p className="muted">No cards match this filter.</p>}
      </div>
      {show != null && (
        <Detail card={v.pool[show]} close={() => setShow(null)}>
          <button
            className="btn primary full"
            onClick={() => {
              toggle(show)
              setShow(null)
            }}
          >
            {deck.includes(show) ? 'Remove from deck' : 'Add to deck'}
          </button>
        </Detail>
      )}
    </main>
  )
}
