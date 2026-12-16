import { useEffect, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Fingerprint, Plus } from 'lucide-react'
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import type { User } from './auth'
import './identity.css'

type Api = <T>(path: string, body?: unknown, base?: undefined, seat?: string) => Promise<T>
type Task = (fn: () => Promise<void>) => void
type Method = 'login' | 'signup'

const supported =
  window.isSecureContext && !!window.PublicKeyCredential && location.hostname !== 'wildmagic.mistystep.io'
function promptError(e: unknown): never {
  const duplicate = e instanceof Error && e.name === 'InvalidStateError'
  throw Object.assign(
    new Error(
      duplicate
        ? 'This device already has a passkey for this account.'
        : 'Passkey request closed. Try again or use your password.',
    ),
    { status: 400 },
  )
}

export async function authenticateKey<T>(api: Api) {
  const [{ startAuthentication }, optionsJSON] = await Promise.all([
    import('@simplewebauthn/browser'),
    api<PublicKeyCredentialRequestOptionsJSON>('passkeys/login/start', {}),
  ])
  const response = await startAuthentication({ optionsJSON }).catch(promptError)
  return api<T>('passkeys/login/finish', { challenge: optionsJSON.challenge, response })
}

function Password({ signup = false, confirm = false }: { signup?: boolean; confirm?: boolean }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="id-password">
      <label htmlFor="id-secret">{confirm ? 'Confirm your password' : 'Password'}</label>
      <input
        id="id-secret"
        type={visible ? 'text' : 'password'}
        name="password"
        autoComplete={signup ? 'new-password' : 'current-password'}
        minLength={8}
        maxLength={128}
        required
        placeholder={signup ? '8 or more characters' : undefined}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </div>
  )
}

export function AccountForm({
  mode,
  guest,
  busy,
  switchTo,
  submit,
  passkey,
  skip,
}: {
  mode: Method
  guest: boolean
  busy: boolean
  switchTo: (mode: Method | 'recover') => void
  submit: (name: string, password: string) => void
  passkey: () => void
  skip: () => void
}) {
  const signup = mode === 'signup'
  return (
    <div className="identity">
      <div className="id-choices" role="group" aria-label="Choose an account action">
        <button
          type="button"
          disabled={busy}
          aria-pressed={!signup}
          aria-label="Sign in to an existing account"
          onClick={() => switchTo('login')}
        >
          Sign in
        </button>
        <button type="button" disabled={busy} aria-pressed={signup} onClick={() => switchTo('signup')}>
          {guest ? 'Save progress' : 'Create account'}
        </button>
      </div>
      {guest && !signup && (
        <p className="id-caution">
          Signing in leaves your guest games behind. Choose Save progress to keep them in a new account.
        </p>
      )}
      <form
        key={mode}
        className="auth id-form"
        method="post"
        onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          submit(String(fields.get('name')), String(fields.get('password')))
        }}
      >
        <div>
          <label htmlFor="id-player">
            {signup ? 'Choose a player name' : 'Player name or linked email'}
          </label>
          <input
            id="id-player"
            name="name"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={signup ? 24 : 254}
            required
            aria-describedby="id-hint"
          />
          <p id="id-hint">
            {signup
              ? 'This is your sign-in name and the name other players see. Use 3–24 letters, numbers, spaces, dashes or underscores.'
              : 'Use your account name. Guest nicknames only work at the table where you chose them.'}
          </p>
        </div>
        <Password signup={signup} />
        <button disabled={busy} className="btn primary full">
          {busy ? 'One moment…' : signup ? (guest ? 'Save my games' : 'Create account') : 'Sign in'}
        </button>
      </form>
      {!signup && supported && (
        <>
          <div className="id-divider">or</div>
          <button disabled={busy} type="button" className="btn full" onClick={passkey}>
            <Fingerprint size={21} />
            Sign in with a passkey
          </button>
        </>
      )}
      <div className="id-footer">
        {!signup && (
          <button disabled={busy} type="button" className="link" onClick={() => switchTo('recover')}>
            Forgot password?
          </button>
        )}
        <button disabled={busy} type="button" className="link" onClick={skip}>
          {guest ? 'Keep playing as guest' : 'Play as guest'}
        </button>
      </div>
    </div>
  )
}

