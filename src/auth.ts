import {
  authFor,
  clearBetterCookies,
  issueBetterSession,
  realEmail,
  signInStatus,
  type AuthEnv,
} from './betterAuth'
import { claimGuestIntoAccount, ensureBetterUserForLegacyAccount, resolveSession } from './continuity'

type NativeCrypto = SubtleCrypto & { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }

export type User = {
  id: string
  name: string
  guest: boolean
  hasRecovery: boolean
  email?: string | null
  hasPassword?: boolean
  authUserId?: string | null
}
export type Body = Record<string, unknown>
export class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

const day = 86_400_000
const enc = new TextEncoder()
function hex(data: ArrayBuffer) {
  return Array.from(new Uint8Array(data), (b) => b.toString(16).padStart(2, '0')).join('')
}
export function nonce() {
  return hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
}
export async function digest(input: string) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(input)))
}

// A fixed window with a single conditional SQL write, shared across worker instances.
export async function reserve(db: D1Database, key: string, limit: number, windowMs = day) {
  const expires = (Math.floor(Date.now() / windowMs) + 1) * windowMs
  const { meta } = await db
    .prepare(
      `INSERT INTO budgets(key, used, expires) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET used=used+1 WHERE used<?`,
    )
    .bind(await digest(expires + ':' + key), expires, limit)
    .run()
  return meta.changes === 1
}

export async function throttle(db: D1Database, req: Request, group: string, limit: number) {
  const address = req.headers.get('cf-connecting-ip') ?? 'local'
  if (!(await reserve(db, group + ':' + address, limit, 300_000))) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
}

function cookieName(req: Request) {
  const url = new URL(req.url)
  if (url.protocol !== 'https:') return 'wm_local'
  return url.hostname === 'wildmagic.mistystep.io' ? '__Host-wildmagic' : '__Host-maelstrom'
}

export function sessionCookie(req: Request, value: string, lifetime = 30 * day) {
  const secure = new URL(req.url).protocol === 'https:'
  const name = cookieName(req)
  return (
    name +
    '=' +
    value +
    '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    Math.floor(lifetime / 1000) +
    (secure ? '; Secure' : '')
  )
}

export async function sessionKey(req: Request) {
  const name = cookieName(req) + '='
  const value = (req.headers.get('cookie') || '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(name))
    ?.slice(name.length)
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null
}

/** Legacy D1 session lookup (used directly only for legacy fallback helpers). */
export async function legacyCurrentUser(db: D1Database, req: Request): Promise<User | null> {
  const key = await sessionKey(req)
  if (!key) return null
  const row = await db
    .prepare(
      `SELECT a.id, a.name,
              (a.password IS NULL AND a.auth_user_id IS NULL) AS guest,
              a.password IS NOT NULL AS hasPassword,
              a.recovery_digest IS NOT NULL AS hasRecovery,
              a.auth_user_id,
              u.email AS authEmail
       FROM sessions s
       JOIN accounts a ON s.user_id=a.id
       LEFT JOIN "user" u ON u.id=a.auth_user_id
       WHERE s.digest=? AND s.expires>?`,
    )
    .bind(key, Date.now())
    .first<{
      id: string
      name: string
      guest: number
      hasPassword: number
      hasRecovery: number
      auth_user_id: string | null
      authEmail: string | null
    }>()
  return row
    ? {
        id: row.id,
        name: row.name,
        guest: !!row.guest,
        hasRecovery: !!row.hasRecovery,
        hasPassword: !!row.hasPassword,
        email: realEmail(row.authEmail),
        authUserId: row.auth_user_id,
      }
    : null
}

export async function currentUser(env: AuthEnv, req: Request): Promise<User | null> {
  const resolved = await resolveSession(env, req)
  return resolved?.user ?? null
}

// Workers Web Crypto caps a single PBKDF2 operation at 100k iterations.
// Include the version in each record to allow future upgrades on sign-in.
export async function credential(password: string, salt: string) {
  let material: BufferSource = enc.encode(password)
  for (let pass = 0; pass < 3; pass++) {
    const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits'])
    material = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-512',
        iterations: 100_000,
        salt: enc.encode(salt + ':' + pass),
      },
      key,
      256,
    )
  }
  return 'v1:' + salt + ':' + hex(material as ArrayBuffer)
}

