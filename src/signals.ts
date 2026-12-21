// Only known event names and random game-scoped IDs cross the network.
// Process after commit so external outages can't hold an action or a receipt.
export type Destinations = {
  POSTHOG_API_KEY?: string
  POSTHOG_KEY?: string
  POSTHOG_REGION?: string
  SENTRY_DSN?: string
  STUDIO_ALERT_URL?: string
  COMMIT_SHA?: string
}
// Every exported event says which product it belongs to, so shared dashboards can scope to it.
const host = 'maelstrom.mistystep.io'
const scope = {
  $host: host,
  project: 'maelstrom',
  repo: 'misty-step/maelstrom',
  environment: 'production',
}
// A page-open observation is also a pageview of a fixed public path (never a table code).
const pages: Record<string, string> = {
  home_opened: '/',
  sets_opened: '/sets',
  guide_opened: '/how-to-play',
  settings_opened: '/settings',
  table_opened: '/table',
}
export type Traffic = 'simulacra' | 'qa' | null
// Studio robots announce themselves in the User-Agent; everything else counts as a person.
export function trafficSource(userAgent: string | null | undefined): Traffic {
  if (userAgent?.includes('MistyStep-Simulacra')) return 'simulacra'
  if (userAgent?.includes('MistyStep-QA')) return 'qa'
  return null
}
const posthogKey = (env: Destinations) => (env.POSTHOG_API_KEY || env.POSTHOG_KEY)?.trim()
// Accept 'us', 'EU', 'us.i.posthog.com' or a full URL; unset means the US cloud.
function posthogRegion(env: Destinations) {
  const region = (env.POSTHOG_REGION ?? '').trim().toLowerCase()
  if (!region) return 'us'
  return region.match(/^(?:https?:\/\/)?(us|eu)(?:$|[./])/)?.[1]
}
const day = 86400000
const failures = [
  'worker_error',
  'browser_error',
  'commission_failed',
  'reconciliation_error',
  'checkpoint_error',
]
const known = new Set([
  ...failures,
  'table_opened',
  'game_lobby',
  'game_draft',
  'game_build',
  'game_battle',
  'game_complete',
  'account_created',
  'guest_saved',
  'checkout_started',
  'purchase_paid',
  'checkout_expired',
  'support_received',
  'duel_smooth',
  'duel_slow',
  'duel_confusing',
  'home_opened',
  'guide_opened',
  'sets_opened',
  'settings_opened',
])
type Observation = {
  id: string
  at: number
  event: string
  series: string | null
  mode: string | null
  traffic: Traffic
}
type Count = { event: string; recent: number; previous: number }
type Check = { service: string; checked: number; outcome: string }
export function trends(rows: Count[], baseline: boolean) {
  const notes: string[] = []
  for (const { event, recent, previous } of rows) {
    if (failures.includes(event) && recent > 0) notes.push(`${event} · ${recent} in 24h`)
    if (
      !baseline ||
      !['table_opened', 'game_complete', 'purchase_paid', 'account_created'].includes(event)
    )
      continue
    if (recent >= Math.max(5, previous * 2)) notes.push(`${event} up from ${previous} to ${recent}`)
    if (previous >= 5 && recent <= previous / 2) notes.push(`${event} down from ${previous} to ${recent}`)
  }
  return notes
}

