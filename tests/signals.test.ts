import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { capture, report, signals, trends } from '../src/signals'

test('Traffic alerts distinguish an incomplete baseline, a spike and a collapse', () => {
  const data = [
    { event: 'game_complete', recent: 1, previous: 8 },
    { event: 'purchase_paid', recent: 7, previous: 2 },
  ]
  assert.deepEqual(trends(data, false), [])
  assert.deepEqual(trends(data, true), ['game_complete down from 8 to 1', 'purchase_paid up from 2 to 7'])
})
test('Failed delivery stays visible. Replay retains event IDs, isolates destinations and never exports a private message.', async (t) => {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  for (const f of readdirSync('migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    sql.exec(readFileSync('migrations/' + f, 'utf8'))
  const db = {
    prepare(q: string) {
      const stmt = sql.prepare(q)
      let params: (string | number)[] = []
      return {
        bind(...values: typeof params) {
          params = values
          return this
        },
        run() {
          return Promise.resolve(stmt.run(...params))
        },
        all() {
          return { results: stmt.all(...params) }
        },
        first(k?: string) {
          const row = stmt.get(...params)
          return k ? row?.[k] : row
        },
      }
    },
    batch(rows: { all(): unknown }[]) {
      return rows.map((row) => row.all())
    },
  } as unknown as D1Database
  const now = Date.now()
  sql.exec(`INSERT INTO accounts(id,name,password,created) VALUES('player','PRIVATE NAME',NULL,1);
 INSERT INTO support_requests VALUES('abc','player','help','PRIVATE IDEA',1,NULL,NULL);`)
  await capture(db, 'browser_error')
  await assert.rejects(capture(db, 'PRIVATE INPUT'))
  const seen: { url: string; body: string }[] = []
  const send = t.mock.method(globalThis, 'fetch', async (url: string, params: RequestInit) => {
    seen.push({ url, body: String(params.body) })
    return new Response('', { status: url.includes('posthog') ? 503 : 200 })
  })
  const env = {
    POSTHOG_KEY: 'test-only',
    POSTHOG_REGION: 'eu',
    SENTRY_DSN: 'https://abcd@o12.ingest.us.sentry.io/12',
    STUDIO_ALERT_URL: 'https://alerts.invalid/test',
  }
  await report(db, {}, now)
  assert.equal(seen.length, 0)
  assert.equal((await signals(db, {}, now)).links[0].status, 'Not connected')
  await report(db, env, now)
  const first = await signals(db, env, now)
  assert.equal(first.unsent, 2)
  assert.equal(first.errors, 0)
  assert.ok(first.alerts.includes('PostHog delivery failed'))
  assert.match(seen[1].url, /\/api\/12\/envelope\//)
  assert.match(seen[1].body, /browser_error/)
  assert.match(seen[2].body, /1 support request waiting/)
  send.mock.mockImplementation(async (url: string, params: RequestInit) => {
    seen.push({ url, body: String(params.body) })
    return new Response('', { status: 200 })
  })
  await report(db, env, now + 120000)
  assert.equal(seen.length, 4)
  assert.equal(seen[0].body, seen[3].body)
  assert(!JSON.stringify(seen).includes('PRIVATE'))
  assert.equal((await signals(db, env, now + 120000)).unsent, 0)
})
