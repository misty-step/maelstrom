import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, CheckCircle2, Sparkles, TriangleAlert } from 'lucide-react'
import { Appearance } from './Appearance'
import { Sigil } from './ui'
import type { RomeCoachingAuditReport, SpotlightId } from './romeCoachingProof'
import type { LiveCoachResponse } from './draftCoachLive'
import './coachingCheck.css'

type AuditPayload = RomeCoachingAuditReport & {
  liveCoachAvailable: boolean
  liveCoachStatus?: 'ready' | 'quota_exhausted' | 'offline'
}
type LiveReply = LiveCoachResponse & {
  caseId: SpotlightId
  setName: string
  ruleFocus: string
  question: string
}

export function CoachingCheck() {
  const [report, setReport] = useState<AuditPayload | null>(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<SpotlightId>('demagogue')
  const [questions, setQuestions] = useState<Record<string, string>>({})
  const [liveBusy, setLiveBusy] = useState(false)
  const [liveError, setLiveError] = useState('')
  const [liveReply, setLiveReply] = useState<Record<string, LiveReply>>({})

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/coaching-check', { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error('Could not load the rules check.')
        return (await r.json()) as AuditPayload
      })
      .then((data) => {
        setReport(data)
        const initialQuestions: Record<string, string> = {}
        for (const s of data.spotlights) initialQuestions[s.id] = s.suggestedQuestion
        setQuestions(initialQuestions)
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : 'Could not load the rules check.')
        }
      })
    return () => controller.abort()
  }, [])

  const spotlight = report?.spotlights.find((s) => s.id === selected) ?? report?.spotlights[0]
  const currentQuestion = spotlight ? (questions[spotlight.id] ?? spotlight.suggestedQuestion) : ''
  const currentLive = spotlight ? liveReply[spotlight.id] : undefined

  async function runLiveCheck(e: FormEvent) {
    e.preventDefault()
    if (!spotlight || liveBusy) return
    setLiveBusy(true)
    setLiveError('')
    try {
      const res = await fetch('/api/coaching-check/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId: spotlight.id, question: currentQuestion }),
      })
      const data = (await res.json()) as LiveReply & { error?: string }
      if (!res.ok) {
        if (res.status === 503) {
          setReport((prev) =>
            prev
              ? { ...prev, liveCoachAvailable: false, liveCoachStatus: 'quota_exhausted' }
              : prev,
          )
        }
        throw Error(data.error || 'Live Game Master check failed.')
      }
      setLiveReply((prev) => ({ ...prev, [spotlight.id]: data }))
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Live Game Master check failed.')
    } finally {
      setLiveBusy(false)
    }
  }

  return (
    <div className="coach-page">
      <header className="coach-mast">
        <div className="coach-mast-inner">
          <a href="/" className="coach-brand">
            <Sigil size={30} />
            Maelstrom
          </a>
          <div className="coach-mast-links">
            <a href="/sets">Free sets</a>
            <a href="/how-to-play">How to play</a>
            <Appearance />
            <a href="/">
              <ArrowLeft size={16} />
              Back to game
            </a>
          </div>
        </div>
      </header>

      <main className="coach-main">
        <section className="coach-intro">
          <h1>Draft Night rules check</h1>
          <p>
            Whenever the Game Master suggests a pick or explains a synergy during Draft Night, it reads
            the exact printed rules of every card you already drafted and every card in the current pack.
            This live check audits all 45 Draft Night picks across the three compiled Ancient Rome sets.
          </p>
        </section>

        {loadError && (
          <p role="alert" className="coach-flag">
            {loadError}
          </p>
        )}

        {report && (
          <>
            <section className="coach-summary" aria-label="Ancient Rome summary">
              <h2>
                Ancient Rome check ·{' '}
                <span className={report.zeroContradictions ? 'coach-zero' : 'coach-bad'}>
                  {report.totalGroundedViolations} card-rule errors across {report.totalPicks} picks
                </span>
              </h2>
              <div className="coach-table-wrap">
                <table className="coach-table">
                  <thead>
                    <tr>
                      <th>Ancient Rome set</th>
                      <th className="num">Picks</th>
                      <th className="num">Before</th>
                      <th className="num">After</th>
                      <th className="num">Turn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.sets.map((set) => (
                      <tr key={set.arm}>
                        <td>
                          <strong>{set.name}</strong>
                        </td>
                        <td className="num">{set.picksChecked}</td>
                        <td className="num coach-bad">{set.baselineViolations}</td>
                        <td className="num coach-zero">{set.groundedViolations}</td>
                        <td className="num">
                          {set.medianTurnMs != null ? (set.medianTurnMs / 1000).toFixed(1) + ' s' : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {spotlight && (
              <section className="coach-spotlight" aria-label="Known misread picks">
                <h2>Spotlight picks</h2>
                <div className="coach-tabs" role="group" aria-label="Choose a spotlight pick">
                  {report.spotlights.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={s.id === spotlight.id}
                      onClick={() => {
                        setSelected(s.id)
                        setLiveError('')
                      }}
                    >
                      {s.title}
                    </button>
                  ))}
                </div>

                <article className="coach-card">
                  <div className="coach-card-head">
                    <h3>
                      {spotlight.title} · {spotlight.setName} (Pick {spotlight.turn})
                    </h3>
                    <p>{spotlight.ruleFocus}</p>
                  </div>

                  <div className="coach-rules-list" aria-label="Exact printed card rules">
                    {spotlight.cards.map((card) => (
                      <div key={String(card.slot)} className="coach-rule-row">
                        <header>
                          <strong>{card.name}</strong>
                          <span>
                            {card.type}
                            {card.stats ? ' · ' + card.stats : ''} · {card.manaCost}
                          </span>
                        </header>
                        <p>{card.rules}</p>
                      </div>
                    ))}
                    {spotlight.tokens.length > 0 && (
                      <p className="coach-tokens">
                        Set tokens:{' '}
                        {spotlight.tokens
                          .map((t) => `${t.name} (${t.stats ? t.stats + ' ' : ''}${t.kind} token: ${t.rules})`)
                          .join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="coach-compare">
                    <div className="coach-panel">
                      <h4 className="coach-bad">
                        <TriangleAlert size={16} />
                        Before · {spotlight.before.violations.length}{' '}
                        {spotlight.before.violations.length === 1 ? 'error caught' : 'errors caught'}
                      </h4>
                      <p>{spotlight.before.advice}</p>
                      {spotlight.before.violations.map((v, i) => (
                        <p key={i} className="coach-flag">
                          {v.message}
                        </p>
                      ))}
                    </div>

                    <div className="coach-panel">
                      <h4 className="coach-zero">
                        <CheckCircle2 size={16} />
                        After · {spotlight.after.violations.length} errors
                      </h4>
                      <p className="coach-story">{spotlight.after.story}</p>
                      <p>{spotlight.after.advice}</p>
                    </div>
                  </div>

                  <div className="coach-live">
                    <h4>Test the live Game Master on this pick</h4>
                    <form className="coach-live-form" onSubmit={runLiveCheck}>
                      <input
                        type="text"
                        aria-label="Ask the Game Master about this pick"
                        value={currentQuestion}
                        maxLength={240}
                        onChange={(e) =>
                          setQuestions((prev) => ({ ...prev, [spotlight.id]: e.target.value }))
                        }
                        placeholder="Ask a rules or synergy question about this pick…"
                      />
                      <button
                        type="submit"
                        className="btn primary"
                        disabled={liveBusy || !report.liveCoachAvailable}
                      >
                        <Sparkles size={16} />
                        {liveBusy ? 'Asking Game Master…' : 'Ask live Game Master'}
                      </button>
                    </form>
                    {!report.liveCoachAvailable && (
                      <p className="muted">
                        {report.liveCoachStatus === 'quota_exhausted'
                          ? 'Live Game Master probing is temporarily paused because the preview AI quota is exhausted.'
                          : 'Live Game Master responses are offline on this server.'}
                      </p>
                    )}
                    {liveError && (
                      <p role="alert" className="coach-flag">
                        {liveError}
                      </p>
                    )}
                    {currentLive && (
                      <div className="coach-live-result" aria-live="polite">
                        <p className="coach-story">{currentLive.story}</p>
                        <p>{currentLive.advice}</p>
                        <div className="coach-live-meta">
                          <span className={currentLive.violations.length === 0 ? 'coach-zero' : 'coach-bad'}>
                            {currentLive.violations.length === 0
                              ? 'Rules check passed · 0 contradictions'
                              : `${currentLive.violations.length} rule contradiction found`}
                          </span>
                          <span>{(currentLive.latencyMs / 1000).toFixed(1)} s</span>
                          <span>
                            Checked {currentLive.grounded.poolCount} drafted + {currentLive.grounded.packCount}{' '}
                            pack cards
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              </section>
            )}

            <section className="coach-ledger" aria-label="All 45 Ancient Rome picks">
              <h2>Inspect all {report.totalPicks} Ancient Rome picks</h2>
              {report.sets.map((set) => (
                <details key={set.arm}>
                  <summary>
                    <span>
                      <strong>{set.name}</strong> · {set.picksChecked} picks
                    </span>
                    <span>
                      <span className={set.baselineViolations > 0 ? 'coach-bad' : 'coach-zero'}>
                        {set.baselineViolations} before
                      </span>
                      {' → '}
                      <span className={set.groundedViolations === 0 ? 'coach-zero' : 'coach-bad'}>
                        {set.groundedViolations} after
                      </span>
                    </span>
                  </summary>
                  <div className="coach-turn-list">
                    {set.turns.map((turn) => (
                      <div key={turn.turn} className="coach-turn-item">
                        <header>
                          <strong>
                            Pick {turn.turn} · {turn.card}
                            {turn.wildcard ? ' · Wildcard' : ''}
                          </strong>
                          <span className={turn.groundedViolations.length === 0 ? 'coach-zero' : 'coach-bad'}>
                            {turn.baselineViolations.length > 0
                              ? `Fixed (${turn.baselineViolations.length} → 0 errors)`
                              : '0 errors'}
                          </span>
                        </header>
                        <p>{turn.groundedAdvice}</p>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
