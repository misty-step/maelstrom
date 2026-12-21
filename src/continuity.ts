// Account continuity: seamlessly maps Better Auth users onto Maelstrom's
// canonical accounts table, promotes guests in-place or merges guest seats and
// saved libraries into returning accounts, preserves legacy studio_hosts email
// aliases, and handles one-tap email attachment for existing accounts.
import type { Room } from './engine'
import { digest, nonce, RequestError, sessionCookie, sessionKey, throttle, type User } from './auth'
import {
  authFor,
  issueBetterSession,
  LEGACY_DOMAIN,
  linkEmailMail,
  realEmail,
  sendEmail,
  signInStatus,
  type AuthEnv,
} from './betterAuth'

const NAME_RE = /^[a-zA-Z0-9 _-]{3,24}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function normalizeDisplayName(raw: string): string {
  return raw.trim().replace(/ +/g, ' ')
}

export function validDisplayName(name: string): boolean {
  return NAME_RE.test(name) && /[a-zA-Z0-9]/.test(name)
}

function candidateName(betterName: string | null | undefined, email: string | null): string {
  const raw =
    (betterName && betterName.trim()) ||
    (email ? email.split('@')[0] : '') ||
    'Player ' + nonce().slice(0, 6).toUpperCase()
  const cleaned = raw
    .replace(/[^a-zA-Z0-9 _-]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, 24)
  if (validDisplayName(cleaned)) return cleaned
  return 'Player ' + nonce().slice(0, 6).toUpperCase()
}

async function allocateUniqueName(db: D1Database, base: string, excludeId?: string): Promise<string> {
  const stem = base.slice(0, 19).trim() || 'Player'
  for (let i = 0; i < 24; i++) {
    const attempt = i === 0 ? base : `${stem} ${i + 1}`
    if (!validDisplayName(attempt)) continue
    const taken = await db
      .prepare('SELECT id FROM accounts WHERE name=?')
      .bind(attempt)
      .first<{ id: string }>()
    if (!taken || taken.id === excludeId) return attempt
  }
  return 'Mage ' + nonce().slice(0, 8).toUpperCase()
}

function replaceExactId(value: unknown, fromId: string, toId: string): unknown {
  if (value === fromId) return toId
  if (Array.isArray(value)) return value.map((item) => replaceExactId(item, fromId, toId))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const nextKey = k === fromId ? toId : k
      out[nextKey] = replaceExactId(v, fromId, toId)
    }
    return out
  }
  return value
}

/** Rewrite every reference to `fromId` (a UUID guest account ID) inside a
 * room's serialized state JSON into `toId`. Covers players, host, champion,
 * bracket, classic duels, Bell duels, card owners, stack controllers and logs. */
export function rewriteSeatInRoom(room: Room, fromId: string, toId: string, toName?: string): Room {
  const rewritten = replaceExactId(room, fromId, toId) as Room
  if (toName) {
    for (const p of rewritten.players) {
      if (p.id === toId) p.name = toName
    }
    for (const d of rewritten.duels ?? []) {
      for (const side of d.sides) if (side.id === toId) side.name = toName
    }
    for (const bd of rewritten.bellDuels ?? []) {
      for (const side of bd.sides) if (side.id === toId) side.name = toName
    }
  }
  return rewritten
}

/** Transfer a guest account's saved library and non-conflicting room seats into
 * an existing saved account. Never touches saved accounts as a source. */