export async function signals(db: D1Database, env: Destinations, now = Date.now()) {
  const [counts, checks, activity] = await db.batch([
    db
      .prepare(
        `SELECT event,sum(at>=?) recent,sum(at<?) previous FROM product_events WHERE at>=? GROUP BY event ORDER BY event`,
      )
      .bind(now - day, now - day, now - 2 * day),
    db.prepare('SELECT * FROM product_checks'),
    db
      .prepare(
        `SELECT (SELECT count(*) FROM support_requests WHERE replied IS NULL) AS waiting,
    (SELECT count(*) FROM rooms WHERE phase='lobby' AND json_extract(setup,'$.job') IS NOT NULL AND updated<?) AS stalled,
    (SELECT coalesce(sum(amount),0) FROM purchases WHERE paid>=?) AS paid,
    (SELECT count(*) FROM product_events WHERE exported IS NULL) AS unsent,
    (SELECT count(*) FROM product_events WHERE reported IS NULL AND event IN ('worker_error','browser_error','commission_failed','reconciliation_error','checkpoint_error')) AS errors`,
      )
      .bind(now - 15 * 60000, now - day),
  ])
  const list = checks.results as unknown as Check[]
  const find = (name: string) => list.find((c) => c.service === name)
  const info = activity.results[0] as Record<'waiting' | 'stalled' | 'paid' | 'unsent' | 'errors', number>
  const rows = counts.results as unknown as Count[]
  const baseline = (find('start')?.checked ?? now) <= now - 2 * day
  const alerts = trends(rows, baseline)
  if (info.waiting) alerts.push(`${info.waiting} support request${info.waiting === 1 ? '' : 's'} waiting`)
  if (info.stalled)
    alerts.push(`${info.stalled} commission${info.stalled === 1 ? '' : 's'} stalled for 15+ minutes`)
  const last = find('clock')?.checked
  if (last && now - last > 8 * 60000) alerts.push('Background processing overdue')
  const links = [
    ['PostHog', posthogKey(env)],
    ['Sentry', env.SENTRY_DSN],
    ['Alerts', env.STUDIO_ALERT_URL],
  ].map(([name, key]) => {
    const record = find(name!)
    if (key && record?.outcome === 'failed') alerts.push(name + ' delivery failed')
    return {
      name: name!,
      status: key ? (record?.outcome ?? 'Pending') : 'Not connected',
      checked: key ? record?.checked : undefined,
    }
  })
  return { ...info, rows, baseline, alerts, links, last }
}
export type Overview = Awaited<ReturnType<typeof signals>>
// series is a random per-game or per-visit UUID; it groups events without naming anyone.
export async function capture(
  db: D1Database,
  event: string,
  traffic: Traffic = null,
  series: string | null = null,
) {
  if (!known.has(event)) throw Error('Unknown product signal')
  await db
    .prepare('INSERT INTO product_events(event,traffic,series) VALUES(?,?,?)')
    .bind(event, traffic, series)
    .run()
}
const sdk = { name: 'maelstrom.worker', version: '1.0.0' }
const utf8 = new TextEncoder()
const check = (db: D1Database, name: string, outcome: string, now: number) =>
  db
    .prepare('INSERT OR REPLACE INTO product_checks(service,outcome,checked) VALUES(?,?,?)')
    .bind(name, outcome, now)
    .run()

