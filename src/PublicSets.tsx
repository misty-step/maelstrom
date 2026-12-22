import { ruleLabel } from './bell/words'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Link2,
  Printer,
  Download,
  Swords,
  Users,
  Star,
  Check,
} from 'lucide-react'
import { shelf, type Listing } from './catalog'
import { showcase } from './edition'
import { Rule, CardFace, artPath } from './ui'
import { SetLibrary, SchoolGuide } from './SetLibrary'
import { Routes, TokenGuide } from './Studio'
import type { World, Card } from './world'

export function findEdition(path: string) {
  const slug = /^\/sets\/([a-z0-9-]+)\/?$/.exec(path)?.[1]
  return slug ? shelf.find((w) => w.slug === slug) : undefined
}
export function Cover({ edition: e }: { edition: Listing }) {
  return (
    <span aria-hidden="true" className="jacket" style={{ backgroundImage: 'url(' + e.cover + ')' }} />
  )
}
export function SetIndex() {
  const totalCards = shelf.reduce((sum, entry) => sum + entry.size, 0)
  return (
    <main className="editions">
      <div className="edition-intro">
        <div>
          <h1>Free sets</h1>
          <p className="catalog-cadence">
            {shelf.length} playable worlds · {totalCards.toLocaleString()} illustrated cards · New
            editions join regularly
          </p>
        </div>
        <p>
          Explore every world in Maelstrom’s growing catalog. Browse every card, then launch a free
          Draft or Sealed table solo or with up to seven friends.
        </p>
      </div>
      <div className="shelf">
        {shelf.map((e) => (
          <a className="folio-link" key={e.id} href={'/sets/' + e.slug}>
            <Cover edition={e} />
            <span className="folio-caption">
              <span className="folio-meta">
                <span className="free-badge">Free</span>
                <span>{e.released}</span>
                <span aria-hidden="true">·</span>
                <span>{e.size} cards</span>
              </span>
              <strong>{e.title}</strong>
              <span className="folio-pitch">{e.hook}</span>
            </span>
            <ArrowUpRight aria-hidden="true" />
          </a>
        ))}
      </div>
    </main>
  )
}

