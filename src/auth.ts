type NativeCrypto = SubtleCrypto & { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean }

export type User = { id: string; name: string; guest: boolean }
export type Body = Record<string, unknown>
export class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const day = 86_400_000
const enc = new TextEncoder()
function hex(data: ArrayBuffer) {
  return Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('')
}
function nonce() {
  return hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
}
async function digest(input: string) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(input)))
}

// A fixed window with a single conditional SQL write, shared across worker instances.
export async function reserve(db: D1Database, key: string, limit: number, windowMs = day) {
  const expires = (Math.floor(Date.now() / windowMs) + 1) * windowMs
  const { meta } = await db.prepare(
    `INSERT INTO budgets(key, used, expires) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET used=used+1 WHERE used<?`
  ).bind(await digest(expires + ':' + key), expires, limit).run()
  return meta.changes === 1
}

export async function throttle(db: D1Database, req: Request, group: string, limit: number) {
  const address = req.headers.get('cf-connecting-ip') ?? 'local'
  if (!await reserve(db, group + ':' + address, limit, 300_000)) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
}

function sessionCookie(req: Request, value: string, lifetime = 30 * day) {
  const secure = new URL(req.url).protocol === 'https:'
  const name = secure ? '__Host-wildmagic' : 'wm_local'
  return name + '=' + value + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
    Math.floor(lifetime / 1000) + (secure ? '; Secure' : '')
}

async function sessionKey(req: Request) {
  const name = new URL(req.url).protocol === 'https:' ? '__Host-wildmagic=' : 'wm_local='
  const value = (req.headers.get('cookie') || '').split(';').map(c => c.trim())
    .find(c => c.startsWith(name))?.slice(name.length)
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null
}

export async function currentUser(db: D1Database, req: Request): Promise<User | null> {
  const key = await sessionKey(req)
  if (!key) return null
  const row = await db.prepare(
    `SELECT a.id, a.name, a.password IS NULL AS guest
     FROM sessions s JOIN accounts a ON s.user_id=a.id WHERE s.digest=? AND s.expires>?`
  ).bind(key, Date.now()).first<{ id: string; name: string; guest: number }>()
  return row ? { id: row.id, name: row.name, guest: !!row.guest } : null
}

// Workers Web Crypto caps a single PBKDF2 operation at 100k iterations.
// Include the version in each record to allow future upgrades on sign-in.
async function credential(password: string, salt: string) {
  let material: BufferSource = enc.encode(password)
  for (let pass = 0; pass < 3; pass++) {
    const key = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits'])
    material = await crypto.subtle.deriveBits({
      name: 'PBKDF2', hash: 'SHA-512', iterations: 100_000, salt: enc.encode(salt + ':' + pass)
    }, key, 256)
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

async function signIn(db: D1Database, body: Body) {
  const { name, password } = validate(body)
  if (!await reserve(db, 'signin:' + name.toLowerCase(), 12, 300_000)) {
    throw new RequestError(429, 'Too many attempts. Wait a few minutes, then try again.')
  }
  const row = await db.prepare('SELECT id,name,password FROM accounts WHERE name=?')
    .bind(name).first<{ id: string; name: string; password: string | null }>()
  // Do the expensive work for an unknown player too.
  const stored = row?.password || ''
  const candidate = await credential(password, stored.split(':')[1] || nonce())
  if (!row || !stored || !(crypto.subtle as NativeCrypto).timingSafeEqual(enc.encode(candidate), enc.encode(stored))) {
    throw new RequestError(401, 'That name and password do not match.')
  }
  return { id: row.id, name: row.name, guest: false }
}

async function register(db: D1Database, body: Body, guest: User | null): Promise<User> {
  if (guest && !guest.guest) throw new RequestError(409, 'Sign out to create another account.')
  const { name, password } = validate(body)
  const stored = await credential(password, nonce())
  const id = guest?.id ?? crypto.randomUUID()
  const write = guest
    ? db.prepare('UPDATE OR IGNORE accounts SET name=?,password=? WHERE id=? AND password IS NULL')
      .bind(name, stored, id)
    : db.prepare('INSERT OR IGNORE INTO accounts(id,name,password,created) VALUES(?,?,?,?)')
      .bind(id, name, stored, Date.now())
  if ((await write.run()).meta.changes !== 1) {
    throw new RequestError(409, 'That name is taken. Try a different name.')
  }
  return { id, name, guest: false }
}

export async function authenticate(db: D1Database, req: Request, route: string, body: Body) {
  const old = await sessionKey(req)
  if (route === 'logout') {
    if (old) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(old).run()
    return { user: null, cookie: sessionCookie(req, '', 0) }
  }
  const current = await currentUser(db, req)
  if (route === 'guest' && current) return { user: current }
  await throttle(db, req, 'auth', 45)
  let user: User
  if (route === 'guest') {
    user = { id: crypto.randomUUID(), name: 'Mage #' + nonce().slice(0, 8).toUpperCase(), guest: true }
    await db.prepare('INSERT INTO accounts(id,name,created) VALUES(?,?,?)')
      .bind(user.id, user.name, Date.now()).run()
  } else {
    user = route === 'signup' ? await register(db, body, current) : await signIn(db, body)
  }

  const raw = nonce()
  const now = Date.now()
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE digest=? OR expires<=?').bind(old, now),
    db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
    db.prepare('INSERT INTO sessions(digest,user_id,expires) VALUES(?,?,?)')
      .bind(await digest(raw), user.id, now + 30 * day)
  ])
  return { user, cookie: sessionCookie(req, raw) }
}