function validateName(raw: unknown) {
  const name = typeof raw === 'string' ? raw.trim().replace(/ +/g, ' ') : ''
  if (!/^[a-zA-Z0-9 _-]{3,24}$/.test(name) || !/[a-zA-Z0-9]/.test(name)) {
    throw new RequestError(400, 'Use 3–24 letters, numbers, spaces, underscores or dashes for your name.')
  }
  return name
}

function validate(body: Body) {
  const name = validateName(body.name)
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
    throw new RequestError(400, 'Use 8–128 characters for your password.')
  }
  return { name, password: body.password }
}

export async function verifyPassword(db: D1Database, body: Body, reauth = false) {
  let unknownAlias = false
  if (!reauth && typeof body.name === 'string' && body.name.includes('@')) {
    const alias = await digest(body.name.trim().toLowerCase())
    const found = await db
      .prepare(
        'SELECT a.name FROM accounts a JOIN studio_hosts k ON k.user_id=a.id WHERE k.alias_digest=?',
      )
      .bind(alias)
      .first<string>('name')
    // Always run password verification, even for an unknown private alias.
    body = { ...body, name: found ?? alias.slice(0, 24) }
    unknownAlias = !found
  }
  const { name, password } = validate(body)
  if (!(await reserve(db, 'signin:' + name.toLowerCase(), 12, 300_000))) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
  const row = await db
    .prepare(
      `SELECT a.id, a.name, a.password, a.created, a.auth_user_id,
              a.recovery_digest IS NOT NULL AS hasRecovery,
              u.email AS authEmail
       FROM accounts a
       LEFT JOIN "user" u ON u.id = a.auth_user_id
       WHERE a.name=?`,
    )
    .bind(name)
    .first<{
      id: string
      name: string
      password: string | null
      created: number
      auth_user_id: string | null
      hasRecovery: number
      authEmail: string | null
    }>()
  // Do the expensive work for an unknown player too.
  const stored = row?.password || ''
  const candidate = await credential(password, stored.split(':')[1] || nonce())
  if (
    unknownAlias ||
    !row ||
    !stored ||
    !(crypto.subtle as NativeCrypto).timingSafeEqual(enc.encode(candidate), enc.encode(stored))
  ) {
    throw new RequestError(reauth ? 403 : 401, 'That name and password do not match.')
  }
  return {
    user: {
      id: row.id,
      name: row.name,
      guest: false,
      hasRecovery: !!row.hasRecovery,
      hasPassword: true,
      email: realEmail(row.authEmail),
      authUserId: row.auth_user_id,
    } as User,
    stored,
    created: row.created,
  }
}

export async function recoveryCode(db: D1Database, req: Request, body: Body, user: User) {
  if (user.guest) throw new RequestError(403, 'Save your account before creating a recovery code.')
  if (!user.hasPassword) {
    throw new RequestError(
      410,
      'Passwordless accounts use email links and passkeys instead of recovery codes.',
    )
  }
  await throttle(db, req, 'auth', 45)
  const { stored } = await verifyPassword(db, { name: user.name, password: body.password }, true)
  // 150 random bits, grouped for transcription. Each new issue replaces the previous digest.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const code = Array.from(crypto.getRandomValues(new Uint8Array(30)), (b) => alphabet[b % 32]).join('')
  const result = await db
    .prepare('UPDATE accounts SET recovery_digest=? WHERE id=? AND password=?')
    .bind(await digest(code), user.id, stored)
    .run()
  if (result.meta.changes !== 1) throw new RequestError(401, 'Please sign in again.')
  return { code: code.match(/.{5}/g)!.join('-') }
}