export async function claimGuestIntoAccount(
  db: D1Database,
  guestId: string,
  targetId: string,
  targetName: string,
): Promise<{ worldsClaimed: number; seatsClaimed: number }> {
  if (guestId === targetId) return { worldsClaimed: 0, seatsClaimed: 0 }
  const guestRow = await db
    .prepare('SELECT id FROM accounts WHERE id=? AND password IS NULL AND auth_user_id IS NULL')
    .bind(guestId)
    .first<{ id: string }>()
  if (!guestRow) return { worldsClaimed: 0, seatsClaimed: 0 }

  // 1. Transfer saved worlds in `library` (preserving earliest/existing timestamps).
  const [copied] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO library(user_id, world_id, created)
         SELECT ?, world_id, created FROM library WHERE user_id=?`,
      )
      .bind(targetId, guestId),
    db.prepare('DELETE FROM library WHERE user_id=?').bind(guestId),
  ])
  const worldsClaimed = copied.meta.changes ?? 0

  // 2. Transfer every room seat where targetId is NOT already seated.
  const seatRows = await db
    .prepare(
      `SELECT s.code FROM seats s
       WHERE s.user_id=?
         AND NOT EXISTS (SELECT 1 FROM seats other WHERE other.code=s.code AND other.user_id=?)`,
    )
    .bind(guestId, targetId)
    .all<{ code: string }>()

  let seatsClaimed = 0
  for (const { code } of seatRows.results) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await db
        .prepare('SELECT version, state, setup FROM rooms WHERE code=?')
        .bind(code)
        .first<{ version: number; state: string; setup: string }>()
      if (!row) break
      const conflict = await db
        .prepare('SELECT 1 FROM seats WHERE code=? AND user_id=?')
        .bind(code, targetId)
        .first()
      if (conflict) break

      const room = rewriteSeatInRoom(JSON.parse(row.state) as Room, guestId, targetId, targetName)
      const setup = JSON.parse(row.setup) as Record<string, unknown>
      if (setup.sourceOwner === guestId) setup.sourceOwner = targetId
      const sponsor = setup.sponsor as { owner?: string } | undefined
      if (sponsor && sponsor.owner === guestId) sponsor.owner = targetId

      const [updatedRoom] = await db.batch([
        db
          .prepare('UPDATE rooms SET state=?, setup=?, version=version+1, updated=? WHERE code=? AND version=?')
          .bind(JSON.stringify(room), JSON.stringify(setup), Date.now(), code, row.version),
        db
          .prepare(
            `UPDATE seats SET user_id=?
             WHERE code=? AND user_id=?
               AND EXISTS (SELECT 1 FROM rooms WHERE code=? AND version=?)`,
          )
          .bind(targetId, code, guestId, code, row.version + 1),
      ])
      if (updatedRoom.meta.changes === 1) {
        seatsClaimed++
        break
      }
    }
  }

  // 3. Revoke guest sessions so the guest cookie no longer re-authenticates.
  await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(guestId).run()
  return { worldsClaimed, seatsClaimed }
}

/** Ensure a legacy account row has a corresponding Better Auth "user" row. */
export async function ensureBetterUserForLegacyAccount(
  db: D1Database,
  account: { id: string; name: string; created?: number; auth_user_id?: string | null },
): Promise<string> {
  if (account.auth_user_id) {
    const exists = await db
      .prepare('SELECT id FROM "user" WHERE id=?')
      .bind(account.auth_user_id)
      .first<{ id: string }>()
    if (exists) return account.auth_user_id
  }
  const existingUser = await db
    .prepare('SELECT id FROM "user" WHERE id=?')
    .bind(account.id)
    .first<{ id: string }>()
  if (!existingUser) {
    const iso = new Date(account.created ?? Date.now()).toISOString()
    await db
      .prepare(
        `INSERT OR IGNORE INTO "user" ("id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt")
         VALUES (?, ?, ?, 0, NULL, ?, ?)`,
      )
      .bind(account.id, account.name, account.id.toLowerCase() + LEGACY_DOMAIN, iso, iso)
      .run()
  }
  await db
    .prepare('UPDATE accounts SET auth_user_id=? WHERE id=? AND auth_user_id IS NULL')
    .bind(account.id, account.id)
    .run()
  return account.id
}

export type ResolvedSession = {
  user: User
  sessionDigest: string
  expires: number
  source: 'better' | 'legacy'
  /** Optional Set-Cookie headers (e.g. clearing a claimed guest cookie or upgrading a legacy cookie). */
  setCookies: string[]
}

async function readGuestFromCookie(db: D1Database, req: Request) {
  const key = await sessionKey(req)
  if (!key) return null
  const row = await db
    .prepare(
      `SELECT a.id, a.name
       FROM sessions s JOIN accounts a ON s.user_id=a.id
       WHERE s.digest=? AND s.expires>? AND a.password IS NULL AND a.auth_user_id IS NULL`,
    )
    .bind(key, Date.now())
    .first<{ id: string; name: string }>()
  return row ? { ...row, key } : null
}

/** Resolve the authenticated player from either Better Auth (preferred) or a
 * legacy session cookie (guests and pre-migration saved sessions). Automatically
 * links new Better Auth users, honors studio_hosts aliases, and claims guest
 * seats and saved worlds when a guest signs in. */
export async function resolveSession(env: AuthEnv, req: Request): Promise<ResolvedSession | null> {
  const db = env.DB
  const caps = signInStatus(env)
  const setCookies: string[] = []

  if (caps.on) {
    const better = authFor(req, env)
    // Better Auth renews a session by extending the row and re-issuing the
    // cookie. Only /api/me returns cookies for that, so no other route may renew.
    const renews = new URL(req.url).pathname === '/api/me'
    const got = await better.api
      .getSession({ headers: req.headers, query: { disableRefresh: !renews }, returnHeaders: true })
      .catch(() => null)
    const found = got?.response
    if (found?.user && found?.session) {
      if (renews) setCookies.push(...got!.headers.getSetCookie())
      let betterUser = found.user
      const betterSession = found.session
      const guest = await readGuestFromCookie(db, req)

      let account = await db
        .prepare(
          `SELECT id, name, password IS NOT NULL AS hasPassword,
                  recovery_digest IS NOT NULL AS hasRecovery, auth_user_id
           FROM accounts WHERE auth_user_id=?`,
        )
        .bind(betterUser.id)
        .first<{
          id: string
          name: string
          hasPassword: number
          hasRecovery: number
          auth_user_id: string | null
        }>()

      // Continuity for legacy studio_hosts aliases: if a verified email matches an
      // existing legacy alias_digest, attach this verified email to that existing
      // account instead of creating a split-brain duplicate account.
      const verifiedEmail = betterUser.emailVerified ? realEmail(betterUser.email) : null
      if (!account && verifiedEmail) {
        const aliasDigest = await digest(verifiedEmail.trim().toLowerCase())
        const aliased = await db
          .prepare(
            `SELECT a.id, a.name, a.password IS NOT NULL AS hasPassword,
                    a.recovery_digest IS NOT NULL AS hasRecovery, a.auth_user_id, u.email AS currentEmail
             FROM studio_hosts sh
             JOIN accounts a ON a.id = sh.user_id
             LEFT JOIN "user" u ON u.id = a.auth_user_id
             WHERE sh.alias_digest=?`,
          )
          .bind(aliasDigest)
          .first<{
            id: string
            name: string
            hasPassword: number
            hasRecovery: number
            auth_user_id: string | null
            currentEmail: string | null
          }>()
        if (aliased && (!aliased.auth_user_id || !realEmail(aliased.currentEmail))) {
          const targetAuthId = await ensureBetterUserForLegacyAccount(db, aliased)
          if (targetAuthId !== betterUser.id) {
            const iso = new Date().toISOString()
            // Move the active session and verified email onto the existing account's
            // Better Auth user row and remove the temporary duplicate user row.
            await db.batch([
              db.prepare('UPDATE "session" SET "userId"=? WHERE "userId"=?').bind(targetAuthId, betterUser.id),
              db.prepare('UPDATE "account" SET "userId"=? WHERE "userId"=?').bind(targetAuthId, betterUser.id),
              db.prepare('UPDATE "passkey" SET "userId"=? WHERE "userId"=?').bind(targetAuthId, betterUser.id),
              db.prepare('UPDATE "apikey" SET "referenceId"=? WHERE "referenceId"=?').bind(targetAuthId, betterUser.id),
              db.prepare('DELETE FROM "user" WHERE "id"=?').bind(betterUser.id),
              db
                .prepare('UPDATE "user" SET "email"=?, "emailVerified"=1, "updatedAt"=? WHERE "id"=?')
                .bind(verifiedEmail, iso, targetAuthId),
            ])
            betterUser = { ...betterUser, id: targetAuthId, email: verifiedEmail, emailVerified: true }
          }
          account = {
            id: aliased.id,
            name: aliased.name,
            hasPassword: aliased.hasPassword,
            hasRecovery: aliased.hasRecovery,
            auth_user_id: targetAuthId,
          }
        }
      }

      if (!account) {
        // Brand-new Better Auth user! If the browser holds a guest cookie,
        // promote that guest account IN-PLACE so every seat, live room and
        // saved world stays attached to the exact same account ID.
        if (guest) {
          const emailAddr = realEmail(betterUser.email)
          const preferred =
            guest.name.startsWith('Mage #') && (betterUser.name?.trim() || emailAddr)
              ? await allocateUniqueName(db, candidateName(betterUser.name, emailAddr), guest.id)
              : guest.name
          const [promoted] = await db.batch([
            db
              .prepare(
                `UPDATE accounts SET auth_user_id=?, name=?
                 WHERE id=? AND password IS NULL AND auth_user_id IS NULL`,
              )
              .bind(betterUser.id, preferred, guest.id),
            db.prepare('DELETE FROM sessions WHERE digest=? OR user_id=?').bind(guest.key, guest.id),
            db
              .prepare('UPDATE "user" SET "name"=?, "updatedAt"=? WHERE "id"=?')
              .bind(preferred, new Date().toISOString(), betterUser.id),
            db
              .prepare(
                `INSERT INTO product_events(event)
                 SELECT 'guest_saved' FROM accounts WHERE id=? AND auth_user_id=?`,
              )
              .bind(guest.id, betterUser.id),
          ])
          if (promoted.meta.changes === 1) {
            setCookies.push(sessionCookie(req, '', 0))
            account = {
              id: guest.id,
              name: preferred,
              hasPassword: 0,
              hasRecovery: 0,
              auth_user_id: betterUser.id,
            }
          }
        }

        if (!account) {
          // Create a brand-new Maelstrom account row linked to this Better Auth user.
          const emailAddr = realEmail(betterUser.email)
          const displayName = await allocateUniqueName(db, candidateName(betterUser.name, emailAddr))
          await db.batch([
            db
              .prepare(
                `INSERT OR IGNORE INTO accounts(id, name, password, created, auth_user_id)
                 VALUES (?, ?, NULL, ?, ?)`,
              )
              .bind(betterUser.id, displayName, Date.now(), betterUser.id),
            db
              .prepare('UPDATE "user" SET "name"=?, "updatedAt"=? WHERE "id"=?')
              .bind(displayName, new Date().toISOString(), betterUser.id),
            db
              .prepare(
                `INSERT INTO product_events(event)
                 SELECT 'account_created' FROM accounts WHERE auth_user_id=?`,
              )
              .bind(betterUser.id),
          ])
          account = await db
            .prepare(
              `SELECT id, name, password IS NOT NULL AS hasPassword,
                      recovery_digest IS NOT NULL AS hasRecovery, auth_user_id
               FROM accounts WHERE auth_user_id=?`,
            )
            .bind(betterUser.id)
            .first<{
              id: string
              name: string
              hasPassword: number
              hasRecovery: number
              auth_user_id: string | null
            }>()
        }
      } else if (guest && guest.id !== account.id) {
        // Returning player who played as a guest before signing into their
        // existing saved account: merge guest library and non-conflicting seats.
        await claimGuestIntoAccount(db, guest.id, account.id, account.name)
        setCookies.push(sessionCookie(req, '', 0))
      }

      if (account) {
        return {
          user: {
            id: account.id,
            name: account.name,
            guest: false,
            hasRecovery: !!account.hasRecovery,
            email: realEmail(betterUser.email),
            hasPassword: !!account.hasPassword,
            authUserId: betterUser.id,
          },
          sessionDigest: await digest('ba:' + betterSession.token),
          expires: new Date(betterSession.expiresAt).getTime(),
          source: 'better',
          setCookies,
        }
      }
    }
  }

  // Fallback to legacy sessions table (instant guests + pre-migration saved sessions).
  const key = await sessionKey(req)
  if (!key) return null
  const row = await db
    .prepare(
      `SELECT a.id, a.name, a.created, a.password IS NOT NULL AS hasPassword,
              a.recovery_digest IS NOT NULL AS hasRecovery, a.auth_user_id,
              u.email AS authEmail, s.expires
       FROM sessions s
       JOIN accounts a ON s.user_id = a.id
       LEFT JOIN "user" u ON u.id = a.auth_user_id
       WHERE s.digest = ? AND s.expires > ?`,
    )
    .bind(key, Date.now())
    .first<{
      id: string
      name: string
      created: number
      hasPassword: number
      hasRecovery: number
      auth_user_id: string | null
      authEmail: string | null
      expires: number
    }>()
  if (!row) return null
  const isGuest = !row.hasPassword && !row.auth_user_id
  let authUserId = row.auth_user_id

  // Seamlessly upgrade an active pre-migration saved session into a real Better
  // Auth session on read so passkeys and personal API keys work with zero lockout.
  if (!isGuest && caps.on && new URL(req.url).pathname === '/api/me') {
    authUserId = await ensureBetterUserForLegacyAccount(db, row)
    const better = authFor(req, env)
    setCookies.push(await issueBetterSession(better, authUserId))
  }

  return {
    user: {
      id: row.id,
      name: row.name,
      guest: isGuest,
      hasRecovery: !!row.hasRecovery,
      email: realEmail(row.authEmail),
      hasPassword: !!row.hasPassword,
      authUserId,
    },
    sessionDigest: key,
    expires: row.expires,
    source: 'legacy',
    setCookies,
  }
}

/** Update a signed-in player's display name (synced across accounts and Better Auth user). */
export async function updateDisplayName(db: D1Database, user: User, rawName: unknown): Promise<string> {
  if (user.guest) throw new RequestError(403, 'Sign in before changing your player name.')
  if (typeof rawName !== 'string') throw new RequestError(400, 'Enter a player name.')
  const name = normalizeDisplayName(rawName)
  if (!validDisplayName(name)) {
    throw new RequestError(400, 'Use 3–24 letters, numbers, spaces, underscores or dashes for your name.')
  }
  const taken = await db.prepare('SELECT id FROM accounts WHERE name=?').bind(name).first<{ id: string }>()
  if (taken && taken.id !== user.id) {
    throw new RequestError(409, 'That player name is already taken. Try another.')
  }
  const stmts = [db.prepare('UPDATE accounts SET name=? WHERE id=?').bind(name, user.id)]
  if (user.authUserId) {
    stmts.push(
      db
        .prepare('UPDATE "user" SET "name"=?, "updatedAt"=? WHERE "id"=?')
        .bind(name, new Date().toISOString(), user.authUserId),
    )
  }
  await db.batch(stmts)
  return name
}

/** Send a one-tap verification link to attach a real email to an existing
 * saved account (e.g. a passkey-only or legacy password account). */
export async function startLinkEmail(env: AuthEnv, req: Request, user: User, rawEmail: unknown) {
  if (user.guest) throw new RequestError(403, 'Sign in first to add an email address.')
  if (!signInStatus(env).email) {
    throw new RequestError(503, 'Email sign-in is not configured on this server.')
  }
  await throttle(env.DB, req, 'link-email', 6)
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : ''
  if (!EMAIL_RE.test(email) || email.length > 254 || !realEmail(email)) {
    throw new RequestError(400, 'Enter a valid email address.')
  }
  const authUserId = await ensureBetterUserForLegacyAccount(env.DB, {
    id: user.id,
    name: user.name,
    auth_user_id: user.authUserId,
  })
  const existing = await env.DB.prepare('SELECT id FROM "user" WHERE lower(email)=?')
    .bind(email)
    .first<{ id: string }>()
  if (existing && existing.id !== authUserId) {
    throw new RequestError(409, 'That email is already linked to another Maelstrom account.')
  }
  const rawToken = nonce()
  const tokenHash = await digest('link-email:' + rawToken)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 10 * 60_000)
  await env.DB.prepare(
    `INSERT INTO "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
     VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      'link-email:' + tokenHash,
      JSON.stringify({ accountId: user.id, authUserId, email }),
      expiresAt.toISOString(),
      now.toISOString(),
      now.toISOString(),
    )
    .run()

  const origin = env.ORIGIN || new URL(req.url).origin
  const link = `${origin}/api/account/email/verify?token=${encodeURIComponent(rawToken)}`
  await sendEmail(env, linkEmailMail(email, link))
  return { ok: true, email }
}

