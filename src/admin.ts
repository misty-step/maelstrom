import { signals, type Destinations } from './signals'
import { inbox } from './support'
import { curated } from './publicEditions'
import { nightReport } from './nightReport'
import { readEdition } from './originality'
import { digest, nonce, RequestError, throttle, type Body } from './auth'
import { resolveSession } from './continuity'
import type { AuthEnv } from './betterAuth'
import { balances, type StudioKeys } from './allowance'
import type { Entry, Index, LedgerItem, Stage, Sales, Spend } from './ledger'

// Find the generating table once, even after redrafts. Never return its invite
// code, room state, player identities or credentials. A run can predate a world.
const register = `WITH origins AS (
 SELECT world_id, count(*) AS tables,
    min(CASE WHEN json_extract(setup,'$.worldId') IS NULL THEN code END) AS code
 FROM rooms WHERE world_id IS NOT NULL GROUP BY world_id
), editions AS (
 SELECT w.id,w.title,w.rule_name AS ruleName, w.data AS data, o.code,coalesce(o.tables,0) AS tables,
    (SELECT min(created) FROM library WHERE world_id=w.id) AS finished,
    json_extract(r.setup,'$.runId') AS run, json_extract(r.setup,'$.started') AS opened,
    json_extract(r.setup,'$.studio') AS studio, 0 AS drafting
 FROM worlds w LEFT JOIN origins o ON o.world_id=w.id LEFT JOIN rooms r ON r.code=o.code
 UNION ALL
 SELECT json_extract(setup,'$.runId'),coalesce(json_extract(setup,'$.job.proof.name'),'Writing the brief'),
    coalesce(json_extract(setup,'$.job.proof.ruleName'),'In progress'),json_extract(setup,'$.job.proof'),code,1,NULL,
    json_extract(setup,'$.runId'),json_extract(setup,'$.started'),1,1 FROM rooms
    WHERE phase='lobby' AND json_extract(setup,'$.job') IS NOT NULL AND json_extract(setup,'$.runId') IS NOT NULL
 UNION ALL
 SELECT run,'Failed commission',stage,json_extract(checkpoint,'$.proof'),NULL,0,NULL,
    run,opened,1,0 FROM failed_commissions
)`
const pageSize = 80
const indexSQL =
  register +
  `,events AS (
 SELECT run,sum(kind='begin') AS calls,sum(kind='begin' AND service='art') AS artCalls,
    sum(kind='begin' AND service='writing' AND json_extract(detail,'$.model')='google/gemini-4-neon') AS neonCalls,
    sum(kind='end' AND nanodollars IS NOT NULL) AS priced,
    sum(CASE WHEN service='writing' THEN nanodollars END) AS writing,
    sum(CASE WHEN service='art' THEN nanodollars END) AS art,
    sum(CASE WHEN service='writing' THEN input_tokens END) AS input,
    sum(CASE WHEN service='writing' THEN output_tokens END) AS output,
    sum(json_extract(detail,'$.status') IN ('invalid','failed','fallback','timeout')) AS warnings,
    max(json_extract(detail,'$.expected')) AS expected
 FROM generation_events GROUP BY run
), prints AS (
 SELECT run,count(*) AS sheets, sum(result='ready') AS ready FROM print_sheets GROUP BY run
)
SELECT e.id,e.title,e.ruleName,e.run AS generation,
 sale.amount AS receiptCents,
 f.stage AS failure, CASE WHEN f.run IS NOT NULL THEN f.funding WHEN sale.id IS NOT NULL THEN 'paid'
      WHEN json_extract(origin.setup,'$.sponsor.studio') IS NOT NULL THEN 'studio'
      WHEN json_extract(origin.setup,'$.sponsor.purchase') IS NOT NULL THEN 'unverified'
      WHEN json_extract(origin.setup,'$.sponsor.owner') IS NOT NULL THEN 'released'
      ELSE 'none' END AS funding,
 json_extract(e.data,'$.cards['||abs(coalesce(json_extract(e.data,'$.seed'),0)%max(1,coalesce(json_array_length(e.data,'$.cards'),0)))||']') AS sample,coalesce(json_extract(e.data,'$.seed'),0) AS seed,
 CASE WHEN e.id IN ('moonfall','bell') THEN 'Published'
      WHEN e.studio=1 OR json_extract(e.data,'$.bell')=1 THEN 'Studio' ELSE 'Classic' END AS family,
 e.opened,e.finished,e.tables,e.drafting,e.run IS NOT NULL AS measured,
 json_extract(e.data,'$.design.source') AS source,
 coalesce(json_array_length(e.data,'$.cards'),0)+coalesce(json_array_length(e.data,'$.extras'),0) AS cards,
 coalesce(c.reserved_cents,0) AS held,coalesce(p.sheets,0) AS sheets,coalesce(p.ready,0) AS ready,
 coalesce(t.calls,0) AS calls,coalesce(t.neonCalls,0) AS neonCalls,coalesce(t.artCalls,0) AS artCalls,coalesce(t.priced,0) AS priced,t.expected,
 coalesce(t.warnings,0) AS warnings,coalesce(t.writing,0) AS writing,coalesce(t.art,0) AS art,
 coalesce(t.input,0) AS input,coalesce(t.output,0) AS output
FROM editions e LEFT JOIN events t ON t.run=e.run LEFT JOIN print_runs c ON c.run=coalesce(e.run,e.code)
 LEFT JOIN failed_commissions f ON f.run=e.run
 LEFT JOIN prints p ON p.run=c.run
 LEFT JOIN rooms origin ON origin.code=e.code
 LEFT JOIN purchases sale ON sale.id=json_extract(origin.setup,'$.sponsor.purchase')
   AND sale.owner=json_extract(origin.setup,'$.sponsor.owner') AND sale.paid IS NOT NULL
ORDER BY coalesce(e.opened,e.finished,0) DESC, e.id LIMIT ? OFFSET ?`

