import { noonfall } from './catalog'
import { priceLabel } from './price'
import { useEffect, useState, useRef, useMemo, memo } from 'react'
import { createRoot } from 'react-dom/client'
import { preload } from 'react-dom'
import {
  BookOpen,
  Volume2,
  VolumeX,
  ArrowLeft,
  ChevronRight,
  UserRound,
  Swords,
  LibraryBig,
  Sparkles,
  Users,
  Shuffle,
  Dices,
  Check,
  HelpCircle,
  LogOut,
  Plus,
  Play,
  KeyRound,
  Copy,
} from 'lucide-react'
import '@fontsource/cinzel/latin-600.css'
import '@fontsource/cinzel/latin-700.css'
import '@fontsource/alegreya/latin-400.css'
import '@fontsource/alegreya/latin-400-italic.css'
import '@fontsource/alegreya/latin-600.css'
import '@fontsource/alegreya-sans/latin-400.css'
import '@fontsource/alegreya-sans/latin-500.css'
import '@fontsource/alegreya-sans/latin-700.css'
import './style.css'
import './cards.css'
import './folio.css'
import './party.css'
import { GuestName, HandedOff, inviteCode, Lobby } from './Party'
import { CardPreview } from './preview'
import { SetLibrary, SchoolGuide } from './SetLibrary'
import './library.css'
import { expand, cursor, cursorHeader, type Game } from './snapshot'
import { showcase } from './edition'
import {
  Sigil,
  SchoolIcon,
  hues,
  Ornament,
  Modal,
  Rule,
  CardFace,
  Detail,
  thumbnail,
  coverArt,
  CardContext,
  keywordName,
  keywordText,
} from './ui'
import { Bracket, Draft, Builder, Result } from './Table'
import { Workshop, Routes, BellHelp, TokenGuide } from './Studio'
import { BellTable } from './BellTable'
import './bellSurface.css'
import { Battle } from './Battle'
import { listenForAudio, chime, soundOn, toggleAudio } from './audio'
import type { Action } from './engine'
import { featuredName, FEATURED_ID, featuredSeed } from './featured'
import { KEYWORDS, SCHOOLS, type Keyword, type World, type Card } from './world'
import { Commission } from './SetOrder'
import type { Funding } from './funding'
import type { User } from './auth'
type Account = {
  user: User | null
  rooms: { code: string; title: string; phase: string; players: number; updated: number }[]
  worlds: {
    id: string
    seed: number
    title: string
    description: string
    ruleName: string
    ruleText: string
    created: number
  }[]
}
type Page =
  | 'recovery-code'
  | 'recover'
  | 'login'
  | 'signup'
  | 'account'
  | 'funding'
  | 'commission'
  | 'play'
  | 'join'
  | 'help'
  | 'games'
  | 'worlds'
  | 'world'
  | 'rule'
  | 'gallery'
  | 'bracket'
  | 'menu'
  | 'depart'
  | null
