import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { BellRing, Check, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { chime } from './audio'
import type { Glimpse, Making } from './procession'
import { colorText } from './colors'
import { SCHOOLS } from './world'
import { Art, Detail, Sigil, SchoolIcon, hues, keywordName, useCardPreview } from './ui'
import type { Card, World, School } from './world'
import type { Game } from './snapshot'

const schools: Record<string, School> = { E: 'Ember', T: 'Tide', B: 'Bloom', D: 'Dusk', A: 'Dawn' }
function TokenPortrait({ card }: { card: Card }) {
  const preview = useCardPreview(card)
  return (
    <span ref={preview} className="token-portrait">
      <Art card={card} />
    </span>
  )
}
export function TokenGuide({ world }: { world: World }) {
  const [detail, show] = useState<Card>()
  const tokens = world.extras?.filter((c) => c.bell! > 125)
  if (!world.design?.commission || !tokens?.length) return null
  return (
    <div className="set-tokens" role="group" aria-label="Tokens in this set">
      {tokens.map((c) => (
        <button key={c.id} onClick={() => show(c)} aria-label={'Inspect token ' + c.name}>
          <TokenPortrait card={c} />
          <strong>{c.name}</strong>
          <small>
            {c.kind === 'creature'
              ? c.power + '/' + c.health + (c.keyword ? ' · ' + keywordName(c.keyword) : '')
              : 'Stored mana'}
          </small>
        </button>
      ))}
      {detail && <Detail card={detail} close={() => show(undefined)} />}
    </div>
  )
}
export function Routes({ world, creditReleased }: { world: World; creditReleased?: boolean }) {
  const cards = [...world.cards, ...(world.extras ?? [])]
  const fresh = cards.filter((c) => c.sheet).length
  return (
    <>
      {creditReleased && (
        <p role="status">
          The Game Master couldn’t finish your custom set. We returned your set credit to your account.
          You can draft this locally designed set for free.
        </p>
      )}
      <details className="bell-routes">
        <summary>
          Ten draft plans · Set notes
          {world.design?.commission && (
            <>
              <br />
              <small>
                Illustrations · {fresh} new · {cards.length - fresh} from the archive
              </small>
            </>
          )}
        </summary>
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
              {(world.design?.families ? lane : colorText(lane)).replace(/^[ETBDA]{2}\s*[·:+-]?\s*/, '')}
            </li>
          ))}
        </ul>
        {world.design?.style && <p className="muted">{world.design.style}</p>}
      </details>
    </>
  )
}

const stages = [
  ['world', 'World'],
  ['cards', 'Cards'],
  ['testing', 'Playtests'],
  ['painting', 'Art'],
  ['finishing', 'Finishing'],
] as const

// These describe ongoing work in the current phase. Only the saved server
// checkpoint may advance a stage, increment a counter or announce a result.
const activities = {
  world: [
    'Looking for a story in your ideas',
    'Imagining rival versions of this world',
    'Exploring how the story changes play',
    'Choosing the colors and light of the world',
  ],
  cards: [
    'Writing creatures and spells',
    'Giving each color a way to win',
    'Linking cards through shared abilities',
    'Pairing colors that play well together',
  ],
  testing: [
    'Checking how the cards play together',
    'Reviewing the strength of each color pair',
    'Looking for ways to counter the strongest decks',
    'Testing draft plans in play',
  ],
  painting: [
    'Choosing a point of view for each scene',
    'Keeping the palette consistent across scenes',
    'Giving each card a distinct setting',
    'Looking for repeated illustrations',
  ],
  finishing: [
    'Checking the art across all five colors',
    'Preparing the last illustrations',
    'Putting the finishing touches on the set',
  ],
}

function Milestones({
  phase,
  progress,
  playing,
}: Pick<Making, 'phase' | 'progress'> & { playing: boolean }) {
  const at = stages.findIndex(([key]) => key === phase)
  const messages = activities[phase]
  const [tick, cycle] = useState(0)
  useEffect(() => {
    if (!playing || !messages) return
    const timer = setInterval(() => {
      if (!document.hidden) cycle((i) => (i + 1) % messages.length)
    }, 5000)
    return () => clearInterval(timer)
  }, [playing, messages])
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
      {messages && (
        <div className="work-activity" aria-live="off">
          <span key={tick}>{messages[tick]}</span>
          <span className="work-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </div>
      )}
    </div>
  )
}

type Scene = Glimpse & { painting: NonNullable<Glimpse['painting']> }

function Painting({ scene, small = false }: { scene: Scene; small?: boolean }) {
  const { id, tile } = scene.painting
  const [loaded, setLoaded] = useState<string>()
  return (
    <span className="work-paint" data-ready={loaded === id}>
      <img
        src={'/api/paintings/' + id}
        alt={small ? '' : scene.title}
        draggable={false}
        style={{ left: -(tile % 6) * 100 + '%', top: -Math.floor(tile / 6) * 100 + '%' }}
        onLoad={() => setLoaded(id)}
        onError={() => setLoaded('failed')}
      />
      {loaded === 'failed' && !small && <span>Art unavailable</span>}
    </span>
  )
}

