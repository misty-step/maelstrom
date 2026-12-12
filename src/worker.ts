import { compact, cursorHeader } from './snapshot'
import {
  authenticate,
  sessionKey,
  currentUser,
  recoveryCode,
  RequestError,
  reserve,
  throttle,
} from './auth'
import type { Body, User } from './auth'
import { act, createRoom, joinRoom, view } from './engine'
import type { Room, Action } from './engine'
import { createWorld } from './generation'
import { FEATURED_ID, featuredWorld } from './featured'
import { SCHOOLS, type World } from './world'

interface Env {
  DB: D1Database
  ASSETS: Fetcher
  AI?: Ai
}
interface Setup {
  worldId?: string
  remixIds?: string[]
  sourceTitle?: string
}
interface Table {
  room: Room
  setup: Setup
  version: number
}
const invalid = () => new RequestError(400, 'Check your request and try again.')
const missing = () => new RequestError(404, 'No table found. Check your invite code.')
const stale = () => new RequestError(409, 'The table changed. Check the latest cards and try again.')
const responseHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }

function json(data: unknown, status = 200, cookie?: string) {
  const headers = new Headers(responseHeaders)
  if (cookie) headers.set('set-cookie', cookie)
  return Response.json(data, { status, headers })
}

async function readBody(req: Request): Promise<Body> {
  const origin = req.headers.get('origin')
  const site = req.headers.get('sec-fetch-site')
  if (
    (origin && origin !== new URL(req.url).origin) ||
    (site && !['same-origin', 'none'].includes(site))
  ) {
    throw new RequestError(403, 'Open Wild Magic directly to play.')
  }
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected JSON.')
  }

  const reader = req.body?.getReader()
  if (!reader) throw invalid()
  const bytes = new Uint8Array(8192)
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