/** Zero-lockout recovery for existing legacy accounts that saved a one-time
 * recovery code. Supports passwordless recovery (no new password needed) as
 * well as legacy password replacement for backward compatibility. */
async function recover(env: AuthEnv, req: Request, body: Body, old: string | null) {
  const db = env.DB
  const name = validateName(body.name)
  const hasNewPassword = typeof body.password === 'string' && body.password.length > 0
  const newPassword = hasNewPassword ? validate(body).password : null
  const failed = () => new RequestError(401, 'That name and recovery code do not match.')
  const code = typeof body.code === 'string' ? body.code.toUpperCase().replace(/[\s-]/g, '') : ''
  if (!/^[A-HJ-NP-Z2-9]{30}$/.test(code)) throw failed()
  if (!(await reserve(db, 'recover:' + name.toLowerCase(), 10, 300_000))) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
  const codeHash = await digest(code)
  const stored = newPassword ? await credential(newPassword, nonce()) : null
  const raw = nonce()

  // Atomically consume the one-time recovery code. When recovering passwordlessly,
  // clear both recovery_digest and legacy password only if auth_user_id is already set;
  // otherwise keep password cleared after ensuring auth_user_id.
  const pre = await db
    .prepare('SELECT id, name, created, auth_user_id FROM accounts WHERE name=? AND recovery_digest=?')
    .bind(name, codeHash)
    .first<{ id: string; name: string; created: number; auth_user_id: string | null }>()
  if (!pre) throw failed()

  const authUserId = await ensureBetterUserForLegacyAccount(db, pre)
  const useBetter = signInStatus(env).on

  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE accounts SET password=?, recovery_digest=NULL, auth_user_id=?
         WHERE id=? AND recovery_digest=? RETURNING id, name`,
      )
      .bind(stored, authUserId, pre.id, codeHash),
    db
      .prepare(
        `DELETE FROM sessions WHERE (digest=? OR user_id=?)
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(old, pre.id, pre.id),
    db
      .prepare(
        `DELETE FROM "session" WHERE "userId"=?
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(authUserId, pre.id),
    db
      .prepare(
        `UPDATE studio_hosts SET connection=NULL WHERE user_id=?
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(pre.id, pre.id),
    db
      .prepare(
        `DELETE FROM passkeys WHERE user_id=?
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(pre.id, pre.id),
    db
      .prepare(
        `DELETE FROM "passkey" WHERE "userId"=?
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(authUserId, pre.id),
    db
      .prepare(
        `DELETE FROM passkey_challenges WHERE owner=?
         AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND recovery_digest IS NULL)`,
      )
      .bind(pre.id, pre.id),
  ]

  if (!useBetter) {
    statements.push(
      db
        .prepare(
          `INSERT INTO sessions(digest, user_id, expires)
           SELECT ?, id, ? FROM accounts WHERE id=? AND recovery_digest IS NULL`,
        )
        .bind(await digest(raw), Date.now() + 30 * day, pre.id),
    )
  }

  const [changed] = await db.batch<{ id: string; name: string }>(statements)
  const row = changed.results[0]
  if (!row) throw failed()

  const userRow = await db
    .prepare('SELECT email FROM "user" WHERE id=?')
    .bind(authUserId)
    .first<{ email: string }>()
  const cookies: string[] = []
  if (useBetter) {
    cookies.push(await issueBetterSession(authFor(req, env), authUserId))
    if (old) cookies.push(sessionCookie(req, '', 0))
  } else {
    cookies.push(sessionCookie(req, raw))
  }
  return {
    user: {
      id: row.id,
      name: row.name,
      guest: false,
      hasRecovery: false,
      hasPassword: !!stored,
      email: realEmail(userRow?.email),
      authUserId,
    } as User,
    cookies,
  }
}

export async function authenticate(env: AuthEnv, req: Request, route: string, body: Body) {
  const db = env.DB
  const old = await sessionKey(req)
  if (route === 'logout') {
    const cookies: string[] = [sessionCookie(req, '', 0)]
    if (old) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(old).run()
    if (signInStatus(env).on) {
      const better = authFor(req, env)
      const out = await better.api
        .signOut({ headers: req.headers, asResponse: true })
        .catch(() => null)
      if (out) {
        const set = out.headers.getSetCookie()
        if (set.length) cookies.push(...set)
        else cookies.push(...clearBetterCookies(req))
      } else {
        cookies.push(...clearBetterCookies(req))
      }
    }
    return { user: null as User | null, cookies }
  }
  if (route === 'signup') {
    throw new RequestError(
      410,
      'Password signup has been replaced by one-tap email links and passkeys.',
    )
  }
  if (route === 'recover') {
    await throttle(db, req, 'auth', 45)
    return recover(env, req, body, old)
  }
  const resolved = await resolveSession(env, req)
  const current = resolved?.user ?? null
  if (route === 'guest' && current) {
    return { user: current, cookies: resolved?.setCookies ?? [] }
  }
  await throttle(db, req, 'auth', 45)

  if (route === 'guest') {
    const user: User = {
      id: crypto.randomUUID(),
      name: 'Mage #' + nonce().slice(0, 8).toUpperCase(),
      guest: true,
      hasRecovery: false,
      hasPassword: false,
      email: null,
      authUserId: null,
    }
    await db
      .prepare('INSERT INTO accounts(id,name,created) VALUES(?,?,?)')
      .bind(user.id, user.name, Date.now())
      .run()
    const raw = nonce()
    const now = Date.now()
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').bind(old, now),
      db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
      db
        .prepare('INSERT INTO sessions(digest,user_id,expires) VALUES(?,?,?)')
        .bind(await digest(raw), user.id, now + 30 * day),
    ])
    return { user, cookies: [sessionCookie(req, raw)] }
  }

  // Legacy password sign-in (`route === 'login'`) for existing account holders.
  const { user, stored, created } = await verifyPassword(db, body)

  // If the browser currently holds a guest seat, claim its seats & saved worlds!
  if (current?.guest && current.id !== user.id) {
    await claimGuestIntoAccount(db, current.id, user.id, user.name)
  }

  const now = Date.now()
  if (signInStatus(env).on) {
    // Re-verify password didn't change concurrently while linking Better Auth.
    const stillValid = await db
      .prepare('SELECT 1 FROM accounts WHERE id=? AND password=?')
      .bind(user.id, stored)
      .first()
    if (!stillValid) throw new RequestError(401, 'Your credentials changed. Please sign in again.')

    const authUserId = await ensureBetterUserForLegacyAccount(db, {
      id: user.id,
      name: user.name,
      created,
      auth_user_id: user.authUserId,
    })
    user.authUserId = authUserId
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').bind(old, now),
      db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
    ])
    const betterCookie = await issueBetterSession(authFor(req, env), authUserId)
    const cookies = [betterCookie]
    if (old) cookies.push(sessionCookie(req, '', 0))
    return { user, cookies }
  }

  // Fallback when BETTER_AUTH_SECRET is absent (legacy test harnesses).
  const raw = nonce()
  const [, , issued] = await db.batch([
    db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').bind(old, now),
    db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
    db
      .prepare(
        'INSERT INTO sessions(digest,user_id,expires) SELECT ?,id,? FROM accounts WHERE id=? AND password IS ?',
      )
      .bind(await digest(raw), now + 30 * day, user.id, stored),
  ])
  if (issued.meta.changes !== 1) {
    throw new RequestError(401, 'Your credentials changed. Please sign in again.')
  }
  return { user, cookies: [sessionCookie(req, raw)] }
}
