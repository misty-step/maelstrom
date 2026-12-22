import { formatName, type Format } from './formats'
import { validateIdea } from './ideas'
import { useState } from 'react'
import {
  Check,
  Clipboard,
  Crown,
  BookOpen,
  QrCode,
  Share2,
  Sparkles,
  UserPlus,
  X,
  ChevronRight,
  ArrowRight,
  ShieldCheck,
  ScrollText,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Modal, Ornament } from './ui'
import type { Action, View } from './engine'

const portraits = [
  'ember1-0',
  'dusk1-2',
  'bloom1-4',
  'wonders/tide-9',
  'wonders/bloom-5',
  'tide2-14',
  'ember2-10',
  'dusk3-0',
]
type LobbyProps = {
  v: View
  act: (a: Action) => void
  busy: boolean
  studio?: boolean
  failure?: string
  creditReleased?: boolean
  sourceTitle?: string
  redraft?: boolean
  online?: string[]
}
export function inviteCode(raw: string) {
  return (raw.match(/[?&](?:join|table)=([a-z2-9]{6})(?:[&#]|$)/i)?.[1] ?? raw)
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, '')
    .slice(0, 6)
}
export function GuestName({ name, onChange }: { name: string; onChange: (value: string) => void }) {
  return (
    <label>
      Table name <small>Optional</small>
      <input
        placeholder="What should friends call you?"
        autoComplete="nickname"
        value={name}
        maxLength={20}
        minLength={2}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

// Same SVG invite pattern as Parlor’s QRCodeDisplay. The QR contains only the public join URL.
function Invitation({ code, format }: { code: string; format?: Format }) {
  const [copied, setCopied] = useState(false)
  const [qr, showQR] = useState(false)
  const [manual, showManual] = useState(false)
  const invite =
    (globalThis.location?.hostname === 'wildmagic.mistystep.io'
      ? 'https://maelstrom.mistystep.io'
      : (globalThis.location?.origin ?? '')) +
    '/?join=' +
    code
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      showManual(true)
    }
  }
  async function share() {
    try {
      await navigator.share({
        title: 'Maelstrom',
        text: 'Join my Maelstrom ' + formatName(format) + ' table · ' + code,
        url: invite,
      })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') void copy()
    }
  }
  const square = (
    <QRCodeSVG
      role="img"
      aria-label="Scan to join this table"
      value={invite}
      size={172}
      marginSize={4}
      level="M"
      bgColor="#fff6de"
      fgColor="#081c26"
    />
  )
  return (
    <aside className="ticket">
      <div className="ticket-heading">
        <Ornament />
        <h1>Gather your party</h1>
      </div>
      <div className="ticket-share">
        <button
          type="button"
          className="ticket-qr"
          onClick={() => showQR(true)}
          aria-label="Enlarge invitation QR code"
        >
          {square}
        </button>
        <p className="ticket-label">Invite code</p>
        <strong className="ticket-code">{code}</strong>
        <div className="row center">
          <button type="button" className="btn" onClick={copy}>
            {copied ? <Check size={18} /> : <Clipboard size={18} />}
            {copied ? 'Copied' : 'Copy invite'}
          </button>
          <button
            type="button"
            className="btn compact small-qr"
            onClick={() => showQR(true)}
            aria-label="Show invitation QR code"
          >
            <QrCode size={21} />
          </button>
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <button className="btn compact" type="button" aria-label="Share invitation" onClick={share}>
              <Share2 size={19} />
            </button>
          )}
        </div>
        {manual && (
          <label className="copy-manual">
            Copy this link
            <input readOnly autoFocus onFocus={(e) => e.currentTarget.select()} value={invite} />
          </label>
        )}
        <p className="muted ticket-caption">Scan or share the link to join on another device.</p>
      </div>
      {qr && (
        <Modal title="Join the table" close={() => showQR(false)}>
          <div className="large-qr">
            {square}
            <strong className="ticket-code">{code}</strong>
            <p className="muted">Scan with your phone’s camera to join.</p>
          </div>
        </Modal>
      )}
    </aside>
  )
}

export function Lobby({
  v,
  act,
  busy,
  studio,
  failure,
  creditReleased,
  sourceTitle,
  redraft,
  online,
}: LobbyProps) {
  const mine = v.players.find((p) => p.id === v.me)!
  const [idea, setIdea] = useState(mine.idea)
  const [confirm, ask] = useState<{
    title: string
    description: string
    label: string
    action: Action
  } | null>(null)
  const host = v.host === v.me
  const away = (id: string) => online !== undefined && id !== v.me && !online.includes(id)
  const missing = v.players.filter((p) => !p.bot && away(p.id))
  const unsaved = !redraft && idea.trim() !== mine.idea
  const needsIdea = studio && !v.players.some((p) => !p.bot && !validateIdea(p.idea))
  const owner = v.players.find((p) => p.id === v.host)!
  return (
    <main className="page-center party-page">
      <div className="party">
        <Invitation code={v.code} format={v.format} />
        <div className="guestbook">
          <div className="party-heading row space">
            <h2>{formatName(v.format)} table</h2>
            <span>{v.players.length} / 8 seats</span>
          </div>
          {failure && (
            <div role="alert" className="error">
              <strong>{failure} failed.</strong> Your ideas are saved. No set was published.
              {creditReleased && ' Your set credit is available again.'}
              {host ? ' Review the set to try again.' : ' The host can try again.'}
            </div>
          )}
          <ul className="roster" aria-live="polite">
            {v.players.map((p, i) => {
              const absent = !p.bot && away(p.id)
              return (
                <li key={p.id} className={absent ? 'absent' : ''}>
                  <div className="miniature">
                    <img alt="" src={'/art/mini/' + portraits[i] + '.webp'} />
                    {!p.bot && <i />}
                  </div>
                  <div className="seat-info">
                    <div>
                      <b>{p.name}</b>
                      {p.id === v.me && p.name !== 'You' && <small> · You</small>}
                    </div>
                    <div className="seat-role">
                      {p.id === v.host && <Crown size={15} />}{' '}
                      {p.id === v.host ? 'Host' : p.bot ? 'Bot' : 'Player'}
                      {!p.bot && (absent ? ' · Away' : ' · Here')}
                    </div>
                    {p.idea && !redraft && <p>“{p.idea}”</p>}
                  </div>
                  {host && p.bot && (
                    <button
                      type="button"
                      className="icon seat-control"
                      disabled={busy}
                      aria-label={'Remove bot ' + p.name}
                      title="Remove bot"
                      onClick={() => act({ type: 'removeBot', id: p.id })}
                    >
                      <X size={18} />
                    </button>
                  )}
                  {host &&
                    !p.bot &&
                    p.id !== v.me &&
                    (absent ? (
                      <button
                        type="button"
                        className="link seat-control"
                        disabled={busy}
                        onClick={() =>
                          ask({
                            title: 'Free this seat?',
                            description:
                              p.name + ' is away. They can rejoin with the invite until the game starts.',
                            label: 'Free seat',
                            action: { type: 'dismiss', id: p.id },
                          })
                        }
                      >
                        Free seat
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="link seat-control"
                        disabled={busy}
                        onClick={() =>
                          ask({
                            title: 'Pass the crown?',
                            description:
                              p.name +
                              ' will control the lobby and start the game. You’ll stay at the table.',
                            label: 'Make host',
                            action: { type: 'transfer', id: p.id },
                          })
                        }
                      >
                        Make host
                      </button>
                    ))}
                </li>
              )
            })}
          </ul>
          {sourceTitle && (
            <p className="party-source">
              <BookOpen size={17} /> {!redraft && 'Remixing · '}
              {sourceTitle}
            </p>
          )}
          {!redraft && (
            <form
              className="party-idea"
              onSubmit={(e) => {
                e.preventDefault()
                if (!busy && unsaved) {
                  setIdea(idea.trim())
                  act({ type: 'idea', idea: idea.trim() })
                }
              }}
            >
              <label htmlFor="party-idea">An idea for this world</label>
              <div className="row">
                <input
                  id="party-idea"
                  placeholder="A forest of sleeping giants…"
                  maxLength={160}
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                />
                <button className="btn" disabled={!unsaved || busy}>
                  Save
                </button>
              </div>
              <small>
                {unsaved
                  ? 'Save to share this idea with the table.'
                  : 'Everyone at this table can see saved ideas.'}
              </small>
            </form>
          )}
          {v.format === 'sealed' && (
            <p className="sealed-note">
              Open six private packs each. Keep all 90 cards and build a 40-card deck.
            </p>
          )}
          <div className="party-moves">
            {v.shareChampionDeck && (
              <small>After the final duel, everyone at this table can see the champion’s deck.</small>
            )}
            {host ? (
              <>
                <p className="muted" role="status">
                  {unsaved
                    ? 'Save your idea before starting.'
                    : needsIdea
                      ? 'Add an idea to begin.'
                      : missing.length
                        ? 'Wait for away players or free their seats.'
                        : v.players.length < 2
                          ? 'Invite a friend or add a bot to start.'
                          : 'Everyone’s here. Start when you’re ready.'}
                </p>
                <div className="row">
                  <button
                    className="btn"
                    disabled={busy || v.players.length >= 8}
                    onClick={() => act({ type: 'bot' })}
                  >
                    <UserPlus size={19} />
                    Add bot
                  </button>
                  <button
                    className="btn primary"
                    disabled={busy || v.players.length < 2 || unsaved || !!needsIdea || !!missing.length}
                    onClick={() => act({ type: 'start' })}
                  >
                    <Sparkles size={19} />
                    {busy
                      ? 'Preparing…'
                      : studio
                        ? failure
                          ? 'Review and retry'
                          : 'Review set'
                        : v.format === 'sealed'
                          ? 'Start Sealed'
                          : 'Start draft'}
                  </button>
                </div>
              </>
            ) : away(v.host) ? (
              <button
                className="btn full"
                disabled={busy}
                onClick={() =>
                  ask({
                    title: 'Take over hosting?',
                    description:
                      owner.name +
                      ' is away. You’ll take the crown and free their seat. They can rejoin before the game starts.',
                    label: 'Take over',
                    action: { type: 'claim' },
                  })
                }
              >
                <Crown size={18} />
                Take over hosting
              </button>
            ) : (
              <p className="muted">
                <ShieldCheck size={18} /> Waiting for {owner.name} to start the game…
              </p>
            )}
          </div>
        </div>
      </div>
      {confirm && (
        <Modal title={confirm.title} close={() => ask(null)}>
          <p>{confirm.description}</p>
          <button
            className="btn full primary"
            disabled={busy}
            onClick={() => {
              ask(null)
              act(confirm.action)
            }}
          >
            {confirm.label}
            <ArrowRight size={18} />
          </button>
          <button className="link full" onClick={() => ask(null)}>
            Cancel
          </button>
        </Modal>
      )}
    </main>
  )
}

export function HandedOff({ v, home }: { v: View; home: () => void }) {
  return (
    <main className="page-center">
      <section className="panel">
        <ScrollText size={42} className="gold" />
        <h1>Your seat is in good hands</h1>
        <p>
          A bot is playing out this table for you. Your friends can continue, and your world is saved.
        </p>
        <p className="muted" role="status">
          {v.stage === 'draft'
            ? 'Pack ' + v.round + ' · Pick ' + v.pick
            : v.stage === 'build'
              ? 'Building decks'
              : 'Tournament · Round ' + v.round}
        </p>
        <button className="btn primary full" onClick={home}>
          Return to menu <ChevronRight size={18} />
        </button>
      </section>
    </main>
  )
}