async function home(db: D1Database, user: User | null, cookie?: string) {
  if (!user) return json({ user, rooms: [], worlds: [] }, 200, cookie)
  const [rooms, worlds] = await db.batch([
    db
      .prepare(
        `SELECT r.code,r.phase,r.title,r.updated,r.players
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
  ])
  return json({ user, rooms: rooms.results, worlds: worlds.results }, 200, cookie)
}

// Preserve the first published card list even if the procedural generator later changes.
async function featured(db: D1Database): Promise<World> {
  const row = await db
    .prepare('SELECT data FROM worlds WHERE id=?')
    .bind(FEATURED_ID)
    .first<{ data: string }>()
  return row ? JSON.parse(row.data) : featuredWorld()
}

async function archived(db: D1Database, user: User, id: string): Promise<World> {
  if (id === FEATURED_ID) return featured(db)
  const row = await db
    .prepare('SELECT data FROM library l JOIN worlds w ON w.id=l.world_id WHERE l.user_id=? AND w.id=?')
    .bind(user.id, id)
    .first<{ data: string }>()
  if (!row) throw new RequestError(404, 'That world is not in your archive.')
  return JSON.parse(row.data)
}

async function sources(db: D1Database, user: User, input: Body) {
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
  if (worldId) setup.worldId = worldId
  else if (ids.length) setup.remixIds = ids
  const parents = await Promise.all(ids.map((id) => archived(db, user, id)))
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

async function start(env: Env, user: User, room: Room, setup: Setup, parents: World[]) {
  if (user.id !== room.host || room.stage !== 'lobby' || room.players.length < 2) {
    throw new RequestError(400, 'The host can start with at least two seats filled.')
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
    // Only one bounded inference for a new brief. No retry loop on failure.
    const ai =
      env.AI &&
      ideas.length &&
      (!user.guest || (await reserve(env.DB, 'guest-world-ai', 16))) &&
      (await reserve(env.DB, 'world-ai', 24))
        ? env.AI
        : undefined
    world = await createWorld(
      ideas,
      parents,
      ai,
      recent.results.map((r) => JSON.parse(r.data) as World),
    )
  }
  rules(() => act(room, user.id, { type: 'start' }, world))
}

function inviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % 32]).join('')
}

function tableResponse({ room, version, setup }: Table, user: User, cursor: string | null = null) {
  const snapshot = {
    code: room.code,
    version,
    sourceTitle: setup.sourceTitle,
    redraft: !!setup.worldId,
    view: view(room, user.id),
  }
  const small = compact(snapshot, cursor)
  if (small)
    return new Response(small, {
      headers: { ...responseHeaders, 'content-type': 'application/json', [cursorHeader]: '1' },
    })
  return json(snapshot)
}

type Stored = { state: string; setup: string; version: number; data: string | null }
function restore(data: Stored): Table {
  const room: Room = JSON.parse(data.state)
  room.world = data.data ? JSON.parse(data.data) : null
  return { room, setup: JSON.parse(data.setup), version: data.version }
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

// Auth, membership and revision are checked together on every read. Never
// read another seat's snapshot, even if the supplied revision happens to match.
async function seated(env: Env, req: Request, code: string, since: number, body?: Body) {
  const key = await sessionKey(req)
  const row =
    key &&
    (await env.DB.prepare(
      `
    SELECT a.id,a.name,a.password IS NULL AS guest,a.recovery_digest IS NOT NULL AS hasRecovery,r.version,r.setup,
      CASE WHEN r.version != ? THEN r.state END AS state,w.data
    FROM sessions s JOIN accounts a ON s.user_id=a.id
    LEFT JOIN seats seat ON seat.user_id=s.user_id AND seat.code=?
    LEFT JOIN rooms r ON r.code=seat.code
    LEFT JOIN worlds w ON w.id=r.world_id AND r.version != ?
    WHERE s.digest=? AND s.expires>?`,
    )
      .bind(since, code, since, key, Date.now())
      .first<Stored & { id: string; name: string; guest: number; hasRecovery: number }>())
  if (!row) throw new RequestError(401, 'Sign in to continue.')
  if (!row.version) throw missing()
  if (!body && row.version === since) return json({ unchanged: true })
  const user = { id: row.id, name: row.name, guest: !!row.guest, hasRecovery: !!row.hasRecovery }
  const table = restore(row)
  const cursor = req.headers.get(cursorHeader)
  return body ? move(env, user, body, table, cursor) : tableResponse(table, user, cursor)
}

// Each D1 batch commits in order as one transaction. For an update, every
// auxiliary write checks the exact same old revision as the final state write.
// A lost race therefore cannot add a seat, leak a world or overwrite a move.
async function persist(db: D1Database, table: Table, addUser: User | null, starting: boolean) {
  const { room, setup, version } = table
  const { code, world, players, stage } = room
  const now = Date.now()
  const initial = version === 0
  const statements: D1PreparedStatement[] = []
  const condition = initial ? '' : ' WHERE EXISTS (SELECT 1 FROM rooms WHERE code=? AND version=?)'
  const guard = initial ? [] : [code, version]
  if (starting && world && (!setup.worldId || setup.worldId === FEATURED_ID)) {
    const insert = world.id === FEATURED_ID ? 'INSERT OR IGNORE' : 'INSERT'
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
          'INSERT INTO rooms(updated,phase,title,players,world_id,state,code,setup) VALUES(?,?,?,?,?,?,?,?)',
        )
        .bind(...fields, code, JSON.stringify(setup)),
    )
  }
  if (addUser) {
    statements.push(
      db
        .prepare('INSERT INTO seats(code,user_id) SELECT ?,?' + condition)
        .bind(code, addUser.id, ...guard),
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
          `UPDATE rooms SET updated=?,phase=?,title=?,players=?,world_id=?,state=?,version=version+1
       WHERE code=? AND version=?`,
        )
        .bind(...fields, ...guard),
    )
  }
  const results = await db.batch(statements)
  if (!initial && results[results.length - 1].meta.changes !== 1) return false
  table.version++
  return true
}

function idea(room: Room, user: User, value: unknown) {
  if (value == null || value === '') return
  if (typeof value !== 'string') throw invalid()
  rules(() => act(room, user.id, { type: 'idea', idea: value }))
}

async function newTable(env: Env, user: User, body: Body) {
  if (body.solo != null && typeof body.solo !== 'boolean') throw invalid()
  const { setup, parents } = await sources(env.DB, user, body)
  const room = createRoom(inviteCode(), { id: user.id, name: user.name }, !!body.solo)
  idea(room, user, body.idea)
  if (body.solo) await start(env, user, room, setup, parents)
  const table = { room, setup, version: 0 }
  await persist(env.DB, table, user, !!body.solo)
  return tableResponse(table, user)
}

async function join(db: D1Database, user: User, body: Body, code: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const table = await loadTable(db, code)
    if (table.room.players.some((p) => p.id === user.id)) return tableResponse(table, user)
    rules(() => joinRoom(table.room, { id: user.id, name: user.name }))
    idea(table.room, user, body.idea)
    if (await persist(db, table, user, false)) return tableResponse(table, user)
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
    case 'bot':
    case 'start':
    case 'pass':
    case 'concede':
      return action
  }
  throw invalid()
}

async function move(env: Env, user: User, body: Body, initial: Table, cursor: string | null) {
  const action = parseAction(body.action)
  // Seats advance their sequence on each duel change, independently of parallel matches.
  const rebase = !['bot', 'start'].includes(action.type)
  if (!Number.isSafeInteger(body.version) || (body.version as number) < 1) throw invalid()
  for (let attempt = 0; attempt < 8; attempt++) {
    const table = attempt === 0 ? initial : await loadTable(env.DB, initial.room.code, user.id)
    const room = table.room
    const seat = room.players.find((p) => p.id === user.id)
    if (!seat) throw missing()
    if (
      table.version !== body.version &&
      (!rebase || seat.seq !== body.seq || table.version < (body.version as number))
    ) {
      throw stale()
    }
    if (action.type === 'start') {
      const { parents } = await sources(env.DB, user, { ...table.setup })
      await start(env, user, room, table.setup, parents)
    } else {
      rules(() => act(room, user.id, action))
    }
    if (await persist(env.DB, table, null, action.type === 'start'))
      return tableResponse(table, user, cursor)
    if (!rebase || body.seq == null) break
  }
  throw stale()
}

async function handle(req: Request, env: Env) {
  const url = new URL(req.url)
  if (url.hostname !== 'wildmagic.mistystep.io') env = { DB: env.DB, ASSETS: env.ASSETS }
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
  const route = url.pathname.slice(5)
  const db = env.DB
  const post = req.method === 'POST'
  if (!post && req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405)
  if (!post && route === 'health') {
    await db.prepare('SELECT code FROM rooms LIMIT 1').first()
    return json({ ok: true })
  }
  const body = post ? await readBody(req) : {}
  if (post && ['login', 'signup', 'guest', 'logout', 'recover'].includes(route)) {
    const result = await authenticate(db, req, route, body)
    return home(db, result.user, result.cookie)
  }
  if (!post && route === 'worlds/' + FEATURED_ID) return json({ world: await featured(db) })
  const match = route.match(/^rooms\/([A-Z2-9]{6})(\/join)?$/i)
  if (match && !match[2]) {
    const since = Number(url.searchParams.get('since'))
    return seated(
      env,
      req,
      match[1].toUpperCase(),
      post || !Number.isSafeInteger(since) ? -1 : since,
      post ? body : undefined,
    )
  }
  const user = await currentUser(db, req)
  if (!post && route === 'me') return home(db, user)
  if (!user) throw new RequestError(401, 'Sign in to continue.')
  if (post && route === 'recovery-code') return json(await recoveryCode(db, req, body, user))
  if (!post && route.startsWith('worlds/')) {
    return json({ world: await archived(db, user, route.slice(7)) })
  }
  if (post && route === 'rooms') {
    await throttle(db, req, 'create', 40)
    return newTable(env, user, body)
  }
  if (!match) throw missing()
  const code = match[1].toUpperCase()
  if (match[2] && post) {
    await throttle(db, req, 'join', 60)
    return join(db, user, body, code)
  }
  throw missing()
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handle(req, env)
    } catch (err) {
      if (err instanceof RequestError) return json({ error: err.message }, err.status)
      console.error(
        'Wild Magic request failed',
        err instanceof Error ? err.name + ': ' + err.message.slice(0, 160) : 'Error',
      )
      return json({ error: 'The table is unavailable. Please try again.' }, 500)
    }
  },
}
