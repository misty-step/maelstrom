import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, KeyRound, Plus, Trash2 } from 'lucide-react'
import type { ApiScope } from './betterAuth'
import type { ApiKeySummary } from './personalApi'

type Api = <T>(
  path: string,
  body?: unknown,
  base?: undefined,
  seat?: string,
  method?: 'GET' | 'POST' | 'DELETE',
) => Promise<T>

const SCOPE_OPTIONS: { id: ApiScope; label: string; detail: string }[] = [
  { id: 'profile', label: 'Profile & stats', detail: 'Player name, email and game counts' },
  { id: 'worlds', label: 'Saved worlds', detail: 'Your editions and complete card lists' },
  { id: 'drafts', label: 'Drafts & Sealed pools', detail: 'Card pools, main decks, lands and benches' },
  { id: 'matches', label: 'Match history', detail: 'Tournament brackets, duels and results' },
]

const dated = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function assistantPrompt(key: string) {
  const origin = typeof location !== 'undefined' ? location.origin : 'https://maelstrom.mistystep.io'
  return [
    `You have read-only access to my Maelstrom account.`,
    `Guide: ${origin}/agents.md`,
    `API base: ${origin}/api/v1`,
    `Header: Authorization: Bearer ${key}`,
    `Start with GET ${origin}/api/v1/me, then inspect my worlds, drafts, or matches.`,
  ].join('\n')
}

export function ApiKeys({ userId, api }: { userId: string; api: Api }) {
  const [keys, setKeys] = useState<ApiKeySummary[] | null>(null)
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<ApiScope[]>(['profile', 'worlds', 'drafts', 'matches'])
  const [created, setCreated] = useState<ApiKeySummary | null>(null)
  const [copied, setCopied] = useState<'key' | 'prompt' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let live = true
    void api<{ keys: ApiKeySummary[] }>('keys', undefined, undefined, userId)
      .then((res) => {
        if (live) setKeys(res.keys)
      })
      .catch((e) => {
        if (live) setError((e as Error).message)
      })
    return () => {
      live = false
    }
  }, [api, userId])

  async function refresh() {
    const res = await api<{ keys: ApiKeySummary[] }>('keys', undefined, undefined, userId)
    setKeys(res.keys)
  }

  async function copyText(text: string, which: 'key' | 'prompt', message: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(which)
      setStatus(message)
      window.setTimeout(() => setCopied((c) => (c === which ? null : c)), 2500)
    } catch {
      window.prompt('Copy this text', text)
    }
  }

  function toggleScope(scope: ApiScope, checked: boolean) {
    setSelected((prev) =>
      checked ? (prev.includes(scope) ? prev : [...prev, scope]) : prev.filter((s) => s !== scope),
    )
  }

  return (
    <div className="api-keys">
      <p>
        Create read-only keys so your personal AI assistant can inspect your saved worlds, card pools,
        drafts and match history. Keys can never make moves, edit decks or spend funds.{' '}
        <a className="inline-link" href="/agents.md" target="_blank" rel="noopener">
          Agent guide <ExternalLink size={14} aria-hidden="true" />
        </a>
      </p>

      {created?.key && (
        <div className="key-reveal" role="status">
          <div className="key-reveal-head">
            <KeyRound size={17} aria-hidden="true" />
            <strong>Copy this key now</strong>
          </div>
          <code className="key-secret">{created.key}</code>
          <p className="muted">
            Shown once. Maelstrom keeps only a fingerprint of this key and cannot show it again.
          </p>
          <div className="key-reveal-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => void copyText(created.key!, 'key', 'API key copied.')}
            >
              {copied === 'key' ? <Check size={16} /> : <Copy size={16} />}
              {copied === 'key' ? 'Copied key' : 'Copy key'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void copyText(
                  assistantPrompt(created.key!),
                  'prompt',
                  'Instructions copied. Paste them to your assistant.',
                )
              }
            >
              {copied === 'prompt' ? <Check size={16} /> : <Copy size={16} />}
              {copied === 'prompt' ? 'Copied' : 'Copy for assistant'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="settings-alert">
          {error}
        </p>
      )}
      {status && !error && (
        <p role="status" className="settings-status">
          {status}
        </p>
      )}

      <div className="key-list-wrap">
        <h3>Active keys</h3>
        {keys === null ? (
          <p className="muted">Loading keys…</p>
        ) : keys.length === 0 ? (
          <p className="muted">No personal API keys yet.</p>
        ) : (
          <ul className="key-list">
            {keys.map((k) => (
              <li key={k.id} className="key-item">
                <div className="key-meta">
                  <strong>{k.name || 'Unnamed key'}</strong>
                  <small>
                    <code>{k.start ? `${k.start}…` : 'maelstrom_…'}</code> · created {dated(k.created)} ·{' '}
                    {k.used ? 'last used ' + dated(k.used) : 'never used'}
                  </small>
                  <div className="key-scopes" aria-label="Key scopes">
                    {SCOPE_OPTIONS.filter((opt) => k.scopes.includes(opt.id))
                      .map((opt) => opt.label)
                      .join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn revoke-btn"
                  aria-label={'Revoke ' + (k.name || 'key')}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true)
                    setError('')
                    setStatus('')
                    try {
                      await api('keys/' + encodeURIComponent(k.id), undefined, undefined, userId, 'DELETE')
                      if (created?.id === k.id) setCreated(null)
                      await refresh()
                      setStatus(`Revoked "${k.name || 'key'}".`)
                    } catch (e) {
                      setError((e as Error).message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="key-form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          setBusy(true)
          setError('')
          setStatus('')
          try {
            const made = await api<ApiKeySummary>(
              'keys',
              { name: name.trim(), scopes: selected },
              undefined,
              userId,
              'POST',
            )
            setCreated(made)
            setName('')
            await refresh()
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <h3>Create a key</h3>
        <label>
          Key name
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={32}
            autoComplete="off"
            placeholder="e.g. Draft assistant"
          />
        </label>
        <fieldset className="scope-fieldset">
          <legend>Allow reading</legend>
          {SCOPE_OPTIONS.map((opt) => (
            <label key={opt.id} className="scope-check">
              <input
                type="checkbox"
                checked={selected.includes(opt.id)}
                onChange={(e) => toggleScope(opt.id, e.target.checked)}
              />
              <span>
                <b>{opt.label}</b>
                <small>{opt.detail}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          className="btn primary"
          disabled={busy || !name.trim() || selected.length === 0}
        >
          <Plus size={16} aria-hidden="true" />
          {busy ? 'Creating…' : 'Create key'}
        </button>
      </form>
    </div>
  )
}