/** Verify a one-tap link-email token, attach the email to the existing account,
 * mint a Better Auth session, and redirect back to Settings. */
export async function verifyLinkEmail(env: AuthEnv, req: Request): Promise<Response> {
  const url = new URL(req.url)
  const origin = env.ORIGIN || url.origin
  const rawToken = url.searchParams.get('token') ?? ''
  const redirect = (query: string, cookies: string[] = []) => {
    const headers = new Headers({ location: `${origin}/settings?${query}`, 'cache-control': 'no-store' })
    for (const c of cookies) headers.append('set-cookie', c)
    return new Response(null, { status: 302, headers })
  }
  if (!/^[a-f0-9]{64}$/.test(rawToken)) return redirect('sign-in-error=invalid')

  const tokenHash = await digest('link-email:' + rawToken)
  // Consume atomically so the token works at most once even under races.
  const consumed = await env.DB.prepare(
    `DELETE FROM "verification"
     WHERE "identifier"=? AND "expiresAt" > ?
     RETURNING "value"`,
  )
    .bind('link-email:' + tokenHash, new Date().toISOString())
    .first<{ value: string }>()
  if (!consumed) return redirect('sign-in-error=expired')

  const payload = JSON.parse(consumed.value) as { accountId: string; authUserId: string; email: string }
  const clash = await env.DB.prepare('SELECT id FROM "user" WHERE lower(email)=? AND id!=?')
    .bind(payload.email, payload.authUserId)
    .first<{ id: string }>()
  if (clash) return redirect('sign-in-error=taken')

  await env.DB.prepare(
    'UPDATE "user" SET "email"=?, "emailVerified"=1, "updatedAt"=? WHERE "id"=?',
  )
    .bind(payload.email, new Date().toISOString(), payload.authUserId)
    .run()

  const cookies: string[] = []
  if (signInStatus(env).on) {
    cookies.push(await issueBetterSession(authFor(req, env), payload.authUserId))
  }
  return redirect('email-linked=1', cookies)
}
