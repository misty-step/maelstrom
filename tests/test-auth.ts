import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { credential, digest, nonce } from '../src/auth'
import { LEGACY_DOMAIN } from '../src/betterAuth'

type SqlVal = string | number | bigint | Uint8Array | null

/** Real SQLite database migrated through all Maelstrom migrations (0001..0014)
 * behind the D1 interface used by Maelstrom and Better Auth. */
export function memoryD1(upTo?: string): { db: D1Database; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:')
  raw.exec('PRAGMA foreign_keys = ON;')
  const files = readdirSync('migrations')
    .filter((f) => /^\d{4}_.*\.sql$/.test(f) && (!upTo || f <= upTo))
    .sort()
  for (const file of files) {
    raw.exec(readFileSync('migrations/' + file, 'utf8'))
  }
  const execRun = (sql: string, args: SqlVal[]) => {
    const stmt = raw.prepare(sql)
    const results = stmt.all(...args)
    const changes = Number((raw.prepare('SELECT changes() AS n').get() as { n: number }).n)
    return { results, success: true, meta: { changes, last_row_id: null } }
  }
  const statement = (sql: string, args: SqlVal[] = []) => ({
    bind: (...next: SqlVal[]) => statement(sql, next),
    first: async (col?: string) => {
      const row = (raw.prepare(sql).get(...args) as Record<string, unknown> | undefined) ?? null
      if (!row) return null
      return col ? row[col] : row
    },
    all: async () => execRun(sql, args),
    run: async () => execRun(sql, args),
  })
  const db = {
    prepare: (sql: string) => statement(sql),
    exec: async (sql: string) => raw.exec(sql),
    batch: async (list: ReturnType<typeof statement>[]) => {
      raw.exec('BEGIN IMMEDIATE')
      try {
        const out = []
        for (const s of list) out.push(await s.all())
        raw.exec('COMMIT')
        return out
      } catch (err) {
        raw.exec('ROLLBACK')
        throw err
      }
    },
  } as unknown as D1Database
  return { db, raw }
}

/** Seed an existing pre-migration password account (with optional recovery code)
 * directly in D1, preserving the exact production migration shape. */
export async function seedLegacyAccount(
  db: D1Database,
  {
    id = crypto.randomUUID(),
    name,
    password,
    recovery,
    created = Date.now(),
    withBetterUser = true,
  }: {
    id?: string
    name: string
    password: string
    recovery?: string
    created?: number
    withBetterUser?: boolean
  },
) {
  const stored = await credential(password, nonce())
  const recoveryDigest = recovery ? await digest(recovery.toUpperCase().replace(/[\s-]/g, '')) : null
  const iso = new Date(created).toISOString()
  if (withBetterUser) {
    await db
      .prepare(
        `INSERT INTO "user" ("id","name","email","emailVerified","image","createdAt","updatedAt")
         VALUES (?, ?, ?, 0, NULL, ?, ?)`,
      )
      .bind(id, name, id.toLowerCase() + LEGACY_DOMAIN, iso, iso)
      .run()
  }
  await db
    .prepare(
      `INSERT INTO accounts(id, name, password, created, recovery_digest, auth_user_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, name, stored, created, recoveryDigest, withBetterUser ? id : null)
    .run()
  return { id, name, password, stored }
}

/** Promote an existing guest account row into a saved legacy password account
 * in D1 (used in tests exercising pre-migration saved guests). */
export async function promoteLegacyGuest(
  db: D1Database,
  guestId: string,
  name: string,
  password: string,
) {
  const stored = await credential(password, nonce())
  const iso = new Date().toISOString()
  await db
    .prepare(
      `INSERT OR IGNORE INTO "user" ("id","name","email","emailVerified","image","createdAt","updatedAt")
       VALUES (?, ?, ?, 0, NULL, ?, ?)`,
    )
    .bind(guestId, name, guestId.toLowerCase() + LEGACY_DOMAIN, iso, iso)
    .run()
  await db
    .prepare('UPDATE accounts SET name=?, password=?, auth_user_id=? WHERE id=?')
    .bind(name, stored, guestId, guestId)
    .run()
  return { id: guestId, name, password, stored }
}
