import { capture, report, trafficSource, type Destinations, type Traffic } from './signals'
import { support } from './support'
import { CommissionError } from './commissionError'
import { validateIdea } from './ideas'
import { listPasskeys, removePasskey } from './passkeys'
import { manageApiKeys, handlePersonalApi } from './personalApi'
import { authFor, browserAuth, signInStatus, type AuthEnv } from './betterAuth'
import { resolveSession, startLinkEmail, updateDisplayName, verifyLinkEmail } from './continuity'
import { normalizeRules, readEdition } from './originality'
import { listed, noonfall, shelf } from './catalog'
import { curated, publishedArt, rating } from './publicEditions'
import { approve, cappedKeys, funding, held, hostKeys, settle, type Sponsor } from './funding'
import { Trace } from './trace'
import { projectMaking } from './procession'
import { admin, canSponsor } from './admin'
import { measurePace, sendFeedback, type Night } from './nightReport'
import { compact, cursorHeader, withBellFrames } from './snapshot'
import type { BellView } from './bell/model'
import { authenticate, currentUser, recoveryCode, RequestError, throttle } from './auth'
import type { Body, User } from './auth'
import { bellWorld } from './bellSet'
import { act, createRoom, duelsOf, joinRoom, view } from './engine'
import type { Room, Action } from './engine'
import { createWorld } from './generation'
import { FEATURED_ID, featuredWorld } from './featured'
import { SCHOOLS, type World } from './world'

import { buildOpenApiSpec } from './openapi'
import { buildLlmsTxt } from './llms'
import pkg from '../package.json'
import { advanceWork, painting, workStage, type Work, type StudioEnv } from './commission'
interface Env extends StudioEnv, Destinations, AuthEnv {
  DB: D1Database
  ASSETS: Fetcher
  CHECKOUT?: Fetcher
  COMMIT_SHA?: string
  APP_VERSION?: string
  local?: boolean
  operator?: boolean
}
interface Setup extends Night {
  playthrough?: string
  traffic?: Traffic
  sponsor?: Sponsor
  creditReleased?: boolean
  failure?: string
  runId?: string
  started?: number
  studio?: boolean
  job?: Work
  worldId?: string
  remixIds?: string[]
  sourceTitle?: string
  // A lobby may change hands without changing who selected its private source.
  sourceOwner?: string
}
interface Table {
  room: Room
  setup: Setup
  version: number
}
const invalid = () => new RequestError(400, 'Check your request and try again.')
const missing = () => new RequestError(404, 'No table found. Check your invite code.')
const stale = () => new RequestError(409, 'The table changed. Check the latest cards and try again.')
const heartbeatMs = 10_000
const awayMs = 40_000
// A cookie change in another tab must not silently move this tab to a friend's
// seat. Existing clients without the optional seat header still use the cookie.
function checkSeat(req: Request, userId: string) {
  const expected = req.headers.get('X-WM-Seat')
  if (expected !== null && expected !== userId) {
    throw new RequestError(401, 'Your player changed in another tab. Reopen the table to continue.')
  }
  return expected !== null
}
const responseHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }

function json(data: unknown, status = 200, cookies?: string | string[]) {
  const headers = new Headers(responseHeaders)
  if (typeof cookies === 'string') headers.append('set-cookie', cookies)
  else if (Array.isArray(cookies)) {
    for (const c of cookies) if (c) headers.append('set-cookie', c)
  }
  return Response.json(data, { status, headers })
}

function checkSameOrigin(req: Request, env?: AuthEnv) {
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  const expected = new URL(req.url).origin
  const allowed = env?.ORIGIN ? [expected, env.ORIGIN] : [expected]
  if ((origin && !allowed.includes(origin)) || (site && !['same-origin', 'none'].includes(site))) {
    throw new RequestError(403, 'Open Maelstrom directly to play.')
  }
}

async function readBody(req: Request, limit = 8192, env?: AuthEnv): Promise<Body> {
  checkSameOrigin(req, env)
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected JSON.')
  }

  const reader = req.body?.getReader()
  if (!reader) throw invalid()
  const bytes = new Uint8Array(limit)
  let length = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if (length + value.length > bytes.length) {
      await reader.cancel()
      throw new RequestError(413, 'Request too large.')
    }
    bytes.set(value, length)
    length += value.length
  }
  let data
  try {
    data = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)))
  } catch {
    throw invalid()
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid()
  return data
}