function Sky({ page }: { page: Glimpse }) {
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
  const scenes = (making.pages ?? []).filter((p): p is Scene => !!p.painting)
  const notes: Glimpse[] = [
    ...(making.pages ?? []).filter((p) => !p.painting),
    ...game.view.players
      .filter((p) => p.idea)
      .map((p, i) => ({
        id: 'idea-' + i,
        label: 'From the table',
        title: p.name,
        text: '“' + p.idea + '”',
      })),
  ]
  if (!notes.length)
    notes.push({
      id: 'opening',
      label: 'The Game Master',
      title: 'A world takes shape',
      text: 'The first glimpses of your set will appear here.',
    })

  const [reading, read] = useState(false)
  const gallery = !!scenes.length && !reading
  const pages = gallery ? scenes : notes
  const [pinned, pin] = useState<string>()
  const [playing, play] = useState(() => !reduced())
  const [reduce, setReduce] = useState(reduced)
  const [hovered, hover] = useState(false)
  const milestone = [game.code, phase, step, making.progress, making.pages?.[0]?.id].join('/')
  const previous = useRef(milestone)
  const current = Math.max(
    0,
    pages.findIndex((p) => p.id === pinned),
  )
  const page = pages[current]
  const next = pages[(current + 1) % pages.length].id
  const windowStart = Math.min(Math.floor(current / 5) * 5, Math.max(0, scenes.length - 5))
  const cycling = playing && !reduce
  const auto = cycling && !hovered && pages.length > 1
  useEffect(() => {
    const pref = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update = () => setReduce(reduced())
    pref?.addEventListener('change', update)
    return () => pref?.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (previous.current === milestone) return
    previous.current = milestone
    if (cycling && !reading) pin(undefined)
    if (document.hidden) return
    // Use the table's instruments so a mute cancels the whole phrase immediately.
    chime('land', -0.25)
    chime(phase === 'painting' ? 'pick' : 'cast', 0.2, 0.28)
    chime('hour', 0.08, 0.84)
  }, [milestone, phase, cycling, reading])
  useEffect(() => {
    if (!auto) return
    const timer = setInterval(
      () => {
        if (!document.hidden) pin(next)
      },
      Math.max(gallery ? 5600 : 9200, page.text.length * 60),
    )
    return () => clearInterval(timer)
  }, [auto, next, page.text, gallery])
  function select(id: string) {
    play(false)
    pin(id)
    chime('draw')
  }
  function turn(direction: number) {
    read(!gallery)
    play(false)
    pin(pages[(current + direction + pages.length) % pages.length].id)
    chime('draw', direction * 0.2)
  }
  return (
    <main className="workshop" data-phase={phase} data-playing={cycling}>
      <div className="work-inner">
        <header className="work-head">
          <div className="work-caption">Table {game.code}</div>
          <h1>{name || 'A world takes shape'}</h1>
          <Milestones key={phase} phase={phase} progress={making.progress} playing={cycling} />
        </header>
        <div className="work-leaf" data-gallery={gallery}>
          {gallery ? (
            <div
              className="work-frame"
              style={{ '--aura': page.school ? hues[page.school] : '#74e7ef' } as CSSProperties}
            >
              <div className="work-mist" />
              <Sigil size={66} />
              <Painting key={page.id} scene={scenes[current]} />
            </div>
          ) : (
            <Sky page={page} />
          )}
          <section
            className="work-folio"
            aria-label="Glimpses of your set"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                turn(e.key === 'ArrowLeft' ? -1 : 1)
              }
            }}
          >
            {scenes.length > 0 && (
              <div className="work-switch" role="group" aria-label="Preview">
                <button
                  aria-pressed={gallery}
                  onClick={() => {
                    read(false)
                    pin(undefined)
                  }}
                >
                  Art gallery
                </button>
                <button
                  aria-pressed={!gallery}
                  onClick={() => {
                    read(true)
                    pin(undefined)
                  }}
                >
                  Set notes
                </button>
              </div>
            )}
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
            {gallery && scenes.length > 1 && (
              <div
                className="work-strip"
                role="group"
                aria-label="Saved illustrations"
                onMouseEnter={() => hover(true)}
                onMouseLeave={() => hover(false)}
              >
                {scenes.slice(windowStart, windowStart + 5).map((scene) => (
                  <button
                    key={scene.id}
                    aria-label={'View ' + scene.title}
                    aria-pressed={scene.id === page.id}
                    onClick={() => select(scene.id)}
                  >
                    <Painting scene={scene} small />
                  </button>
                ))}
              </div>
            )}
            {(pages.length > 1 || !reduce) && (
              <div className="work-pages">
                {pages.length > 1 && (
                  <>
                    <button className="icon" aria-label="Previous glimpse" onClick={() => turn(-1)}>
                      <ChevronLeft />
                    </button>
                    <span>
                      {current + 1} / {pages.length}
                    </span>
                    <button className="icon" aria-label="Next glimpse" onClick={() => turn(1)}>
                      <ChevronRight />
                    </button>
                  </>
                )}
                {!reduce && (
                  <button
                    className="link"
                    onClick={() => {
                      if (playing) {
                        read(!gallery)
                        pin(page.id)
                      } else if (!scenes.length) read(false)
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
