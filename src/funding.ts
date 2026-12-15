import { allowance, balances, type StudioKeys } from './allowance'
import { digest, RequestError, sessionKey, throttle, type Body, type User } from './auth'
import { artMinimum, designMinimum } from './ledger'

export interface FundingEnv extends StudioKeys {
  DB: D1Database
  KEY_VAULT?: string
}
export type Sponsor = { owner: string; connection: string }
type Link = { connection: string | null; sealed: string | null; alias_digest: string | null }
export type Funding = {
  source: 'studio' | 'personal' | null
  connection: string | null
  limits: Awaited<ReturnType<typeof balances>> | null
  runs: {
    title: string
    opened: number
    pending: number
    writing: number
    art: number
    calls: number
    priced: number
  }[]
}

const enc = new TextEncoder()
const bytes = (str: string) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
const encode = (v: Uint8Array) => btoa(String.fromCharCode(...v))
async function params(secret: string, s: Sponsor, iv: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
  const alg = { name: 'AES-GCM', iv, additionalData: enc.encode(JSON.stringify([s.owner, s.connection])) }
  return { key, alg }
}
export async function seal(secret: string, s: Sponsor, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const { key, alg } = await params(secret, s, iv)
  return (
    encode(iv) + '.' + encode(new Uint8Array(await crypto.subtle.encrypt(alg, key, enc.encode(value))))
  )
}
async function link(db: D1Database, user: string) {
  return db
    .prepare('SELECT connection,sealed,alias_digest FROM host_keys WHERE user_id=?')
    .bind(user)
    .first<Link>()
}

// Never substitute site credentials when a host is absent, disconnected or rotated.
export async function hostKeys(env: FundingEnv, s?: Sponsor): Promise<StudioKeys> {
  if (!s?.connection) return {}
  const row = await link(env.DB, s.owner)
  if (!row || row.connection !== s.connection) return {}
  if (row.alias_digest && !row.sealed)
    return { NEON_KEY: env.NEON_KEY, BELL_STUDIO_KEY: env.BELL_STUDIO_KEY }
  if (row.sealed && env.KEY_VAULT) {
    try {
      const [iv, cipher] = row.sealed.split('.')
      const { alg, key } = await params(env.KEY_VAULT, s, bytes(iv))
      const value = new TextDecoder().decode(await crypto.subtle.decrypt(alg, key, bytes(cipher)))
      return { NEON_KEY: value, BELL_STUDIO_KEY: value }
    } catch {
      return {}
    }
  }
  return {}
}

async function limitsFor(keys: StudioKeys) {
  if (keys.NEON_KEY && keys.NEON_KEY === keys.BELL_STUDIO_KEY) {
    const funds = await allowance(keys.NEON_KEY)
    return { design: funds, art: funds }
  }
  return balances(keys)
}

export async function cappedKeys(keys: StudioKeys): Promise<StudioKeys> {
  const { design, art } = await limitsFor(keys)
  return {
    NEON_KEY: design.status === 'ready' && design.left > 0 ? keys.NEON_KEY : undefined,
    BELL_STUDIO_KEY: art.status === 'ready' && art.left > 0 ? keys.BELL_STUDIO_KEY : undefined,
  }
}

export async function approve(
  env: FundingEnv,
  user: User,
  connection: unknown,
): Promise<Sponsor | undefined> {
  if (connection == null) return
  if (user.guest || typeof connection !== 'string' || !connection)
    throw new RequestError(403, 'Sign in and connect a key to generate this set.')
  const s = { owner: user.id, connection }
  const keys = await hostKeys(env, s)
  if (!keys.NEON_KEY || !keys.BELL_STUDIO_KEY)
    throw new RequestError(409, 'The host key changed. Reopen your account.')
  const { design, art } = await limitsFor(keys)
  if (design.status !== 'ready' || art.status !== 'ready')
    throw new RequestError(409, 'Check your OpenRouter key and spending limit, or use local design.')
  if (
    design.left < designMinimum ||
    art.left < artMinimum ||
    (keys.NEON_KEY === keys.BELL_STUDIO_KEY && design.left < designMinimum + artMinimum)
  )
    throw new RequestError(
      409,
      'Your remaining allowance is low. Use local design or adjust your key limit.',
    )
  return s
}

export async function funding(env: FundingEnv, req: Request, user: User, body: Body): Promise<Funding> {
  if (user.guest) throw new RequestError(403, 'Save an account before connecting a key.')
  const db = env.DB
  if (req.method === 'POST') {
    if (req.headers.get('X-WM-Seat') !== user.id)
      throw new RequestError(409, 'Your account changed. Refresh before managing a key.')
    await throttle(db, req, 'keys', 20)
    const current = await link(db, user.id)
    if (current?.alias_digest) throw new RequestError(403, 'The operator manages this studio connection.')
    const session = await sessionKey(req)
    const valid = 'EXISTS(SELECT 1 FROM sessions WHERE digest=? AND user_id=? AND expires>?)'
    if (body.action === 'disconnect') {
      await db
        .prepare('DELETE FROM host_keys WHERE user_id=? AND alias_digest IS NULL AND ' + valid)
        .bind(user.id, session, user.id, Date.now())
        .run()
    } else {
      if (
        body.action !== 'connect' ||
        typeof body.key !== 'string' ||
        !/^sk-or-v1-[a-zA-Z0-9_-]{32,180}$/.test(body.key.trim())
      )
        throw new RequestError(400, 'Enter a dedicated OpenRouter API key.')
      if (!env.KEY_VAULT) throw new RequestError(503, 'Key storage is offline.')
      const key = body.key.trim()
      const funds = await allowance(key)
      if (funds.status !== 'ready' || funds.cap <= 0)
        throw new RequestError(
          400,
          'Use a valid OpenRouter inference key with a positive spending limit.',
        )
      const connection = crypto.randomUUID()
      const sealed = await seal(env.KEY_VAULT, { owner: user.id, connection }, key)
      const saved = await db
        .prepare(
          'INSERT INTO host_keys(user_id,connection,sealed) SELECT ?,?,? WHERE ' +
            valid +
            ' ON CONFLICT(user_id) DO UPDATE SET connection=excluded.connection,sealed=excluded.sealed WHERE host_keys.alias_digest IS NULL',
        )
        .bind(user.id, connection, sealed, session, user.id, Date.now())
        .run()
      if (!saved.meta.changes) throw new RequestError(409, 'Sign in again to save this key.')
    }
  }
  const row = await link(db, user.id)
  const connection = row?.connection ?? null
  const source = row?.alias_digest ? 'studio' : connection ? 'personal' : null
  const runs = await db
    .prepare(
      `SELECT r.title,json_extract(r.setup,'$.started') opened,
   json_extract(r.setup,'$.job') IS NOT NULL pending,
   COALESCE(sum(CASE WHEN e.service='writing' THEN e.nanodollars END),0) writing,
   COALESCE(sum(CASE WHEN e.service='art' THEN e.nanodollars END),0) art,
   count(CASE WHEN e.kind='begin' THEN 1 END) calls,count(e.nanodollars) priced
   FROM rooms r LEFT JOIN generation_events e ON e.run=json_extract(r.setup,'$.runId')
   WHERE json_extract(r.setup,'$.sponsor.owner')=? GROUP BY r.code ORDER BY opened DESC`,
    )
    .bind(user.id)
    .all<Funding['runs'][number]>()
  const limits = connection ? await limitsFor(await hostKeys(env, { owner: user.id, connection })) : null
  return { source, connection, limits, runs: runs.results }
}
