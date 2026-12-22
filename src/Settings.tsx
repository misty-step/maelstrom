import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Check, ChevronRight, Mail, Pencil, Send } from 'lucide-react'
import type { User } from './auth'
import type { Ticket } from './support'
import { Sigil } from './ui'
import { Appearance } from './Appearance'
import { PasskeyList } from './Identity'
import { ApiKeys } from './ApiKeys'
import { ManaburnSelect } from './ManaburnSelect'
import { SiteFooter } from './SiteFooter'
import './settings.css'

type Api = <T>(
  path: string,
  body?: unknown,
  base?: undefined,
  seat?: string,
  method?: 'GET' | 'POST' | 'DELETE',
) => Promise<T>

export function Settings({
  user,
  signIn,
  banner,
  back,
  table,
  children,
  dashboardLink,
  signOut,
  onRename,
  onRefresh,
  api,
}: {
  user: User
  signIn: { on: boolean; email: boolean }
  banner?: string
  back: () => void
  table: boolean
  children: ReactNode
  dashboardLink?: ReactNode
  signOut: ReactNode
  onRename: (name: string) => Promise<void>
  onRefresh: () => void
  api: Api
}) {
  const title = useRef<HTMLHeadingElement>(null)
  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState(user.name)
  const [nameBusy, setNameBusy] = useState(false)
  const [nameErr, setNameErr] = useState('')
  const [nameSaved, setNameSaved] = useState('')

  const [emailInput, setEmailInput] = useState('')
  const [emailSentTo, setEmailSentTo] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailErr, setEmailErr] = useState('')
  const [showEmailForm, setShowEmailForm] = useState(false)

  useEffect(() => {
    setDraftName(user.name)
  }, [user.name])

  // The confirmation link may be opened in another tab. Once the address changes,
  // stop asking the player to check their inbox.
  useEffect(() => {
    setEmailSentTo('')
    setShowEmailForm(false)
  }, [user.email])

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
        <h1 ref={title} tabIndex={-1}>
          Settings
        </h1>
        <div className="settings-identity">
          <div>
            <strong className="settings-player-name">{user.name}</strong>
            <span className="settings-account-sub">
              {user.email
                ? user.email
                : user.hasPassword
                  ? 'Earlier password account · Add an email or passkey below'
                  : user.passkeys
                    ? 'Passkey account · No email linked yet'
                    : 'Add an email or passkey below before you sign out, or you can’t get back in'}
            </span>
          </div>
          {!editingName && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEditingName(true)
                setNameErr('')
                setNameSaved('')
              }}
            >
              <Pencil size={15} aria-hidden="true" />
              Rename
            </button>
          )}
        </div>

        {banner && (
          <p role="status" className="settings-banner">
            {banner}
          </p>
        )}

        {editingName && (
          <form
            className="settings-inline-form"
            onSubmit={async (e) => {
              e.preventDefault()
              if (nameBusy) return
              setNameBusy(true)
              setNameErr('')
              setNameSaved('')
              try {
                await onRename(draftName.trim())
                setEditingName(false)
                setNameSaved('Player name updated.')
              } catch (err) {
                setNameErr((err as Error).message)
              } finally {
                setNameBusy(false)
              }
            }}
          >
            <label>
              Player name
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                minLength={3}
                maxLength={24}
                required
              />
            </label>
            {nameErr && <p role="alert">{nameErr}</p>}
            <div className="row wrap">
              <button type="submit" className="btn primary" disabled={nameBusy}>
                <Check size={16} aria-hidden="true" />
                {nameBusy ? 'Saving…' : 'Save name'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={nameBusy}
                onClick={() => {
                  setEditingName(false)
                  setDraftName(user.name)
                  setNameErr('')
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {nameSaved && !editingName && (
          <p role="status" className="settings-status">
            {nameSaved}
          </p>
        )}

        <div className="settings-grid">
          <div>
            <section>
              <h2>Library</h2>
              {children}
            </section>

            <section>
              <h2>Sign-in &amp; passkeys</h2>
              <div className="settings-email-box">
                <h3>Email sign-in</h3>
                {user.email ? (
                  <p>
                    Signed in with <b>{user.email}</b>. Tap a fresh link on any phone or laptop to return
                    to your worlds and seats.
                  </p>
                ) : (
                  <p>
                    Attach an email address to sign in on any device with a one-tap link — no password
                    required.
                  </p>
                )}

                {emailSentTo ? (
                  <div className="settings-email-sent" role="status">
                    <strong>Check your inbox</strong>
                    <p>
                      We sent a confirmation link to <b>{emailSentTo}</b>. Open it within ten minutes to
                      attach it to this account.
                    </p>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setEmailSentTo('')
                        setEmailErr('')
                      }}
                    >
                      Use a different email
                    </button>
                  </div>
                ) : signIn.email && (!user.email || showEmailForm) ? (
                  <form
                    className="settings-inline-form"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (emailBusy) return
                      setEmailBusy(true)
                      setEmailErr('')
                      try {
                        const res = await api<{ ok: boolean; email: string }>(
                          'account/email',
                          { email: emailInput.trim() },
                          undefined,
                          user.id,
                          'POST',
                        )
                        setEmailSentTo(res.email)
                        setEmailInput('')
                        setShowEmailForm(false)
                      } catch (err) {
                        setEmailErr((err as Error).message)
                      } finally {
                        setEmailBusy(false)
                      }
                    }}
                  >
                    <label>
                      {user.email ? 'New email address' : 'Email address'}
                      <input
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        required
                        autoComplete="email"
                        placeholder="you@example.com"
                      />
                    </label>
                    {emailErr && <p role="alert">{emailErr}</p>}
                    <div className="row wrap">
                      <button type="submit" className="btn primary" disabled={emailBusy}>
                        <Mail size={16} aria-hidden="true" />
                        {emailBusy ? 'Sending…' : 'Send confirmation link'}
                      </button>
                      {user.email && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setShowEmailForm(false)
                            setEmailErr('')
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                ) : (
                  signIn.email && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setShowEmailForm(true)
                        setEmailErr('')
                      }}
                    >
                      <Mail size={16} aria-hidden="true" />
                      Change email
                    </button>
                  )
                )}
              </div>

              <div className="settings-subsection">
                <h3>Passkeys</h3>
                <PasskeyList user={user} api={api} onChanged={onRefresh} />
              </div>

              {dashboardLink && <div className="settings-subsection">{dashboardLink}</div>}
            </section>

            {signOut}
          </div>

          <div>
            <section>
              <h2>Personal API keys</h2>
              <ApiKeys key={user.id} userId={user.id} api={api} />
            </section>

            <section>
              <h2>Help &amp; feedback</h2>
              <MailForm key={user.id} id={user.id} api={api} />
            </section>
          </div>
        </div>
        <SiteFooter signedIn embedded />
      </main>
    </div>
  )
}

function MailForm({ id, api }: { id: string; api: Api }) {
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
          <ManaburnSelect
            name="topic"
            aria-label="Topic"
            defaultValue="help"
            onValueChange={() => confirm(false)}
          >
            <option value="help">I need help</option>
            <option value="bug">Report a bug</option>
            <option value="feedback">Share feedback</option>
          </ManaburnSelect>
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
        <small>Leave out API keys, payment details and invite codes.</small>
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
