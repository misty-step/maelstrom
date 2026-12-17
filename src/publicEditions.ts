import editions from './published.json'
import type { World } from './world'
import type { User } from './auth'
import { RequestError } from './auth'

// Only hand-selected, sanitized manifests from this release have public status.
// Never widen a private D1 lookup based on a shared title, room or owner.
const releases = editions as unknown as World[]
export const curated = new Map(releases.map((w) => [w.id, w]))
export const publishedArt = new Set(
  releases.flatMap((w) =>
    [...w.cards, ...(w.extras ?? [])].flatMap((c) => (c.sheet ? [c.sheet.id] : [])),
  ),
)

export async function rating(db: D1Database, id: string, user: User | null, change?: { stars: unknown }) {
  const eligible =
    !!user &&
    !user.guest &&
    !!(await db
      .prepare(
        `SELECT 1 FROM seats s JOIN rooms r ON r.code=s.code
        WHERE s.user_id=? AND r.world_id=? AND r.phase='complete'
          AND coalesce(json_extract(r.setup,'$.rehearsal'),0)=0
          AND EXISTS (SELECT 1 FROM json_each(r.state,'$.players') p
            WHERE json_extract(p.value,'$.id')=s.user_id
              AND coalesce(json_extract(p.value,'$.bot'),0)=0)
        LIMIT 1`,
      )
      .bind(user.id, id)
      .first())
  if (change) {
    if (!eligible || !user)
      throw new RequestError(403, 'Finish a game with your account before rating this set.')
    const value = change.stars
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5)
      throw new RequestError(400, 'Choose one to five stars.')
    await db
      .prepare(
        'INSERT INTO set_ratings(world_id,user_id,stars) VALUES(?,?,?) ON CONFLICT(world_id,user_id) DO UPDATE SET stars=excluded.stars',
      )
      .bind(id, user.id, value)
      .run()
  }
  const result = await db
    .prepare(
      'SELECT COUNT(*) AS votes,ROUND(AVG(stars),1) AS average,MAX(CASE WHEN user_id=? THEN stars END) AS mine FROM set_ratings WHERE world_id=?',
    )
    .bind(user?.id ?? '', id)
    .first()
  return { ...result, eligible }
}
