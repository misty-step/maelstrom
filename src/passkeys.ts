// Passkey management. Enrollment and sign-in run through Better Auth
// (@better-auth/passkey) at /api/auth/passkey/*. This module lists and revokes
// passkeys, including the matching row in the pre-migration `passkeys` table.
import { RequestError, throttle, type User } from './auth'
import { realEmail } from './betterAuth'

export type PasskeySummary = {
  id: string
  name: string | null
  created: number
  deviceType: string
  backedUp: boolean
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
  if (req.headers.get('X-WM-Seat') !== user.id) throw new RequestError(401, 'Reopen Settings for this account.')
  await throttle(db, req, 'auth', 45)
  const authUserId = user.authUserId ?? user.id
  const target = await db
    .prepare('SELECT "id", "credentialID" FROM "passkey" WHERE ("id"=? OR "credentialID"=?) AND "userId"=?')
    .bind(passkeyId, passkeyId, authUserId)
    .first<{ id: string; credentialID: string }>()
  if (!target) throw new RequestError(404, 'Passkey not found.')
  // Never remove the only way back in: without an email or password, the last
  // passkey stays. One statement, so two removals at once cannot both pass.
  const removed = await db
    .prepare(
      `DELETE FROM "passkey" WHERE "id"=? AND "userId"=? AND (
         EXISTS(SELECT 1 FROM "passkey" WHERE "userId"=? AND "id"<>?)
         OR EXISTS(SELECT 1 FROM accounts WHERE id=? AND password IS NOT NULL)
         OR ?)`,
    )
    .bind(target.id, authUserId, authUserId, target.id, user.id, realEmail(user.email) ? 1 : 0)
    .run()
  if (!removed.meta.changes)
    throw new RequestError(
      409,
      'This passkey is your only way back in. Add an email or another passkey first.',
    )
  await db.prepare('DELETE FROM passkeys WHERE id=? AND user_id=?').bind(target.credentialID, user.id).run()
  return listPasskeys(db, user)
}
