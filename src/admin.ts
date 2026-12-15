import { digest, nonce, RequestError, throttle, type Body } from './auth'
import { balances, type StudioKeys } from './allowance'
import type { Entry, Index, LedgerItem, Stage } from './ledger'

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
 SELECT code,count(*) AS sheets, sum(result='ready') AS ready FROM paintings GROUP BY code
)
SELECT e.id,e.title,e.ruleName,e.run AS generation,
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
FROM editions e LEFT JOIN events t ON t.run=e.run LEFT JOIN commissions c ON c.code=e.code
 LEFT JOIN prints p ON p.code=e.code
ORDER BY coalesce(e.opened,e.finished,0) DESC, e.id LIMIT ? OFFSET ?`

async function index(db: D1Database, offset: number, expires: number): Promise<Index> {
  const [rows, stats] = await db.batch([
    db.prepare(indexSQL).bind(pageSize + 1, offset),
    db.prepare(`SELECT count(distinct run) AS unlinked,coalesce(sum(nanodollars),0) AS unlinkedNano FROM generation_events g
      WHERE NOT EXISTS(SELECT 1 FROM rooms r WHERE json_extract(r.setup,'$.runId') IS NOT NULL AND json_extract(r.setup,'$.runId')=g.run)`),
  ])
  const info = stats.results[0] as { unlinked: number; unlinkedNano: number }
  return {
    items: rows.results.slice(0, pageSize).map((value) => {
      const row = value as Omit<LedgerItem, 'sample'> & { sample: string | null }
      return { ...row, sample: row.sample ? JSON.parse(row.sample) : null }
    }),
    more: rows.results.length > pageSize,
    sessionMs: Math.max(0, expires - Date.now()),
    ...info,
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
    db.prepare('SELECT sheet,created,result FROM paintings WHERE code=? ORDER BY sheet').bind(row.code),
  ])
  const steps = events.results.map((e) => ({
    ...e,
    request: JSON.parse(String(e.request)),
    result: e.result ? JSON.parse(String(e.result)) : null,
  })) as Stage[]
  return {
    world: row.data ? JSON.parse(row.data) : null,
    steps,
    sheets: sheets.results as Entry['sheets'],
  }
}

type Respond = (data: unknown, status?: number, cookie?: string) => Response
const hours = 8 * 60 * 60
export async function admin(
  db: D1Database,
  req: Request,
  route: string,
  body: Body,
  json: Respond,
  keys: StudioKeys,
) {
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
  const raw = req.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + '='))
    ?.slice(name.length + 1)
  const ticket = raw && /^[a-f0-9]{64}$/.test(raw) ? await digest(raw) : null
  const now = Date.now()
  const post = req.method === 'POST'
  if (post && route === 'admin/unlock') {
    await throttle(db, req, 'operator', 12)
    const key = typeof body.key === 'string' ? body.key.trim() : ''
    const token = nonce()
    const [issued] = await db.batch([
      db
        .prepare(
          'INSERT INTO studio_sessions(digest,operator,expires) SELECT ?,digest,? FROM studio_operators WHERE digest=?',
        )
        .bind(await digest(token), now + 1000 * hours, await digest(key)),
      db.prepare('DELETE FROM studio_sessions WHERE expires<=?').bind(now),
    ])
    if (!issued.meta.changes) throw new RequestError(401, 'That operator key was not recognized.')
    return json({ ok: true }, 200, cookie(token, hours))
  }
  if (post && route === 'admin/lock') {
    await db.prepare('DELETE FROM studio_sessions WHERE digest=?').bind(ticket).run()
    return json({ ok: true }, 200, cookie('', 0))
  }
  const expires =
    ticket &&
    (await db
      .prepare(
        'SELECT s.expires FROM studio_sessions s JOIN studio_operators o ON o.digest=s.operator WHERE s.digest=? AND s.expires>?',
      )
      .bind(ticket, now)
      .first<number>('expires'))
  if (!expires) throw new RequestError(401, 'Unlock the generation ledger.')
  if (post) throw new RequestError(405, 'The ledger is read-only.')
  if (route === 'admin') {
    const offset = Number(url.searchParams.get('offset'))
    if (!Number.isSafeInteger(offset) || offset < 0) throw new RequestError(400, 'Invalid page.')
    const [page, limits] = await Promise.all([
      index(db, offset, expires),
      offset === 0 ? balances(keys) : undefined,
    ])
    return json({ ...page, balances: limits })
  }
  const match = route.match(/^admin\/sets\/([\w-]{1,64})$/)
  if (!match) throw new RequestError(404, 'Set unavailable.')
  return json(await detail(db, match[1]))
}
