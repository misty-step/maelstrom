import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Fingerprint, KeyRound, Mail, Plus, Trash2 } from 'lucide-react'
import {
  createAccountWithPasskey,
  passkeysSupported,
  registerPasskey,
  sendSignInLink,
  signInWithPasskey,
} from './authClient'
import type { User } from './auth'
import type { PasskeySummary } from './passkeys'
import './identity.css'

type Api = <T>(
  path: string,
  body?: unknown,
  base?: undefined,
  seat?: string,
  method?: 'GET' | 'POST' | 'DELETE',
) => Promise<T>
type Task = (fn: () => Promise<void>) => void

const accountSignal = 'wm-account-changed'

/** Tell other tabs that this browser's player changed. Carries no account data. */
export function announceAccount() {
  try {
    localStorage.setItem(accountSignal, crypto.randomUUID())
  } catch {}
}

/** Run `check` when another tab announces a change, or this one comes back. */
export function watchAccount(check: () => void) {
  const changed = (e: StorageEvent) => {
    if (e.key === accountSignal) check()
  }
  const returned = () => {
    if (!document.hidden) check()
  }
  window.addEventListener('storage', changed)
  window.addEventListener('focus', returned)
  document.addEventListener('visibilitychange', returned)
  return () => {
    window.removeEventListener('storage', changed)
    window.removeEventListener('focus', returned)
    document.removeEventListener('visibilitychange', returned)
  }
}