type Votes = { votes: number; average: number | null; mine: number | null; eligible: boolean }
function Ratings({ id, seat }: { id: string; seat?: string }) {
  const [value, update] = useState<Votes>()
  const [waiting, wait] = useState(false),
    [failed, error] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    void fetch('/api/ratings/' + id, { signal: c.signal })
      .then((r) => (r.ok ? r.json<Votes>() : undefined))
      .then((data) => {
        if (!c.signal.aborted) update(data)
      })
      .catch(() => {})
    return () => c.abort()
  }, [id, seat])
  async function vote(stars: number) {
    if (!seat || waiting) return
    wait(true)
    error(false)
    try {
      const r = await fetch('/api/ratings/' + id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-WM-Seat': seat },
        body: JSON.stringify({ stars }),
      })
      if (!r.ok) throw Error()
      update(await r.json<Votes>())
    } catch {
      error(true)
    } finally {
      wait(false)
    }
  }
  if (!value || (!value.votes && !value.eligible)) return null
  return (
    <div className="stars">
      {value.votes > 0 && (
        <span>
          {value.average} / 5 · {value.votes} {value.votes === 1 ? 'rating' : 'ratings'}
        </span>
      )}
      {value.eligible && (
        <div role="group" aria-label="Your rating">
          Rate this set{' '}
          {Array.from({ length: 5 }, (_, i) => (
            <button
              key={i}
              aria-pressed={value.mine === i + 1}
              aria-label={i + 1 + (i ? ' stars' : ' star')}
              disabled={waiting}
              onClick={() => vote(i + 1)}
            >
              <Star size={17} fill={(value.mine ?? 0) > i ? 'currentColor' : 'none'} />
            </button>
          ))}
        </div>
      )}
      {failed && <span role="alert">Couldn’t save your rating. Try again.</span>}
    </div>
  )
}
export function printSheets(w: World) {
  const all = [...w.cards, ...(w.extras ?? [])]
  return Array.from({ length: Math.ceil(all.length / 9) }, (_, i) => all.slice(9 * i, 9 * i + 9))
}
function SetActions({ edition, world }: { edition: Listing; world: World }) {
  const [copied, setCopied] = useState(false),
    [printing, setPrinting] = useState(false),
    [failed, fail] = useState(false)
  useEffect(() => {
    if (!printing) return
    let active = true
    const ready = [...new Set([...world.cards, ...(world.extras ?? [])].map(artPath))].map((url) => {
      const img = new Image()
      img.src = url
      return img.decode()
    })
    Promise.all([document.fonts.ready, ...ready])
      .then(() => {
        if (active)
          requestAnimationFrame(() => {
            if (active) {
              window.print()
              setPrinting(false)
            }
          })
      })
      .catch(() => {
        if (active) {
          setPrinting(false)
          fail(true)
        }
      })
    return () => {
      active = false
    }
  }, [printing, world])
  return (
    <>
      <nav className="book-actions" aria-label="Set actions">
        <button
          onClick={async () => {
            const url = new URL('/sets/' + edition.slug, location.origin).href
            try {
              await navigator.clipboard.writeText(url)
              setCopied(true)
            } catch {
              window.prompt('Share this set', url)
            }
          }}
        >
          {copied ? <Check /> : <Link2 />}
          {copied ? 'Link copied' : 'Copy link'}
        </button>
        <a download={edition.slug + '.json'} href={'/api/worlds/' + world.id}>
          <Download />
          Card data
        </a>
        <button
          disabled={printing}
          onClick={() => {
            fail(false)
            setPrinting(true)
          }}
        >
          <Printer />
          {printing ? 'Preparing…' : 'Print cards'}
        </button>
      </nav>
      {failed && <p role="alert">One or more paintings didn’t load. Try printing again.</p>}
      {printing && (
        <div className="card-sheets" aria-hidden>
          {printSheets(world).map((group, i) => (
            <section key={i}>
              {group.map((c) => (
                <CardFace key={c.id} card={c} full />
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  )
}

function openRuleFromLink(el: HTMLDetailsElement | null) {
  if (el && location.hash === '#rule') {
    el.open = true
    el.scrollIntoView()
  }
}

const phone = '(max-width: 650px)'

export function PublicBook({
  edition,
  world,
  failed,
  busy,
  inspect,
  play,
  seat,
  expand,
}: {
  edition: Listing
  world: World | null
  failed: boolean
  busy: boolean
  inspect: (c: Card) => void
  play: (solo: boolean) => void
  seat?: string
  expand: () => void
}) {
  const [narrow, setNarrow] = useState(() => !!globalThis.matchMedia?.(phone).matches)
  useEffect(() => {
    const query = globalThis.matchMedia?.(phone)
    if (!query) return
    const change = () => setNarrow(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  if (!world)
    return (
      <div className="page-center">
        {failed ? (
          <div className="panel">
            <p>This set couldn’t be opened.</p>
            <a href="/sets">All sets</a> ·{' '}
            <button className="link" onClick={() => location.reload()}>
              Retry
            </button>
          </div>
        ) : (
          <div role="status">Opening {edition.title}…</div>
        )}
      </div>
    )
  const library = <SetLibrary key="library" world={world} inspect={inspect} />
  return (
    <main className="edition-page">
      <a className="link shelf-back" href="/sets">
        <ArrowLeft size={16} />
        All sets
      </a>
      <section className="edition-cover">
        <Cover edition={edition} />
        <div>
          <div className="edition-meta">
            <span className="free-badge">Free</span>
            <span>Released {edition.released}</span>
            <span aria-hidden="true">·</span>
            <span>{edition.size} cards</span>
          </div>
          <h1>{world.name}</h1>
          <p className="edition-hook">{edition.hook}</p>
          <div className="row wrap">
            <button disabled={busy} className="btn primary" onClick={() => play(true)}>
              <Swords /> Play solo
            </button>
            <button disabled={busy} className="btn" onClick={() => play(false)}>
              <Users /> Play with friends
            </button>
          </div>
          <Ratings key={world.id + seat} id={world.id} seat={seat} />
        </div>
      </section>
      {/* A phone reader gets the cards first; the set notes follow. */}
      {narrow && library}
      <section className="edition-editorial" aria-label={'About ' + world.name}>
        <div className="edition-lead-wrap">
          <h2 className="edition-section-title">About this set</h2>
          <p className="edition-lead editorial-dropcap" data-editorial-lead="true">
            {world.lore}
          </p>
        </div>
        <div className="edition-showcase" aria-label="Featured cards">
          <h2 className="edition-section-title">Featured cards</h2>
          <div className="edition-showcase-grid">
            {showcase(world).map((card) => (
              <button
                key={card.id}
                type="button"
                className="edition-showcase-card"
                aria-label={'Inspect ' + card.name}
                onClick={() => inspect(card)}
              >
                <CardFace card={card} />
              </button>
            ))}
          </div>
        </div>
      </section>
      <div className="edition-ribbon">
        <a
          className="link"
          href="#rule"
          onClick={(e) => {
            e.preventDefault()
            history.replaceState(history.state, '', '#rule')
            openRuleFromLink(document.querySelector<HTMLDetailsElement>('#rule'))
          }}
        >
          <BookOpen size={19} />
          {world.ruleName} · {ruleLabel(world)}
        </a>
        <SetActions edition={edition} world={world} />
      </div>
      <details id="rule" className="world-notes edition-law" ref={openRuleFromLink}>
        <summary>How this set plays</summary>
        <Rule world={world} inspect={inspect} />
        <TokenGuide world={world} />
        {world.bell && <Routes world={world} />}
        <SchoolGuide />
      </details>
      {!narrow && library}
      <footer className="next-edition">
        <span>What happens after {world.name}?</span>
        <button className="link" onClick={expand}>
          Create a follow-up set · $15 <ArrowUpRight size={17} />
        </button>
      </footer>
    </main>
  )
}
