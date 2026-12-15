import { useEffect, useState } from 'react'
import type { CardDef, SetDef } from '../mtg/types'
import { COLORS } from '../mtg/types'
import type { Action, RoomView } from '../mtg/room'
import type { GameAction } from '../mtg/engine'
import type { Table as ApiTable, Account } from './api'
import * as api from './api'
import { CardFace } from './Card'
import { Builder, Draft, Lobby } from './Draft'
import { Duel } from './Duel'
import { Library } from './Library'

type Page = 'home' | 'auth' | 'table' | 'library'

function Auth({
  mode,
  setMode,
  submit,
  guest,
  busy,
  notice,
}: {
  mode: 'login' | 'signup'
  setMode: (mode: 'login' | 'signup') => void
  submit: (name: string, password: string) => void
  guest: () => void
  busy: boolean
  notice: string
}) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  return (
    <section className="auth-page">
      <div className="auth-panel">
        <span className="eyebrow">Wild Magic</span>
        <h1>Draft a world. Play a duel.</h1>
        <p className="muted">
          A limited Magic game with generated cards, original sets and a new mechanic in every world.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit(name, password)
          }}
        >
          <label>
            Player name
            <input value={name} onChange={(event) => setName(event.target.value)} minLength={3} maxLength={24} required />
          </label>
          <label>
            Password
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={128} required />
          </label>
          <button className="btn primary full" disabled={busy}>
            {busy ? 'One moment…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button className="btn full" disabled={busy} onClick={guest}>Play as a guest</button>
        <button className="link full" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'New here? Create account' : 'Already playing? Sign in'}
        </button>
        {notice && <p className="notice">{notice}</p>}
      </div>
    </section>
  )
}

function Bracket({ view }: { view: RoomView }) {
  const names = new Map(view.players.map((player) => [player.id, player.name]))
  return (
    <div className="bracket">
      {view.bracket.map((match, index) => (
        <div key={index} className="bracket-row">
          <span className="round">Round {match.round}</span>
          <span className={match.winner === match.a ? 'winner' : ''}>{names.get(match.a) ?? match.a}</span>
          <span className="muted">vs</span>
          <span className={match.winner && match.winner === match.b ? 'winner' : ''}>{match.b ? names.get(match.b) ?? match.b : 'Bye'}</span>
          <span className="muted">{match.winner ? 'Winner: ' + (names.get(match.winner) ?? match.winner) : 'Pending'}</span>
        </div>
      ))}
    </div>
  )
}

function Result({ view }: { view: RoomView }) {
  const champion = view.players.find((player) => player.id === view.champion)
  return (
    <section className="result-page">
      <span className="eyebrow">The table is decided</span>
      <h1>{champion?.name ?? 'Champion'}</h1>
      <p className="muted">A new world, a new deck, a new champion.</p>
      <Bracket view={view} />
    </section>
  )
}