// Read the order book and metered calls independently of the paged register.
// A purchase has at most one claim (one_use). A released claim is still owed.
// Replays, multiple seats and six sheet records cannot multiply a receipt.
const ordersSQL = `WITH orders AS (
  SELECT p.amount, CASE
    WHEN p.expired IS NOT NULL THEN 'expired'
    WHEN p.paid IS NULL THEN 'open'
    WHEN json_extract(r.setup,'$.job') IS NOT NULL THEN 'making'
    WHEN r.world_id IS NOT NULL THEN 'delivered'
    ELSE 'unused' END AS status
  FROM purchases p LEFT JOIN rooms r
    ON json_extract(r.setup,'$.sponsor.purchase') IS NOT NULL
    AND json_extract(r.setup,'$.sponsor.purchase')=p.id
    AND json_extract(r.setup,'$.sponsor.owner')=p.owner
    AND json_extract(r.setup,'$.worldId') IS NULL
)
SELECT count(*) FILTER (WHERE status='open') AS openOrders,
  count(*) FILTER (WHERE status='expired') AS expiredOrders,
  count(*) FILTER (WHERE status='delivered') AS delivered,
  count(*) FILTER (WHERE status='making') AS making,
  count(*) FILTER (WHERE status='unused') AS unused,
  coalesce(sum(amount) FILTER (WHERE status='delivered'),0) AS deliveredCents,
  coalesce(sum(amount) FILTER (WHERE status='making'),0) AS makingCents,
  coalesce(sum(amount) FILTER (WHERE status='unused'),0) AS unusedCents
FROM orders`

