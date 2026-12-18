import { Settings } from './Settings'
import { FormatChoice } from './Sealed'
import { formatName, type Format } from './formats'
import { ruleLabel } from './bell/words'
import { colorName } from './colors'
import { AccountForm, Passkeys, authenticateKey } from './Identity'
import { listed, noonfall, premieres } from './catalog'
import { PublicBook, SetIndex, Cover, findEdition } from './PublicSets'
import { DuelFeedback } from './DuelFeedback'
import { briefKey, saved, remember, checkoutKey, checkoutContext } from './briefStore'
import { validateIdea } from './ideas'
import { useEffect, useState, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  Volume2,
  VolumeX,
  ArrowLeft,
  ChevronRight,
  UserRound,
  LibraryBig,
  ShieldCheck,
  Sparkles,
  Fingerprint,
  HelpCircle,
  LogOut,
  Play,
  KeyRound,
  Copy,
} from 'lucide-react'
import '@misty-step/manaburn/manaburn.css'
import { OpeningPrint } from './CoverStudio'
import { Appearance, useEdition } from './Appearance'
import './style.css'
import './cards.css'
import './folio.css'
import './party.css'
import './setCreation.css'
import { GuestName, HandedOff, inviteCode, Lobby } from './Party'
import { CardPreview } from './preview'
import { SetLibrary, SchoolGuide } from './SetLibrary'
import './library.css'
import { expand, cursor, cursorHeader, type Game } from './snapshot'
import { showcase } from './edition'
import {
  Sigil,
  SchoolIcon,
  inkFor,
  Modal,
  Rule,
  CardFace,
  Detail,
  thumbnail,
  coverArt,
  CardContext,
} from './ui'
import { Bracket, Draft, Builder, Result } from './Table'
import { Workshop, Routes, TokenGuide } from './Studio'
import { BellTable } from './BellTable'
import './bellSurface.css'
import './cardDrag.css'
import './draftNight.css'
import './sealed.css'
import './publicSets.css'
import './press.css'
import { Battle } from './Battle'
import { listenForAudio, chime, soundOn, toggleAudio, scoreTable } from './audio'
import type { Action } from './engine'
import { featuredName, FEATURED_ID, featuredSeed } from './featured'
import { SCHOOLS, type World, type Card } from './world'
import { Commission, CreateSet } from './SetOrder'
import type { Funding } from './funding'
import type { User } from './auth'
type Account = {
  dashboard?: boolean
  user: User | null
  rooms: {
    format?: Format
    code: string
    title: string
    phase: string
    players: number
    updated: number
  }[]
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
  | 'passkeys'
  | 'games'
  | 'worlds'
  | 'world'
  | 'rule'
  | 'gallery'
  | 'bracket'
  | 'menu'
  | 'depart'
  | null
type Plan = { format?: Format; solo: boolean; studio?: boolean; worldId?: string }
const empty: Account = { user: null, rooms: [], worlds: [] }
const query = (key: string) => new URL(location.href).searchParams.get(key)?.toUpperCase() || ''
const saw = (code: string) => {
  try {
    return sessionStorage.getItem('seen-' + code) === 'yes'
  } catch {
    return false
  }
}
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
        <summary>Inside this set</summary>
        {world.ideas.map((text, i) => (
          <p key={i}>“{text}”</p>
        ))}
        {world.design.factions?.map((name, i) => (
          <div key={i} style={{ color: inkFor(SCHOOLS[i]) }}>
            <SchoolIcon school={SCHOOLS[i]} size={16} />
            <b>{colorName(SCHOOLS[i])}</b>
            <span>{name}</span>
          </div>
        ))}
        <p>
          {world.cards.filter((c) => c.signature).length} creatures have a bonus when you trigger{' '}
          {world.ruleName}. Find them in the gallery’s type filter.
        </p>
        <p className="muted">
          Paintings are matched from the Maelstrom collection. Replaying a set keeps the original
          illustrations.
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
const isSettings = () => /^\/settings\/?$/.test(location.pathname)
const isSignIn = () => /^\/sign-in\/?$/.test(location.pathname)
function App() {
  const afterSignIn = useRef<'join' | 'custom' | 'worlds' | 'account' | null>(
    query('join') ? 'join' : null,
  )
  const [me, setMe] = useState<Account>(empty),
    [game, setGame] = useState<Game | null>(null),
    [page, setPage] = useState<Page>(query('join') ? 'join' : null)
  const [sound, setSound] = useState(soundOn),
    [busy, lock] = useState(false),
    [loaded, ready] = useState(false)
  const [cancelled, setCancelled] = useState(query('purchase') === 'CANCEL')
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
    [publicWorld, publishBook] = useState<World | null>(null),
    [alternative, offer] = useState(''),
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
  const collection = !v && /^\/sets\/?$/.test(location.pathname)
  const edition = !v ? findEdition(location.pathname) : undefined
  const browsing = !!edition || collection
  const [unavailable, flagUnavailable] = useState(false)
  const subject = page === 'world' ? book : edition ? publicWorld : world
  useEdition(subject, game?.making)
  useEffect(() => {
    if (sound && subject && (v?.stage !== 'complete' || playingBell || playing))
      return scoreTable(subject.name, subject.ruleName, playingBell || playing)
  }, [sound, subject?.name, subject?.ruleName, playingBell, playing, v?.stage === 'complete'])
  useEffect(() => {
    let alive = true
    document.title = edition
      ? edition.title + ' · Maelstrom'
      : collection
        ? 'Free sets · Maelstrom'
        : 'Maelstrom'
    if (edition) {
      flagUnavailable(false)
      void api<{ world: World }>('worlds/' + edition.id)
        .then(({ world }) => {
          if (alive) publishBook(world)
        })
        .catch(() => {
          if (alive) flagUnavailable(true)
        })
    }
    return () => {
      alive = false
    }
  }, [edition, collection])
  const responses = page === 'world' || !v || !!v.responses
  const context = useMemo(
    () => ({ modern: page === 'world' || modern, responses, world: subject }),
    [page === 'world', modern, responses, subject],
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
    if (query('create') && !['login', 'signup', 'recover', 'play', 'commission'].includes(p ?? '')) {
      history.replaceState(null, '', '/')
    }
    if (isSignIn() && p !== 'login' && p !== 'signup' && p !== 'recover') {
      const here = new URL(location.href)
      here.pathname = '/'
      history.replaceState(null, '', here)
    }
    if (p === 'account' && location.pathname === '/' && !game && !location.search)
      history.pushState(null, '', '/settings')
    if (
      isSettings() &&
      !['login', 'signup', 'recover', 'account', 'recovery-code', 'passkeys'].includes(p ?? '')
    )
      history.replaceState(null, '', '/')
    if (p === 'account') visit('settings_opened')
    setPage(p)
  }
  function close() {
    if (!busy) open(null)
  }
  const [nowhere, notFound] = useState(
    !browsing && location.pathname !== '/' && !isSignIn() && !isSettings(),
  )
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
        let id = query('table')
        const a = await api<Account>('me')
        if (!live) return
        setMe(a)
        const purchaseReturn = !!query('purchase')
        const compose = query('create')
        if (query('purchase') && a.user && !a.user.guest) {
          const restored = checkoutContext(a.user.id, id)
          remember(checkoutKey(a.user.id), '')
          id = restored.table
          if (!id && restored.idea) {
            remember(briefKey(a.user.id, true), restored.idea)
            startCustom(true, a.user, true)
            return
          }
          history.replaceState(null, '', id ? '/?table=' + encodeURIComponent(id) : '/')
          if (!id) open('funding')
        } else if (['SOLO', 'FRIENDS', 'REVIEW'].includes(compose) && !id) {
          const source =
            compose === 'SOLO' ? listed(new URL(location.href).searchParams.get('from') ?? '') : undefined
          startCustom(
            compose !== 'FRIENDS',
            a.user,
            compose === 'REVIEW',
            source ? continuation() : '',
            source?.id,
          )
          return
        } else if (isSignIn() || isSettings()) {
          if (isSettings() && (!a.user || a.user.guest)) afterSignIn.current = 'account'
          open(a.user && !a.user.guest ? 'account' : 'login')
          return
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
              if (live) {
                setGame(g)
                if (
                  purchaseReturn &&
                  g.studio &&
                  !g.making &&
                  g.view.stage === 'lobby' &&
                  g.view.host === a.user.id
                )
                  open('commission')
              }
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
          if (
            base.view.stage === 'lobby' &&
            (next.view.stage === 'draft' || next.view.stage === 'build') &&
            next.view.world
          ) {
            const title = next.view.world.name + ' is ready'
            msg(title)
            if (
              document.hidden &&
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(title, {
                  body:
                    'Return to table ' +
                    base.code +
                    (next.view.format === 'sealed'
                      ? ' to open your six packs.'
                      : ' for your first pack.'),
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
        if (page === 'play' && plan.studio) {
          // Remount with the new session's draft and undo history only.
          location.reload()
          return
        }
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
  // Only public set IDs survive authentication. A private idea never crosses accounts.
  function continuation() {
    const card = listed(new URL(location.href).searchParams.get('from') ?? '')
    return card ? 'Return to ' + card.title + '. ' + card.hook + ' What changes a generation later?' : ''
  }
  function followUp(w: World) {
    if (game) return
    const context = 'Return to ' + w.name + '. ' + (w.design?.ruleStory ?? w.lore)
    const brief = context.length <= 112 ? context : context.slice(0, 109).replace(/\s+\S*$/, '') + '…'
    startCustom(true, account, false, brief + ' What changes a generation later?', listed(w.id)?.id)
  }
  function startCustom(
    solo: boolean,
    user: User | null = account,
    review = false,
    seed = '',
    source?: string,
  ) {
    const mode = solo ? 'solo' : 'friends'
    if (!user || user.guest) {
      setup({ solo, studio: true })
      afterSignIn.current = 'custom'
      history.replaceState(null, '', '/sign-in?create=' + mode + (source ? '&from=' + source : ''))
      open('login')
      return
    }
    const key = briefKey(user.id, solo)
    setup({ solo, studio: true, format: saved(key + '-format') === 'sealed' ? 'sealed' : 'draft' })
    const prior = saved(key)
    const text = prior || seed
    if (!prior && seed) remember(key, seed)
    offer(prior && prior !== seed ? seed : '')
    write(text)
    const reviewing = review && solo && !validateIdea(text)
    history.replaceState(null, '', '/?create=' + (reviewing ? 'review' : mode))
    open(reviewing ? 'commission' : 'play')
  }
  function start(p: Plan) {
    if (query('create')) history.replaceState(null, '', '/')
    setup(p)
    write('')
    open('play')
  }
  function submit(funding?: string) {
    void task(async () => {
      const user = await ensure()
      const g = await api<Game>(
        'rooms',
        {
          ...plan,
          funding,
          idea: plan.studio ? idea.trim() : undefined,
          nickname: plan.solo ? undefined : guestName(user),
        },
        undefined,
        user.id,
      )
      if (plan.studio) {
        remember(briefKey(user.id, plan.solo), '')
        remember(briefKey(user.id, plan.solo) + '-format', '')
        remember(checkoutKey(user.id), '')
        setCancelled(false)
      }
      enter(g)
    }, plan.solo)
  }
  function act(action: Action, approval?: { funding?: string }) {
    if (!game) return
    if (action.type === 'start' && game.studio && !approval) {
      if (!account || guest) {
        open('signup')
        return
      }
      setCancelled(false)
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
    afterSignIn.current =
      page === 'join' ? 'join' : page === 'play' ? 'custom' : page === 'worlds' ? 'worlds' : null
    open(account && !guest ? 'account' : guest && (game || page === 'worlds') ? 'signup' : 'login')
  }
  function signedIn(a: Account, message = 'Signed in as ' + a.user!.name + '.') {
    setMe(a)
    if (game && a.user?.id !== v?.me) {
      setGame(null)
      history.replaceState(null, '', '/')
    }
    const next = afterSignIn.current
    afterSignIn.current = null
    if (next === 'custom') startCustom(plan.solo, a.user, false, continuation())
    else open(next)
    msg(message)
    chime('pick')
  }
  const guide = game
    ? { href: '/how-to-play?table=' + game.code, target: '_blank', rel: 'noopener' }
    : { href: '/how-to-play' }
  const tools = (
    <>
      <Appearance />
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
        title={guest ? 'Sign in or save progress' : account?.name || 'Sign in'}
        aria-label={guest && v ? 'Save guest account' : account && !guest ? 'Account' : 'Sign in'}
        onClick={sign}
        disabled={busy || !loaded}
      >
        <UserRound />
        {!v && <span>{guest ? 'Sign in' : account?.name || 'Sign in'}</span>}
      </button>
    </>
  )
  const error = err ? (
    <p role="alert" className="error">
      {err}
    </p>
  ) : null
  const tableProps = v ? { v, act, busy, inspect: see } : null
  const packActions =
    isReveal && game && world ? (
      <>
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
      </>
    ) : null
  const base = plan.worldId
    ? (listed(plan.worldId)?.title ??
      me.worlds.find((w) => w.id === plan.worldId)?.title ??
      world?.name ??
      'Saved world')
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
      {page === 'account' && account && !guest && (
        <Settings
          name={account.name}
          id={account.id}
          table={!!game}
          api={api}
          back={close}
          access={
            <>
              {me.dashboard && (
                <a className="btn full" href="/admin">
                  <ShieldCheck /> Operator dashboard
                </a>
              )}
              <button className="btn full" onClick={() => open('passkeys')}>
                <Fingerprint /> Passkeys
              </button>
              <button className="btn full" onClick={() => open('recovery-code')}>
                <KeyRound />
                {account.hasRecovery ? 'Replace recovery code' : 'Create recovery code'}
              </button>
            </>
          }
          signOut={
            <button
              className="link full"
              disabled={busy}
              onClick={() =>
                void task(async () => {
                  await api('logout', {})
                  if ('BroadcastChannel' in window) {
                    const channel = new BroadcastChannel('wm-ledger-session')
                    channel.postMessage('player-out')
                    channel.close()
                  }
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
          }
        >
          {error}
          <button className="btn full" onClick={archive}>
            <LibraryBig />
            My worlds
          </button>
          {!game && (
            <button className="btn full" onClick={() => startCustom(true)}>
              <Sparkles />
              Create custom set
            </button>
          )}
        </Settings>
      )}
      <div
        className={
          'shell ' +
          (playing || playingBell
            ? 'in-duel'
            : game
              ? 'in-table'
              : browsing
                ? 'in-collection'
                : 'on-title')
        }
      >
        {!game && !browsing ? <OpeningPrint /> : <div className="scenery" aria-hidden="true" />}
        <header className="bar">
          {v ? (
            <>
              <button className="icon" onClick={() => open('menu')} aria-label="Game menu">
                <ArrowLeft />
              </button>
              {world ? (
                <button className="world-name" onClick={() => open('gallery')}>
                  {world.name}
                  <BookOpen size={18} />
                </button>
              ) : (
                <span className="world-name table-wordmark">Maelstrom</span>
              )}
              <div className="row tools">
                <a className="icon help" aria-label="How to play" {...guide}>
                  <HelpCircle />
                </a>
                {tools}
              </div>
            </>
          ) : (
            <>
              <nav className="row top-manual">
                <a className="home-mark" href="/" aria-label="Maelstrom home">
                  <Sigil size={38} />
                </a>
                {browsing ? (
                  <a href="/" className="link back-name">
                    <ArrowLeft size={18} />
                    Maelstrom
                  </a>
                ) : (
                  <a className="link manual" {...guide}>
                    <BookOpen /> How to play
                  </a>
                )}
                <a className="link" href={browsing ? '/how-to-play' : '/sets'}>
                  {browsing ? (
                    <>
                      <BookOpen />
                      How to play
                    </>
                  ) : (
                    <>
                      <LibraryBig />
                      Free sets
                    </>
                  )}
                </a>
              </nav>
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
        ) : collection ? (
          <SetIndex />
        ) : edition ? (
          <PublicBook
            edition={edition}
            world={publicWorld?.id === edition.id ? publicWorld : null}
            failed={unavailable}
            busy={!loaded || busy}
            inspect={see}
            play={(solo) => start({ worldId: edition.id, solo })}
            seat={account?.id}
            expand={() => publicWorld && followUp(publicWorld)}
          />
        ) : !v ? (
          <main className="title-page">
            <div className="title-body">
              <div className="cover-index">
                Draft <i /> Sealed <i /> 1–8 players
              </div>
              <h1 className="wordmark">
                <span>Maelstrom</span>
              </h1>
              <p className="subtitle">
                Invent a world together. Open its packs, build a deck and duel your friends.
              </p>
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
                  Play solo
                </button>
                <button
                  className="btn large"
                  disabled={!loaded || busy}
                  onClick={() => start({ solo: false })}
                >
                  Play with friends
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
                failure={game.failure}
                creditReleased={game.creditReleased}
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
                    {world.design?.families && packActions}
                    <TokenGuide world={world} />
                  </div>
                  <div className="reveal-play">
                    <div className="reveal-label">
                      <span />
                      <Sigil size={23} /> {ruleLabel(world)}
                      <span />
                    </div>
                    <Rule world={world} inspect={see} />
                    {world.bell && <Routes world={world} creditReleased={game.creditReleased} />}
                    {modern && <SchoolGuide />}
                    {!world.design?.families && packActions}
                  </div>
                </section>
              </div>
            ) : v.stage === 'draft' ? (
              <Draft {...tableProps} />
            ) : v.stage === 'build' ? (
              <Builder key={v.code + '-' + v.me} {...tableProps} />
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
                redraft={() => start({ solo: !friends, worldId: world?.id, format: v.format })}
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
            <a className="btn full" {...guide}>
              How to play
            </a>
            {world && (
              <button className="btn full" onClick={() => open('rule')}>
                {ruleLabel(world)}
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
                ? 'Your seat will open for someone else. You can rejoin until the game starts.'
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
            <DuelFeedback v={v} />
          </Modal>
        )}
        {(page === 'rule' || page === 'gallery') && world && (
          <Modal title={world.name} close={close} wide>
            <details className="world-notes" open={page === 'rule'}>
              <summary>
                {world.ruleName} · {ruleLabel(world)}
                {modern && ' & mana'}
              </summary>
              <p className="lore">{world.lore}</p>
              <Rule world={world} inspect={see} />
              <TokenGuide world={world} />
              <Inspirations world={world} />
              {modern ? (
                <SchoolGuide />
              ) : (
                <p>
                  First edition · If you control two creatures of one color, cards of that color cost 1
                  less mana.
                </p>
              )}
              <a className="link" {...guide}>
                How to play
              </a>
            </details>
            <SetLibrary world={world} inspect={see} />
          </Modal>
        )}
        {(page === 'login' || page === 'signup') && (
          <Modal
            title={
              page === 'signup'
                ? guest
                  ? 'Keep your games'
                  : 'Create an account'
                : 'Sign in to Maelstrom'
            }
            close={close}
          >
            {error}
            {afterSignIn.current === 'custom' && (
              <p className="custom-invitation">
                Sign in or create an account to make a custom set. It’ll be saved in My worlds.
              </p>
            )}
            <AccountForm
              mode={page}
              switchTo={open}
              guest={guest}
              busy={busy}
              skip={() => {
                const next = afterSignIn.current
                afterSignIn.current = null
                if (next === 'join') open('join')
                else if (game || guest) close()
                else start({ solo: next === 'custom' ? plan.solo : true })
              }}
              submit={(name, password) =>
                void task(async () => {
                  const a = await api<Account>(page, { name, password })
                  signedIn(
                    a,
                    page === 'signup'
                      ? 'Account saved. Select the player icon to add a passkey.'
                      : undefined,
                  )
                })
              }
              passkey={() => void task(async () => signedIn(await authenticateKey<Account>(api)))}
            />
          </Modal>
        )}
        {page === 'passkeys' && account && !guest && (
          <Modal title="Passkeys" close={() => open('account')}>
            {error}
            <Passkeys user={account} api={api} task={task} busy={busy} back={() => open('account')} />
          </Modal>
        )}
        {page === 'recovery-code' && account && (
          <Modal title="Recovery code" close={() => open('account')}>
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
                  signedIn(recovered, 'Password changed. Save a new recovery code from your account.')
                })
              }}
            >
              <p>
                Use the one-time code you saved in Account. Resetting your password signs out other
                devices and removes your passkeys.
              </p>
              <p className="muted">
                No code? Try your passkey or check your password manager for Maelstrom. There’s no reset
                by email.
              </p>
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
          <Modal
            title={page === 'commission' ? 'Review your set' : 'Custom sets'}
            close={close}
            dismissOutside={false}
          >
            {error}
            {err ? (
              <button type="button" className="btn full" onClick={() => setErr('')}>
                Check funding again
              </button>
            ) : (
              <Commission
                key={account.id + (game?.code ?? '')}
                busy={busy}
                table={game?.code}
                ideas={
                  game
                    ? game.view.players.filter((p) => !p.bot && p.idea).map((p) => p.idea)
                    : [idea.trim()]
                }
                cancelled={cancelled}
                edit={() => {
                  setCancelled(false)
                  if (game) close()
                  else startCustom(true)
                }}
                create={() => (game ? home() : startCustom(true))}
                save={() =>
                  remember(checkoutKey(account.id), game ? 'table:' + game.code : 'solo:' + idea)
                }
                load={(body) => api<Funding>('funding', body, undefined, account.id)}
                begin={
                  page === 'commission'
                    ? (funding) => (game ? act({ type: 'start' }, { funding }) : submit(funding))
                    : undefined
                }
              />
            )}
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
              {loaded && (!account || guest) && (
                <button type="button" className="link full" onClick={sign}>
                  Sign in first
                </button>
              )}
            </form>
          </Modal>
        )}
        {page === 'play' && plan.studio && account && !guest && (
          <Modal title="Create custom set" close={close} dismissOutside={false}>
            {error}
            <CreateSet
              format={plan.format}
              chooseFormat={(format) => {
                setup({ ...plan, format })
                remember(briefKey(account.id, plan.solo) + '-format', format)
              }}
              followUp={alternative}
              solo={plan.solo}
              idea={idea}
              busy={busy}
              change={(value) => {
                write(value)
                remember(briefKey(account.id, plan.solo), value)
              }}
              back={() => start({ solo: plan.solo })}
              next={() => {
                setCancelled(false)
                if (plan.solo) {
                  history.replaceState(null, '', '/?create=review')
                  open('commission')
                } else submit()
              }}
            />
          </Modal>
        )}
        {page === 'play' && !plan.studio && (
          <Modal title={base ? base : plan.solo ? 'Play solo' : 'Play with friends'} close={close}>
            <form
              className="auth"
              onSubmit={(e) => {
                e.preventDefault()
                if (base) submit()
              }}
            >
              {!base && <p className="edition-choice">Choose a free set</p>}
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
              {!base && (
                <>
                  {premieres.map((e) => (
                    <button
                      type="button"
                      key={e.id}
                      className="feature premiere"
                      onClick={() => start({ solo: plan.solo, worldId: e.id })}
                    >
                      <Cover edition={e} />
                      <span>
                        <small>Free · 120 cards</small>
                        {e.title}
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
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
                    className="btn primary full custom-choice"
                    onClick={() => startCustom(plan.solo)}
                  >
                    <Sparkles />
                    Create custom set
                  </button>
                </>
              )}
              {base && (
                <>
                  <FormatChoice
                    value={plan.format}
                    change={(format) => setup({ ...plan, format })}
                    busy={busy}
                  />
                  {!plan.solo && (!account || guest) && (
                    <GuestName name={nickname} onChange={setNickname} />
                  )}
                  {error}
                  <button className="btn primary full" disabled={busy}>
                    <Sparkles />
                    {plan.solo
                      ? plan.format === 'sealed'
                        ? 'Start Sealed'
                        : 'Start draft'
                      : 'Create table'}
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
                    {g.phase === 'draft'
                      ? 'Drafting'
                      : formatName(g.format) + ' · ' + stageLabels[g.phase]}{' '}
                    · {g.players} players · {g.code}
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
                <p>Your first world will appear here when the game begins.</p>
                <button className="btn primary" onClick={() => start({ solo: true })}>
                  Play solo
                </button>
              </div>
            ) : (
              <>
                {me.rooms.some((g) => g.phase === 'complete') && (
                  <details className="past-games">
                    <summary>Game history</summary>
                    {me.rooms
                      .filter((g) => g.phase === 'complete')
                      .map((g) => (
                        <button key={g.code} className="entry" onClick={() => resume(g.code)}>
                          <Sigil />
                          <span>
                            {g.title}
                            <small>
                              {formatName(g.format)} · {new Date(g.updated).toLocaleDateString()} ·{' '}
                              {g.players} players · {g.code}
                            </small>
                          </span>
                          <ChevronRight />
                        </button>
                      ))}
                  </details>
                )}
                <p className="muted">Open a saved set to play it again for free.</p>
                {me.worlds.map((w) => (
                  <div className="row" key={w.id}>
                    <button className="entry" onClick={() => viewWorld(w.id)}>
                      {listed(w.id) ? (
                        <Cover edition={listed(w.id)!} />
                      ) : (
                        <img loading="lazy" alt="" src={coverArt(w.seed)} />
                      )}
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
              <summary>
                {book.ruleName} · {ruleLabel(book)} &amp; mana
              </summary>
              <p className="lore">{book.lore}</p>
              <Rule world={book} inspect={see} />
              <TokenGuide world={book} />
              <Inspirations world={book} />
              <SchoolGuide />
            </details>
            <div className="row wrap center">
              <button className="btn primary" onClick={() => start({ worldId: book.id, solo: true })}>
                {fromPortal ? 'Play solo' : 'Play again'}
              </button>
              <button className="btn" onClick={() => start({ worldId: book.id, solo: false })}>
                Play with friends
              </button>
            </div>
            <div className="book-links row wrap center">
              {listed(book.id) && (
                <a className="link" href={'/sets/' + listed(book.id)!.slug}>
                  Open set page
                </a>
              )}
              {!game && (!guest || listed(book.id)) && (
                <button className="link" onClick={() => followUp(book)}>
                  Create a follow-up · $15
                </button>
              )}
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
                : 'Designing the cards, casting characters and matching paintings…'}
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
// Observe public page entries only. No URL, identity, stack, form or route parameters.
function visit(event: string) {
  void fetch('/api/visit', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }),
  })
    .then((r) => {
      if (!r.ok) throw Error('Rejected product measurement')
    })
    .catch(() => console.error('Could not record product measurement'))
}
if (!query('gallery') && !query('table') && !location.pathname.startsWith('/admin')) {
  const key = location.pathname.replace(/\/$/, '')
  const name = new Map([
    ['', 'home_opened'],
    ['/sets', 'sets_opened'],
    ['/how-to-play', 'guide_opened'],
  ]).get(key)
  if (name) visit(name)
  let reported = false
  const error = () => {
    if (!reported) {
      reported = true
      visit('browser_error')
    }
  }
  window.addEventListener('error', error)
  window.addEventListener('unhandledrejection', error)
}
const root = createRoot(document.getElementById('root')!)
if (/^\/admin\/?$/.test(location.pathname)) {
  document.title = 'Generation ledger · Maelstrom'
  void import('./AdminDesk').then(({ AdminDesk }) =>
    root.render(
      <>
        <CardPreview />
        <AdminDesk />
      </>,
    ),
  )
} else if (/^\/how-to-play\/?$/.test(location.pathname)) {
  document.title = 'How to play · Maelstrom'
  void import('./Guide').then(({ Guide }) =>
    root.render(
      <>
        <CardPreview />
        <Guide />
      </>,
    ),
  )
} else {
  root.render(<App />)
}
