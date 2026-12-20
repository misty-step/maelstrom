import { useState, type FormEvent } from 'react'
import { ManaburnSelect } from './ManaburnSelect'
import type { View } from './engine'

export function DuelFeedback({ v }: { v: View }) {
  if (v.rehearsal || !v.players.some((p) => p.id === v.me && !p.bot)) return null
  const rounds = v.bracket.filter((m) => m.b && m.winner && (m.a === v.me || m.b === v.me))
  if (!rounds.length) return null
  return (
    <div>
      {rounds.reverse().map(({ round }) => (
        <Reply key={[v.code, v.me, round].join('-')} code={v.code} seat={v.me} round={round} />
      ))}
    </div>
  )
}

function Reply({ code, seat, round }: { code: string; seat: string; round: number }) {
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, fail] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const values = new FormData(e.currentTarget)
    setPending(true)
    fail('')
    try {
      const res = await fetch('/api/rooms/' + code + '/feedback', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-WM-Seat': seat },
        body: JSON.stringify({ round, experience: values.get('experience'), note: values.get('note') }),
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) {
        const data = await res.json<{ error: string }>()
        fail(data.error)
      } else setSent(true)
    } catch {
      fail('Could not send feedback. Please try again.')
    } finally {
      setPending(false)
    }
  }
  if (sent) return <p role="status">Thank you for your feedback on round {round}.</p>
  return (
    <details>
      <summary className="gold" style={{ cursor: 'pointer', paddingBlock: 9 }}>
        Round {round} · Share private feedback
      </summary>
      <form onSubmit={submit} autoComplete="off" style={{ display: 'grid', gap: 10 }}>
        <small>Only the Maelstrom team can read this. Leave out names and invite codes.</small>
        <label className="row wrap space">
          How did the duel feel?
          <ManaburnSelect name="experience" aria-label="How did the duel feel?" required defaultValue="">
            <option value="" disabled>
              Choose one
            </option>
            <option value="smooth">Smooth</option>
            <option value="slow">Too slow</option>
            <option value="confusing">Confusing</option>
          </ManaburnSelect>
        </label>
        <label>
          What stood out or got in the way? <small>Optional</small>
          <textarea name="note" maxLength={500} rows={2} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="btn" disabled={pending}>
          {pending ? 'Sending…' : 'Send privately'}
        </button>
      </form>
    </details>
  )
}