async function post(url: string, payload: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, {
    method: 'POST',
    // Workers reject redirect:'error' without a compatibility flag; a redirect is a refusal here.
    redirect: 'manual',
    signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', ...headers },
    body: payload,
  })
  if (!r.ok) throw Error('Delivery refused with HTTP ' + r.status)
}
export async function exportBatch(db: D1Database, env: Destinations, target: 'PostHog' | 'Sentry') {
  const isError = target === 'Sentry'
  const rows = (
    await db
      .prepare(
        `SELECT id,event,at,series,mode,traffic FROM product_events WHERE ${isError ? "reported IS NULL AND event IN ('worker_error','browser_error','commission_failed','reconciliation_error','checkpoint_error')" : 'exported IS NULL'} ORDER BY at LIMIT ${isError ? 5 : 250}`,
      )
      .all<Observation>()
  ).results
  if (!rows.length) return false
  for (const r of rows)
    if (
      !known.has(r.event) ||
      !/^[a-f0-9]{32}$/.test(r.id) ||
      (r.mode !== null && !['draft', 'sealed'].includes(r.mode)) ||
      (r.series !== null && !/^[0-9a-f-]{36}$/.test(r.series)) ||
      (r.traffic !== null && r.traffic !== 'simulacra' && r.traffic !== 'qa')
    )
      throw Error('Unsafe measurement')
  if (isError) {
    const url = new URL(env.SENTRY_DSN!)
    if (
      url.protocol !== 'https:' ||
      !/^o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io$/.test(url.host) ||
      !/^\/\d+$/.test(url.pathname) ||
      !/^[a-f0-9]+$/.test(url.username)
    )
      throw Error('Invalid Sentry DSN')
    const release = env.COMMIT_SHA && /^[0-9a-f]{7,40}$/.test(env.COMMIT_SHA) ? env.COMMIT_SHA : undefined
    for (const { event, id, at, traffic } of rows) {
      const item = JSON.stringify({
        event_id: id,
        timestamp: at / 1000,
        platform: 'javascript',
        logger: 'maelstrom.signals',
        level: 'error',
        environment: scope.environment,
        ...(release && { release: 'maelstrom@' + release }),
        message: 'Maelstrom ' + event,
        fingerprint: ['maelstrom', event],
        tags: {
          area: event,
          project: scope.project,
          repo: scope.repo,
          ...(traffic && { traffic_source: traffic }),
        },
      })
      const header = { event_id: id, sent_at: new Date().toISOString(), dsn: env.SENTRY_DSN, sdk }
      const itemHeader = {
        type: 'event',
        content_type: 'application/json',
        length: utf8.encode(item).length,
      }
      const bytes = [header, itemHeader].map((x) => JSON.stringify(x)).join('\n') + '\n' + item + '\n'
      await post(url.origin + '/api' + url.pathname + '/envelope/', bytes, {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${url.username}, sentry_client=${sdk.name}/${sdk.version}`,
      })
      await db.prepare('UPDATE product_events SET reported=? WHERE id=?').bind(Date.now(), id).run()
    }
  } else {
    const key = posthogKey(env)
    const region = posthogRegion(env)
    if (!key) throw Error('Missing PostHog key')
    if (!region) throw Error('PostHog region must be us or eu')
    const batch = rows.flatMap((r) => {
      const timestamp = new Date(r.at).toISOString()
      const properties = {
        distinct_id: r.series ?? r.id,
        $insert_id: r.id,
        $process_person_profile: false,
        $geoip_disable: true,
        format: r.mode,
        ...scope,
        ...(r.traffic && { traffic_source: r.traffic }),
      }
      const path = pages[r.event]
      const events: { event: string; timestamp: string; properties: Record<string, unknown> }[] = [
        { event: r.event, timestamp, properties },
      ]
      if (path)
        events.push({
          event: '$pageview',
          timestamp,
          properties: {
            ...properties,
            $insert_id: 'pageview-' + r.id,
            $current_url: `https://${host}${path}`,
            $pathname: path,
          },
        })
      return events
    })
    await post(`https://${region}.i.posthog.com/batch/`, JSON.stringify({ api_key: key, batch }))
    await db
      .prepare('UPDATE product_events SET exported=? WHERE id IN (SELECT value FROM json_each(?))')
      .bind(Date.now(), JSON.stringify(rows.map((r) => r.id)))
      .run()
  }
  return true
}
export async function report(db: D1Database, env: Destinations, now = Date.now()) {
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO product_checks VALUES('start',?,'ready')").bind(now),
    db.prepare('DELETE FROM product_events WHERE at<?').bind(now - 30 * day),
  ])
  for (const service of ['PostHog', 'Sentry', 'Alerts'] as const) {
    const key =
      service === 'PostHog'
        ? posthogKey(env)
        : service === 'Sentry'
          ? env.SENTRY_DSN
          : env.STUDIO_ALERT_URL
    if (!key) continue
    try {
      if (service === 'Alerts') {
        const { alerts } = await signals(db, env, now)
        if (!alerts.length) continue
        const last = await db
          .prepare("SELECT checked,outcome FROM product_checks WHERE service='alertSent'")
          .first<{ checked: number; outcome: string }>()
        const summary = alerts.join('\n')
        if (
          last &&
          last.checked > now - day &&
          (last.outcome === summary || last.checked > now - 3600000)
        )
          continue
        const url = new URL(key)
        if (url.protocol !== 'https:') throw Error('HTTPS required')
        await post(
          url.href,
          JSON.stringify({
            text: ['Maelstrom · 24 hours', ...alerts, 'https://maelstrom.mistystep.io/admin'].join('\n'),
          }),
        )
        await check(db, 'alertSent', summary, now)
      } else if (!(await exportBatch(db, env, service))) continue
      await check(db, service, 'Delivered', now)
    } catch (err) {
      // Our messages name a status or setting; runtime errors keep only their short type and text.
      const reason = err instanceof Error ? err.name + ': ' + err.message.slice(0, 160) : 'Error'
      console.error(service + ' delivery failed · ' + reason)
      await check(db, service, 'failed', now)
    }
  }
  await check(db, 'clock', 'ok', now)
}
