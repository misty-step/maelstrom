import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BellRing, Check, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { chime } from './audio'
import type { Glimpse, Making } from './procession'
import { SCHOOLS } from './world'
import { Art, Detail, Sigil, SchoolIcon, hues } from './ui'
import type { Card, World, School } from './world'
import type { Game } from './snapshot'

const schools: Record<string, School> = { E: 'Ember', T: 'Tide', B: 'Bloom', D: 'Dusk', A: 'Dawn' }
export function TokenGuide({ world }: { world: World }) {
  const [detail, show] = useState<Card>()
  if (!world.design?.commission) return null
  return (
    <div className="set-tokens" role="group" aria-label="Tokens in this set">
      {world
        .extras!.filter((c) => c.bell! > 125)
        .map((c) => (
          <button key={c.id} onClick={() => show(c)} aria-label={'Inspect token ' + c.name}>
            <span className="token-portrait">
              <Art card={c} />
            </span>
            <strong>{c.name}</strong>
            <small>
              {c.kind === 'creature'
                ? c.power + '/' + c.health + (c.keyword ? ' · ' + c.keyword : '')
                : 'Stored Flux'}
            </small>
          </button>
        ))}
      {detail && <Detail card={detail} close={() => show(undefined)} />}
    </div>
  )
}
export function Routes({ world }: { world: World }) {
  return (
    <details className="bell-routes">
      <summary>Ten draft plans · Set notes</summary>
      {world.ideas.map((idea, i) => (
        <p key={i}>“{idea}”</p>
      ))}
      <ul>
        {world.design?.lanes?.map((lane, i) => (
          <li key={i}>
            <span>
              {Array.from(lane.slice(0, 2), (l, j) =>
                schools[l] ? <SchoolIcon school={schools[l]} key={j} size={17} /> : null,
              )}
            </span>
            {lane.replace(/^[ETBDA]{2}\s*[·:+-]?\s*/, '')}
          </li>
        ))}
      </ul>
      {world.design?.style && <p className="muted">{world.design.style}</p>}
    </details>
  )
}

const stages = [
  ['world', 'World'],
  ['cards', 'Cards'],
  ['testing', 'Playtests'],
  ['painting', 'Art'],
  ['finishing', 'Finishing'],
] as const

function Milestones({ phase, progress }: Making) {
  const at = stages.findIndex(([key]) => key === phase)
  return (
    <div className="work-milestones">
      <ol aria-label="Set creation">
        {stages.map(([key, title], i) => (
          <li key={key} data-complete={i < at} aria-current={i === at ? 'step' : undefined}>
            <span>{i < at ? <Check size={13} strokeWidth={2.6} /> : null}</span>
            {title}
          </li>
        ))}
      </ol>
      <p role="status">{progress}</p>
    </div>
  )
}

function Sky({ page }: { page: Glimpse }) {
  const sheet = page.painting
  return (
    <div
      className="work-sky"
      aria-hidden
      style={{ '--aura': page.school ? hues[page.school] : '#74e7ef' } as CSSProperties}
    >
      <div className="work-mist" />
      <svg viewBox="-200 -200 400 400" className="work-chart" fill="none" stroke="currentColor">
        <circle r="177" strokeOpacity=".45" strokeWidth=".8" />
        <circle r="167" strokeDasharray="1 4.2465" strokeWidth="5" strokeOpacity=".7" />
        <circle r="156" strokeOpacity=".38" />
        <g className="work-stars">
          {Array.from({ length: 24 }, (_, i) => (
            <g key={i} transform={'rotate(' + i * 15 + ')'}>
              <path d="M0 -172 V-162" strokeWidth="1.4" />
              {i % 3 === 0 && <path d="M0 -187 4 -177 0 -167 -4 -177 Z" fill="currentColor" />}
              {i % 3 !== 0 && <circle cy="-177" r="1.5" fill="currentColor" />}
            </g>
          ))}
          <path d="M0 -156 156 0 0 156 -156 0Z" strokeOpacity=".34" />
          <path d="M0 -156 156 0 0 156 -156 0Z" transform="rotate(45)" strokeOpacity=".34" />
        </g>
        <g className="work-lens">
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse
              key={i}
              rx="148"
              ry="104"
              transform={'rotate(' + i * 22.5 + ')'}
              strokeWidth=".6"
              strokeOpacity=".45"
            />
          ))}
        </g>
        <circle r="115" strokeWidth="1.4" />
        <circle r="106" strokeOpacity=".7" strokeWidth="1" />
      </svg>
      <div className="work-portal">
        <div className="work-vortex" />
        <Sigil size={104} />
        {sheet && (
          <div
            className="work-paint"
            key={sheet.id + sheet.tile}
            style={{
              backgroundImage: 'url(/api/paintings/' + sheet.id + ')',
              backgroundPosition:
                (sheet.tile % 6) * 20 + '% ' + (Math.floor(sheet.tile / 6) * 100) / 3 + '%',
            }}
          />
        )}
      </div>
      {SCHOOLS.map((school, i) => (
        <span
          key={school}
          className="work-school"
          data-lit={school === page.school}
          style={{ '--angle': i * 72 + 'deg', '--school': hues[school] } as CSSProperties}
        >
          <SchoolIcon school={school} size={22} />
        </span>
      ))}
      {Array.from({ length: 26 }, (_, i) => (
        <i
          className="work-mote"
          key={i}
          style={{
            left: 7 + ((i * 37) % 87) + '%',
            top: 6 + ((i * 53) % 89) + '%',
            animationDelay: -(i * 2.3) + 's',
            animationDuration: 6 + (i % 7) + 's',
          }}
        />
      ))}
    </div>
  )
}