// Count each end receipt once, including failed requests and attempts without
// a saved set. A missing receipt never contributes an invented dollar value.
const spendSQL = `WITH attempts AS (
  SELECT run, count(*) FILTER (WHERE kind='begin') AS calls,
    count(*) FILTER (WHERE kind='end' AND nanodollars IS NOT NULL) AS priced,
    count(*) FILTER (WHERE kind='begin' AND service='art') AS artCalls,
    count(*) FILTER (WHERE kind='end' AND service='art' AND nanodollars IS NOT NULL) AS artPriced,
    sum(nanodollars) FILTER (WHERE kind='end' AND service='writing') AS writing,
    sum(nanodollars) FILTER (WHERE kind='end' AND service='art') AS art,
    NOT EXISTS(SELECT 1 FROM rooms r WHERE json_extract(r.setup,'$.runId') IS NOT NULL
      AND json_extract(r.setup,'$.runId')=g.run) AND NOT EXISTS(SELECT 1 FROM failed_commissions f WHERE f.run=g.run) AS unlinked
  FROM generation_events g GROUP BY run
)
SELECT count(*) FILTER (WHERE unlinked) AS unlinked,
  coalesce(sum(coalesce(writing,0)+coalesce(art,0)) FILTER (WHERE unlinked),0) AS unlinkedNano,
  coalesce(sum(calls),0) AS calls,coalesce(sum(priced),0) AS priced,
  coalesce(sum(artCalls),0) AS artCalls,coalesce(sum(artPriced),0) AS artPriced,
  coalesce(sum(writing),0) AS writingNano,coalesce(sum(art),0) AS artNano
FROM attempts`

async function index(db: D1Database, offset: number, expires: number): Promise<Index> {
  const [rows, orders, spend] = await db.batch([
    db.prepare(indexSQL).bind(pageSize + 1, offset),
    db.prepare(ordersSQL),
    db.prepare(spendSQL),
  ])
  const { unlinked, unlinkedNano, ...costs } = spend.results[0] as Pick<
    Index,
    'unlinked' | 'unlinkedNano'
  > &
    Spend
  return {
    sales: orders.results[0] as Sales,
    spend: costs,
    unlinked,
    unlinkedNano,
    items: rows.results.slice(0, pageSize).map((value) => {
      const row = value as Omit<LedgerItem, 'sample'> & { sample: string | null }
      return {
        ...row,
        family: curated.has(row.id) ? 'Published' : row.family,
        sample: row.sample ? JSON.parse(row.sample) : null,
      }
    }),
    more: rows.results.length > pageSize,
    sessionMs: Math.max(0, expires - Date.now()),
  }
}