export function AccountForm({
  guest,
  busy,
  signIn,
  callbackURL = '/?signed-in=1',
  onBetterSignedIn,
  onLegacyLogin,
  onLegacyRecover,
  skip,
  onSwitch,
}: {
  guest: boolean
  busy: boolean
  signIn: { on: boolean; email: boolean }
  callbackURL?: string
  onBetterSignedIn: (message?: string) => Promise<void>
  onLegacyLogin: (name: string, password: string) => void
  onLegacyRecover: (name: string, code: string, password: string) => void
  skip: () => void
  /** Clear the caller's error when the player picks another way to sign in. */
  onSwitch?: () => void
}) {
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [localBusy, setLocalBusy] = useState(false)
  const [localErr, setLocalErr] = useState('')
  const [legacyMode, setLegacyMode] = useState<null | 'password' | 'recover'>(null)
  const [showPass, setShowPass] = useState(false)

  const disabled = busy || localBusy

  // The emailed link usually opens in another tab, which signs this browser in.
  // While this one says "Check your email", notice that and carry on here.
  const finish = useRef(onBetterSignedIn)
  finish.current = onBetterSignedIn
  useEffect(() => {
    if (!sentTo) return
    let live = true,
      checking = false
    async function check() {
      if (checking || !live) return
      checking = true
      try {
        await finish.current(
          guest ? 'Signed in. Your guest seats and worlds are now in your account.' : undefined,
        )
        live = false
      } catch {
        // Not signed in yet, or offline. Keep waiting.
      }
      checking = false
    }
    const stop = watchAccount(check)
    return () => {
      live = false
      stop()
    }
  }, [sentTo])

  function choose(mode: null | 'password' | 'recover') {
    setLocalErr('')
    onSwitch?.()
    setLegacyMode(mode)
  }

  async function run(fn: () => Promise<void>) {
    if (disabled) return
    setLocalBusy(true)
    setLocalErr('')
    try {
      await fn()
    } catch (e) {
      setLocalErr((e as Error).message || 'Could not complete sign-in. Try again.')
    } finally {
      setLocalBusy(false)
    }
  }

  if (legacyMode) {
    const recovering = legacyMode === 'recover'
    return (
      <div className="identity">
        <div className="id-choices" role="group" aria-label="Older account sign-in method">
          <button
            type="button"
            disabled={disabled}
            aria-pressed={!recovering}
            onClick={() => choose('password')}
          >
            Password
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={recovering}
            onClick={() => choose('recover')}
          >
            Recovery code
          </button>
        </div>

        <p className="muted">
          {recovering
            ? 'Enter your player name, saved one-time recovery code and a new password. The code works once, so the new password is how you get back in.'
            : 'Sign in with your earlier Maelstrom player name and password. Your seats and saved worlds stay intact.'}
        </p>

        {localErr && (
          <p role="alert" className="error">
            {localErr}
          </p>
        )}

        <form
          key={legacyMode}
          className="auth id-form"
          method="post"
          onSubmit={(e) => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            const name = String(fields.get('name') ?? '')
            if (recovering) {
              onLegacyRecover(
                name,
                String(fields.get('code') ?? ''),
                String(fields.get('password') ?? ''),
              )
            } else {
              onLegacyLogin(name, String(fields.get('password') ?? ''))
            }
          }}
        >
          <div>
            <label htmlFor="id-legacy-player">
              {recovering ? 'Player name' : 'Player name or linked email'}
            </label>
            <input
              id="id-legacy-player"
              name="name"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={recovering ? 24 : 254}
              required
            />
          </div>

          {recovering && (
            <div>
              <label htmlFor="id-recovery-code">One-time recovery code</label>
              <input
                id="id-recovery-code"
                name="code"
                autoComplete="off"
                spellCheck={false}
                minLength={30}
                maxLength={64}
                required
                placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
              />
            </div>
          )}
          <div className="id-password">
            <label htmlFor="id-secret">{recovering ? 'New password' : 'Password'}</label>
            <input
              id="id-secret"
              type={showPass ? 'text' : 'password'}
              name="password"
              autoComplete={recovering ? 'new-password' : 'current-password'}
              minLength={8}
              maxLength={128}
              required
            />
            <button
              type="button"
              aria-label={showPass ? 'Hide password' : 'Show password'}
              onClick={() => setShowPass(!showPass)}
            >
              {showPass ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>

          <button disabled={disabled} className="btn primary full">
            {disabled ? 'One moment…' : recovering ? 'Recover account' : 'Sign in'}
          </button>
        </form>

        <div className="id-footer">
          <button type="button" className="link" disabled={disabled} onClick={() => choose(null)}>
            <ArrowLeft size={16} /> Back to email &amp; passkey sign-in
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="identity">
      {guest && (
        <p className="id-caution">
          Your guest seats and saved worlds come with you automatically when you sign in.
        </p>
      )}

      {localErr && (
        <p role="alert" className="error">
          {localErr}
        </p>
      )}

      {!signIn.on ? (
        <p className="muted">Passwordless sign-in is not configured on this server.</p>
      ) : sentTo ? (
        <div className="id-sent" role="status">
          <strong>Check your email</strong>
          <p>
            A one-tap sign-in link is on its way to <b>{sentTo}</b>. It works once for ten minutes.
            {guest ? ' Open it on this device to claim your guest seats and saved worlds.' : ''}
          </p>
          <button
            type="button"
            className="btn full"
            onClick={() => {
              setSentTo('')
              setLocalErr('')
            }}
          >
            Use a different email
          </button>
        </div>
      ) : (
        <>
          {signIn.email && (
            <form
              className="auth id-form"
              onSubmit={(e) => {
                e.preventDefault()
                const addr = email.trim()
                if (!addr) return
                void run(async () => {
                  await sendSignInLink(addr, callbackURL)
                  setSentTo(addr)
                })
              }}
            >
              <div>
                <label htmlFor="id-email">Email address</label>
                <input
                  id="id-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@example.com"
                  required
                  aria-describedby="id-hint"
                />
                <p id="id-hint">
                  No password needed. New players get an account automatically on the first link.
                </p>
              </div>
              <button disabled={disabled} className="btn primary full">
                <Mail size={18} aria-hidden="true" />
                {disabled ? 'Sending link…' : 'Email me a sign-in link'}
              </button>
            </form>
          )}

          {passkeysSupported && (
            <>
              {signIn.email && <div className="id-divider">or</div>}
              <div className="id-passkey-actions">
                <button
                  disabled={disabled}
                  type="button"
                  className="btn full"
                  onClick={() =>
                    void run(async () => {
                      await signInWithPasskey()
                      await onBetterSignedIn()
                    })
                  }
                >
                  <Fingerprint size={20} aria-hidden="true" />
                  Sign in with a passkey
                </button>
                <button
                  disabled={disabled}
                  type="button"
                  className="link id-passkey-new"
                  onClick={() =>
                    void run(async () => {
                      await createAccountWithPasskey('Maelstrom')
                      await onBetterSignedIn(
                        guest
                          ? 'Passkey saved. Your guest seats and worlds are now in your account.'
                          : 'Account created with your passkey.',
                      )
                    })
                  }
                >
                  <KeyRound size={16} aria-hidden="true" />
                  {guest ? 'Save progress with a passkey' : 'Create account with a passkey'}
                </button>
              </div>
            </>
          )}
        </>
      )}

      <div className="id-footer">
        <button disabled={disabled} type="button" className="link" onClick={() => choose('password')}>
          Older password or recovery code?
        </button>
        <button disabled={disabled} type="button" className="link" onClick={skip}>
          {guest ? 'Keep playing as guest' : 'Play as guest'}
        </button>
      </div>
    </div>
  )
}

const date = (ms: number) =>
  ms
    ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : 'Saved earlier'

export function PasskeyList({ user, api, onChanged }: { user: User; api: Api; onChanged?: () => void }) {
  const [keys, setKeys] = useState<PasskeySummary[] | null>(null)
  const [label, setLabel] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    let live = true
    void api<{ keys: PasskeySummary[] }>('passkeys', undefined, undefined, user.id)
      .then((res) => {
        if (live) setKeys(res.keys)
      })
      .catch(() => {
        if (live) setError('Could not load your passkeys. Reload Settings to try again.')
      })
    return () => {
      live = false
    }
  }, [api, user.id])

  async function refresh() {
    const res = await api<{ keys: PasskeySummary[] }>('passkeys', undefined, undefined, user.id)
    setKeys(res.keys)
    onChanged?.()
  }

  return (
    <div className="passkey-panel">
      <p>Sign in with Touch ID, Face ID, or your device PIN — no email or password needed next time.</p>

      {error && (
        <p role="alert" className="settings-alert">
          {error}
        </p>
      )}
      {note && !error && (
        <p role="status" className="settings-status">
          {note}
        </p>
      )}

      {keys === null ? (
        <p className="muted">Checking passkeys…</p>
      ) : keys.length === 0 ? (
        <p className="muted">No passkeys saved on this account yet.</p>
      ) : (
        <ul className="passkey-list">
          {keys.map((key) => (
            <li className="id-key" key={key.id}>
              <Fingerprint size={20} aria-hidden="true" />
              <div>
                <b>{key.name || 'Device passkey'}</b>
                <small>
                  Added {date(key.created)} · {key.backedUp ? 'Synced passkey' : 'This device'}
                </small>
              </div>
              {removing === key.id ? (
                <div className="id-key-confirm">
                  <button
                    type="button"
                    className="btn revoke-btn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      setError('')
                      setNote('')
                      try {
                        const res = await api<{ keys: PasskeySummary[] }>(
                          'passkeys/' + encodeURIComponent(key.id),
                          undefined,
                          undefined,
                          user.id,
                          'DELETE',
                        )
                        setKeys(res.keys)
                        setRemoving(null)
                        setNote('Passkey removed from this account.')
                        onChanged?.()
                      } catch (e) {
                        setError((e as Error).message)
                        setRemoving(null)
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() => setRemoving(null)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn revoke-btn"
                  aria-label={'Remove ' + (key.name || 'passkey')}
                  disabled={busy}
                  onClick={() => {
                    setRemoving(key.id)
                    setError('')
                    setNote('')
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {passkeysSupported ? (
        <form
          className="passkey-add-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            setBusy(true)
            setError('')
            setNote('')
            try {
              await registerPasskey(label.trim() || 'Maelstrom')
              setLabel('')
              await refresh()
              setNote('Passkey added. Use it next time you sign in.')
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <label>
            Passkey label (optional)
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={32}
              autoComplete="off"
              placeholder="e.g. MacBook or iPhone"
            />
          </label>
          <button type="submit" className="btn primary" disabled={busy}>
            <Plus size={16} aria-hidden="true" />
            {busy ? 'Waiting for device…' : 'Add a passkey'}
          </button>
        </form>
      ) : (
        <p className="muted">Open Maelstrom in a browser that supports passkeys to add one.</p>
      )}
    </div>
  )
}
