import { useState, useEffect } from 'react'
import { KeyRound, Sparkles } from 'lucide-react'
import type { Funding } from './funding'
import type { Allowance } from './allowance'
import { artMinimum, designMinimum } from './ledger'

function amount(n: number) {
  return '$' + n.toFixed(2)
}
function remaining(info: Allowance) {
  if (info.status !== 'ready') return 'Unavailable'
  return (
    amount(info.left) + ' left of ' + amount(info.cap) + (info.reset ? ' · ' + info.reset : ' · no reset')
  )
}

export function HostKey({
  load,
  begin,
  busy,
}: {
  load: (action?: object) => Promise<Funding>
  begin?: (connection?: string) => void
  busy: boolean
}) {
  const [data, show] = useState<Funding>()
  const [pending, wait] = useState(false)
  const [error, fail] = useState('')
  const [remove, confirm] = useState(false)
  useEffect(() => {
    let current = true
    load()
      .then((d) => {
        if (current) show(d)
      })
      .catch(() => {
        if (current) fail('Could not load your generation settings.')
      })
    return () => {
      current = false
    }
  }, [])
  async function change(action: object) {
    wait(true)
    fail('')
    try {
      show(await load(action))
      confirm(false)
    } catch (err) {
      fail(
        (err as { status?: number }).status
          ? (err as Error).message
          : 'Could not update your key. Try again.',
      )
    } finally {
      wait(false)
    }
  }
  const studio = data?.source === 'studio',
    linked = !!data?.connection
  const funds = data?.limits
  const ok =
    funds?.design.status === 'ready' &&
    funds.art.status === 'ready' &&
    (studio
      ? funds.design.left >= designMinimum && funds.art.left >= artMinimum
      : funds.design.left >= designMinimum + artMinimum)
  const disabled = pending || busy
  return (
    <div className="auth">
      {begin && (
        <p className="intro">
          Choose how to make this set. Only the host pays for generation. Guests play free.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">Checking your key…</p>}
      {data && (
        <>
          {linked && funds && (
            <div className="funding-detail">
              <strong>{studio ? 'Misty Step studio' : 'Your OpenRouter key'}</strong>
              <p>
                {studio ? 'Design · ' : ''}
                {remaining(funds.design)}
              </p>
              {studio && <p>Art · {remaining(funds.art)}</p>}
              {!ok && (
                <small>Check your key or balance before generating. Local play is available.</small>
              )}
            </div>
          )}
          {begin && linked && (
            <>
              <p>
                Neon designs and tests 120 cards. Nano Banana 3 illustrates them. Allow 10–15 minutes.
                Noonfall cost $2.10. Actual costs vary, including failed calls. Your provider limit
                applies.
              </p>
              <button
                className="btn primary full"
                disabled={disabled || !ok}
                onClick={() => begin(data.connection!)}
              >
                <Sparkles />
                {studio ? 'Generate with studio keys' : 'Generate with my key'}
              </button>
            </>
          )}
          {!studio && (!linked || !begin) && (
            <details open={!linked}>
              <summary>{linked ? 'Replace your key' : 'Bring your own key'}</summary>
              <form
                className="auth"
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault()
                  const field = e.currentTarget.elements.namedItem('provider') as HTMLInputElement
                  const key = field.value.trim()
                  field.value = ''
                  void change({ action: 'connect', key })
                }}
              >
                <p>
                  Create a{' '}
                  <a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">
                    dedicated OpenRouter key
                  </a>{' '}
                  with a spending limit. Allow at least {amount(designMinimum + artMinimum)} for a new
                  set. Use an inference key only.
                </p>
                <label>
                  OpenRouter API key
                  <input
                    name="provider"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    required
                    placeholder="sk-or-v1-…"
                    maxLength={200}
                  />
                </label>
                <small className="muted">
                  Stored encrypted on the server. OpenRouter bills you directly. Connecting does not start
                  generation. Replacing a key stops the old connection at the next checkpoint.
                </small>
                <button className="btn full" disabled={disabled}>
                  <KeyRound />
                  {pending ? 'Checking…' : linked ? 'Replace key' : 'Connect key'}
                </button>
              </form>
            </details>
          )}
          {!begin &&
            linked &&
            !studio &&
            (remove ? (
              <>
                <p>
                  Stop future calls for this account? The current step may still be billed. You can
                  revoke the key separately at OpenRouter.
                </p>
                <button
                  className="btn full"
                  disabled={disabled}
                  onClick={() => void change({ action: 'disconnect' })}
                >
                  Confirm disconnect
                </button>
                <button className="link" onClick={() => confirm(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button className="link" disabled={disabled} onClick={() => confirm(true)}>
                Disconnect key
              </button>
            ))}
          {!begin && (
            <section>
              <h3>Sets you funded</h3>
              {!data.runs.length && <p className="muted">Your first commission will appear here.</p>}
              {data.runs.map((r, i) => (
                <div className="funding-detail" key={i}>
                  <strong>{r.pending ? 'In progress' : r.title}</strong>
                  <p>
                    {new Date(r.opened).toLocaleDateString()} · {amount((r.writing + r.art) / 1e9)}
                    {r.pending || r.priced !== r.calls ? ' known so far' : ''}
                  </p>
                  <small>
                    Design {amount(r.writing / 1e9)} · Art {amount(r.art / 1e9)} · {r.priced}/{r.calls}{' '}
                    calls priced
                  </small>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {begin && (
        <button className="btn full" disabled={disabled} onClick={() => begin()}>
          Draft locally · Free
        </button>
      )}
    </div>
  )
}
