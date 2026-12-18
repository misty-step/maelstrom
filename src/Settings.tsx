import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight, Send } from 'lucide-react'
import type { Ticket } from './support'
import { Sigil } from './ui'
import { Appearance } from './Appearance'
import './settings.css'

type Api = <T>(path: string, body?: unknown, base?: undefined, seat?: string) => Promise<T>

export function Settings({
  name,
  back,
  table,
  children,
  access,
  signOut,
  id,
  api,
}: {
  name: string
  back: () => void
  table: boolean
  children: ReactNode
  access: ReactNode
  signOut: ReactNode
  id: string
  api: Api
}) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const before = document.title
    document.title = 'Settings · Maelstrom'
    title.current?.focus()
    window.scrollTo(0, 0)
    return () => {
      document.title = before
    }
  }, [])
  return (
    <div className="settings-page">
      <header className="bar">
        <div className="row">
          <Sigil size={36} />
          <button className="link" onClick={back}>
            <ArrowLeft size={17} /> {table ? 'Back to table' : 'Back'}
          </button>
        </div>
        <Appearance />
      </header>
      <main>
        <div className="cover-index">{name}</div>
        <h1 ref={title} tabIndex={-1}>
          Settings
        </h1>
        <div className="settings-grid">
          <div>
            <section>
              <h2>Library</h2>
              {children}
            </section>
            <section>
              <h2>Account access</h2>
              {access}
            </section>
            {signOut}
          </div>
          <section>
            <h2>Help & feedback</h2>
            <Mail key={id} id={id} api={api} />
          </section>
        </div>
      </main>
    </div>
  )
}
function Mail({ id, api }: { id: string; api: Api }) {
  const [tickets, setTickets] = useState<Ticket[]>()
  const [error, fail] = useState(''),
    [sent, confirm] = useState(false),
    [pending, wait] = useState(false)
  const [version, reload] = useState(0)
  const receipt = useRef(crypto.randomUUID())
  useEffect(() => {
    let alive = true
    void api<Ticket[]>('support', undefined, undefined, id)
      .then((list) => {
        if (alive) setTickets(list)
      })
      .catch((e) => {
        if (alive) fail(e.message)
      })
    return () => {
      alive = false
    }
  }, [id, api, version])
  return (
    <>
      <p>Send a private note to the studio. Come back here for a reply.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const form = e.currentTarget
          if (pending || !tickets) return
          wait(true)
          fail('')
          confirm(false)
          try {
            const ticket = await api<Ticket>(
              'support',
              { ...Object.fromEntries(new FormData(form)), id: receipt.current },
              undefined,
              id,
            )
            setTickets([ticket, ...tickets.filter((t) => t.id !== ticket.id)])
            receipt.current = crypto.randomUUID()
            form.reset()
            confirm(true)
          } catch (err) {
            fail((err as Error).message)
          } finally {
            wait(false)
          }
        }}
        onChange={() => confirm(false)}
      >
        <label>
          Topic
          <select name="topic">
            <option value="help">I need help</option>
            <option value="bug">Report a bug</option>
            <option value="feedback">Share feedback</option>
          </select>
        </label>
        <label>
          Message
          <textarea
            rows={4}
            required
            maxLength={2000}
            name="message"
            placeholder="What would you like us to know?"
          />
        </label>
        <small>Leave out passwords, payment details and invite codes.</small>
        {error && (
          <p role="alert">
            {error}{' '}
            {!tickets && (
              <button
                className="link"
                type="button"
                onClick={() => {
                  fail('')
                  reload(version + 1)
                }}
              >
                Retry
              </button>
            )}
          </p>
        )}
        <button className="btn primary" disabled={!tickets || pending}>
          <Send size={16} />
          {pending ? 'Sending…' : 'Send message'}
        </button>
        {sent && <p role="status">Message received.</p>}
      </form>
      {!!tickets?.length && (
        <div className="mail-list">
          {tickets.map((t) => (
            <details key={t.id}>
              <summary>
                <ChevronRight size={16} />
                {t.topic} · {new Date(t.created).toLocaleDateString()} ·{' '}
                {t.reply ? 'Studio replied' : 'Received'}
              </summary>
              <p>{t.message}</p>
              {t.reply && (
                <p>
                  <b>Studio</b>
                  <br />
                  {t.reply}
                </p>
              )}
            </details>
          ))}
        </div>
      )}
    </>
  )
}
