import { useState } from 'react'
import { BellRing, CheckCircle2, Sparkles } from 'lucide-react'
import { Art, Detail, Sigil, SchoolIcon } from './ui'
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
  const all = [...world.cards, ...(world.extras ?? [])]
  const count = all.filter((c) => c.sheet).length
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
      {world.id !== 'bell' && (
        <p>
          {world.cards.some((c) => c.script)
            ? 'Designed and playtested by Gemini 4 Neon'
            : world.design?.source === 'model'
              ? 'AI-assisted design'
              : 'Local design'}{' '}
          · {world.design?.style}
        </p>
      )}
      <p className="muted">
        {world.id === 'bell'
          ? 'Original paintings for all 120 cards, five lands and three tokens.'
          : count +
            ' new paintings · ' +
            (all.length - count) +
            ' archive paintings. Your archive keeps this exact edition.'}
      </p>
    </details>
  )
}
export function Workshop({ game }: { game: Game }) {
  const { step, name, progress } = game.making!
  const [permission, setPermission] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  )
  return (
    <main className="page-center">
      <section className="panel workshop">
        <div className="work-cover">
          <Sigil size={58} />
        </div>
        <small>THE GAME MASTER · {game.code}</small>
        <h1>{name ?? 'A world takes shape'}</h1>
        <p role="status">
          {progress ??
            (step === 0
              ? 'Finding a shared story, designing ten draft plans and writing 120 cards…'
              : step === 6
                ? 'Painting lands and tokens…'
                : 'Painting the cards · Sheet ' + step + ' of 6')}
        </p>
        <progress value={progress ? undefined : step} max={7} />
        <div className="work-notes">
          {game.view.players
            .filter((p) => p.idea)
            .map((p) => (
              <p key={p.id}>
                <strong>{p.name}</strong> “{p.idea}”
              </p>
            ))}
        </div>
        <p className="muted">Your seat is saved. Your shared set will appear here when it’s ready.</p>
        {permission === 'default' && (
          <button
            className="btn"
            onClick={async () => setPermission(await Notification.requestPermission())}
          >
            <BellRing size={18} />
            Notify me when ready
          </button>
        )}
        {permission === 'granted' && (
          <p>
            <CheckCircle2 size={16} /> Ready alerts on for this tab
          </p>
        )}
        {permission === 'unsupported' && <Sparkles size={20} />}
      </section>
    </main>
  )
}
