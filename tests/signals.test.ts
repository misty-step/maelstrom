import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import { capture, report, signals, trafficSource, trends } from '../src/signals'

function memoryDb() {
  const sql = new DatabaseSync(':memory:')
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
  return { sql, db }
}
test('Traffic alerts distinguish an incomplete baseline, a spike and a collapse', () => {
  const data = [
    { event: 'game_complete', recent: 1, previous: 8 },
    { event: 'purchase_paid', recent: 7, previous: 2 },
  ]
  assert.deepEqual(trends(data, false), [])
  assert.deepEqual(trends(data, true), ['game_complete down from 8 to 1', 'purchase_paid up from 2 to 7'])
})
test('Failed delivery stays visible. Replay retains event IDs, isolates destinations and never exports a private message.', async (t) => {
  const { sql, db } = memoryDb()
  t.after(() => sql.close())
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

test('Synthetic visitors are recognised only by the studio robot User-Agents', () => {
  assert.equal(trafficSource('Mozilla/5.0 MistyStep-Simulacra/2 (walkthrough)'), 'simulacra')
  assert.equal(trafficSource('MistyStep-QA/1 curl'), 'qa')
  assert.equal(trafficSource('Mozilla/5.0 (Macintosh) Chrome/140'), null)
  assert.equal(trafficSource(null), null)
})

test('Every PostHog event carries the product scope, page opens add a pageview and robots stay labelled', async (t) => {
  const { sql, db } = memoryDb()
  t.after(() => sql.close())
  const now = Date.now()
  const visitor = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  await capture(db, 'home_opened', null, visitor)
  await capture(db, 'guide_opened', 'qa')
  await capture(db, 'checkout_started')
  sql.exec(`INSERT INTO rooms(code,phase,title,players,setup,state,updated) VALUES
   ('AAAA','lobby','T',1,'{"playthrough":"11111111-2222-3333-4444-555555555555","traffic":"simulacra"}','{"format":"sealed"}',${now}),
   ('BBBB','lobby','T',1,'{"playthrough":"66666666-2222-3333-4444-555555555555","traffic":"forged"}','{}',${now})`)
  sql.exec(`UPDATE rooms SET phase='draft' WHERE code='AAAA'`)
  const seen: { url: string; body: string; headers: Record<string, string> }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, params: RequestInit) => {
    seen.push({ url, body: String(params.body), headers: params.headers as Record<string, string> })
    return new Response('', { status: 200 })
  })
  // Only the project key name the Worker now uses is bound, and the region is left unset.
  await report(db, { POSTHOG_API_KEY: 'phc_test' }, now)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://us.i.posthog.com/batch/')
  const sent = JSON.parse(seen[0].body) as {
    api_key: string
    batch: { event: string; properties: Record<string, unknown> }[]
  }
  assert.equal(sent.api_key, 'phc_test')
  for (const e of sent.batch)
    assert.deepEqual(
      [e.properties.$host, e.properties.project, e.properties.repo, e.properties.environment],
      ['maelstrom.mistystep.io', 'maelstrom', 'misty-step/maelstrom', 'production'],
    )
  const names = sent.batch.map((e) => e.event).sort()
  assert.deepEqual(names, [
    '$pageview',
    '$pageview',
    '$pageview',
    '$pageview',
    'checkout_started',
    'game_draft',
    'guide_opened',
    'home_opened',
    'table_opened',
    'table_opened',
  ])
  const views = sent.batch.filter((e) => e.event === '$pageview')
  assert.deepEqual(views.map((e) => e.properties.$pathname).sort(), [
    '/',
    '/how-to-play',
    '/table',
    '/table',
  ])
  assert.ok(views.every((e) => String(e.properties.$insert_id).startsWith('pageview-')))
  const source = (name: string, path?: string) =>
    sent.batch
      .filter((e) => e.event === name && (!path || e.properties.$pathname === path))
      .map((e) => e.properties.traffic_source ?? 'person')
      .sort()
  assert.deepEqual(source('home_opened'), ['person'])
  // A visit's page opens and their pageviews share one anonymous visitor.
  assert.deepEqual(
    sent.batch
      .filter((e) => e.properties.$pathname === '/' || e.event === 'home_opened')
      .map((e) => e.properties.distinct_id),
    [visitor, visitor],
  )
  assert.deepEqual(source('guide_opened'), ['qa'])
  assert.deepEqual(source('$pageview', '/how-to-play'), ['qa'])
  assert.deepEqual(source('table_opened'), ['person', 'simulacra'])
  assert.deepEqual(source('game_draft'), ['simulacra'])
  assert.deepEqual(source('checkout_started'), ['person'])
  // The older key name still works when it is the only one bound.
  await capture(db, 'sets_opened')
  await report(db, { POSTHOG_KEY: 'phc_legacy', POSTHOG_REGION: 'EU' }, now + 1)
  assert.equal(seen[1].url, 'https://eu.i.posthog.com/batch/')
  assert.equal(JSON.parse(seen[1].body).api_key, 'phc_legacy')
  assert.equal((await signals(db, { POSTHOG_API_KEY: 'phc_test' }, now)).links[0].status, 'Delivered')
})

test('Worker errors reach Sentry as a well-formed envelope', async (t) => {
  const { sql, db } = memoryDb()
  t.after(() => sql.close())
  await capture(db, 'worker_error', 'simulacra')
  const seen: { url: string; body: string; headers: Record<string, string> }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, params: RequestInit) => {
    seen.push({ url, body: String(params.body), headers: params.headers as Record<string, string> })
    // The Workers runtime throws on redirect:'error' unless a compatibility flag is set.
    assert.notEqual(params.redirect, 'error')
    return new Response('', { status: 200 })
  })
  const dsn = 'https://abc123@o12.ingest.us.sentry.io/4507'
  await report(
    db,
    { SENTRY_DSN: dsn, COMMIT_SHA: 'a9527a7af0a7cc2e33056feb10fd5d7ab2522a46' },
    Date.now(),
  )
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://o12.ingest.us.sentry.io/api/4507/envelope/')
  assert.equal(seen[0].headers['Content-Type'], 'application/x-sentry-envelope')
  assert.match(
    seen[0].headers['X-Sentry-Auth'],
    /^Sentry sentry_version=7, sentry_key=abc123, sentry_client=/,
  )
  const lines = seen[0].body.split('\n')
  assert.equal(lines.length, 4)
  assert.equal(lines[3], '')
  const [header, item, event] = lines.slice(0, 3).map((l) => JSON.parse(l))
  assert.equal(header.dsn, dsn)
  assert.match(header.event_id, /^[a-f0-9]{32}$/)
  assert.ok(!Number.isNaN(Date.parse(header.sent_at)))
  assert.equal(item.type, 'event')
  assert.equal(item.length, new TextEncoder().encode(lines[2]).length)
  assert.equal(event.event_id, header.event_id)
  assert.equal(event.level, 'error')
  assert.equal(event.environment, 'production')
  assert.equal(event.release, 'maelstrom@a9527a7af0a7cc2e33056feb10fd5d7ab2522a46')
  assert.deepEqual(event.tags, {
    area: 'worker_error',
    project: 'maelstrom',
    repo: 'misty-step/maelstrom',
    traffic_source: 'simulacra',
  })
  assert.equal((await signals(db, { SENTRY_DSN: dsn }, Date.now())).errors, 0)
})