type Entry = { id: string; created: number; last_used: number | null }
type Keys = { keys: Entry[] }
const date = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export function Passkeys({
  user,
  api,
  task,
  busy,
  back,
}: {
  user: User
  api: Api
  task: Task
  busy: boolean
  back: () => void
}) {
  const [keys, setKeys] = useState<Entry[]>()
  const [remove, choose] = useState<Entry>()
  const [note, setNote] = useState('')
  const [added, setAdded] = useState(false)
  const request = <T,>(path: string, body?: unknown) =>
    api<T>('passkeys' + path, body, undefined, user.id)
  useEffect(() => {
    let live = true
    void api<Keys>('passkeys', undefined, undefined, user.id)
      .then((data) => {
        if (live) setKeys(data.keys)
      })
      .catch(() => {
        if (live) setNote('Could not load your passkeys. Reopen your account to try again.')
      })
    return () => {
      live = false
    }
  }, [api, user.id])

  return (
    <div className="identity">
      <p>
        Sign in as <b>{user.name}</b> with your fingerprint, face, device PIN or password manager. Your
        password still works.
      </p>
      {keys?.map((key) => (
        <div className="id-key" key={key.id}>
          <Fingerprint size={24} />
          <div>
            <b>Added {date(key.created)}</b>
            <br />
            {key.last_used ? 'Last used ' + date(key.last_used) : 'Ready to use'}
          </div>
          <button
            disabled={busy}
            className="link"
            onClick={() => {
              choose(key)
              setNote('')
            }}
          >
            Remove
          </button>
        </div>
      ))}
      {note && (
        <p className="id-caution" role="status">
          {note}
        </p>
      )}
      {!keys && !note && <p role="status">Checking for passkeys…</p>}
      {!supported && (
        <p className="muted">Open Maelstrom in a browser that supports passkeys to add one.</p>
      )}
      {added && !remove && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setAdded(false)
            setNote('')
          }}
        >
          <Plus size={19} />
          Add another passkey
        </button>
      )}
      {keys && (supported || remove) && (!added || remove) && (
        <form
          className="auth id-form"
          method="post"
          key={remove?.id ?? 'new'}
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const password = String(new FormData(form).get('password'))
            setNote('')
            task(async () => {
              let result: Keys
              if (remove) {
                result = await request<Keys>('/remove', { id: remove.id, password })
              } else {
                const [{ startRegistration }, optionsJSON] = await Promise.all([
                  import('@simplewebauthn/browser'),
                  request<PublicKeyCredentialCreationOptionsJSON>('/enroll/start', { password }),
                ])
                const response = await startRegistration({ optionsJSON }).catch(promptError)
                result = await request<Keys>('/enroll/finish', {
                  challenge: optionsJSON.challenge,
                  response,
                })
              }
              form.reset()
              setAdded(!remove)
              setKeys(result.keys)
              setNote(
                remove
                  ? 'Passkey removed. You can delete its entry in your password manager.'
                  : 'Passkey added. Use it next time you sign in.',
              )
              choose(undefined)
            })
          }}
        >
          {remove && <p>Remove the passkey added {date(remove.created)} from this account?</p>}
          <input type="hidden" autoComplete="username" name="username" readOnly value={user.name} />
          <Password confirm />
          <button disabled={busy} className="btn primary full">
            {busy ? (
              'One moment…'
            ) : remove ? (
              'Remove passkey'
            ) : (
              <>
                <Plus size={19} />
                Add passkey
              </>
            )}
          </button>
          {remove && (
            <button className="link" type="button" disabled={busy} onClick={() => choose(undefined)}>
              Cancel removal
            </button>
          )}
        </form>
      )}
      <button className="link full" type="button" disabled={busy} onClick={back}>
        <ArrowLeft />
        Back to account
      </button>
    </div>
  )
}