async function home(env: Env, user: User | null, cookies?: string | string[]) {
  const db = env.DB
  const signIn = signInStatus(env)
  if (!user) return json({ user: null, rooms: [], worlds: [], signIn }, 200, cookies)
  const authUserId = user.authUserId ?? user.id
  const [rooms, worlds, access, passkeys] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT r.code,r.phase,r.title,r.updated,r.players,
          coalesce(json_extract(r.state,'$.format'),'draft') AS format
                FROM seats s JOIN rooms r ON r.code=s.code WHERE s.user_id=?
                ORDER BY r.updated DESC`,
      )
      .bind(user.id),
    db
      .prepare(
        `SELECT w.id,w.title,w.description,w.rule_name AS ruleName,w.rule_text AS ruleText,l.created,
                       json_extract(w.data,'$.seed') AS seed
                FROM library l JOIN worlds w ON w.id=l.world_id WHERE l.user_id=?
                ORDER BY l.created DESC`,
      )
      .bind(user.id),
    db.prepare('SELECT 1 FROM dashboard_access WHERE user_id=?').bind(user.id),
    db.prepare('SELECT COUNT(*) AS n FROM "passkey" WHERE "userId"=?').bind(authUserId),
  ])
  const passkeyCount = Number((passkeys.results[0] as { n: number } | undefined)?.n ?? 0)
  return json(
    {
      user: {
        id: user.id,
        name: user.name,
        guest: user.guest,
        hasRecovery: user.hasRecovery,
        email: user.email ?? null,
        hasPassword: !!user.hasPassword,
        passkeys: user.guest ? 0 : passkeyCount,
      },
      signIn,
      ...(!user.guest && access.results.length ? { dashboard: true } : {}),
      rooms: rooms.results,
      worlds: worlds.results.map((w) => ({ ...w, ruleText: normalizeRules(String(w.ruleText)) })),
    },
    200,
    cookies,
  )
}

// Preserve the first published card list even if the procedural generator later changes.
async function featured(db: D1Database): Promise<World> {
  const row = await db
    .prepare('SELECT data FROM worlds WHERE id=?')
    .bind(FEATURED_ID)
    .first<{ data: string }>()
  return row ? readEdition(row.data) : featuredWorld()
}

async function archived(db: D1Database, userId: string, id: string): Promise<World> {
  const edition = curated.get(id)
  if (edition) return structuredClone(edition)
  if (id === 'bell') {
    const first = await db.prepare("SELECT data FROM worlds WHERE id='bell'").first<{ data: string }>()
    return first ? readEdition(first.data) : bellWorld()
  }
  if (id === FEATURED_ID) return featured(db)
  if (id === noonfall) {
    const entry = await db
      .prepare('SELECT data FROM worlds WHERE id=? AND title=?')
      .bind(id, 'Noonfall')
      .first<string>('data')
    if (entry) return { ...readEdition(entry), ideas: [], parents: [] }
    throw new RequestError(404, 'This edition is unavailable.')
  }
  const row = await db
    .prepare('SELECT data FROM library l JOIN worlds w ON w.id=l.world_id WHERE l.user_id=? AND w.id=?')
    .bind(userId, id)
    .first<{ data: string }>()
  if (!row) throw new RequestError(404, 'That world is not in your archive.')
  return readEdition(row.data)
}

async function sources(db: D1Database, userId: string, input: Body) {
  const { worldId, remixIds } = input
  if (worldId != null && typeof worldId !== 'string') throw invalid()
  if (
    remixIds != null &&
    (!Array.isArray(remixIds) ||
      remixIds.length > 2 ||
      !remixIds.every((id) => typeof id === 'string' && id))
  )
    throw invalid()
  if (worldId && remixIds?.length) throw invalid()
  const ids = worldId ? [worldId] : Array.from(new Set<string>(remixIds ?? []))
  const setup: Setup = {}
  if (input.studio != null && typeof input.studio !== 'boolean') throw invalid()
  if (input.studio && !ids.length) setup.studio = true
  if (worldId) setup.worldId = worldId
  else if (ids.length) setup.remixIds = ids
  const parents = await Promise.all(ids.map((id) => archived(db, userId, id)))
  if (parents.length) setup.sourceOwner = userId
  if (parents.length) setup.sourceTitle = parents.map((w) => w.name).join(' + ')
  return { setup, parents }
}

function rules<T>(fn: () => T): T {
  try {
    return fn()
  } catch (err) {
    if (err instanceof Error && err.name === 'Error') throw new RequestError(400, err.message)
    throw err
  }
}

async function start(
  env: Env,
  user: User,
  room: Room,
  setup: Setup,
  parents: World[],
  connection: unknown,
) {
  if (user.id !== room.host || room.stage !== 'lobby' || room.players.length < 2) {
    throw new RequestError(400, 'The host can start with at least two seats filled.')
  }
  if (!setup.worldId) {
    setup.runId = crypto.randomUUID()
    setup.started = Date.now()
  }
  if (!setup.worldId && !env.local) setup.studio = true
  if (setup.studio) {
    if (!room.players.some((p) => !p.bot && !validateIdea(p.idea)))
      throw new RequestError(400, 'Save an idea before generating your set.')
    setup.sponsor = env.local ? undefined : await approve(env, user, connection)
    delete setup.creditReleased
    delete setup.failure
    setup.job = { step: 0, editionVersion: 2 }
    return
  }
  const ideas = room.players.map((p) => p.idea).filter(Boolean)
  // Redrafts reuse the saved cards without an art search or inference.
  let world = parents[0]
  if (!setup.worldId) {
    const recent = await env.DB.prepare(
      'SELECT w.data FROM library l JOIN worlds w ON w.id=l.world_id WHERE l.user_id=? ORDER BY l.created DESC LIMIT 4',
    )
      .bind(user.id)
      .all<{ data: string }>()
    const trace = new Trace(env.DB, setup.runId!)
    await trace.step('Quick Classic', 'Local design. No provider calls.', 'local')
    world = await createWorld(
      ideas,
      parents,
      undefined,
      recent.results.map((r) => JSON.parse(r.data) as World),
      trace,
    )
  }
  rules(() => act(room, user.id, { type: 'start' }, world))
}

function inviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % 32]).join('')
}

function tableResponse(
  { room, version, setup }: Table,
  user: User,
  cursor: string | null = null,
  online?: string[],
  frames?: BellView[],
) {
  const visible = view(room, user.id)
  if (setup.rehearsal) visible.rehearsal = true
  const snapshot = {
    code: room.code,
    version,
    sourceTitle: setup.sourceTitle,
    redraft: !!setup.worldId,
    ...(setup.studio && { studio: true }),
    ...(setup.creditReleased && setup.sponsor?.owner === user.id && { creditReleased: true }),
    ...(setup.failure && { failure: setup.failure }),
    ...(setup.job && { making: projectMaking(setup.job) }),
    ...(online && room.stage === 'lobby' && { online }),
    view: visible,
  }
  const small = compact(snapshot, cursor, frames)
  if (small)
    return new Response(small, {
      headers: { ...responseHeaders, 'content-type': 'application/json', [cursorHeader]: '1' },
    })
  return json({ ...snapshot, view: withBellFrames(visible, frames) })
}

type Stored = { state: string; setup: string; version: number; data: string | null }
function restore(data: Stored): Table {
  const room: Room = JSON.parse(data.state)
  room.world = data.data ? readEdition(data.data) : null
  const setup: Setup = JSON.parse(data.setup)
  if (room.world && (setup.worldId === noonfall || curated.has(setup.worldId ?? ''))) {
    room.world.ideas = []
    room.world.parents = []
  }
  return { room, setup, version: data.version }
}

async function loadTable(db: D1Database, code: string, userId?: string): Promise<Table> {
  const data = await db
    .prepare(
      `SELECT r.state, r.setup, r.version, w.data FROM rooms r LEFT JOIN worlds w ON w.id=r.world_id
     WHERE r.code=? AND (? IS NULL OR EXISTS(SELECT 1 FROM seats WHERE code=r.code AND user_id=?))`,
    )
    .bind(code, userId ?? null, userId ?? null)
    .first<Stored>()
  if (!data) throw missing()
  return restore(data)
}

// Updating presence must leave the room revision alone. That revision governs
// simultaneous picks, host controls and the snapshot cache.
async function heartbeat(db: D1Database, code: string, id: string, now: number) {
  await db
    .prepare(
      `UPDATE seats SET last_seen=?, checkout_until=0 WHERE code=? AND user_id=? AND last_seen<=?
       AND EXISTS (SELECT 1 FROM rooms WHERE code=? AND phase='lobby')`,
    )
    .bind(now, code, id, now - heartbeatMs, code)
    .run()
}

// Auth, membership and revision are checked together on every read. Never
// read another seat's snapshot, even if the supplied revision happens to match.
async function seated(env: Env, req: Request, code: string, since: number, body?: Body) {
  const resolved = await resolveSession(env, req)
  if (!resolved) throw new RequestError(401, 'Sign in to continue.')
  const user = resolved.user
  const presence = checkSeat(req, user.id)
  const now = Date.now()
  const row = await env.DB.prepare(
    `SELECT r.version, CASE WHEN r.version != ? THEN r.setup END AS setup,
      CASE WHEN r.version != ? THEN r.state END AS state, w.data, seat.last_seen,
      CASE WHEN r.phase='lobby' THEN (
        SELECT json_group_array(m.user_id) FROM seats m
        WHERE m.code=r.code AND (m.last_seen>=? OR m.checkout_until>? OR m.user_id=?)
      ) END AS online
    FROM seats seat
    JOIN rooms r ON r.code=seat.code
    LEFT JOIN worlds w ON w.id=r.world_id AND r.version != ?
    WHERE seat.user_id=? AND seat.code=?`,
  )
    .bind(since, since, now - awayMs, now, user.id, since, user.id, code)
    .first<Stored & { last_seen: number; online: string | null }>()
  if (!row || !row.version) throw missing()
  const connected: string[] = row.online ? JSON.parse(row.online) : []
  if (row.online && row.last_seen <= now - heartbeatMs) await heartbeat(env.DB, code, user.id, now)
  const online = presence && row.online ? connected : undefined
  if (!body && row.version === since) return json({ unchanged: true, online }, 200, resolved.setCookies)
  const table = restore(row)
  const cursor = req.headers.get(cursorHeader)
  if (body?.forge === true) {
    if (table.setup.job && table.setup.sponsor && (table.setup.job.lease ?? 0) <= Date.now()) {
      // The response stays open throughout a long inference. JSON permits
      // whitespace before the value. Other seats observe the same lease.
      const encoder = new TextEncoder()
      let ticker: ReturnType<typeof setInterval>
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          let closed = false
          const send = (text: string) => {
            if (!closed)
              try {
                controller.enqueue(encoder.encode(text))
              } catch {
                closed = true
              }
          }
          send(' ')
          ticker = setInterval(() => send(' '), 10000)
          try {
            send(JSON.stringify({ ok: (await progress(env, table)) !== false }))
          } catch {
            console.error('Commission checkpoint could not be saved', table.setup.runId)
            send('{"ok":false}')
          } finally {
            clearInterval(ticker)
            if (!closed) controller.close()
          }
        },
        cancel() {
          clearInterval(ticker)
        },
      })
      return new Response(body, { headers: { ...responseHeaders, 'content-type': 'application/json' } })
    }
    return json({ ok: table.setup.job ? (await progress(env, table)) !== false : !table.setup.failure })
  }
  if (body && table.setup.job) throw stale()
  return body
    ? move(env, user, body, table, cursor, connected, presence)
    : tableResponse(table, user, cursor, online)
}

// Each D1 batch commits in order as one transaction. For an update, every
// auxiliary write checks the exact same old revision as the final state write.
// A lost race therefore cannot add a seat, leak a world or overwrite a move.
async function persist(
  db: D1Database,
  table: Table,
  addUser: User | null,
  starting: boolean,
  removal?: { id: string; requireAway: boolean },
) {
  const { room, setup, version } = table
  const { code, world, players, stage } = room
  const now = Date.now()
  measurePace(setup, room, starting, now)
  const initial = version === 0
  const statements: D1PreparedStatement[] = []
  // A returning player's heartbeat can win without changing the room version.
  // Check it again inside the transaction, both on membership and room state.
  const check =
    'code=? AND version=?' +
    (removal?.requireAway
      ? ' AND NOT EXISTS (SELECT 1 FROM seats WHERE code=? AND user_id=? AND (last_seen>=? OR checkout_until>?))'
      : '')
  const matches = 'EXISTS (SELECT 1 FROM rooms WHERE ' + check + ')'
  const condition = initial ? '' : ' WHERE ' + matches
  const guard = initial ? [] : [code, version]
  if (removal?.requireAway) guard.push(code, removal.id, now - awayMs, now)
  if (
    starting &&
    world &&
    (!setup.worldId ||
      curated.has(setup.worldId) ||
      setup.worldId === FEATURED_ID ||
      setup.worldId === 'bell')
  ) {
    const insert =
      curated.has(world.id) || world.id === FEATURED_ID || world.id === 'bell'
        ? 'INSERT OR IGNORE'
        : 'INSERT'
    statements.push(
      db
        .prepare(
          insert +
            ' INTO worlds(id,title,description,rule_name,rule_text,data) SELECT ?,?,?,?,?,?' +
            condition,
        )
        .bind(
          world.id,
          world.name,
          world.lore,
          world.ruleName,
          world.ruleText,
          JSON.stringify(world),
          ...guard,
        ),
    )
  }
  // Arbitrate the last provider slot in the same D1 transaction as a start.
  // A studio start creates no purchase, so it must honor held credits itself.
  const limit = setup.sponsor?.slotLimit
  if (setup.sponsor) delete setup.sponsor.slotLimit
  const capacity = limit === undefined ? '' : '(' + held + ') < ?'
  const limits = limit === undefined ? [] : [limit]
  const state = JSON.stringify({ ...room, world: null })
  const fields = [
    now,
    stage,
    world?.name ?? setup.sourceTitle ?? 'Waiting for players',
    players.length,
    world?.id ?? null,
    state,
  ]
  if (initial) {
    statements.push(
      db
        .prepare(
          'INSERT INTO rooms(updated,phase,title,players,world_id,state,code,setup) SELECT ?,?,?,?,?,?,?,?' +
            (capacity ? ' WHERE ' + capacity : ''),
        )
        .bind(...fields, code, JSON.stringify(setup), ...limits),
    )
  }
  if (addUser) {
    statements.push(
      db
        .prepare(
          'INSERT INTO seats(code,user_id,last_seen) SELECT ?,?,?' +
            (initial && capacity ? ' WHERE EXISTS(SELECT 1 FROM rooms WHERE code=?)' : condition),
        )
        .bind(code, addUser.id, now, ...(initial && capacity ? [code] : guard)),
    )
  }
  if (removal) {
    statements.push(
      db
        .prepare('DELETE FROM seats WHERE code=? AND user_id=? AND ' + matches)
        .bind(code, removal.id, ...guard),
    )
  }
  if (starting && world) {
    for (const player of players.filter((p) => !p.bot)) {
      statements.push(
        db
          .prepare('INSERT OR IGNORE INTO library(user_id,world_id,created) SELECT ?,?,?' + condition)
          .bind(player.id, world.id, now, ...guard),
      )
    }
  }
  if (!initial) {
    statements.push(
      db
        .prepare(
          `UPDATE rooms SET updated=?,phase=?,title=?,players=?,world_id=?,state=?,setup=?,version=version+1
       WHERE ` +
            check +
            (capacity ? ' AND ' + capacity : ''),
        )
        .bind(...fields, JSON.stringify(setup), ...guard, ...limits),
    )
  }
  const results = await db.batch(statements).catch((error) => {
    if (String(error).includes('one_use')) throw stale()
    if (String(error).includes('one_active_commission_per_host'))
      throw new RequestError(409, 'Wait for your current commission to finish.')
    throw error
  })
  if (capacity && !results[initial ? 0 : results.length - 1].meta.changes)
    throw new RequestError(409, 'Studio capacity changed. Review the set again.')
  // The primary key and version guard match at most one room. D1 also
  // counts the phase event written by its trigger on a successful move.
  if (!initial && !results[results.length - 1].meta.changes) return false
  table.version++
  return true
}

function idea(room: Room, user: User, value: unknown) {
  if (value == null || value === '') return
  if (typeof value !== 'string') throw invalid()
  rules(() => act(room, user.id, { type: 'idea', idea: value }))
}

function tablePlayer(user: User, nickname: unknown, room?: Room) {
  let name = user.name
  if (user.guest && nickname != null) {
    if (typeof nickname !== 'string') throw invalid()
    const value = nickname.normalize('NFC').trim().replace(/ +/g, ' ')
    if (value) {
      if (!/^[\p{L}\p{N}\p{M} ._’'-]{2,20}$/u.test(value) || !/[\p{L}\p{N}]/u.test(value)) {
        throw new RequestError(
          400,
          'Use 2–20 letters, numbers, spaces, periods, underscores, dashes or apostrophes.',
        )
      }
      name = value
    }
  }
  const taken = new Set(room?.players.map((p) => p.name.toLowerCase()))
  let label = name
  for (let n = 2; taken.has(label.toLowerCase()); n++) label = name + ' (' + n + ')'
  return { id: user.id, name: label }
}

async function newTable(env: Env, user: User, body: Body, presence: boolean, traffic: Traffic) {
  if (!env.local && !body.worldId) {
    if (body.remixIds || !body.studio)
      throw new RequestError(402, 'Choose an edition or commission a custom set.')
    if (user.guest) throw new RequestError(403, 'Sign in to host a custom set.')
  }
  if (body.format !== undefined && body.format !== 'draft' && body.format !== 'sealed') throw invalid()
  if (body.solo != null && typeof body.solo !== 'boolean') throw invalid()
  const { setup, parents } = await sources(env.DB, user.id, body)
  if (body.rehearsal === true) setup.rehearsal = true
  else setup.playthrough = crypto.randomUUID()
  if (traffic) setup.traffic = traffic
  if (setup.studio) {
    const error = validateIdea(body.idea)
    if (error) throw new RequestError(400, error)
  }
  const room = createRoom(
    inviteCode(),
    tablePlayer(user, body.nickname),
    !!body.solo,
    undefined,
    body.format,
  )
  idea(room, user, body.idea)
  if (body.solo) await start(env, user, room, setup, parents, body.funding)
  const table = { room, setup, version: 0 }
  await persist(env.DB, table, user, !!body.solo)
  return tableResponse(table, user, null, presence ? [user.id] : undefined)
}

async function join(db: D1Database, user: User, body: Body, code: string, presence: boolean) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const table = await loadTable(db, code)
    const seated = table.room.players.some((p) => p.id === user.id)
    if (!seated) {
      if (table.setup.job) throw new RequestError(409, 'The game master has already started.')
      rules(() => joinRoom(table.room, tablePlayer(user, body.nickname, table.room)))
      idea(table.room, user, body.idea)
      if (!(await persist(db, table, user, false))) continue
    }
    if (table.room.stage === 'lobby') {
      if (seated) await heartbeat(db, code, user.id, Date.now())
      if (presence) {
        const rows = await db
          .prepare('SELECT user_id FROM seats WHERE code=? AND (last_seen>=? OR checkout_until>?)')
          .bind(code, Date.now() - awayMs, Date.now())
          .all<{ user_id: string }>()
        const online = rows.results.map((r) => r.user_id)
        return tableResponse(table, user, null, online)
      }
    }
    return tableResponse(table, user)
  }
  throw stale()
}

function parseAction(input: unknown): Action {
  if (!input || typeof input !== 'object') throw invalid()
  const action = input as Action
  switch (action.type) {
    case 'idea':
      if (typeof action.idea === 'string') return action
      break
    case 'bell':
    case 'pick':
      if (Number.isInteger(action.index)) return action
      break
    case 'deck':
      if (
        Array.isArray(action.indices) &&
        action.indices.every(Number.isInteger) &&
        (action.lands === undefined ||
          (Array.isArray(action.lands) &&
            action.lands.length === 17 &&
            action.lands.every((s) => SCHOOLS.includes(s))))
      )
        return action
      break
    case 'cast':
      if (
        Number.isInteger(action.index) &&
        (action.target == null || typeof action.target === 'string') &&
        (action.lands === undefined ||
          (Array.isArray(action.lands) &&
            action.lands.length <= 17 &&
            action.lands.every(Number.isInteger)))
      )
        return action
      break
    case 'attack':
      if (Array.isArray(action.attackers) && action.attackers.every((id) => typeof id === 'string'))
        return action
      break
    case 'block':
      if (
        action.blocks &&
        typeof action.blocks === 'object' &&
        !Array.isArray(action.blocks) &&
        Object.values(action.blocks).every((id) => typeof id === 'string')
      )
        return action
      break
    case 'transfer':
    case 'dismiss':
    case 'removeBot':
      if (typeof action.id === 'string') return action
      break
    case 'leave':
    case 'claim':
    case 'handoff':
    case 'bot':
    case 'start':
    case 'pass':
    case 'concede':
      return action
  }
  throw invalid()
}

// During a bracket, four pairs can be playing continuously. An ordinary move
// changes only one duel and its two seat sequences. Compare those seats in D1
// so unrelated turns can't starve this pair of a successful room write.
function parallelDuel(room: Room, actor: string, action: Action) {
  if (
    room.stage !== 'battle' ||
    !['bell', 'cast', 'pass', 'attack', 'block'].includes(action.type) ||
    room.bracket.filter((m) => !m.winner).length < 2
  )
    return
  const duels = duelsOf(room)
  const index = duels.findIndex((d) => !d.winner && d.sides.some((s) => s.id === actor))
  if (index < 0) return
  const duel = duels[index]
  const [a, b] = duel.sides.map(({ id }) => {
    const i = room.players.findIndex((p) => p.id === id)
    return { path: `$.players[${i}]`, id, seq: room.players[i].seq }
  })
  return { index, duel, a, b }
}

async function persistDuel(
  db: D1Database,
  table: Table,
  { index, duel, a, b }: NonNullable<ReturnType<typeof parallelDuel>>,
) {
  const { room, version } = table
  const result = await db
    .prepare(
      `UPDATE rooms SET updated=?, version=version+1,
       state=json_set(state, ?, json(?), ?, ?, ?, ?)
     WHERE code=? AND phase='battle' AND json_extract(state,'$.round')=?
       AND json_extract(state,?)=? AND json_extract(state,?)=?
       AND json_extract(state,?)=? AND json_extract(state,?)=?
     RETURNING version, CASE WHEN version!=? THEN state END AS merged`,
    )
    .bind(
      Date.now(),
      `$.${room.bellDuels ? 'bellDuels' : 'duels'}[${index}]`,
      JSON.stringify(duel),
      a.path + '.seq',
      a.seq + 1,
      b.path + '.seq',
      b.seq + 1,
      room.code,
      room.round,
      a.path + '.id',
      a.id,
      a.path + '.seq',
      a.seq,
      b.path + '.id',
      b.id,
      b.path + '.seq',
      b.seq,
      version + 1,
    )
    .first<{ version: number; merged: string | null }>()
  if (!result) return false
  // Return the committed bracket even if a different match finished meanwhile.
  if (result.merged) table.room = { ...JSON.parse(result.merged), world: room.world }
  table.version = result.version
  return true
}

async function move(
  env: Env,
  user: User,
  body: Body,
  initial: Table,
  cursor: string | null,
  connected: string[],
  presence: boolean,
) {
  const action = parseAction(body.action)
  // Seats advance their sequence on each duel change, independently of parallel matches.
  const rebase = ['bell', 'idea', 'pick', 'deck', 'pass', 'attack', 'block', 'cast', 'concede'].includes(
    action.type,
  )
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 1) throw invalid()
  const attempts = initial.room.stage === 'battle' ? 16 : 8
  for (let attempt = 0; attempt < attempts; attempt++) {
    const table = attempt === 0 ? initial : await loadTable(env.DB, initial.room.code, user.id)
    const room = table.room
    if (table.setup.job) throw stale()
    const seat = room.players.find((p) => p.id === user.id)
    if (!seat) throw missing()
    if (
      table.version !== body.version &&
      (!rebase || seat.seq !== body.seq || table.version < (body.version as number))
    ) {
      throw stale()
    }
    const pair = body.seq === seat.seq ? parallelDuel(room, user.id, action) : undefined
    // A failed compare-and-swap can retry the entire action. Only return
    // playback produced by the attempt that actually committed.
    const bellFrames: BellView[] | undefined = action.type === 'bell' ? [] : undefined
    const priorHost = room.host
    const removal =
      action.type === 'leave'
        ? { id: user.id, requireAway: false }
        : action.type === 'claim' || action.type === 'dismiss'
          ? { id: action.type === 'claim' ? priorHost : action.id, requireAway: true }
          : undefined
    if (action.type === 'start') {
      const { parents } = await sources(env.DB, table.setup.sourceOwner ?? user.id, { ...table.setup })
      await start(env, user, room, table.setup, parents, body.funding)
    } else {
      const away = removal?.requireAway && !connected.includes(removal.id)
      rules(() =>
        act(room, user.id, action, undefined, {
          hostAway: !!away && action.type === 'claim',
          awayId: away ? removal?.id : undefined,
          bellFrames,
        }),
      )
      if (room.host !== priorHost && table.setup.sourceTitle) table.setup.sourceOwner ??= priorHost
    }
    // A win can eliminate a player or start the next round. Always commit
    // those transitions, including the entire bracket, in one transaction.
    const saved =
      pair && !pair.duel.winner
        ? await persistDuel(env.DB, table, pair)
        : await persist(env.DB, table, null, action.type === 'start', removal)
    if (saved) {
      if (action.type === 'leave') return json({ left: true })
      return tableResponse(table, user, cursor, presence ? connected : undefined, bellFrames)
    }
    if (!rebase || body.seq == null) break
  }
  throw stale()
}

// Claim one bounded step. A revision protects against a slow worker waking
// after lease expiry. Paid sheet identities live independently of the lease.
async function progress(env: Env, table: Table) {
  const job = table.setup.job
  if (!job || (job.lease ?? 0) > Date.now()) return
  const room = table.room
  job.lease = Date.now() + (table.setup.sponsor ? 330000 : 130000)
  const claim = await env.DB.prepare(
    'UPDATE rooms SET setup=?, version=version+1, updated=? WHERE code=? AND version=?',
  )
    .bind(JSON.stringify(table.setup), Date.now(), room.code, table.version)
    .run()
  if (!claim.meta.changes) return
  table.version++
  // The seat or cron advancing a job cannot change who paid for it.
  const sponsor = table.setup.sponsor
  const run = table.setup.runId!
  const trace = new Trace(env.DB, run)
  let world: World | undefined
  try {
    let scoped = await hostKeys(env, sponsor, room.code)
    if (sponsor && (job.designer || job.painting)) scoped = await cappedKeys(scoped)
    world = await advanceWork(
      { DB: env.DB, IMAGES: env.IMAGES, ...scoped, payer: sponsor?.owner, purchase: sponsor?.purchase },
      room.code,
      job,
      room.players.map((p) => p.idea).filter(Boolean),
      trace,
    )
    if (world) {
      const next = structuredClone(room)
      act(next, next.host, { type: 'start' }, world)
      table.room = next
      delete table.setup.job
    }
  } catch (err) {
    const stage = world ? 'Opening packs' : workStage(job)
    // The public projection contains only a stage. The operator gets a safe
    // diagnostic, never provider payloads, headers or arbitrary exceptions.
    const cause = err instanceof CommissionError ? err.message : 'Validation or processing error'
    const funding = sponsor?.purchase ? 'released' : sponsor?.studio ? 'studio' : 'none'
    const stopped = Date.now()
    const failure = {
      ...table.setup,
      failure: stage,
      creditReleased: !!sponsor?.purchase,
      sponsor: sponsor && { owner: sponsor.owner },
    }
    delete failure.job
    const guard = "code=? AND version=? AND json_extract(setup,'$.runId')=?"
    const args = [room.code, table.version, run]
    const result = await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO failed_commissions(run,code,opened,stopped,funding,stage,checkpoint) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE ' +
          guard +
          ')',
      ).bind(
        run,
        room.code,
        table.setup.started ?? stopped,
        stopped,
        funding,
        stage,
        JSON.stringify(job),
        ...args,
      ),
      env.DB.prepare('UPDATE rooms SET setup=?,updated=?,version=version+1 WHERE ' + guard).bind(
        JSON.stringify(failure),
        stopped,
        ...args,
      ),
    ])
    if (result[1].meta.changes) {
      console.error('Commission failed', { run, stage, cause })
      await trace.step(stage, cause, 'failed')
    }
    return false
  }
  return await persist(env.DB, table, null, !!world)
}

async function availableShelf(db: D1Database) {
  const hasNoonfall = !!(await db
    .prepare('SELECT 1 FROM worlds WHERE id=? AND title=?')
    .bind(noonfall, 'Noonfall')
    .first())
  return shelf
    .filter((s) => s.id !== noonfall || hasNoonfall)
    .map((s) => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
      hook: s.hook,
      released: s.released,
      size: s.size,
      engine: curated.get(s.id)?.bell || s.id === 'bell' ? 'bell' : 'classic',
      cover: s.cover,
      url: '/api/worlds/' + s.id,
      pageUrl: '/sets/' + s.slug,
    }))
}

// The app's own screens share one HTML shell. Anything else that isn't a file is a real 404,
// still served with the shell so a person sees "Lost in the wilds" and a way home.
async function page(req: Request, env: Env, url: URL) {
  const shell = () => env.ASSETS.fetch(new Request(new URL('/', url), req))
  const set = /^\/sets\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1]
  const edition = set && shelf.find((w) => w.slug === set)
  if (/^\/(how-to-play|sign-in|settings|sets)?\/?$/.test(url.pathname) || edition) {
    const response = await shell()
    // Start the visible print alongside the bundle. A table or cover study can
    // have entirely different artwork, even though it shares the same shell.
    const cover = edition
      ? edition.cover
      : url.pathname === '/' && !url.search && '/art/covers/vortex.webp'
    if (!cover || response.status !== 200) return response
    const page = new Response(response.body, response)
    page.headers.append('Link', '<' + cover + '>; rel=preload; as=image; fetchpriority=high')
    return page
  }
  const file = await env.ASSETS.fetch(req)
  if (file.status !== 404) return file
  // A conditional request must still get the page and its 404, never an empty 304.
  const lost = await env.ASSETS.fetch(new URL('/', url), { headers: { Accept: 'text/html' } })
  const headers = new Headers(lost.headers)
  headers.set('cache-control', 'no-store')
  return new Response(req.method === 'HEAD' ? null : lost.body, { status: 404, headers })
}
async function handle(req: Request, env: Env) {
  const url = new URL(req.url)
  if (
    url.hostname === 'wildmagic.mistystep.io' &&
    !url.pathname.startsWith('/api/') &&
    !(await currentUser(env, req))
  ) {
    url.hostname = 'maelstrom.mistystep.io'
    return Response.redirect(url.href, 302)
  }
  if (!['maelstrom.mistystep.io', 'wildmagic.mistystep.io'].includes(url.hostname))
    env = {
      DB: env.DB,
      ASSETS: env.ASSETS,
      BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
      EMAIL: env.EMAIL,
      EMAIL_FROM: env.EMAIL_FROM,
      ORIGIN: env.ORIGIN,
      COMMIT_SHA: env.COMMIT_SHA,
      APP_VERSION: env.APP_VERSION,
      local: ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    }
  if (/^\/admin\/?$/.test(url.pathname)) {
    const desk = await env.ASSETS.fetch(new Request(new URL('/', url), req))
    const headers = new Headers(desk.headers)
    headers.set(
      'content-security-policy',
      "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'; script-src 'self'; object-src 'none'; img-src 'self' data:",
    )
    headers.set('x-frame-options', 'DENY')
    headers.set('x-robots-tag', 'noindex, nofollow')
    headers.set('referrer-policy', 'no-referrer')
    headers.set('cache-control', 'private, no-store')
    return new Response(desk.body, { status: desk.status, headers })
  }
  if (/^\/(privacy|terms)\/?$/.test(url.pathname)) {
    const slug = url.pathname.replace(/^\/|\/$/g, '')
    return env.ASSETS.fetch(new Request(new URL('/' + slug, url), req))
  }
  if (url.pathname === '/openapi.json') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Method not allowed.' }, 405)
    const spec = buildOpenApiSpec(env.ORIGIN || url.origin)
    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
    }
    return new Response(req.method === 'HEAD' ? null : JSON.stringify(spec, null, 2) + '\n', {
      status: 200,
      headers,
    })
  }
  if (url.pathname === '/llms.txt') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Method not allowed.' }, 405)
    const body = buildLlmsTxt(env.ORIGIN || url.origin, await availableShelf(env.DB))
    const headers = {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff',
    }
    return new Response(req.method === 'HEAD' ? null : body, { status: 200, headers })
  }
  if (!url.pathname.startsWith('/api/')) return page(req, env, url)

  // Better Auth endpoints (/api/auth/*) and the read-only Personal API (/api/v1/*).
  if (url.pathname.startsWith('/api/auth/')) {
    if (!signInStatus(env).on) return json({ error: 'Sign-in is not configured on this server.' }, 503)
    return browserAuth(req, env)
  }
  if (url.pathname === '/api/v1' || url.pathname.startsWith('/api/v1/')) {
    if (!signInStatus(env).on) {
      return json({ error: 'Personal API is not configured on this server.', docs: '/agents.md' }, 503)
    }
    return handlePersonalApi(req, env.DB, authFor(req, env), env.ORIGIN || url.origin)
  }

  const route = url.pathname.slice(5)
  const db = env.DB
  if (req.method === 'GET' && route === 'account/email/verify') {
    return verifyLinkEmail(env, req)
  }
  const post = req.method === 'POST'
  const del = req.method === 'DELETE'
  if (!post && !del && req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405)
  if (!post && !del && route === 'health') {
    await db.prepare('SELECT code FROM rooms LIMIT 1').first()
    const version = (env.APP_VERSION ?? '').trim() || pkg.version
    const sha = (env.COMMIT_SHA ?? '').trim() || 'dev'
    return json({
      ok: true,
      service: 'maelstrom',
      version,
      sha,
      release: sha,
      signIn: signInStatus(env),
      openapi: '/openapi.json',
      llms: '/llms.txt',
      links: {
        openapi: '/openapi.json',
        llms: '/llms.txt',
        agents: '/agents.md',
        personalApi: '/api/v1',
      },
    })
  }
  const art = route.match(/^paintings\/([0-9a-f-]{36})$/)
  if (art && !post && !del && publishedArt.has(art[1])) {
    // Published sheets are pinned by ID across redrafts. New art gets a new ID.
    // Keep the Assets ETag and conditional status. Never cache a miss or a private sheet publicly.
    const asset = await env.ASSETS.fetch(new Request(new URL('/editions/' + art[1] + '.webp', url), req))
    if (asset.status !== 200 && asset.status !== 304) return asset
    const sheet = new Response(asset.body, asset)
    sheet.headers.set('cache-control', 'public, max-age=31536000, immutable')
    return sheet
  }
  if (art && !post && !del) return painting(db, art[1])
  if (del) checkSameOrigin(req, env)
  const body = post ? await readBody(req, 8192, env) : {}
  if (post && route === 'visit') {
    const name = body.event
    if (
      typeof name !== 'string' ||
      !['home_opened', 'sets_opened', 'guide_opened', 'settings_opened', 'browser_error'].includes(name)
    )
      throw invalid()
    await throttle(db, req, 'visit', 100)
    const id = body.visit
    const series =
      typeof id === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : null
    await capture(db, name, trafficSource(req.headers.get('User-Agent')), series)
    return json({ ok: true })
  }
  if (route === 'admin' || route.startsWith('admin/')) return admin(env, req, route, body, json)
  if (post && ['login', 'signup', 'guest', 'logout', 'recover'].includes(route)) {
    const result = await authenticate(env, req, route, body)
    return home(env, result.user, result.cookies)
  }
  if (!post && !del && route === 'worlds') {
    const worlds = await availableShelf(db)
    return new Response(JSON.stringify({ worlds }), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    })
  }
  if (!post && !del && route.startsWith('worlds/') && listed(route.slice(7)))
    return json({ world: await archived(db, '', route.slice(7)) })
  if (route.startsWith('ratings/') && listed(route.slice(8))) {
    const user = await currentUser(env, req)
    if (post) {
      if (!user || !checkSeat(req, user.id))
        throw new RequestError(401, 'Sign in again to rate this set.')
      await throttle(db, req, 'rate', 30)
    }
    return json(await rating(db, route.slice(8), user, post ? { stars: body.stars } : undefined))
  }
  if ((route === 'funding' && !post && !del) || body.funding === 'operator') {
    env = { ...env, operator: !!req.headers.get('X-WM-Seat') && (await canSponsor(env, req)) }
  }
  const match = route.match(/^rooms\/([A-Z2-9]{6})(\/join)?$/i)
  if (match && !match[2] && !del) {
    const since = Number(url.searchParams.get('since'))
    return seated(
      env,
      req,
      match[1].toUpperCase(),
      post || !Number.isSafeInteger(since) ? -1 : since,
      post ? body : undefined,
    )
  }
  // Whether an invite code names a table, so a bad link can say so before anyone signs in.
  const peek = route.match(/^tables\/([A-Z2-9]{6})$/i)
  if (peek && !post && !del) {
    await throttle(db, req, 'peek', 60)
    const row = await db.prepare('SELECT 1 FROM rooms WHERE code=?').bind(peek[1].toUpperCase()).first()
    return json({ found: !!row })
  }
  const resolved = await resolveSession(env, req)
  const user = resolved?.user ?? null
  if (!post && !del && route === 'me') return home(env, user, resolved?.setCookies)
  if (!user) throw new RequestError(401, 'Sign in to continue.')
  if (post && route === 'account/name') {
    if (!checkSeat(req, user.id)) throw new RequestError(401, 'Reopen Settings for this account.')
    const name = await updateDisplayName(db, user, body.name)
    return home(env, { ...user, name }, resolved?.setCookies)
  }
  if (post && route === 'account/email') {
    if (!checkSeat(req, user.id)) throw new RequestError(401, 'Reopen Settings for this account.')
    return json(await startLinkEmail(env, req, user, body.email))
  }
  if (route === 'keys' || route.startsWith('keys/')) {
    return json(await manageApiKeys(env, req, user, route.slice(4), body))
  }
  if (route === 'support') {
    if (!checkSeat(req, user.id)) throw new RequestError(401, 'Reopen Settings for this account.')
    return json(await support(db, req, user, body))
  }
  if (route === 'passkeys' && !post && !del) {
    if (!checkSeat(req, user.id)) throw new RequestError(401, 'Reopen Settings for this account.')
    return json(await listPasskeys(db, user))
  }
  if (post && route === 'passkeys/remove') {
    if (typeof body.id !== 'string') throw new RequestError(400, 'Choose a passkey to remove.')
    return json(await removePasskey(db, req, user, body.id))
  }
  const pkDel = route.match(/^passkeys\/(.+)$/)
  if (del && pkDel) {
    return json(await removePasskey(db, req, user, decodeURIComponent(pkDel[1])))
  }
  if (route === 'funding' && !del) {
    if (!post) checkSeat(req, user.id)
    return json(await funding(env, req, user, body))
  }
  if (post && route === 'recovery-code') return json(await recoveryCode(db, req, body, user))
  if (!post && !del && route.startsWith('worlds/')) {
    return json({ world: await archived(db, user.id, route.slice(7)) })
  }
  const feedback = route.match(/^rooms\/([A-Z2-9]{6})\/feedback$/i)
  if (post && feedback) {
    checkSeat(req, user.id)
    await throttle(db, req, 'feedback', 60)
    const table = await loadTable(db, feedback[1].toUpperCase(), user.id)
    return json(await sendFeedback(db, table, user.id, body))
  }
  if (post && route === 'rooms') {
    await throttle(db, req, 'create', 40)
    return newTable(
      env,
      user,
      body,
      checkSeat(req, user.id),
      trafficSource(req.headers.get('User-Agent')),
    )
  }
  if (!match) throw missing()
  const code = match[1].toUpperCase()
  if (match[2] && post) {
    await throttle(db, req, 'join', 60)
    return join(db, user, body, code, checkSeat(req, user.id))
  }
  throw missing()
}

export default {
  async scheduled(_event: ScheduledController, env: Env) {
    await settle(env).catch(async () => {
      console.error('Checkout reconciliation deferred')
      await capture(env.DB, 'reconciliation_error')
    })
    // Finish abandoned tabs too. Active tables normally progress via POST.
    const pending = await env.DB.prepare(
      `SELECT code FROM rooms WHERE phase='lobby'
      AND json_extract(setup,'$.job') IS NOT NULL AND updated<? ORDER BY updated LIMIT 3`,
    )
      .bind(Date.now() - 30000)
      .all<{ code: string }>()
    const outcomes = await Promise.allSettled(
      pending.results.map(async ({ code }) => progress(env, await loadTable(env.DB, code))),
    )
    for (const outcome of outcomes)
      if (outcome.status === 'rejected') {
        console.error('Scheduled commission checkpoint could not be saved')
        await capture(env.DB, 'checkpoint_error')
      }
    await report(env.DB, env)
  },
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handle(req, env)
    } catch (err) {
      if (err instanceof RequestError) return json({ error: err.message }, err.status)
      console.error('Maelstrom request failed')
      await capture(env.DB, 'worker_error', trafficSource(req.headers.get('User-Agent'))).catch(() =>
        console.error('Could not record worker error'),
      )
      return json({ error: 'The table is unavailable. Please try again.' }, 500)
    }
  },
}
