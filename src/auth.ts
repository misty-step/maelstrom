type NativeCrypto = SubtleCrypto & { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }

export type User = { id: string; name: string; guest: boolean; hasRecovery: boolean }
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

export async function currentUser(db: D1Database, req: Request): Promise<User | null> {
  const key = await sessionKey(req)
  if (!key) return null
  const row = await db
    .prepare(
      `SELECT a.id, a.name, a.password IS NULL AS guest, a.recovery_digest IS NOT NULL AS hasRecovery
     FROM sessions s JOIN accounts a ON s.user_id=a.id WHERE s.digest=? AND s.expires>?`,
    )
    .bind(key, Date.now())
    .first<{ id: string; name: string; guest: number; hasRecovery: number }>()
  return row ? { ...row, guest: !!row.guest, hasRecovery: !!row.hasRecovery } : null
}

// Workers Web Crypto caps a single PBKDF2 operation at 100k iterations.
// Include the version in each record to allow future upgrades on sign-in.
async function credential(password: string, salt: string) {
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

function validate(body: Body) {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/ +/g, ' ') : ''
  if (!/^[a-zA-Z0-9 _-]{3,24}$/.test(name) || !/[a-zA-Z0-9]/.test(name)) {
    throw new RequestError(400, 'Use 3–24 letters, numbers, spaces, underscores or dashes for your name.')
  }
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
      'SELECT id,name,password,recovery_digest IS NOT NULL AS hasRecovery FROM accounts WHERE name=?',
    )
    .bind(name)
    .first<{ id: string; name: string; password: string | null; hasRecovery: number }>()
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
  return { user: { id: row.id, name: row.name, guest: false, hasRecovery: !!row.hasRecovery }, stored }
}

export async function recoveryCode(db: D1Database, req: Request, body: Body, user: User) {
  if (user.guest) throw new RequestError(403, 'Save your account before creating a recovery code.')
  await throttle(db, req, 'auth', 45)
  const { stored } = await verifyPassword(db, { name: user.name, password: body.password }, true)
  // 150 random bits, grouped for transcription. Each new issue replaces the previous digest.
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const code = Array.from(crypto.getRandomValues(new Uint8Array(30)), (b) => alphabet[b % 32]).join('')
  const result = await db
    .prepare(
      `UPDATE accounts SET recovery_digest=? WHERE id=? AND password=?
     AND EXISTS (SELECT 1 FROM sessions WHERE user_id=accounts.id AND digest=? AND expires>?)`,
    )
    .bind(await digest(code), user.id, stored, await sessionKey(req), Date.now())
    .run()
  if (result.meta.changes !== 1) throw new RequestError(401, 'Please sign in again.')
  return { code: code.match(/.{5}/g)!.join('-') }
}

async function recover(db: D1Database, req: Request, body: Body, old: string | null) {
  const { name, password } = validate(body)
  const failed = () => new RequestError(401, 'That name and recovery code do not match.')
  const code = typeof body.code === 'string' ? body.code.toUpperCase().replace(/[\s-]/g, '') : ''
  if (!/^[A-HJ-NP-Z2-9]{30}$/.test(code)) throw failed()
  if (!(await reserve(db, 'recover:' + name.toLowerCase(), 10, 300_000))) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
  const stored = await credential(password, nonce())
  const raw = nonce()
  // The freshly salted password identifies only this successful update. A competing
  // redemption cannot invalidate the winning session or obtain a second one.
  const [changed] = await db.batch<{ id: string; name: string }>([
    db
      .prepare(
        `UPDATE accounts SET password=?,recovery_digest=NULL
      WHERE name=? AND recovery_digest=? RETURNING id,name`,
      )
      .bind(stored, name, await digest(code)),
    db
      .prepare(
        `DELETE FROM sessions WHERE (digest=? OR user_id=(SELECT id FROM accounts WHERE name=?))
      AND EXISTS (SELECT 1 FROM accounts WHERE name=? AND password=?)`,
      )
      .bind(old, name, name, stored),
    db
      .prepare(
        `INSERT INTO sessions(digest,user_id,expires)
      SELECT ?,id,? FROM accounts WHERE name=? AND password=?`,
      )
      .bind(await digest(raw), Date.now() + 30 * day, name, stored),
    db
      .prepare(
        `UPDATE studio_hosts SET connection=NULL WHERE user_id IN
      (SELECT id FROM accounts WHERE name=? AND password=?)`,
      )
      .bind(name, stored),
    db
      .prepare('DELETE FROM passkeys WHERE user_id=(SELECT id FROM accounts WHERE name=? AND password=?)')
      .bind(name, stored),
    db
      .prepare(
        'DELETE FROM passkey_challenges WHERE owner=(SELECT id FROM accounts WHERE name=? AND password=?)',
      )
      .bind(name, stored),
  ])
  const row = changed.results[0]
  if (!row) throw failed()
  return {
    user: { id: row.id, name: row.name, guest: false, hasRecovery: false },
    cookie: sessionCookie(req, raw),
  }
}