type Plan = { solo: boolean; studio?: boolean; worldId?: string }
const empty: Account = { user: null, rooms: [], worlds: [] }
const query = (key: string) => new URL(location.href).searchParams.get(key)?.toUpperCase() || ''
const saw = (code: string) => {
  try {
    return sessionStorage.getItem('seen-' + code) === 'yes'
  } catch {
    return false
  }
}
const prompts = [
  'A moon stolen by a parliament of owls',
  'Cities growing on the backs of wandering giants',
  'A kingdom where memories are currency',
  'Sea witches guarding a drowned library',
  'A star that falls in love with a mountain',
  'An orchard of dragons blooming in winter',
]
const stageLabels: Record<string, string> = {
  lobby: 'Lobby',
  draft: 'Draft',
  build: 'Deckbuilding',
  battle: 'Duel',
  complete: 'Finished',
}
async function api<T>(path: string, body?: unknown, base?: Game, seat = base?.view.me): Promise<T> {
  const r = await fetch('/api/' + path, {
    redirect: 'error',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(seat ? { 'X-WM-Seat': seat } : {}),
      ...(base?.view.world ? { [cursorHeader]: cursor(base) } : {}),
    },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    // Allow a studio turn to finish within its 330-second lease. Response
    // heartbeats keep the connection open but do not reset AbortSignal.
    signal: AbortSignal.timeout((body as { forge?: boolean })?.forge ? 365_000 : 18_000),
  })
  if (r.ok && base && r.headers.get(cursorHeader) === '1') {
    const text = await r.text()
    try {
      return expand(text, base) as T
    } catch {
      // A move was already submitted. Resynchronize without playing it twice.
      return api<T>('rooms/' + base.code, undefined, undefined, seat)
    }
  }
  const data = await r.json<T & { error?: string }>().catch(() => null)
  if (!r.ok || !data)
    throw Object.assign(new Error(data?.error || 'Lost touch with the table. Try again.'), {
      status: r.status,
    })
  return data
}
const Lights = memo(function Lights() {
  return (
    <div className="lights" aria-hidden>
      {Array.from({ length: 16 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 17.24) % 99) + '%',
            bottom: ((i * 43.7) % 94) + '%',
            animationDelay: -((i * 3.9) % 14) + 's',
            animationDuration: 7 + (i % 8) + 's',
          }}
        />
      ))}
    </div>
  )
})
function How({ modern = true, responses = true }: { modern?: boolean; responses?: boolean }) {
  return (
    <div className="instructions">
      <h3>Draft a world</h3>
      <p>
        Play solo against a bot or gather up to eight players. Each player can suggest an idea. Your world
        has a special rule that shapes every duel.
      </p>
      <p>
        Invite friends by link, code or QR. Each player needs their own browser profile. Reopen your table
        to resume. Before play, an away seat can be freed after 40 seconds. Once drafting starts, only you
        can hand your seat to a bot from the game menu.
      </p>
      {modern ? (
        <>
          <p>
            Draft three packs of 15. Each pack begins with a rare or mythic, then three uncommons and
            eleven commons. Choose one and pass the pack. Open Picks to plan your deck as you go.
          </p>
          <p>
            Bring 23 picks and 17 lands. Choose two main schools, aim for about 15 creatures and keep some
            low-cost plays. You can adjust your lands in the deck builder.
          </p>
          <h3>Read the cost</h3>
          <SchoolGuide />
          <p>
            Play one land from your hand each turn for free. It supplies one Flux immediately and
            refreshes at the start of your next turn. Every colored symbol needs a matching land. The
            number is extra Flux of any school.
          </p>
          <p>
            For example, a 2 and two Ember symbols cost four Flux total. At least two lands must be Ember.{' '}
            {responses
              ? 'Use the suggested lands or choose which to exhaust to keep a color ready.'
              : 'Payment is automatic.'}
          </p>
          <h3>Cast and attack</h3>
          <p>
            Both players start at 20 life with seven cards, including three lands. The first player skips
            their first draw. The second player draws twice on their first turn. Later turns begin with
            one draw. An empty deck deals increasing damage on missed draws.
          </p>
          <p>
            During your main phase, play a land and cast spells in any order. You can also cast reactions
            while defending, before you confirm blocks. Artifacts and enchantments stay on the
            battlefield.
          </p>
          {responses && (
            <>
              <h3>Answer a spell</h3>
              <p>
                Flux is spent as you cast. Your opponent can answer with a reaction. The newest spell
                resolves first. Pass to let it resolve, or cast your own reaction. If you have no legal
                response, you pass automatically.
              </p>
              <p>
                For example, your opponent aims 2 damage at your 2/2. Respond with +1/+1. Your creature
                becomes a 3/3 before the damage hits, so it survives. If a target disappears, the spell
                goes to the discard pile without hitting anything else.
              </p>
              <p>
                <b>Undertow.</b> With three Tide lands, a common Tide freeze spell can instead counter an
                opposing spell that costs up to three Flux. Count exhausted lands too.
              </p>
              <h3>After blocks</h3>
              <p>
                Both players can cast reactions after blocks are locked, before damage. Removing a blocker
                leaves the attacker blocked. Only Trample can carry damage through.
              </p>
            </>
          )}
          <p>
            In new games, if you still have a legal play after attacking, you get a second main phase. You
            keep your remaining Flux. You can still play a land if you haven’t played one this turn. You
            can’t attack twice.
          </p>
          <p>
            “The first creature you cast” means the first creature you play from your hand that turn. For
            example, cast a relic, then a 2/2 creature. It becomes a 3/3. If you cast the creature first,
            the relic waits until your next turn.
          </p>
        </>
      ) : (
        <>
          <p>
            This is a first-edition table. Draft three packs of ten. Pick 20 of your 30 cards for the
            duel. New tables use 15-card packs and colored lands.
          </p>
          <h3>Cast and attack</h3>
          <p>
            Bring your rival from 18 life to zero. Flux grows automatically up to ten. The second player
            receives 1 bonus Flux on each of their first two turns. Two creatures of the same school
            discount its cards by one, down to one.
          </p>
        </>
      )}
      <h3>Defend</h3>
      <p>
        Attacking exhausts a creature unless it has Vigilance. Pair a ready defender with an attacker to
        intercept it. Creatures deal their power to each other at the same time. A creature that takes
        damage equal to or greater than its health dies. Survivors heal at the end of the turn.
      </p>
      <p>
        Shield cancels the entire first hit and breaks. Two creatures with Shield can block and both
        survive. Frozen creatures can neither attack nor block.
      </p>
      <h3>Abilities</h3>
      {(Object.keys(KEYWORDS) as Keyword[]).map((k) => (
        <p key={k}>
          <b>{keywordName(k)}.</b> {keywordText(k)}
        </p>
      ))}
      <h3>Keyboard</h3>
      <p>
        During the draft, use the arrows to choose, Enter to lock, I to inspect and P for picks. In a
        duel, H opens your hand, A selects attackers, L opens the log and P changes replay speed.
      </p>
      <p>
        In groups, the last duelist standing wins the tournament. Each round starts once all the other
        duels are over.
      </p>
    </div>
  )
}
function AccountForm({
  mode,
  switchTo,
  submit,
  busy,
  guest,
}: {
  mode: 'signup' | 'login'
  switchTo: (page: Page) => void
  submit: (name: string, password: string) => void
  busy: boolean
  guest: boolean
}) {
  const signup = mode === 'signup'
  return (
    <form
      className="auth"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        submit(String(data.get('name')), String(data.get('password')))
      }}
    >
      {guest && (
        <p className="muted">
          {signup
            ? 'Keep your guest drafts and saved worlds on any device.'
            : 'Signing in replaces this guest session. Create a new account to keep guest progress.'}
        </p>
      )}
      <label>
        {signup ? 'Player name' : 'Player name or linked email'}
        <input
          name="name"
          autoComplete="username"
          autoCapitalize="none"
          minLength={3}
          maxLength={signup ? 24 : 254}
          required
          placeholder={signup ? 'Your name at the table' : 'Player name or linked email'}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          minLength={8}
          maxLength={128}
          required
          placeholder="At least 8 characters"
        />
      </label>
      <button disabled={busy} className="btn primary full">
        {busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}
      </button>
      {!signup && (
        <button type="button" className="link full" onClick={() => switchTo('recover')}>
          Use a recovery code
        </button>
      )}
      <button type="button" className="link full" onClick={() => switchTo(signup ? 'login' : 'signup')}>
        {signup ? 'Already playing? Sign in' : 'New here? Create account'}
      </button>
    </form>
  )
}
function Recovery({
  account,
  issue,
  busy,
  done,
}: {
  account: User
  issue: (password: string, display: (code: string) => void) => void
  busy: boolean
  done: () => void
}) {
  const [code, saved] = useState(''),
    [copied, copiedTo] = useState(false)
  if (code)
    return (
      <>
        <p>
          Save this code with your player name, <b>{account.name}</b>. It will only appear once. Anyone
          with the code can reset your password.
        </p>
        <div className="recovery-code">{code}</div>
        <button
          className="btn full"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code)
              copiedTo(true)
            } catch {
              window.prompt('Copy your recovery code', code)
            }
          }}
        >
          <Copy size={18} />
          {copied ? 'Copied' : 'Copy code'}
        </button>
        <button className="btn primary full" onClick={done}>
          I’ve saved it
        </button>
      </>
    )
  return (
    <form
      className="auth"
      onSubmit={(e) => {
        e.preventDefault()
        issue(String(new FormData(e.currentTarget).get('password')), saved)
      }}
    >
      <p>
        A one-time recovery code lets you get back into your account if you forget your password.{' '}
        {account.hasRecovery && 'Creating a new code will cancel your old one.'}
      </p>
      <label>
        Current password
        <input name="password" type="password" required autoComplete="current-password" />
      </label>
      <button className="btn primary full" disabled={busy}>
        {account.hasRecovery ? 'Replace code' : 'Create code'}
      </button>
    </form>
  )
}
function Inspirations({ world }: { world: World }) {
  if (world.bell) return <Routes world={world} />
  if (world.id === FEATURED_ID) return null
  if (world.design)
    return (
      <details className="ideas set-story">
        <summary>
          How this set was made · {world.design.source === 'model' ? 'AI-assisted' : 'Local design'}
        </summary>
        {world.ideas.map((text, i) => (
          <p key={i}>“{text}”</p>
        ))}
        {world.design.factions?.map((name, i) => (
          <div key={i} style={{ color: hues[SCHOOLS[i]] }}>
            <SchoolIcon school={SCHOOLS[i]} size={16} />
            <b>{SCHOOLS[i]}</b>
            <span>{name}</span>
          </div>
        ))}
        <p>
          {world.cards.filter((c) => c.signature).length} creatures have a bonus when you trigger{' '}
          {world.ruleName}. Find them in the gallery’s type filter.
        </p>
        <p className="muted">
          Paintings are matched from the Maelstrom collection. A redraft keeps the original illustrations.
        </p>
      </details>
    )
  if (!world.ideas.length) return null
  return (
    <details className="ideas">
      <summary>Ideas from the table · {world.ideas.length}</summary>
      {world.ideas.map((text, i) => (
        <p key={i}>{text}</p>
      ))}
    </details>
  )
}
function App() {
  const [me, setMe] = useState<Account>(empty),
    [game, setGame] = useState<Game | null>(null),
    [page, setPage] = useState<Page>(query('join') ? 'join' : null)
  const [sound, setSound] = useState(soundOn),
    [busy, lock] = useState(false),
    [loaded, ready] = useState(false)
  const [notice, msg] = useState(''),
    [offline, disconnected] = useState(false),
    [code, invite] = useState(inviteCode(query('join'))),
    [nickname, setNickname] = useState(() => {
      try {
        return localStorage.getItem('wild-table-name') || ''
      } catch {
        return ''
      }
    })
  const [plan, setup] = useState<Plan>({ solo: true }),
    [idea, write] = useState(''),
    [inspect, see] = useState<Card | null>(null)
  const [book, read] = useState<World | null>(null),
    [revealed, reveal] = useState(''),
    [working, spin] = useState(false)
  const inFlight = useRef(false),
    v = game?.view,
    world = v?.world
  const mine = v?.players.find((p) => p.id === v.me)
  const friends = v?.players.some((p) => p.id !== v.me && !p.bot)
  const handedOff = !!mine?.bot && v?.stage !== 'complete'
  const canDepart =
    !game?.making && !!friends && !mine?.bot && !mine?.eliminated && v?.stage !== 'complete'
  // Distinguish advancing from an open table from returning to an existing duel.
  const [watching, watch] = useState('')
  const [lastTable, follow] = useState('')
  const [fromPortal, portal] = useState(false)
  useEffect(() => {
    follow(v?.code ?? '')
  }, [v?.code])
  // Elimination means two people only meet once. A room's round can advance
  // on the same action as a knockout, even for the eliminated player.
  const previous = v?.previousBattle
  const settling = !!previous && watching === v?.code + '-' + previous.foe.id
  const visibleBattle = settling ? previous : v?.battle
  const fightKey = visibleBattle ? v?.code + '-' + visibleBattle.foe.id : ''
  const [watchingBell, watchBell] = useState('')
  const lastBell = v?.previousBell
  const settlingBell = !!lastBell && watchingBell === v?.code + '-' + lastBell.foe.id
  const bell = settlingBell ? lastBell : v?.bell
  const bellKey = bell ? v?.code + '-' + bell.foe.id : ''
  const playingBell = !handedOff && !!bell && (!bell.winner || watchingBell === bellKey)
  useEffect(() => {
    if (!bell?.winner) watchBell(bellKey)
  }, [bellKey, bell?.winner])
  const modern = !v || v.edition === 2
  const account = me.user,
    guest = !!account?.guest,
    playing = !handedOff && !!visibleBattle && (!visibleBattle.winner || watching === fightKey)
  useEffect(() => {
    if (visibleBattle && !visibleBattle.winner) watch(fightKey)
    else if (!visibleBattle) watch('')
  }, [fightKey, visibleBattle?.winner])
  const responses = page === 'world' || !v || !!v.responses
  const context = useMemo(
    () => ({ modern: page === 'world' || modern, responses, world: page === 'world' ? book : world }),
    [page === 'world', modern, responses, book, world],
  )
  const current = me.rooms.filter((r) => r.phase !== 'complete')

  const isReveal = !!(
    game &&
    !handedOff &&
    v?.stage === 'draft' &&
    v.pack.length > 0 &&
    v.pick === 1 &&
    v.round === 1 &&
    revealed !== game.code &&
    !saw(game.code)
  )
  // Only fetch cards in this player's actual pack while the introduction is open.
  useEffect(() => {
    if (!isReveal || !v?.pack.length) return
    for (const card of v.pack) {
      const img = new Image()
      img.fetchPriority = 'low'
      img.src = thumbnail(card)
    }
  }, [isReveal, v?.pack])
  const [err, setErr] = useState('')
  function open(p: Page) {
    setErr('')
    setPage(p)
  }
  function close() {
    if (!busy) open(null)
  }
  const [nowhere, notFound] = useState(location.pathname !== '/')
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => msg(''), 5000)
      return () => clearTimeout(t)
    }
  }, [notice])
  useEffect(listenForAudio, [])
  useEffect(() => {
    if (err || offline) chime('error')
  }, [err, offline])
  useEffect(() => {
    let live = true
    const load = async () => {
      try {
        const id = query('table')
        const a = await api<Account>('me')
        if (!live) return
        setMe(a)
        if (query('purchase') && a.user && !a.user.guest) {
          let draft = ''
          try {
            draft = sessionStorage.getItem('maelstrom-order-' + a.user.id) ?? ''
            sessionStorage.removeItem('maelstrom-order-' + a.user.id)
          } catch {}
          if (draft.startsWith('solo:')) {
            setup({ solo: true, studio: true })
            write(draft.slice(5))
          }
          open(id || draft.startsWith('solo:') ? 'commission' : 'funding')
          history.replaceState(null, '', id ? '/?table=' + encodeURIComponent(id) : '/')
        }
        if (id) {
          if (a.user && a.rooms.some((r) => r.code === id)) {
            try {
              const g = await api<Game>(
                'rooms/' + encodeURIComponent(id),
                undefined,
                undefined,
                a.user.id,
              )
              if (live) setGame(g)
              return
            } catch (e) {
              if ((e as { status?: number }).status !== 404) throw e
            }
          }
          if (live) {
            invite(inviteCode(id))
            open('join')
          }
        }
      } catch (e) {
        msg((e as Error).message)
      } finally {
        if (live) ready(true)
      }
    }
    void load()
    const back = () => location.reload()
    window.addEventListener('popstate', back)
    return () => {
      live = false
      window.removeEventListener('popstate', back)
    }
  }, [])
  function lostSeat(status: number) {
    setGame(null)
    see(null)
    disconnected(false)
    history.replaceState(null, '', '/')
    setMe(empty)
    setPage(null)
    msg(
      status === 401
        ? 'Your session changed. Sign in again to resume.'
        : 'Your seat is no longer at this table.',
    )
    void api<Account>('me')
      .then(setMe)
      .catch(() => {})
  }
  useEffect(() => {
    if (!game?.making) return
    let active = true,
      timer: number
    async function advance() {
      try {
        await api('rooms/' + game!.code, { forge: true }, undefined, game!.view.me)
      } catch {
        /* resume on lease expiry */
      }
      if (active) timer = window.setTimeout(advance, 6000)
    }
    void advance()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [game?.code, game?.making?.step])
  useEffect(() => {
    if (!game || game.view.stage === 'complete') return
    const base = game
    let live = true,
      pending = false
    const multiplayer =
      base.view.stage === 'lobby' || base.view.players.some((p) => !p.bot && p.id !== base.view.me)
    async function update() {
      if (
        !live ||
        pending ||
        inFlight.current ||
        (document.hidden && !(base.studio && base.view.stage === 'lobby'))
      )
        return
      pending = true
      try {
        const next = await api<Game | { unchanged: true; online?: string[] }>(
          'rooms/' + base.code + '?since=' + base.version,
          undefined,
          base,
        )
        if (!live || inFlight.current) return
        disconnected(false)
        if ('unchanged' in next) {
          if (next.online && next.online.join() !== base.online?.join())
            setGame((last) => (last === base ? { ...base, online: next.online } : last))
        } else if (next.version > base.version) {
          const left = next.view.players.find(
            (player) => player.bot && base.view.players.some((p) => p.id === player.id && !p.bot),
          )
          if (base.view.stage === 'lobby' && next.view.stage === 'draft' && next.view.world) {
            const title = next.view.world.name + ' is ready'
            msg(title)
            if (
              document.hidden &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(title, {
                  body: 'Return to table ' + base.code + ' for your first pack.',
                  tag: base.code,
                })
              } catch {}
            }
          }
          if (left) msg('A bot has taken over for ' + left.name + '.')
          if (next.view.stage !== base.view.stage && next.view.stage !== 'complete') chime('reveal')
          else if (!base.view.pack.length && next.view.pack.length) chime('deal')
          else if (next.view.stage === 'lobby' && !next.making) chime('pick')
          setGame((last) => (last === base ? next : last))
        }
      } catch (e) {
        if (!live || inFlight.current) return
        const status = (e as { status?: number }).status
        if (status === 401 || status === 404) lostSeat(status)
        else disconnected(true)
      } finally {
        pending = false
      }
    }
    const t = setInterval(update, multiplayer ? (base.view.stage === 'lobby' ? 1250 : 900) : 12000)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('online', update)
    window.addEventListener('focus', update)
    return () => {
      live = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('online', update)
      window.removeEventListener('focus', update)
    }
  }, [game])
  useEffect(() => {
    window.scrollTo(0, 0)
    if (v?.stage && v.stage !== 'lobby') {
      see(null)
      open(null)
    }
  }, [v?.stage])
  async function task(fn: () => Promise<void>, generating = false) {
    if (inFlight.current) return
    inFlight.current = true
    lock(true)
    spin(generating)
    setErr('')
    msg('')
    try {
      await fn()
    } catch (e) {
      const error = e as Error & { status?: number }
      const text = error.status ? error.message : 'Connection interrupted. Try again.'
      if (page) setErr(text)
      else msg(text)
      if (game && (error.status === 409 || !error.status)) {
        try {
          const fresh = await api<Game>('rooms/' + game.code, undefined, undefined, game.view.me)
          setGame(fresh)
          if (!error.status && fresh.version > game.version) msg('Reconnected to the latest table.')
        } catch {
          disconnected(true)
        }
      }
      if ((error.status === 401 || error.status === 404) && game && !page) lostSeat(error.status)
      if (error.status === 401 && !game && (page === 'play' || page === 'join')) {
        setMe(await api<Account>('me').catch(() => empty))
      }
    } finally {
      inFlight.current = false
      lock(false)
      spin(false)
    }
  }
  async function ensure() {
    if (account) return account
    const next = await api<Account>('guest', {})
    setMe(next)
    return next.user!
  }
  function guestName(user: User) {
    if (!user.guest) return undefined
    try {
      localStorage.setItem('wild-table-name', nickname.trim())
    } catch {}
    return nickname.trim()
  }
  function enter(g: Game) {
    setGame(g)
    see(null)
    open(null)
    notFound(false)
    disconnected(false)
    write('')
    if (query('table') !== g.code) history.pushState(null, '', '/?table=' + g.code)
    chime(g.view.world ? 'reveal' : 'pick')
  }
  function home() {
    if (busy) return
    close()
    setGame(null)
    see(null)
    notFound(false)
    disconnected(false)
    history.pushState(null, '', '/')
    void task(async () => setMe(await api<Account>('me')))
  }
  function start(p: Plan) {
    setup(p)
    write('')
    open('play')
  }
  function submit(funding?: string) {
    void task(async () => {
      const user = await ensure()
      const g = await api<Game>(
        'rooms',
        { ...plan, funding, idea: idea.trim(), nickname: plan.solo ? undefined : guestName(user) },
        undefined,
        user.id,
      )
      enter(g)
    }, plan.solo)
  }
  function act(action: Action, approval?: { funding?: string }) {
    if (!game) return
    if (action.type === 'start' && game.studio && account && !guest && !approval) {
      open('commission')
      return
    }
    void task(async () => {
      const next = await api<Game | { left: true }>(
        'rooms/' + game.code,
        {
          action,
          funding: approval?.funding,
          version: game.version,
          seq: game.view.seq,
        },
        game,
      )
      if ('left' in next) {
        setGame(null)
        open(null)
        disconnected(false)
        history.replaceState(null, '', '/')
        setMe(await api<Account>('me'))
        msg('You left the lobby.')
        return
      }
      if (action.type === 'handoff' || action.type === 'start') open(null)
      if (next.view.stage !== game.view.stage && next.view.stage !== 'complete') chime('reveal')
      else if (action.type === 'pick')
        chime(next.view.pick === 1 && next.view.pack.length ? 'deal' : 'pick')
      else if (action.type === 'idea' || action.type === 'bot') chime('soft')
      setGame(next)
      disconnected(false)
    }, action.type === 'start')
  }
  function resume(id: string) {
    void task(async () => enter(await api<Game>('rooms/' + id, undefined, undefined, account?.id)))
  }
  function viewWorld(id: string, featured = false) {
    portal(featured)
    void task(async () => {
      const data = await api<{ world: World }>('worlds/' + id)
      read(data.world)
      open('world')
    })
  }
  function archive() {
    open('worlds')
    void task(async () => setMe(await api<Account>('me')))
  }
  function sign() {
    open(!account ? 'login' : guest ? 'signup' : 'account')
  }
  const tools = (
    <>
      <button
        className="icon"
        aria-label={sound ? 'Mute sound' : 'Enable sound'}
        title={sound ? 'Mute' : 'Enable sound'}
        onClick={() => setSound(toggleAudio())}
      >
        {sound ? <Volume2 /> : <VolumeX />}
      </button>
      <button
        className={'account ' + (v ? 'icon' : 'btn')}
        title={account?.name || 'Sign in'}
        aria-label={guest ? 'Save guest account' : account ? 'Account' : 'Sign in'}
        onClick={sign}
      >
        <UserRound />
        {!v && <span>{guest ? 'Save progress' : account?.name || 'Sign in'}</span>}
      </button>
    </>
  )
  const error = err ? (
    <p role="alert" className="error">
      {err}
    </p>
  ) : null
  const tableProps = v ? { v, act, busy, inspect: see } : null
  const base =
    plan.worldId === noonfall
      ? 'Noonfall'
      : plan.worldId === 'bell'
        ? 'The Thirteenth Bell'
        : plan.worldId === FEATURED_ID
          ? featuredName
          : plan.worldId
            ? me.worlds.find((w) => w.id === plan.worldId)?.title || world?.name || 'Saved world'
            : null
  // A table link should never render the home screen or fetch its background.
  if (!loaded && query('table'))
    return (
      <main className="shell in-table" aria-busy="true" aria-label="Reopening your table">
        <div className="scenery" />
        <div className="page-center">
          <div className="spin">
            <Sigil size={56} />
          </div>
        </div>
      </main>
    )
  return (
    <CardContext.Provider value={context}>
      <CardPreview />
      <div className={'shell ' + (playing || playingBell ? 'in-duel' : game ? 'in-table' : 'on-title')}>
        <div className="scenery" />
        {(!game || isReveal) && <Lights />}
        <header className="bar">
          {v ? (
            <>
              <button className="icon" onClick={() => open('menu')} aria-label="Game menu">
                <ArrowLeft />
              </button>
              <button className="world-name" onClick={() => open(world ? 'gallery' : 'help')}>
                {world?.name || 'Maelstrom'}
                <BookOpen size={18} />
              </button>
              <div className="row tools">
                <button className="icon help" aria-label="How to play" onClick={() => open('help')}>
                  <HelpCircle />
                </button>
                {tools}
              </div>
            </>
          ) : (
            <>
              <button className="link manual" onClick={() => open('help')}>
                <BookOpen /> How to play
              </button>
              <div className="row tools">{tools}</div>
            </>
          )}
        </header>
        {nowhere ? (
          <div className="page-center">
            <div className="panel">
              <Sigil />
              <h1>Lost in the wilds</h1>
              <p>This path ends here.</p>
              <button className="btn primary" onClick={home}>
                Return home
              </button>
            </div>
          </div>
        ) : !v ? (
          <main className="title-page">
            <div className="title-body">
              <div className="crest">
                <Ornament />
              </div>
              <h1 className="wordmark">
                <span>Maelstrom</span>
              </h1>
              <p className="subtitle">A new world in every draft.</p>
              <div className="start-actions">
                {current.length > 0 && (
                  <button className="btn resume" onClick={() => open('games')}>
                    <Play />
                    Resume game <ChevronRight />
                  </button>
                )}
                <button
                  className="btn primary large"
                  disabled={!loaded || busy}
                  onClick={() => start({ solo: true })}
                >
                  <Swords />
                  Play solo
                </button>
                <button
                  className="btn large"
                  disabled={!loaded || busy}
                  onClick={() => start({ solo: false })}
                >
                  <Users />
                  Play with friends
                </button>
                <button
                  className="bell-shortcut link"
                  disabled={!loaded || busy}
                  onClick={() => viewWorld('bell', true)}
                >
                  <BookOpen size={18} /> Explore The Thirteenth Bell
                </button>
                <div className="title-links">
                  <button
                    className="link"
                    onClick={() => {
                      invite('')
                      open('join')
                    }}
                  >
                    <KeyRound />
                    Join by code
                  </button>
                  <i />
                  <button className="link" onClick={archive}>
                    <LibraryBig />
                    My worlds
                  </button>
                </div>
              </div>
            </div>
            <button
              className="portal-book"
              aria-label="Explore The Thirteenth Bell"
              disabled={busy || !loaded}
              onClick={() => viewWorld('bell', true)}
            >
              <span className="souvenirs" aria-hidden="true">
                {['001', '022', '053'].map((id) => (
                  <span key={id}>
                    <img src={'/art/mini/bell/' + id + '.webp'} alt="" fetchPriority="low" />
                    <Sigil size={20} />
                  </span>
                ))}
              </span>
              <span className="portal-book-name">
                <small>120 cards · Featured set</small>
                The Thirteenth Bell
                <ChevronRight size={17} />
              </span>
            </button>
          </main>
        ) : game && tableProps ? (
          <div className={'table-stage stage-' + v.stage}>
            {game.making ? (
              <Workshop game={game} />
            ) : v.stage === 'lobby' ? (
              <Lobby
                {...tableProps}
                studio={game.studio}
                sourceTitle={game.sourceTitle}
                redraft={game.redraft}
                online={game.online}
              />
            ) : handedOff ? (
              <HandedOff v={v} home={home} />
            ) : isReveal && world ? (
              <div className="page-center">
                <section className="panel reveal">
                  <div className="reveal-story">
                    <div className="reveal-fan">
                      {showcase(world).map((c) => (
                        <button key={c.id} aria-label={'Inspect ' + c.name} onClick={() => see(c)}>
                          <CardFace card={c} />
                        </button>
                      ))}
                    </div>
                    <h1>{world.name}</h1>
                    <p className="lore">{world.lore}</p>
                    <TokenGuide world={world} />
                  </div>
                  <div className="reveal-play">
                    <div className="reveal-label">
                      <span />
                      <Sigil size={23} /> World rule
                      <span />
                    </div>
                    <Rule world={world} />
                    {world.bell && <Routes world={world} />}
                    {modern && <SchoolGuide />}
                    <button
                      className="btn primary large"
                      onClick={() => {
                        try {
                          sessionStorage.setItem('seen-' + game.code, 'yes')
                        } catch {}
                        reveal(game.code)
                        chime('deal')
                      }}
                    >
                      <Sparkles />
                      Open first pack
                    </button>
                    <button className="link examine" onClick={() => open('gallery')}>
                      <BookOpen size={18} />
                      Explore all {world.cards.length} cards
                    </button>
                  </div>
                </section>
              </div>
            ) : v.stage === 'draft' ? (
              <Draft {...tableProps} />
            ) : v.stage === 'build' ? (
              <Builder {...tableProps} />
            ) : playingBell ? (
              <BellTable
                key={bellKey}
                {...tableProps}
                v={settlingBell ? { ...v, bell, round: v.round - 1 } : v}
                busy={busy || !!bell.winner}
                onSettled={() => watchBell('')}
                showBracket={() => open('bracket')}
              />
            ) : playing ? (
              <Battle
                key={fightKey}
                fresh={lastTable === v.code}
                {...tableProps}
                v={settling ? { ...v, battle: previous } : v}
                busy={busy || settling}
                showBracket={() => open('bracket')}
                onSettled={() => {
                  if (settling) {
                    chime('reveal')
                    msg('Duel won · Round ' + v.round + ' against ' + v.battle!.foe.name)
                  }
                  watch('')
                }}
              />
            ) : (
              <Result
                v={v}
                guest={guest}
                save={sign}
                home={home}
                redraft={() => start({ solo: !friends, worldId: world?.id })}
              />
            )}
          </div>
        ) : null}
        {page === 'menu' && (
          <Modal title="Game menu" close={close}>
            <p>Table {v?.code} · Progress saved</p>
            <button className="btn full primary" onClick={close}>
              Continue playing
            </button>
            <button className="btn full" onClick={() => open('help')}>
              How to play
            </button>
            {world && (
              <button className="btn full" onClick={() => open('rule')}>
                World rule
              </button>
            )}
            {v?.bracket.length ? (
              <button className="btn full" onClick={() => open('bracket')}>
                Tournament
              </button>
            ) : null}
            {canDepart && (
              <button className="btn full party-warning" onClick={() => open('depart')}>
                {v?.stage === 'lobby' ? 'Leave lobby' : 'Hand seat to a bot'}
              </button>
            )}
            <button className="link full" onClick={home}>
              Save and return to menu
            </button>
          </Modal>
        )}
        {page === 'depart' && v && (
          <Modal
            title={v.stage === 'lobby' ? 'Leave this lobby?' : 'Hand your seat to a bot?'}
            close={close}
          >
            <p>
              {v.stage === 'lobby'
                ? 'Your seat will open for someone else. You can rejoin until the draft starts.'
                : 'A bot will finish the game with your cards. You can’t take the seat back. To keep your seat, use Save and return to menu instead.'}
            </p>
            {error}
            <button
              className="btn primary full"
              disabled={busy || !canDepart}
              onClick={() => act({ type: v.stage === 'lobby' ? 'leave' : 'handoff' })}
            >
              {v.stage === 'lobby' ? 'Leave lobby' : 'Confirm handoff'}
            </button>
            <button className="link full" onClick={close}>
              Cancel
            </button>
          </Modal>
        )}
        {page === 'bracket' && v && (
          <Modal title="Tournament" close={close}>
            <Bracket v={v} />
          </Modal>
        )}
        {(page === 'rule' || page === 'gallery') && world && (
          <Modal title={world.name} close={close} wide>
            <details className="world-notes" open={page === 'rule'}>
              <summary>
                {world.ruleName} · World rule {modern && ' & Flux'}
              </summary>
              <p className="lore">{world.lore}</p>
              <Rule world={world} />
              <TokenGuide world={world} />
              <Inspirations world={world} />
              {modern ? (
                <>
                  <SchoolGuide />
                  <p>
                    Each colored symbol needs one matching land. The number costs additional Flux of any
                    color.
                  </p>
                </>
              ) : (
                <p>First edition · Two creatures from one school discount that school’s cards by one.</p>
              )}
              <button className="link" onClick={() => open('help')}>
                How to play
              </button>
            </details>
            <SetLibrary world={world} inspect={see} />
          </Modal>
        )}
        {page === 'help' && (
          <Modal title="How to play" close={close}>
            {world?.bell ? <BellHelp world={world} /> : <How modern={modern} responses={responses} />}
          </Modal>
        )}
        {(page === 'login' || page === 'signup') && (
          <Modal title={page === 'signup' ? 'Create account' : 'Welcome back'} close={close}>
            {error}
            <AccountForm
              mode={page}
              switchTo={open}
              guest={guest}
              busy={busy}
              submit={(name, password) =>
                void task(async () => {
                  const a = await api<Account>(page, { name, password })
                  setMe(a)
                  open(null)
                  if (game && a.user?.id !== v?.me) {
                    setGame(null)
                    history.replaceState(null, '', '/')
                  }
                  msg('Welcome, ' + a.user!.name + '.')
                  chime('pick')
                  if (query('join') && !game) open('join')
                })
              }
            />
          </Modal>
        )}
        {page === 'recovery-code' && account && (
          <Modal title="Recovery code" close={close}>
            {error}
            <Recovery
              account={account}
              busy={busy}
              done={() => open('account')}
              issue={(password, display) =>
                void task(async () => {
                  const { code } = await api<{ code: string }>('recovery-code', { password })
                  setMe((m) => ({ ...m, user: { ...account, hasRecovery: true } }))
                  display(code)
                })
              }
            />
          </Modal>
        )}
        {page === 'recover' && (
          <Modal title="Reset password" close={close}>
            {error}
            <form
              className="auth"
              onSubmit={(e) => {
                e.preventDefault()
                const fields = new FormData(e.currentTarget)
                void task(async () => {
                  const recovered = await api<Account>('recover', Object.fromEntries(fields))
                  setMe(recovered)
                  setGame(null)
                  open(null)
                  history.replaceState(null, '', '/')
                  msg('Password changed. Save a new recovery code from your account.')
                })
              }}
            >
              <p>Your saved code works once. Resetting your password signs out your other devices.</p>
              <label>
                Player name
                <input
                  name="name"
                  autoComplete="username"
                  autoCapitalize="none"
                  required
                  minLength={3}
                  maxLength={24}
                />
              </label>
              <label>
                Recovery code
                <input
                  name="code"
                  autoComplete="off"
                  required
                  minLength={30}
                  maxLength={64}
                  spellCheck={false}
                />
              </label>
              <label>
                New password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                />
              </label>
              <button className="btn primary" disabled={busy}>
                Reset and sign in
              </button>
              <button type="button" className="link" onClick={() => open('login')}>
                Back to sign in
              </button>
            </form>
          </Modal>
        )}
        {(page === 'commission' || page === 'funding') && account && !guest && (
          <Modal title={page === 'commission' ? 'Make this set' : 'Custom sets'} close={close}>
            {error}
            <Commission
              key={account.id}
              busy={busy}
              table={game?.code}
              save={() => {
                try {
                  sessionStorage.setItem(
                    'maelstrom-order-' + account.id,
                    page === 'commission' && !game ? 'solo:' + idea : '',
                  )
                } catch {}
              }}
              load={(body) => api<Funding>('funding', body, undefined, account.id)}
              begin={
                page === 'commission'
                  ? (funding) => (game ? act({ type: 'start' }, { funding }) : submit(funding))
                  : undefined
              }
            />
          </Modal>
        )}
        {page === 'account' && account && (
          <Modal title={account.name} close={close}>
            <p>Your games and worlds are saved to this account.</p>
            {error}
            <button className="btn full" onClick={archive}>
              <LibraryBig />
              My worlds
            </button>
            <button className="btn full" onClick={() => open('funding')}>
              <Sparkles />
              Custom sets
            </button>
            <button className="btn full" onClick={() => open('recovery-code')}>
              <KeyRound />
              {account.hasRecovery ? 'Replace recovery code' : 'Create recovery code'}
            </button>
            <button
              className="link full"
              disabled={busy}
              onClick={() =>
                void task(async () => {
                  await api('logout', {})
                  setMe(empty)
                  setGame(null)
                  open(null)
                  history.replaceState(null, '', '/')
                })
              }
            >
              <LogOut />
              Sign out
            </button>
          </Modal>
        )}
        {page === 'join' && (
          <Modal title="Join a table" close={close}>
            <form
              className="auth"
              onSubmit={(e) => {
                e.preventDefault()
                void task(async () => {
                  if (!loaded) return
                  const user = await ensure()
                  enter(
                    await api<Game>(
                      'rooms/' + encodeURIComponent(code) + '/join',
                      { nickname: guestName(user) },
                      undefined,
                      user.id,
                    ),
                  )
                })
              }}
            >
              <label>
                Six-character invite code
                <input
                  placeholder="ABC234"
                  value={code}
                  onChange={(e) => invite(inviteCode(e.target.value))}
                  onPaste={(e) => {
                    e.preventDefault()
                    invite(inviteCode(e.clipboardData.getData('text')))
                  }}
                  className="enter-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={6}
                />
              </label>
              {loaded && (!account || guest) && <GuestName name={nickname} onChange={setNickname} />}
              <small>
                Join on your own device or browser profile. Tabs in the same browser share a seat.
              </small>
              {error}
              <button
                className="btn primary full"
                disabled={!loaded || !/^[A-Z2-9]{6}$/.test(code) || busy}
              >
                Join table
              </button>
              {!account && (
                <button type="button" className="link full" onClick={sign}>
                  Sign in first
                </button>
              )}
            </form>
          </Modal>
        )}
        {page === 'play' && (
          <Modal
            title={
              base
                ? (plan.worldId === noonfall || plan.worldId === FEATURED_ID || plan.worldId === 'bell'
                    ? 'Draft '
                    : 'Redraft ') + base
                : plan.studio
                  ? 'Create a custom set'
                  : plan.solo
                    ? 'Solo draft'
                    : 'Play with friends'
            }
            close={close}
          >
            <form
              className="auth"
              onSubmit={(e) => {
                e.preventDefault()
                if (plan.solo && plan.studio && account && !guest) open('commission')
                else submit()
              }}
            >
              <p className="intro">
                {plan.solo
                  ? 'Draft three packs of 15, choose 23 cards and add 17 lands. Face a rival mage at 20 life.'
                  : 'Invite up to seven friends. Draft together, then duel for the crown.'}
              </p>
              {plan.worldId === 'bell' && (
                <div className="bell-invite">
                  At midnight you can buy an hour of tomorrow. The market closes at the thirteenth bell.
                </div>
              )}
              {plan.worldId === FEATURED_ID && (
                <div className="observatory">
                  <p>
                    A star-whale swallowed the moon. Now the astronomers search the flooded sky by the
                    light of a thousand drifting jellyfish.
                  </p>
                </div>
              )}
              {base && (
                <div className="filters center">
                  {[true, false].map((s) => (
                    <button
                      key={String(s)}
                      type="button"
                      aria-pressed={plan.solo === s}
                      onClick={() => setup({ ...plan, solo: s })}
                    >
                      {s ? 'Solo' : 'With friends'}
                    </button>
                  ))}
                </div>
              )}
              {!base && !plan.studio && (
                <>
                  <button
                    className="feature"
                    type="button"
                    onClick={() => start({ solo: plan.solo, worldId: 'bell' })}
                  >
                    <img alt="" src="/art/bell/night.webp" />
                    <span>
                      <small>Free · 120 cards</small>The Thirteenth Bell
                    </span>
                    <ChevronRight />
                  </button>
                  <button
                    type="button"
                    className="feature"
                    onClick={() => start({ solo: plan.solo, worldId: FEATURED_ID })}
                  >
                    <img alt="" src={coverArt(featuredSeed)} />
                    <span>
                      <small>Free · 115 cards</small>
                      {featuredName}
                    </span>
                    <ChevronRight />
                  </button>
                  <button
                    type="button"
                    className="feature"
                    onClick={() => start({ solo: plan.solo, worldId: noonfall })}
                  >
                    <i className="noon-cover" aria-hidden="true" />
                    <span>
                      <small>Free · 120 cards</small>Noonfall
                    </span>
                    <ChevronRight />
                  </button>
                  <button
                    type="button"
                    className="btn primary full"
                    onClick={() => (account && !guest ? start({ ...plan, studio: true }) : sign())}
                  >
                    <Sparkles />
                    {account && !guest ? 'Create a custom set' : 'Sign in for a custom set'} ·{' '}
                    {priceLabel}
                  </button>
                </>
              )}
              {(base || plan.studio) && (
                <>
                  {!plan.solo && (!account || guest) && (
                    <GuestName name={nickname} onChange={setNickname} />
                  )}
                  {!base && (
                    <label>
                      What should this world hold? <small className="muted">Optional</small>
                      <textarea
                        maxLength={160}
                        rows={3}
                        placeholder="Floating gardens, forgotten gods, a little mischief…"
                        value={idea}
                        onChange={(e) => write(e.target.value)}
                      />
                      <button
                        className="link random"
                        type="button"
                        onClick={() => {
                          const pool = prompts.filter((p) => p !== idea)
                          write(pool[Math.floor(Math.random() * pool.length)])
                        }}
                      >
                        <Dices />
                        Suggest an idea
                      </button>
                      <small className="idea-hint">
                        Custom sets cost {priceLabel} once. Only the host pays, and only when they choose
                        checkout. Your ideas go to the design service.
                      </small>
                    </label>
                  )}
                  {error}
                  <button className="btn primary full" disabled={busy}>
                    <Sparkles />
                    {plan.solo ? (plan.studio ? 'Review custom set' : 'Start draft') : 'Create table'}
                  </button>
                </>
              )}
              {!plan.solo && (
                <button type="button" className="link full" onClick={() => open('join')}>
                  Join by code
                </button>
              )}
            </form>
          </Modal>
        )}
        {page === 'games' && (
          <Modal title="Your games" close={close}>
            {error}
            {current.map((g) => (
              <button className="entry" key={g.code} onClick={() => resume(g.code)}>
                <Sigil />
                <span>
                  {g.title}
                  <small>
                    {stageLabels[g.phase]} · {g.players} players · {g.code}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </Modal>
        )}
        {page === 'worlds' && (
          <Modal title="My worlds" close={close}>
            {error}
            {!me.worlds.length ? (
              <div className="empty">
                <Sigil size={60} />
                <p>Your first world will appear here when the draft begins.</p>
                <button className="btn primary" onClick={() => start({ solo: true })}>
                  Play solo
                </button>
              </div>
            ) : (
              <>
                <p className="muted">Open a saved set to redraft it for free.</p>
                {me.worlds.map((w) => (
                  <div className="row" key={w.id}>
                    <button className="entry" onClick={() => viewWorld(w.id)}>
                      <img loading="lazy" alt="" src={coverArt(w.seed)} />
                      <span>
                        {w.title}
                        <small>
                          {w.ruleName} · {new Date(w.created).toLocaleDateString()}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                  </div>
                ))}
              </>
            )}
            {guest && (
              <button className="link full" onClick={sign}>
                Keep these worlds with an account
              </button>
            )}
            {!account && (
              <button className="link full" onClick={sign}>
                Sign in to your archive
              </button>
            )}
          </Modal>
        )}
        {page === 'world' && book && (
          <Modal title={book.name} close={() => open(fromPortal ? null : 'worlds')} wide>
            <details className="world-notes">
              <summary>{book.ruleName} · World rule &amp; Flux</summary>
              <p className="lore">{book.lore}</p>
              <Rule world={book} />
              <Inspirations world={book} />
              <SchoolGuide />
            </details>
            <div className="row wrap center">
              <button className="btn primary" onClick={() => start({ worldId: book.id, solo: true })}>
                {fromPortal ? 'Play solo' : 'Redraft'}
              </button>
              <button className="btn" onClick={() => start({ worldId: book.id, solo: false })}>
                Play with friends
              </button>
            </div>
            <SetLibrary world={book} inspect={see} />
          </Modal>
        )}
        {inspect && <Detail card={inspect} close={() => see(null)} />}
        {working && (
          <Modal title="Weaving your world">
            <div className="spin">
              <Sigil size={70} />
            </div>
            <p className="muted">
              {plan.worldId || game?.redraft
                ? 'Dealing the first packs…'
                : 'Designing the world rule, casting its characters and matching paintings…'}
            </p>
          </Modal>
        )}
        {(notice || offline) && (
          <div className="toast" role="status">
            {notice || 'Reconnecting to the table…'}
          </div>
        )}
      </div>
    </CardContext.Provider>
  )
}
const root = createRoot(document.getElementById('root')!)
if (/^\/admin\/?$/.test(location.pathname)) {
  document.title = 'Generation ledger · Maelstrom'
  void import('./AdminDesk').then(({ AdminDesk }) => root.render(<AdminDesk />))
} else {
  preload(query('table') ? '/art/arena.webp' : '/art/portal.webp', { as: 'image' })
  root.render(<App />)
}
