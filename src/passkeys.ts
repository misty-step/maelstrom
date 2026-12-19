// Passkey management and legacy WebAuthn login continuity.
// New passkey enrollment and sign-in run through Better Auth (@better-auth/passkey)
// at /api/auth/passkey/*. This module lists and revokes passkeys across both
// Better Auth's "passkey" table and legacy `passkeys`, and preserves legacy
// /api/passkeys/login/* endpoints for any open tabs during rollout.
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import {
  digest,
  legacyCurrentUser,
  nonce,
  RequestError,
  sessionCookie,
  sessionKey,
  throttle,
  type Body,
  type User,
} from './auth'
import { authFor, issueBetterSession, signInStatus, type AuthEnv } from './betterAuth'
import { ensureBetterUserForLegacyAccount } from './continuity'

const expired = () => new RequestError(401, 'Passkey verification failed or expired. Please try again.')
const lifetime = 300_000

export type PasskeySummary = {
  id: string
  name: string | null
  created: number
  deviceType: string
  backedUp: boolean
}

function relyingParty(req: Request) {
  const { origin, hostname } = new URL(req.url)
  const local = ['localhost', '127.0.0.1'].includes(hostname)
  if (
    (origin !== 'https://maelstrom.mistystep.io' && !local) ||
    (req.method === 'POST' && req.headers.get('origin') !== origin)
  ) {
    throw new RequestError(403, 'Open maelstrom.mistystep.io to use a passkey.')
  }
  return { origin, rpID: hostname }
}

/** List all passkeys registered on Better Auth for this player (including any
 * legacy passkeys migrated by 0014_better_auth.sql). */
export async function listPasskeys(db: D1Database, user: User): Promise<{ keys: PasskeySummary[] }> {
  if (user.guest) throw new RequestError(403, 'Sign in to manage passkeys.')
  const authUserId = user.authUserId ?? user.id
  const { results } = await db
    .prepare(
      `SELECT "id", "name", "createdAt", "deviceType", "backedUp"
       FROM "passkey"
       WHERE "userId" = ?
       ORDER BY "createdAt" DESC`,
    )
    .bind(authUserId)
    .all<{
      id: string
      name: string | null
      createdAt: string | null
      deviceType: string
      backedUp: number
    }>()
  return {
    keys: results.map((r) => ({
      id: r.id,
      name: r.name,
      created: r.createdAt ? new Date(r.createdAt).getTime() : 0,
      deviceType: r.deviceType,
      backedUp: !!r.backedUp,
    })),
  }
}

/** Remove one passkey owned by the signed-in player (no password required).
 * Also deletes any matching legacy credential row so revocation is complete. */
export async function removePasskey(
  db: D1Database,
  req: Request,
  user: User,
  passkeyId: string,
): Promise<{ keys: PasskeySummary[] }> {
  if (user.guest) throw new RequestError(403, 'Sign in to manage passkeys.')
  if (req.headers.get('X-WM-Seat') !== user.id) throw expired()
  await throttle(db, req, 'auth', 45)
  const authUserId = user.authUserId ?? user.id
  const target = await db
    .prepare('SELECT "id", "credentialID" FROM "passkey" WHERE ("id"=? OR "credentialID"=?) AND "userId"=?')
    .bind(passkeyId, passkeyId, authUserId)
    .first<{ id: string; credentialID: string }>()
  if (!target) throw new RequestError(404, 'Passkey not found.')
  await db.batch([
    db.prepare('DELETE FROM "passkey" WHERE "id"=? AND "userId"=?').bind(target.id, authUserId),
    db.prepare('DELETE FROM passkeys WHERE id=? AND user_id=?').bind(target.credentialID, user.id),
  ])
  return listPasskeys(db, user)
}

async function remember(
  db: D1Database,
  challenge: string,
  origin: string,
  session: string | null,
  owner: string | null,
) {
  const now = Date.now()
  await db.batch([
    db.prepare('DELETE FROM passkey_challenges WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM budgets WHERE expires<=?').bind(now),
    db
      .prepare(
        'INSERT INTO passkey_challenges(challenge,origin,session_digest,owner,expires) VALUES (?,?,?,?,?)',
      )
      .bind(challenge, origin, session, owner, now + lifetime),
  ])
}