async function detail(db: D1Database, id: string): Promise<Entry> {
  const row = await db
    .prepare(register + ' SELECT code,run,data FROM editions WHERE id=?')
    .bind(id)
    .first<{ code: string | null; run: string | null; data: string | null }>()
  if (!row) throw new RequestError(404, 'Refresh the ledger to find the finished edition.')
  const [events, sheets] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT b.at,b.stage,b.service,f.input_tokens AS input,f.output_tokens AS output,
          f.nanodollars AS nano,b.detail AS request, f.detail AS result FROM generation_events b
        LEFT JOIN generation_events f ON b.call_id=f.call_id AND f.kind='end' AND f.run=b.run
        WHERE b.run=? AND b.kind IN ('begin','step') ORDER BY b.id`,
      )
      .bind(row.run),
    db
      .prepare('SELECT sheet,created,result FROM print_sheets WHERE run=? ORDER BY sheet')
      .bind(row.run ?? row.code),
  ])
  const steps = events.results.map((e) => ({
    ...e,
    request: JSON.parse(String(e.request)),
    result: e.result ? JSON.parse(String(e.result)) : null,
  })) as Stage[]
  return {
    world: row.data ? readEdition(row.data) : null,
    steps,
    sheets: sheets.results as Entry['sheets'],
  }
}

type Respond = (data: unknown, status?: number, cookie?: string) => Response
const hours = 8 * 60 * 60
async function operatorTicket(req: Request) {
  const name = new URL(req.url).protocol === 'https:' ? '__Host-WM-Operator' : 'wm_operator_local'
  const raw = req.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1)
  const ticket = raw && /^[a-f0-9]{64}$/.test(raw) ? await digest(raw) : null
  return ticket
}

// Switching players must not transfer spending authority.
export async function canSponsor(env: AuthEnv, req: Request) {
  const ticket = await operatorTicket(req)
  if (!ticket) return false
  const player = await resolveSession(env, req)
  if (!player || player.user.guest) return false
  const now = Date.now()
  return !!(await env.DB.prepare(
    `SELECT 1 FROM studio_sessions s JOIN studio_operators o ON o.digest=s.operator
     WHERE s.digest=? AND s.expires>? AND s.player_session=?`,
  )
    .bind(ticket, now, player.sessionDigest)
    .first())
}

export async function admin(
  env: AuthEnv & StudioKeys & Destinations,
  req: Request,
  route: string,
  body: Body,
  json: Respond,
) {
  const db = env.DB
  const keys = env
  const url = new URL(req.url)
  const secure = url.protocol === 'https:'
  if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw new RequestError(403, 'Use HTTPS.')
  const site = req.headers.get('sec-fetch-site')
  if (site && !['same-origin', 'none'].includes(site))
    throw new RequestError(403, 'Open the ledger directly.')
  const name = secure ? '__Host-WM-Operator' : 'wm_operator_local'
  const cookie = (value: string, seconds: number) =>
    name +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
    seconds +
    (secure ? '; Secure' : '')
  const ticket = await operatorTicket(req)
  const now = Date.now()
  const post = req.method === 'POST'
  if (post && route === 'admin/unlock') {
    await throttle(db, req, 'operator', 12)
    const key = typeof body.key === 'string' ? body.key.trim() : ''
    const token = nonce()
    const current = await resolveSession(env, req)
    const playerSession = current && !current.user.guest ? current.sessionDigest : null
    const [issued] = await db.batch([
      db
        .prepare(
          'INSERT INTO studio_sessions(digest,operator,expires,player_session) SELECT ?,digest,?,? FROM studio_operators WHERE digest=?',
        )
        .bind(await digest(token), now + 1000 * hours, playerSession, await digest(key)),
      db.prepare('DELETE FROM studio_sessions WHERE expires<=?').bind(now),
    ])
    if (!issued.meta.changes) throw new RequestError(401, 'That operator key was not recognized.')
    return json({ ok: true }, 200, cookie(token, hours))
  }
  if (post && route === 'admin/lock') {
    await db.prepare('DELETE FROM studio_sessions WHERE digest=?').bind(ticket).run()
    return json({ ok: true }, 200, cookie('', 0))
  }
  const keyExpiry =
    ticket &&
    (await db
      .prepare(
        'SELECT s.expires FROM studio_sessions s JOIN studio_operators o ON o.digest=s.operator WHERE s.digest=? AND s.expires>?',
      )
      .bind(ticket, now)
      .first<number>('expires'))
  // The player cookie only grants the desk. Never mint a studio ticket for it.
  const player = keyExpiry ? null : await resolveSession(env, req)
  const allowedByAccount =
    player &&
    !player.user.guest &&
    (await db
      .prepare('SELECT 1 FROM dashboard_access WHERE user_id=?')
      .bind(player.user.id)
      .first())
  const expires = keyExpiry || (allowedByAccount ? player!.expires : null)
  if (!expires) throw new RequestError(401, 'Unlock the generation ledger.')
  if (route === 'admin/support') return json(await inbox(db, req, body))
  if (post) throw new RequestError(405, 'The ledger is read-only.')
  if (route === 'admin/signals') return json(await signals(db, keys))
  if (route === 'admin/draft-night') return json(await nightReport(db))
  if (route === 'admin') {
    const offset = Number(url.searchParams.get('offset'))
    if (!Number.isSafeInteger(offset) || offset < 0) throw new RequestError(400, 'Invalid page.')
    const [page, limits] = await Promise.all([
      index(db, offset, expires),
      offset === 0 ? balances(keys) : undefined,
    ])
    return json({ ...page, balances: limits, access: keyExpiry ? 'key' : 'account' })
  }
  const match = route.match(/^admin\/sets\/([\w-]{1,64})$/)
  if (!match) throw new RequestError(404, 'Set unavailable.')
  return json(await detail(db, match[1]))
}