export function App() {
  const [account, setAccount] = useState<Account | null>(null)
  const [page, setPage] = useState<Page>('auth')
  const [table, setTable] = useState<ApiTable | null>(null)
  const [librarySet, setLibrarySet] = useState<SetDef | null>(null)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [idea, setIdea] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [featuredSet, setFeaturedSet] = useState<SetDef | null>(null)

  const refresh = async () => {
    try {
      const result = await api.me()
      setAccount(result)
      setPage(result.user ? 'home' : 'auth')
      return result
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The table is unavailable.')
      setPage('auth')
      return null
    }
  }

  useEffect(() => {
    refresh()
    api.featured().then((result) => setFeaturedSet(result.world)).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!table || page !== 'table' || table.view.stage === 'complete') return
    let live = true
    const timer = setInterval(async () => {
      try {
        const next = await api.loadTable(table.code, table.version)
        if (live && !('unchanged' in next)) setTable(next)
      } catch {
        // Keep the current table while a reconnect is possible.
      }
    }, 1100)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [table?.code, table?.version, table?.view.stage, page])

  const run = async (fn: () => Promise<ApiTable | null>, message = '') => {
    setBusy(true)
    setNotice(message)
    try {
      const result = await fn()
      if (result) setTable(result)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The table is unavailable.')
    } finally {
      setBusy(false)
    }
  }

  const submitAuth = (name: string, password: string) =>
    run(async () => {
      const result = authMode === 'login' ? await api.login(name, password) : await api.signup(name, password)
      setAccount(result)
      setPage('home')
      return null
    })

  const guest = () =>
    run(async () => {
      const result = await api.guest()
      setAccount(result)
      setPage('home')
      return null
    })

  const start = (solo: boolean) =>
    run(async () => {
      if (!account?.user) {
        setPage('auth')
        return null
      }
      const result = await api.createTable({ solo, idea: idea.trim() || undefined })
      setPage('table')
      return result
    })

  const redraft = (id: string) =>
    run(async () => {
      const result = await api.createTable({ solo: true, idea: idea.trim() || undefined, worldId: id })
      setPage('table')
      return result
    })

  const resume = (code: string) =>
    run(async () => {
      const result = await api.loadTable(code, -1)
      if ('unchanged' in result) return null
      setPage('table')
      return result
    })

  const join = () =>
    run(async () => {
      const result = await api.joinTable(joinCode.trim().toUpperCase(), { idea: idea.trim() || undefined })
      setPage('table')
      return result
    })

  const act = (action: Action) =>
    run(async () => {
      if (!table) return null
      const result = await api.move(table.code, { action, version: table.version, seq: table.view.seq })
      return result
    })

  const openLibrary = (set: SetDef) => {
    setLibrarySet(set)
    setPage('library')
  }

  const openWorld = (id: string) =>
    run(async () => {
      const result = await api.world(id)
      setLibrarySet(result.world)
      setPage('library')
      return null
    })

  const signOut = () =>
    run(async () => {
      const result = await api.logout()
      setAccount(result)
      setPage('auth')
      setTable(null)
      return null
    })

  const view = table?.view
  const mePlayer = view?.players.find((player) => player.id === view.me)
  const heroCards: CardDef[] = featuredSet
    ? COLORS.map((color) => featuredSet.cards.find((card) => card.colors.includes(color))).filter(
        (card): card is CardDef => !!card,
      ).slice(0, 3)
    : []

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => { setPage(account?.user ? 'home' : 'auth'); setTable(null) }}>
          <span className="brand-mark">✦</span> Wild Magic
        </button>
        <nav>
          {account?.user && <button className="link" onClick={() => setPage('home')}>Home</button>}
          {featuredSet && <button className="link" onClick={() => openLibrary(featuredSet)}>Library</button>}
          {account?.user && <span className="account-name">{account.user.name}</span>}
          {account?.user && <button className="link" onClick={signOut}>Sign out</button>}
        </nav>
      </header>

      {notice && <div className="notice-bar">{notice}</div>}

      {page === 'auth' && (
        <Auth mode={authMode} setMode={setAuthMode} submit={submitAuth} guest={guest} busy={busy} notice={notice} />
      )}

      {page === 'home' && account?.user && (
        <main className="home">
          <section className="hero">
            <div>
              <span className="eyebrow">A limited format, generated for the table</span>
              <h1>{featuredSet?.name ?? 'Draft a new world'}</h1>
              <p>{featuredSet?.lore ?? 'Every world has its own cards, factions and mechanic. Draft it, build a deck and duel.'}</p>
              <div className="hero-actions">
                <button className="btn primary" disabled={busy} onClick={() => start(true)}>Play solo</button>
                <button className="btn" disabled={busy} onClick={() => start(false)}>Host with friends</button>
              </div>
            </div>
            <div className="hero-art">
              {heroCards.map((card) => (
                <CardFace key={card.id} card={card} small />
              ))}
            </div>
          </section>

          <section className="home-grid">
            <div className="panel">
              <span className="eyebrow">New world</span>
              <h2>Seed the world</h2>
              <p className="muted">Add an idea. The forge writes a new set around it.</p>
              <textarea value={idea} onChange={(event) => setIdea(event.target.value)} maxLength={160} placeholder="A city beneath a frozen moon" />
              <button className="btn primary full" disabled={busy} onClick={() => start(true)}>Forge and play solo</button>
            </div>
            <div className="panel">
              <span className="eyebrow">Join a table</span>
              <h2>Enter an invite code</h2>
              <div className="join-row">
                <input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} maxLength={6} placeholder="ABC123" />
                <button className="btn" disabled={busy || joinCode.length !== 6} onClick={join}>Join</button>
              </div>
              <p className="muted">Up to eight players. Each player can add an idea.</p>
            </div>
          </section>

          {account.rooms.length > 0 && (
            <section className="panel">
              <span className="eyebrow">Your tables</span>
              <div className="list">
                {account.rooms.map((room) => (
                  <button key={room.code} className="list-row" onClick={() => resume(room.code)}>
                    <span>{room.title}</span>
                    <span className="muted">{room.phase} · {room.players} players</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {account.worlds.length > 0 && (
            <section className="panel">
              <span className="eyebrow">Your worlds</span>
              <div className="list">
                {account.worlds.map((world) => (
                  <div key={world.id} className="list-row">
                    <span>{world.title}</span>
                    <span className="muted">{world.description.slice(0, 80)}</span>
                    <span className="row-actions">
                      <button className="link" onClick={() => redraft(world.id)}>Redraft</button>
                      <button className="link" onClick={() => openWorld(world.id)}>Browse</button>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {featuredSet && (
            <section className="panel">
              <span className="eyebrow">Featured world</span>
              <div className="featured-row">
                <div>
                  <h2>{featuredSet.name}</h2>
                  <p>{featuredSet.lore}</p>
                </div>
                <button className="btn" onClick={() => openLibrary(featuredSet)}>Browse the set</button>
              </div>
            </section>
          )}
        </main>
      )}

      {page === 'library' && librarySet && <Library set={librarySet} onBack={() => setPage('home')} />}

      {page === 'table' && table && view && (
        <main className="table-page">
          <header className="table-head">
            <div>
              <span className="eyebrow">{view.set?.name ?? table.sourceTitle ?? 'Wild Magic'} · {view.stage}</span>
              <h1>{view.stage === 'lobby' ? 'The table' : view.stage === 'draft' || view.stage === 'build' ? 'Draft night' : 'Duel'}</h1>
            </div>
            <div className="table-meta">
              <span className="code">{view.code}</span>
              <button className="btn" onClick={() => { setPage('home'); setTable(null) }}>Leave</button>
            </div>
          </header>
          {view.stage === 'lobby' && <Lobby table={table} onAction={act} busy={busy} />}
          {view.stage === 'draft' && <Draft table={table} onAction={act} busy={busy} />}
          {view.stage === 'build' && <Builder table={table} onAction={act} busy={busy} />}
          {view.stage === 'battle' && (view.battle && !mePlayer?.eliminated ? <Duel view={view.battle} onAction={act as (action: GameAction) => void} busy={busy} /> : <div className="panel"><p className="muted">{mePlayer?.eliminated ? 'You are out of the bracket.' : 'Your bye. The table is resolving the other duels.'}</p><Bracket view={view} /></div>)}
          {view.stage === 'complete' && <Result view={view} />}
        </main>
      )}
    </div>
  )
}