async function consume(
  db: D1Database,
  body: Body,
  origin: string,
  session: string | null,
  owner: string | null,
) {
  const { challenge, response } = body
  if (
    typeof challenge !== 'string' ||
    !response ||
    typeof response !== 'object' ||
    !('id' in response) ||
    typeof response.id !== 'string'
  )
    throw expired()
  const used = await db
    .prepare(
      'DELETE FROM passkey_challenges WHERE challenge=? AND origin=? AND session_digest IS ? AND owner IS ? AND expires>?',
    )
    .bind(challenge, origin, session, owner, Date.now())
    .run()
  if (used.meta.changes !== 1) throw expired()
  return { expectedChallenge: challenge, expectedOrigin: origin, requireUserVerification: true }
}

/** Legacy passkey sign-in bridge so pre-rollout credentials & open tabs keep working. */
export async function signInWithKey(env: AuthEnv, req: Request, body: Body, finish: boolean) {
  const db = env.DB
  const { origin, rpID } = relyingParty(req)
  await throttle(db, req, 'passkey-login', 60)
  const session = await sessionKey(req)
  if (!finish) {
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      timeout: 120000,
    })
    await remember(db, options.challenge, origin, session, null)
    return { options }
  }
  const expected = await consume(db, body, origin, session, null)
  const response = body.response as AuthenticationResponseJSON
  const key = await db
    .prepare(
      `SELECT p.user_id, p.public_key, p.counter, a.name, a.created, a.auth_user_id
       FROM passkeys p JOIN accounts a ON a.id = p.user_id
       WHERE p.id=?`,
    )
    .bind(response.id)
    .first<{
      user_id: string
      public_key: string
      counter: number
      name: string
      created: number
      auth_user_id: string | null
    }>()
  if (!key || response.response?.userHandle !== isoBase64URL.fromUTF8String(key.user_id)) throw expired()
  const verified = await verifyAuthenticationResponse({
    response,
    ...expected,
    expectedRPID: rpID,
    credential: {
      id: response.id,
      publicKey: isoBase64URL.toBuffer(key.public_key),
      counter: key.counter,
    },
  }).catch(() => null)
  if (!verified?.verified) throw expired()

  const now = Date.now()
  if (signInStatus(env).on) {
    const updated = await db.batch([
      db
        .prepare('UPDATE passkeys SET counter=?, last_used=? WHERE id=? AND user_id=? AND counter=?')
        .bind(verified.authenticationInfo.newCounter, now, response.id, key.user_id, key.counter),
      db
        .prepare('UPDATE "passkey" SET "counter"=? WHERE "credentialID"=?')
        .bind(verified.authenticationInfo.newCounter, response.id),
    ])
    if (!updated[0].meta.changes) throw expired()
    const authUserId = await ensureBetterUserForLegacyAccount(db, {
      id: key.user_id,
      name: key.name,
      created: key.created,
      auth_user_id: key.auth_user_id,
    })
    const cookie = await issueBetterSession(authFor(req, env), authUserId)
    const cookies = session ? [cookie, sessionCookie(req, '', 0)] : [cookie]
    const userRow = await db
      .prepare('SELECT email FROM "user" WHERE id=?')
      .bind(authUserId)
      .first<{ email: string }>()
    return {
      user: {
        id: key.user_id,
        name: key.name,
        guest: false,
        hasRecovery: false,
        authUserId,
        email: userRow?.email ?? null,
      } as User,
      cookies,
    }
  }

  const raw = nonce()
  const hash = await digest(raw)
  const [, issued] = await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<=?').bind(now),
    db
      .prepare(
        `INSERT INTO sessions(digest,user_id,expires)
      SELECT ?,user_id,? FROM passkeys WHERE id=? AND user_id=? AND public_key=? AND counter=?`,
      )
      .bind(hash, now + 30 * 86_400_000, response.id, key.user_id, key.public_key, key.counter),
    db
      .prepare(
        `UPDATE passkeys SET counter=?,last_used=? WHERE id=? AND EXISTS(SELECT 1 FROM sessions WHERE digest=?)`,
      )
      .bind(verified.authenticationInfo.newCounter, now, response.id, hash),
    db
      .prepare('DELETE FROM sessions WHERE digest=? AND EXISTS(SELECT 1 FROM sessions WHERE digest=?)')
      .bind(session, hash),
  ])
  if (!issued.meta.changes) throw expired()
  const cookie = sessionCookie(req, raw)
  const user = await legacyCurrentUser(db, new Request(req.url, { headers: { cookie: cookie.split(';')[0] } }))
  if (!user) throw expired()
  return { user, cookies: [cookie] }
}
