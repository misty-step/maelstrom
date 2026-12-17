import { FormatChoice } from './Sealed'
import type { Format } from './formats'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Dices, RotateCcw, Sparkles, PencilLine } from 'lucide-react'
import type { Funding } from './funding'
import { priceLabel } from './price'
import { validateIdea } from './ideas'
import { suggestionDeck } from './inspiration'

export function CreateSet({
  format,
  chooseFormat,
  followUp,
  solo,
  idea,
  change,
  back,
  busy,
  next,
}: {
  format?: Format
  chooseFormat?: (format: Format) => void
  solo: boolean
  followUp?: string
  idea: string
  change: (s: string) => void
  back: () => void
  busy: boolean
  next: () => void
}) {
  const [suggest] = useState(suggestionDeck)
  const [prior, undo] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const warning = validateIdea(idea)
  return (
    <form
      className="new-set"
      onSubmit={(e) => {
        e.preventDefault()
        if (warning) {
          field.current?.focus()
          return
        }
        next()
      }}
    >
      <SetCover review={false} />
      <div className="set-write">
        <label htmlFor="set-idea">What’s your world like?</label>
        {followUp && idea !== followUp && (
          <button
            type="button"
            className="link"
            onClick={() => {
              undo(idea)
              change(followUp)
              field.current?.focus()
            }}
          >
            Use follow-up idea
          </button>
        )}
        <textarea
          id="set-idea"
          ref={field}
          value={idea}
          maxLength={160}
          required
          rows={4}
          placeholder="A salt desert where ancient ships set sail whenever it rains…"
          aria-describedby="idea-foot"
          onChange={(e) => {
            change(e.target.value)
            undo('')
          }}
        />
        <div className="set-suggest" id="idea-foot">
          <button
            type="button"
            className="link"
            onClick={() => {
              if (!prior) undo(idea)
              change(suggest(idea))
            }}
          >
            <Dices size={18} />
            Suggest an idea
          </button>
          {prior && (
            <button
              type="button"
              className="link"
              onClick={() => {
                change(prior)
                undo('')
              }}
            >
              <RotateCcw size={15} />
              Undo
            </button>
          )}
          <span>{idea.length} / 160</span>
        </div>
        {warning && idea.length > 0 && <small role="alert">{warning}</small>}
      </div>
      {chooseFormat && <FormatChoice value={format} change={chooseFormat} busy={busy} />}
      {!solo && (
        <p className="set-invite">Invite friends to add their ideas before you generate the set.</p>
      )}
      <div className="set-actions">
        <button className="link" type="button" onClick={back} disabled={busy}>
          <ArrowLeft />
          Back
        </button>
        <button className="btn primary" disabled={busy || !!warning}>
          {solo ? 'Review set' : 'Create table'}
          <ArrowRight size={18} />
        </button>
      </div>
    </form>
  )
}

function SetCover({
  review,
  paid = false,
  operator,
}: {
  review: boolean
  paid?: boolean
  operator?: boolean
}) {
  return (
    <div className={'set-etching' + (review ? ' review' : '')}>
      <div className="set-edition">120 cards</div>
      <strong>
        {operator ? 'Studio funding available' : paid ? 'Already paid' : 'Standard price · ' + priceLabel}
      </strong>
      <p>Play Draft or Sealed as often as you like.</p>
    </div>
  )
}

export function Commission({
  load,
  begin,
  busy,
  table,
  save,
  ideas,
  edit,
  create,
  cancelled,
}: {
  load: (body?: object) => Promise<Funding>
  begin?: (funding: 'operator' | 'redeem') => void
  busy: boolean
  table?: string
  save: () => boolean
  ideas: string[]
  edit: () => void
  create: () => void
  cancelled: boolean
}) {
  const [data, show] = useState<Funding>()
  const [error, fail] = useState('')
  const [pending, wait] = useState(true)
  const active = useRef(false)
  const [redirecting, redirect] = useState(false)
  const idea = ideas.find((s) => !validateIdea(s))
  async function check(buy = false) {
    if (active.current || (buy && busy) || redirecting) return
    if (buy && (!begin || !idea)) return
    active.current = true
    wait(true)
    fail('')
    try {
      if (buy && !save())
        throw Error('Save your idea before leaving this tab. Allow site storage and try again.')
      const result = await load(buy ? { action: 'checkout', table, idea } : undefined)
      show(result)
      if (buy && result.checkout) {
        location.assign(result.checkout)
        redirect(true)
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not check your order.')
    } finally {
      active.current = false
      wait(false)
    }
  }
  useEffect(() => {
    void check()
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])
  const stop = busy || pending || redirecting
  return (
    <section className="new-set">
      <SetCover review paid={data?.available} operator={data?.operator} />
      {begin && (
        <div className="set-review">
          <div className="row space">
            <strong>{ideas.length > 1 ? 'Table ideas' : 'Your idea'}</strong>
            <button type="button" disabled={stop} className="link" onClick={edit}>
              <PencilLine size={16} />
              {table ? 'Back to table' : 'Edit'}
            </button>
          </div>
          <div className="review-text">
            {ideas.map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          </div>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {pending && <p role="status">{data ? 'Opening checkout…' : 'Checking your purchase…'}</p>}
      {begin && idea && data?.operator && !error && !pending && (
        <>
          <p className="set-confirm">
            Operator access. The studio covers generation. Your purchases stay available.
          </p>
          <button
            type="button"
            className="btn primary full"
            disabled={stop}
            onClick={() => begin('operator')}
          >
            <Sparkles size={18} /> Generate with studio funds
          </button>
        </>
      )}
      {data && !error && !pending && (
        <>
          {!begin ? (
            <>
              {data.available && <p>Choose an idea to use your purchase.</p>}
              <button type="button" disabled={stop} className="btn primary full" onClick={create}>
                Create custom set <ArrowRight size={17} />
              </button>
            </>
          ) : !idea ? (
            <button className="btn full" onClick={edit}>
              Add an idea
            </button>
          ) : data.operator && !data.available ? null : !data.ready ? (
            <p role="status">
              {data.available
                ? 'Your payment is saved. Please try generating later.'
                : 'New sets are temporarily unavailable. Your idea is saved.'}
            </p>
          ) : data.available ? (
            <>
              <div className="set-confirm">
                <Check size={18} />
                Payment received. No further charge.
              </div>
              <button className="btn primary full" disabled={stop} onClick={() => begin('redeem')}>
                <Sparkles size={18} />
                {data.operator ? 'Use purchased credit' : 'Generate set'}
              </button>
            </>
          ) : (
            <>
              {cancelled && <p role="status">Checkout cancelled. Your idea is saved.</p>}
              <button className="btn primary full" disabled={stop} onClick={() => void check(true)}>
                {data.pending ? 'Resume checkout' : 'Continue to Stripe'}
                <ArrowRight size={18} />
              </button>
            </>
          )}
        </>
      )}
      {(error || data?.pending || !data?.ready) && !pending && (
        <button className="link full" disabled={stop} onClick={() => void check()}>
          Check order status
        </button>
      )}
    </section>
  )
}
