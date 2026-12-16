import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import {
  currentUser,
  digest,
  nonce,
  RequestError,
  sessionCookie,
  sessionKey,
  throttle,
  verifyPassword,
  type Body,
  type User,
} from './auth'

const expired = () => new RequestError(401, 'Passkey verification failed or expired. Please try again.')
const limit = 8
const lifetime = 300_000
const algorithms = [-7, -257] // P-256 and RSA, supported by Workers Web Crypto.

function relyingParty(req: Request) {
  const { origin, hostname } = new URL(req.url)
  if (
    (origin !== 'https://maelstrom.mistystep.io' && !['localhost', '127.0.0.1'].includes(hostname)) ||
    (req.method === 'POST' && req.headers.get('origin') !== origin)
  ) {
    throw new RequestError(403, 'Open maelstrom.mistystep.io to use a passkey.')
  }
  return { origin, rpID: hostname }
}

async function list(db: D1Database, owner: string) {
  const { results: keys } = await db
    .prepare('SELECT id,created,last_used FROM passkeys WHERE user_id=? ORDER BY created DESC')
    .bind(owner)
    .all<{ id: string; created: number; last_used: number | null }>()
  return { keys }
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

// Consume the challenge once, even if the authenticator response is malformed.
// Origin and session are browser-bound. The owner also separates sign-in from enrollment.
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

export async function signInWithKey(db: D1Database, req: Request, body: Body, finish: boolean) {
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
    .prepare('SELECT user_id,public_key,counter FROM passkeys WHERE id=?')
    .bind(response.id)
    .first<{ user_id: string; public_key: string; counter: number }>()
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

  // Check that recovery, removal, or a concurrent assertion didn't invalidate
  // the credential during signature verification. D1 batches are transactional.
  const now = Date.now(),
    raw = nonce(),
    hash = await digest(raw)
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
  const user = await currentUser(db, new Request(req.url, { headers: { cookie: cookie.split(';')[0] } }))
  if (!user) throw expired()
  return { user, cookie }
}

export async function manageKeys(db: D1Database, req: Request, user: User, action: string, body: Body) {
  const { origin, rpID } = relyingParty(req)
  if (user.guest) throw new RequestError(403, 'Save your guest account to add a passkey.')
  if (req.headers.get('X-WM-Seat') !== user.id) throw expired()
  if (req.method === 'GET' && action === 'passkeys') return list(db, user.id)
  if (
    req.method !== 'POST' ||
    !['passkeys/enroll/start', 'passkeys/enroll/finish', 'passkeys/remove'].includes(action)
  )
    throw new RequestError(404, 'Unknown passkey action.')
  await throttle(db, req, 'auth', 45)
  const session = await sessionKey(req)
  if (!session) throw expired()
  if (action === 'passkeys/enroll/finish') {
    const expected = await consume(db, body, origin, session, user.id)
    const result = await verifyRegistrationResponse({
      response: body.response as RegistrationResponseJSON,
      ...expected,
      expectedRPID: rpID,
      supportedAlgorithmIDs: algorithms,
    }).catch(() => null)
    if (!result?.verified) throw expired()
    const { id, publicKey, counter } = result.registrationInfo.credential
    const saved = await db
      .prepare(
        `INSERT OR IGNORE INTO passkeys(id,user_id,public_key,counter,created)
      SELECT ?,user_id,?,?,? FROM sessions WHERE digest=? AND user_id=? AND expires>?
      AND (SELECT COUNT(*) FROM passkeys WHERE user_id=?)<?`,
      )
      .bind(
        id,
        isoBase64URL.fromBuffer(publicKey),
        counter,
        Date.now(),
        session,
        user.id,
        Date.now(),
        user.id,
        limit,
      )
      .run()
    if (!saved.meta.changes)
      throw new RequestError(409, 'Passkey could not be added. Refresh your account and try again.')
    return list(db, user.id)
  }
  await verifyPassword(db, { name: user.name, password: body.password }, true)
  if (action === 'passkeys/remove') {
    if (typeof body.id !== 'string') throw expired()
    const removed = await db
      .prepare(
        `DELETE FROM passkeys WHERE id=? AND user_id=?
      AND EXISTS(SELECT 1 FROM sessions WHERE user_id=? AND digest=? AND expires>?)`,
      )
      .bind(body.id, user.id, user.id, session, Date.now())
      .run()
    if (!removed.meta.changes) throw expired()
    return list(db, user.id)
  }
  const { keys } = await list(db, user.id)
  if (keys.length >= limit) throw new RequestError(409, 'Remove an old passkey before adding another.')
  const options = await generateRegistrationOptions({
    rpName: 'Maelstrom',
    rpID,
    userName: user.name,
    userID: new TextEncoder().encode(user.id),
    excludeCredentials: keys.map(({ id }) => ({ id })),
    timeout: 120000,
    attestationType: 'none',
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    supportedAlgorithmIDs: algorithms,
  })
  await remember(db, options.challenge, origin, session, user.id)
  return options
}
