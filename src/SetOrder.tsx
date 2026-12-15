import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { Funding } from './funding'
import { priceLabel } from './price'

export function Commission({
  load,
  begin,
  busy,
  table,
  save,
}: {
  load: (body?: object) => Promise<Funding>
  begin?: (choice: string) => void
  busy: boolean
  table?: string
  save: () => void
}) {
  const [data, show] = useState<Funding>()
  const [error, fail] = useState('')
  const [pending, wait] = useState(false)
  async function check(buy = false) {
    wait(true)
    fail('')
    try {
      const result = await load(buy ? { action: 'checkout', table } : undefined)
      show(result)
      if (buy && result.checkout) {
        save()
        location.assign(result.checkout)
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not check your order.')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void check()
  }, [])
  const owns = data?.studio || data?.available
  return (
    <section className="auth">
      <p className="intro">
        One original set of 120 cards, designed around your ideas. Invite seven friends and replay it as
        often as you like.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!data && pending && <p role="status">Checking your account…</p>}
      {data && (
        <>
          <div className="funding-detail">
            <strong>
              {data.studio
                ? 'Misty Step studio'
                : data.available
                  ? 'One custom set available'
                  : priceLabel + ' · One custom set'}
            </strong>
            <p>
              {!data.ready
                ? 'Custom generation is paused. Any unused purchase stays on your account.'
                : owns
                  ? 'Allow 10–15 minutes. If the studio has to use a local design, you keep your credit.'
                  : 'One payment via Stripe. No subscription. Buying a set does not start generation.'}
            </p>
          </div>
          {owns ? (
            begin ? (
              <button
                className="btn primary full"
                disabled={busy || pending || !data.ready}
                onClick={() => begin(data.studio ? 'studio' : 'redeem')}
              >
                <Sparkles />
                {data.studio ? 'Generate with studio allowance' : 'Use one set credit'}
              </button>
            ) : (
              <p>Choose a custom set from solo play or start a table to use it.</p>
            )
          ) : (
            <button
              className="btn primary full"
              disabled={pending || busy || !data.ready}
              onClick={() => void check(true)}
            >
              {data.pending ? 'Resume checkout' : 'Continue to Stripe · ' + priceLabel}
            </button>
          )}
          <small>
            Generation uses AI for design and artwork. Some illustrations may come from our collection.
            Only share ideas you’re comfortable sending to the design service.
          </small>
        </>
      )}
      {(error || data?.pending || !data?.ready) && !pending && (
        <button className="link full" onClick={() => void check()}>
          Check order status
        </button>
      )}
    </section>
  )
}