async function register(db: D1Database, body: Body, guest: User | null) {
  if (guest && !guest.guest) throw new RequestError(409, 'Sign out to create another account.')
  const { name, password } = validate(body)
  const stored = await credential(password, nonce())
  const id = guest?.id ?? crypto.randomUUID()
  const write = guest
    ? db
        .prepare('UPDATE OR IGNORE accounts SET name=?,password=? WHERE id=? AND password IS NULL')
        .bind(name, stored, id)
    : db
        .prepare('INSERT OR IGNORE INTO accounts(id,name,password,created) VALUES(?,?,?,?)')
        .bind(id, name, stored, Date.now())
  const [saved] = await db.batch([
    write,
    db
      .prepare('INSERT INTO product_events(event) SELECT ? FROM accounts WHERE id=? AND password=?')
      .bind(guest ? 'guest_saved' : 'account_created', id, stored),
  ])
  if (saved.meta.changes !== 1) {
    throw new RequestError(409, 'That name is taken. Try a different name.')
  }
  return { user: { id, name, guest: false, hasRecovery: false }, stored }
}

export async function authenticate(db: D1Database, req: Request, route: string, body: Body) {
  const old = await sessionKey(req)
  if (route === 'logout') {
    if (old) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(old).run()
    return { user: null, cookie: sessionCookie(req, '', 0) }
  }
  if (route === 'recover') {
    await throttle(db, req, 'auth', 45)
    return recover(db, req, body, old)
  }
  const current = await currentUser(db, req)
  if (route === 'guest' && current) return { user: current }
  await throttle(db, req, 'auth', 45)
  let user: User
  let stored: string | null = null
  if (route === 'guest') {
    user = {
      id: crypto.randomUUID(),
      name: 'Mage #' + nonce().slice(0, 8).toUpperCase(),
      guest: true,
      hasRecovery: false,
    }
    await db
      .prepare('INSERT INTO accounts(id,name,created) VALUES(?,?,?)')
      .bind(user.id, user.name, Date.now())
      .run()
  } else {
    const result = route === 'signup' ? await register(db, body, current) : await verifyPassword(db, body)
    user = result.user
    stored = result.stored
  }

  const raw = nonce()
  const now = Date.now()
  const [, , issued] = await db.batch([
    db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').bind(old, now),
    db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
    // A password reset may have finished while this login was verifying the old password.
    db
      .prepare(
        'INSERT INTO sessions(digest,user_id,expires) SELECT ?,id,? FROM accounts WHERE id=? AND password IS ?',
      )
      .bind(await digest(raw), now + 30 * day, user.id, stored),
  ])
  if (issued.meta.changes !== 1)
    throw new RequestError(401, 'Your credentials changed. Please sign in again.')
  return { user, cookie: sessionCookie(req, raw) }
}