function readyPermission() {
  return typeof Notification === 'undefined' || !Notification.requestPermission
    ? 'unsupported'
    : Notification.permission
}

function ReadyAlert() {
  const [permission, setPermission] = useState(readyPermission)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    const refresh = () => setPermission(readyPermission())
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  async function request() {
    setWaiting(true)
    try {
      setPermission(await Notification.requestPermission())
    } catch {
      setPermission('unsupported')
    } finally {
      setWaiting(false)
    }
  }
  return (
    <footer className="work-alert">
      <p>
        You can reload safely or come back through <b>Resume game</b>.
      </p>
      {permission === 'default' && (
        <button className="btn" onClick={request} disabled={waiting}>
          <BellRing size={17} />
          {waiting ? 'Waiting for permission…' : 'Notify me when ready'}
        </button>
      )}
      {permission === 'granted' && (
        <p className="work-enabled" role="status">
          <BellRing size={17} /> Keep this tab open for a ready alert.
        </p>
      )}
      {permission === 'denied' && <p role="status">Alerts are blocked in this browser.</p>}
    </footer>
  )
}

function reduced() {
  return (
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

export function Workshop({ game }: { game: Game }) {
  const making = game.making!
  const { name, phase, step } = making
  const pages: Glimpse[] = [
    ...(making.pages ?? []),
    ...game.view.players
      .filter((p) => p.idea)
      .map((p, i) => ({
        id: 'idea-' + i,
        label: 'From the table',
        title: p.name,
        text: '“' + p.idea + '”',
      })),
  ]
  if (!pages.length)
    pages.push({
      id: 'opening',
      label: 'The Game Master',
      title: 'A world takes shape',
      text: 'The first glimpses of your set will appear here.',
    })

  const [pinned, pin] = useState<string>()
  const [playing, play] = useState(() => !reduced())
  const [reduce, setReduce] = useState(reduced)
  const [hovered, hover] = useState(false)
  const milestone = [game.code, phase, step, making.progress, pages[0].id].join('/')
  const previous = useRef(milestone)
  const current = Math.max(
    0,
    pages.findIndex((p) => p.id === pinned),
  )
  const page = pages[current]
  const next = pages[(current + 1) % pages.length].id
  const auto = playing && !reduce && !hovered && pages.length > 1
  useEffect(() => {
    const pref = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update = () => setReduce(reduced())
    pref?.addEventListener('change', update)
    return () => pref?.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (previous.current === milestone) return
    previous.current = milestone
    if (playing) pin(undefined)
    if (document.hidden) return
    // Use the table's instruments so a mute cancels the whole phrase immediately.
    chime('land', -0.25)
    chime(phase === 'painting' ? 'pick' : 'cast', 0.2, 0.28)
    chime('hour', 0.08, 0.84)
  }, [milestone, phase, playing])
  useEffect(() => {
    if (!auto) return
    const timer = setInterval(
      () => {
        if (!document.hidden) pin(next)
      },
      Math.max(9200, page.text.length * 60),
    )
    return () => clearInterval(timer)
  }, [auto, next, page.text])
  function turn(direction: number) {
    play(false)
    pin(pages[(current + direction + pages.length) % pages.length].id)
    chime('draw', direction * 0.2)
  }
  return (
    <main className="workshop" data-phase={phase}>
      <div className="work-inner">
        <header className="work-head">
          <div className="work-caption">Table {game.code}</div>
          <h1>{name || 'A world takes shape'}</h1>
          <Milestones {...making} />
        </header>
        <div className="work-leaf">
          <Sky page={page} />
          <section
            className="work-folio"
            aria-label="Glimpses of your set"
            onMouseEnter={() => hover(true)}
            onMouseLeave={() => hover(false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                turn(e.key === 'ArrowLeft' ? -1 : 1)
              }
            }}
          >
            <div
              className="work-copy"
              key={page.id + '-' + page.title}
              aria-live={auto ? 'off' : 'polite'}
            >
              <div className="work-caption">
                {page.school && <SchoolIcon school={page.school} size={17} />}
                {page.label}
              </div>
              {page.title !== (name || 'A world takes shape') && <h2>{page.title}</h2>}
              <p>{page.text}</p>
            </div>
            {pages.length > 1 && (
              <div className="work-pages">
                <button className="icon" aria-label="Previous glimpse" onClick={() => turn(-1)}>
                  <ChevronLeft />
                </button>
                <span>
                  {current + 1} / {pages.length}
                </span>
                <button className="icon" aria-label="Next glimpse" onClick={() => turn(1)}>
                  <ChevronRight />
                </button>
                {!reduce && (
                  <button
                    className="link"
                    onClick={() => {
                      if (playing) pin(page.id)
                      play(!playing)
                      hover(false)
                    }}
                  >
                    {playing ? (
                      <>
                        <Pause size={15} />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play size={15} />
                        Play
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
        <ReadyAlert />
      </div>
    </main>
  )
}
