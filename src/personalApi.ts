// Personal API keys (create once, list metadata, revoke immediately) and the
// read-only /api/v1/* endpoints for a player's personal AI assistant.
// Documented in public/agents.md.
import { colorName } from './colors'
import { autoLands, cardType, pips } from './edition'
import { familyText } from './families'
import { manaLetter } from './manaCost'
import type { Room } from './engine'
import { FEATURED_ID, featuredWorld } from './featured'
import { noonfall } from './catalog'
import { normalizeRules, readEdition } from './originality'
import { curated } from './publicEditions'
import { bellWorld } from './bellSet'
import { costLabel, cardRules } from './rules'
import type { Card, School, World } from './world'
import { RequestError, type Body, type User } from './auth'
import {
  apiScopeList,
  apiScopes,
  authFor,
  realEmail,
  signInStatus,
  type ApiScope,
  type AuthEnv,
  type BetterAuth,
} from './betterAuth'
import { ensureBetterUserForLegacyAccount } from './continuity'

const DOCS_PATH = '/agents.md'
const MAX_KEYS = 10
const MANA_RULE =
  'Every colored mana symbol is strictly required (joined with +); Maelstrom has no hybrid mana.'

function requiredManaSchools(card: Card): School[] {
  if (cardType(card) === 'Land' || (card.bell && card.bell > 125)) return []
  return card.symbols ? [...card.symbols] : Array.from({ length: pips(card) }, () => card.school)
}

function manaCode(card: Card): string {
  if (cardType(card) === 'Land' || (card.bell && card.bell > 125)) return '0'
  const required = requiredManaSchools(card)
  const generic = Math.max(0, card.cost - required.length)
  const letters = required.map((s) => manaLetter[s]).join('')
  return (generic > 0 || !letters ? String(generic) : '') + letters
}

function formatManaCost(card: Card): string {
  if (cardType(card) === 'Land') return 'Land (free)'
  if (card.bell && card.bell > 125) return 'Token'
  if (!card.cost) return '0 mana'
  const required = requiredManaSchools(card)
  const counts = new Map<School, number>()
  for (const s of required) counts.set(s, (counts.get(s) ?? 0) + 1)
  const parts: string[] = []
  const generic = Math.max(0, card.cost - required.length)
  if (generic > 0) parts.push(generic + ' generic')
  for (const [school, count] of counts) {
    parts.push(`${count} ${colorName(school)} (${school})`)
  }
  const suffix = counts.size > 1 ? ' [all listed colors required, not hybrid]' : ''
  return `${card.cost} mana: ${parts.join(' + ')}${suffix}`
}

function serializeTokens(world: World) {
  return (world.extras ?? [])
    .filter((c) => !!c.bell && c.bell >= 126 && !!c.name.trim())
    .map((c) => ({
      slot: c.bell!,
      name: c.name,
      kind: c.kind === 'creature' ? 'creature' : 'artifact',
      stats: c.kind === 'creature' ? `${c.power}/${c.health}` : null,
      rules: c.text,
    }))
}

const prettyJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2) + '\n', {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })

const problem = (status: number, error: string) => prettyJson({ error, docs: DOCS_PATH }, status)

export type ApiKeySummary = {
  id: string
  name: string | null
  start: string | null
  created: number
  used: number | null
  scopes: ApiScope[]
  /** Returned once, immediately upon key creation. */
  key?: string
}

function formatKey(k: {
  id: string
  name: string | null
  start: string | null
  createdAt: Date | string
  lastRequest: Date | string | null
  permissions?: unknown
}): ApiKeySummary {
  const perms = k.permissions as Record<string, string[]> | null | undefined
  return {
    id: k.id,
    name: k.name,
    start: k.start,
    created: new Date(k.createdAt).getTime(),
    used: k.lastRequest ? new Date(k.lastRequest).getTime() : null,
    scopes: apiScopeList.filter((s) => perms?.[s]?.includes('read')),
  }
}

/** Session-authenticated personal API key management: GET /api/keys,
 * POST /api/keys, DELETE /api/keys/:id. */
export async function manageApiKeys(
  env: AuthEnv,
  req: Request,
  user: User,
  subpath: string,
  body: Body,
) {
  if (user.guest) throw new RequestError(403, 'Sign in before creating personal API keys.')
  if (!signInStatus(env).on) throw new RequestError(503, 'Personal API keys are not set up here.')
  if (req.headers.get('X-WM-Seat') !== user.id) {
    throw new RequestError(401, 'Reopen Settings for this account.')
  }
  const authUserId = await ensureBetterUserForLegacyAccount(env.DB, {
    id: user.id,
    name: user.name,
    auth_user_id: user.authUserId,
  })
  const better = authFor(req, env)

  const listKeys = async () => {
    const { results } = await env.DB.prepare(
      `SELECT "id", "name", "start", "createdAt", "lastRequest", "permissions"
       FROM "apikey"
       WHERE "referenceId" = ? AND ("enabled" IS NULL OR "enabled" = 1)
       ORDER BY "createdAt" DESC`,
    )
      .bind(authUserId)
      .all<{
        id: string
        name: string | null
        start: string | null
        createdAt: string
        lastRequest: string | null
        permissions: string | null
      }>()
    return results.map((r) =>
      formatKey({
        ...r,
        permissions: r.permissions ? JSON.parse(r.permissions) : null,
      }),
    )
  }

  if (subpath === '' && req.method === 'GET') {
    return { keys: await listKeys(), scopes: apiScopes }
  }

  if (subpath === '' && req.method === 'POST') {
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const rawScopes = Array.isArray(body.scopes) ? body.scopes : []
    const chosen = apiScopeList.filter((s) => rawScopes.includes(s))
    if (name.length < 1 || name.length > 32) {
      throw new RequestError(400, 'Give the key a name of 1–32 characters.')
    }
    if (!chosen.length) {
      throw new RequestError(400, 'Choose at least one scope for this key.')
    }
    const existing = await listKeys()
    if (existing.length >= MAX_KEYS) {
      throw new RequestError(409, 'You have ten keys. Revoke one to make another.')
    }
    const made = await better.api.createApiKey({
      body: {
        name,
        userId: authUserId,
        permissions: Object.fromEntries(chosen.map((s) => [s, ['read']])),
      },
    })
    return { ...formatKey(made), key: made.key }
  }

  const single = subpath.match(/^\/([\w-]{1,64})$/)
  if (single && (req.method === 'DELETE' || req.method === 'POST')) {
    const deleted = await env.DB.prepare('DELETE FROM "apikey" WHERE "id"=? AND "referenceId"=?')
      .bind(single[1], authUserId)
      .run()
    if (!deleted.meta.changes) throw new RequestError(404, 'API key not found.')
    return { ok: true }
  }

  throw new RequestError(404, 'Unknown API key route.')
}

function discovery(origin: string) {
  return {
    name: 'Maelstrom personal API',
    about:
      'Read-only access to one player’s saved worlds, card pools, drafts, Sealed decks and match history.',
    docs: origin + DOCS_PATH,
    authentication:
      'Authorization: Bearer maelstrom_<key>. Create and revoke keys in Maelstrom under Settings -> Personal API keys.',
    scopes: apiScopes,
    endpoints: {
      'GET /api/v1/me': 'Player profile and summary counts. Requires scope: profile.',
      'GET /api/v1/worlds':
        'Saved worlds in your archive, newest first. Query: limit (1-100, default 20), cursor. Requires scope: worlds.',
      'GET /api/v1/worlds/{id}':
        'Full world metadata, world rule, tokens, draft plans and complete card list. Requires scope: worlds.',
      'GET /api/v1/drafts':
        'Your Draft and Sealed tables, newest first. Query: limit (1-100, default 20), cursor. Requires scope: drafts.',
      'GET /api/v1/drafts/{code}':
        'Your own card pool, locked decklist, lands and bench for one table. Requires scope: drafts.',
      'GET /api/v1/matches':
        'Your tournament and duel history, newest first. Query: limit (1-100, default 20), cursor. Requires scope: matches.',
      'GET /api/v1/matches/{code}':
        'Tournament bracket, your duel outcomes and champion decklist (once complete). Requires scope: matches.',
    },
  }
}

function serializeCard(c: Card, world: World) {
  const modern = true
  return {
    id: c.id,
    name: c.name,
    color: colorName(c.school),
    school: c.school,
    cost: costLabel(c),
    mana_code: manaCode(c),
    mana_requirement: formatManaCost(c),
    mana_value: c.cost,
    mana_symbols: c.symbols ? c.symbols.map(colorName) : null,
    rarity: c.rarity,
    type: cardType(c),
    subtype: c.subtype ?? null,
    kind: c.kind,
    power: c.kind === 'creature' ? c.power : null,
    toughness: c.kind === 'creature' ? c.health : null,
    keyword: c.keyword ?? null,
    rules_text: cardRules(c, modern, true) || c.text || '',
    flavor: c.flavor ?? null,
    mechanic: c.signature || c.invocation ? world.ruleName : null,
  }
}

function serializeMechanics(world: World) {
  const list = world.design?.families ?? []
  if (!list.length) return null
  return list.map((f) => ({
    name: f.name,
    when: f.when,
    condition: f.condition,
    printed_rule: familyText(f),
    story: f.story,
  }))
}

async function resolveWorldForPlayer(
  db: D1Database,
  accountId: string,
  worldId: string,
): Promise<World | null> {
  const pub = curated.get(worldId)
  if (pub) return structuredClone(pub)
  if (worldId === 'bell') {
    const row = await db.prepare("SELECT data FROM worlds WHERE id='bell'").first<{ data: string }>()
    return row ? readEdition(row.data) : bellWorld()
  }
  if (worldId === FEATURED_ID) {
    const row = await db
      .prepare('SELECT data FROM worlds WHERE id=?')
      .bind(FEATURED_ID)
      .first<{ data: string }>()
    return row ? readEdition(row.data) : featuredWorld()
  }
  if (worldId === noonfall) {
    const row = await db
      .prepare('SELECT data FROM worlds WHERE id=? AND title=?')
      .bind(worldId, 'Noonfall')
      .first<{ data: string }>()
    if (!row) return null
    return { ...readEdition(row.data), ideas: [], parents: [] }
  }
  const saved = await db
    .prepare(
      `SELECT w.data FROM library l JOIN worlds w ON w.id = l.world_id
       WHERE l.user_id = ? AND w.id = ?`,
    )
    .bind(accountId, worldId)
    .first<{ data: string }>()
  if (saved) return readEdition(saved.data)
  // Also allow reading a world from a room the player is seated in.
  const seated = await db
    .prepare(
      `SELECT w.data FROM seats s JOIN rooms r ON r.code = s.code JOIN worlds w ON w.id = r.world_id
       WHERE s.user_id = ? AND w.id = ? LIMIT 1`,
    )
    .bind(accountId, worldId)
    .first<{ data: string }>()
  return seated ? readEdition(seated.data) : null
}

function paginate<T>(items: T[], url: URL) {
  const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get('limit')) || 20)))
  const from = Math.max(0, Math.floor(Number(url.searchParams.get('cursor')) || 0))
  const page = items.slice(from, from + limit)
  const next = from + limit < items.length ? String(from + limit) : null
  return { page, total: items.length, next_cursor: next }
}

function roomRecord(room: Room, accountId: string) {
  const myMatches = room.bracket.filter((m) => m.a === accountId || m.b === accountId)
  const wins = myMatches.filter((m) => m.winner === accountId).length
  const losses = myMatches.filter((m) => m.winner && m.winner !== accountId).length
  const me = room.players.find((p) => p.id === accountId)
  const names = new Map(room.players.map((p) => [p.id, p.name]))
  return {
    wins,
    losses,
    eliminated: !!me?.eliminated,
    champion: room.champion ? (names.get(room.champion) ?? room.champion) : null,
    won_tournament: room.champion === accountId,
    opponents: myMatches
      .map((m) => (m.a === accountId ? m.b : m.a))
      .filter((id): id is string => !!id)
      .map((id) => names.get(id) ?? 'Opponent'),
  }
}

/** Read-only personal agent API mounted at /api/v1/*. */
export async function handlePersonalApi(
  req: Request,
  db: D1Database,
  better: BetterAuth,
  origin: string,
): Promise<Response> {
  const url = new URL(req.url)
  const path = url.pathname.slice('/api/v1'.length).replace(/\/$/, '')
  if (req.method !== 'GET') return problem(405, 'This API is read-only. Use GET.')
  if (!path) return prettyJson(discovery(origin))

  const route = path.match(/^\/(me|worlds|drafts|matches)(?:\/([a-zA-Z0-9_-]{1,64}))?$/)
  if (!route || (route[1] === 'me' && route[2])) {
    return problem(404, 'No such endpoint.')
  }

  const section = route[1] as 'me' | 'worlds' | 'drafts' | 'matches'
  const itemId = route[2]
  const needed: ApiScope = section === 'me' ? 'profile' : section

  const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!token) {
    return problem(401, 'Send your key as Authorization: Bearer <api_key>.')
  }

  const checked = await better.api.verifyApiKey({
    body: { key: token, permissions: { [needed]: ['read'] } },
  })
  if (!checked.valid || !checked.key) {
    const code = String(checked.error?.code ?? '')
    if (code === 'RATE_LIMITED' || code === 'USAGE_EXCEEDED') {
      return problem(429, 'Too many requests for this key. Wait a minute.')
    }
    const plain = await better.api.verifyApiKey({ body: { key: token } })
    return plain.valid
      ? problem(403, `This key does not include the "${needed}" scope.`)
      : problem(401, 'That API key is not valid. It may have been revoked.')
  }

  const authUserId = checked.key.referenceId
  const account = await db
    .prepare(
      `SELECT a.id, a.name, a.created, u.email
       FROM accounts a
       LEFT JOIN "user" u ON u.id = a.auth_user_id
       WHERE a.auth_user_id = ?`,
    )
    .bind(authUserId)
    .first<{ id: string; name: string; created: number; email: string | null }>()
  if (!account) {
    return problem(404, 'No Maelstrom player profile is linked to this key.')
  }

  if (section === 'me') {
    const [worldsCount, roomRows] = await db.batch([
      db.prepare('SELECT COUNT(*) AS n FROM library WHERE user_id=?').bind(account.id),
      db
        .prepare(
          `SELECT r.phase, r.state, coalesce(json_extract(r.state,'$.format'),'draft') AS format
           FROM seats s JOIN rooms r ON r.code = s.code
           WHERE s.user_id = ?`,
        )
        .bind(account.id),
    ])
    const savedWorlds = Number((worldsCount.results[0] as { n: number } | undefined)?.n ?? 0)
    const rooms = roomRows.results as { phase: string; state: string; format: string }[]
    let wins = 0
    let losses = 0
    let championships = 0
    for (const r of rooms) {
      const parsed = JSON.parse(r.state) as Room
      const rec = roomRecord(parsed, account.id)
      wins += rec.wins
      losses += rec.losses
      if (rec.won_tournament) championships++
    }
    return prettyJson({
      id: account.id,
      name: account.name,
      email: realEmail(account.email),
      member_since: new Date(account.created).toISOString(),
      counts: {
        saved_worlds: savedWorlds,
        tables_total: rooms.length,
        tables_completed: rooms.filter((r) => r.phase === 'complete').length,
        tables_in_progress: rooms.filter((r) => r.phase !== 'complete').length,
        draft_tables: rooms.filter((r) => r.format !== 'sealed').length,
        sealed_tables: rooms.filter((r) => r.format === 'sealed').length,
        match_wins: wins,
        match_losses: losses,
        tournaments_won: championships,
      },
    })
  }

  if (section === 'worlds') {
    if (!itemId) {
      const { results } = await db
        .prepare(
          `SELECT w.id, w.title, w.description, w.rule_name, w.rule_text, l.created,
                  coalesce(json_array_length(w.data,'$.cards'), 0) AS card_count,
                  coalesce(json_extract(w.data,'$.bell'), 0) AS is_bell
           FROM library l JOIN worlds w ON w.id = l.world_id
           WHERE l.user_id = ?
           ORDER BY l.created DESC`,
        )
        .bind(account.id)
        .all<{
          id: string
          title: string
          description: string
          rule_name: string
          rule_text: string
          created: number
          card_count: number
          is_bell: number
        }>()
      const { page, total, next_cursor } = paginate(results, url)
      return prettyJson({
        worlds: page.map((w) => ({
          id: w.id,
          title: w.title,
          description: w.description,
          rule_name: w.rule_name,
          rule_text: normalizeRules(w.rule_text),
          edition_rules: w.is_bell ? 'bell' : 'classic',
          card_count: w.card_count,
          saved_at: new Date(w.created).toISOString(),
          url: `${origin}/api/v1/worlds/${encodeURIComponent(w.id)}`,
        })),
        total,
        next_cursor,
      })
    }

    const world = await resolveWorldForPlayer(db, account.id, itemId)
    if (!world) return problem(404, 'No saved world with that id in this account.')
    return prettyJson({
      id: world.id,
      title: world.name,
      description: world.lore,
      edition_rules: world.bell ? 'bell' : 'classic',
      rule_name: world.ruleName,
      rule_text: normalizeRules(world.ruleText),
      mana_rule: MANA_RULE,
      ideas: world.ideas ?? [],
      draft_plans: world.design?.lanes ?? null,
      mechanics: serializeMechanics(world),
      tokens: serializeTokens(world),
      card_count: world.cards.length,
      cards: world.cards.map((c) => serializeCard(c, world)),
      extras: (world.extras ?? []).map((c) => serializeCard(c, world)),
    })
  }

  if (section === 'drafts') {
    if (!itemId) {
      const { results } = await db
        .prepare(
          `SELECT r.code, r.phase, r.title, r.updated, r.players, r.world_id, r.state
           FROM seats s JOIN rooms r ON r.code = s.code
           WHERE s.user_id = ?
           ORDER BY r.updated DESC`,
        )
        .bind(account.id)
        .all<{
          code: string
          phase: string
          title: string
          updated: number
          players: number
          world_id: string | null
          state: string
        }>()
      const { page, total, next_cursor } = paginate(results, url)
      return prettyJson({
        drafts: page.map((row) => {
          const room = JSON.parse(row.state) as Room
          const me = room.players.find((p) => p.id === account.id)
          return {
            code: row.code,
            world_id: row.world_id,
            world_title: row.title,
            format: room.format ?? 'draft',
            stage: row.phase,
            players: row.players,
            pool_size: me?.pool.length ?? 0,
            deck_locked: !!me?.deck,
            deck_size: me?.deck ? me.deck.length + (me.lands?.length ?? 17) : null,
            updated_at: new Date(row.updated).toISOString(),
            url: `${origin}/api/v1/drafts/${encodeURIComponent(row.code)}`,
          }
        }),
        total,
        next_cursor,
      })
    }

    const code = itemId.toUpperCase()
    const row = await db
      .prepare(
        `SELECT r.code, r.phase, r.title, r.updated, r.players, r.world_id, r.state, w.data AS world_data
         FROM seats s
         JOIN rooms r ON r.code = s.code
         LEFT JOIN worlds w ON w.id = r.world_id
         WHERE s.user_id = ? AND r.code = ?`,
      )
      .bind(account.id, code)
      .first<{
        code: string
        phase: string
        title: string
        updated: number
        players: number
        world_id: string | null
        state: string
        world_data: string | null
      }>()
    if (!row) return problem(404, 'No table with that code in this account.')

    const room = JSON.parse(row.state) as Room
    const world = row.world_data ? readEdition(row.world_data) : null
    const cardMap = new Map<string, Card>(
      world ? [...world.cards, ...(world.extras ?? [])].map((c) => [c.id, c]) : [],
    )
    const me = room.players.find((p) => p.id === account.id)
    if (!me) return problem(404, 'No seat found for this account at that table.')

    const resolveCard = (id: string) => {
      const card = cardMap.get(id)
      return card && world ? serializeCard(card, world) : { id }
    }
    const poolCards = me.pool.map(resolveCard)
    const currentPack =
      row.phase === 'draft' && !me.picked && me.pack.length ? me.pack.map(resolveCard) : null
    const deckIndices = me.deck ? new Set(me.deck) : null
    const deckCards = me.deck ? me.deck.map((i) => resolveCard(me.pool[i])) : null
    const benchCards = deckIndices
      ? me.pool.flatMap((id, i) => (deckIndices.has(i) ? [] : [resolveCard(id)]))
      : null
    const lands =
      me.deck && world
        ? (me.lands ??
          autoLands(
            me.deck.map((i) => cardMap.get(me.pool[i])).filter((c): c is Card => !!c),
          ))
        : null
    const landCounts = lands
      ? lands.reduce<Record<string, number>>((acc, school) => {
          const name = colorName(school)
          acc[name] = (acc[name] ?? 0) + 1
          return acc
        }, {})
      : null

    return prettyJson({
      code: row.code,
      world_id: row.world_id,
      world_title: world?.name ?? row.title,
      world_url: row.world_id ? `${origin}/api/v1/worlds/${encodeURIComponent(row.world_id)}` : null,
      format: room.format ?? 'draft',
      stage: row.phase,
      updated_at: new Date(row.updated).toISOString(),
      seat: {
        name: me.name,
        handed_off: !!me.handedOff,
        eliminated: me.eliminated,
      },
      players: room.players.map((p) => ({
        name: p.name,
        bot: p.bot,
        eliminated: p.eliminated,
        is_you: p.id === account.id,
      })),
      draft_progress:
        row.phase === 'draft'
          ? { pack_number: room.round, pick_number: room.pick, picked_this_turn: me.picked }
          : null,
      mana_rule: MANA_RULE,
      mechanics: world ? serializeMechanics(world) : null,
      tokens: world ? serializeTokens(world) : [],
      current_pack: currentPack,
      pool_size: poolCards.length,
      pool: poolCards,
      deck_locked: !!deckCards,
      deck: deckCards,
      lands: landCounts,
      bench: benchCards,
    })
  }

  // section === 'matches'
  if (!itemId) {
    const { results } = await db
      .prepare(
        `SELECT r.code, r.phase, r.title, r.updated, r.players, r.world_id, r.state
         FROM seats s JOIN rooms r ON r.code = s.code
         WHERE s.user_id = ? AND r.phase IN ('battle', 'complete')
         ORDER BY r.updated DESC`,
      )
      .bind(account.id)
      .all<{
        code: string
        phase: string
        title: string
        updated: number
        players: number
        world_id: string | null
        state: string
      }>()
    const { page, total, next_cursor } = paginate(results, url)
    return prettyJson({
      matches: page.map((row) => {
        const room = JSON.parse(row.state) as Room
        const rec = roomRecord(room, account.id)
        return {
          code: row.code,
          world_id: row.world_id,
          world_title: row.title,
          format: room.format ?? 'draft',
          stage: row.phase,
          players: row.players,
          updated_at: new Date(row.updated).toISOString(),
          ...rec,
          url: `${origin}/api/v1/matches/${encodeURIComponent(row.code)}`,
        }
      }),
      total,
      next_cursor,
    })
  }

  const code = itemId.toUpperCase()
  const row = await db
    .prepare(
      `SELECT r.code, r.phase, r.title, r.updated, r.players, r.world_id, r.state, w.data AS world_data
       FROM seats s
       JOIN rooms r ON r.code = s.code
       LEFT JOIN worlds w ON w.id = r.world_id
       WHERE s.user_id = ? AND r.code = ?`,
    )
    .bind(account.id, code)
    .first<{
      code: string
      phase: string
      title: string
      updated: number
      players: number
      world_id: string | null
      state: string
      world_data: string | null
    }>()
  if (!row) return problem(404, 'No match history found for that table code in this account.')

  const room = JSON.parse(row.state) as Room
  const world = row.world_data ? readEdition(row.world_data) : null
  const cardMap = new Map<string, Card>(
    world ? [...world.cards, ...(world.extras ?? [])].map((c) => [c.id, c]) : [],
  )
  const names = new Map(room.players.map((p) => [p.id, p.name]))
  const rec = roomRecord(room, account.id)

  // Summarize only duels involving this player (public board facts only — never
  // an opponent's hidden hand or library order).
  const myClassicDuels = (room.duels ?? [])
    .filter((d) => d.sides.some((s) => s.id === account.id))
    .map((d) => {
      const you = d.sides.find((s) => s.id === account.id)!
      const foe = d.sides.find((s) => s.id !== account.id)!
      return {
        engine: 'classic',
        turn: d.turn,
        opponent: foe.name,
        your_life: you.life,
        opponent_life: foe.life,
        winner: d.winner ? (names.get(d.winner) ?? d.winner) : null,
        you_won: d.winner ? d.winner === account.id : null,
      }
    })
  const myBellDuels = (room.bellDuels ?? [])
    .filter((d) => d.sides.some((s) => s.id === account.id))
    .map((d) => {
      const you = d.sides.find((s) => s.id === account.id)!
      const foe = d.sides.find((s) => s.id !== account.id)!
      return {
        engine: 'bell',
        turn: d.turn,
        opponent: foe.name,
        your_life: you.life,
        opponent_life: foe.life,
        winner: d.winner ? (names.get(d.winner) ?? d.winner) : null,
        you_won: d.winner ? d.winner === account.id : null,
      }
    })

  // Champion decklist is exposed only when the tournament is complete and the
  // table permits sharing champion decks (matching Maelstrom's in-game rule).
  let championDeck: unknown[] | null = null
  if (row.phase === 'complete' && room.champion && room.shareChampionDeck && world) {
    const champ = room.players.find((p) => p.id === room.champion)
    if (champ?.deck) {
      championDeck = champ.deck.map((i) => {
        const card = cardMap.get(champ.pool[i])
        return card ? serializeCard(card, world) : { id: champ.pool[i] }
      })
    }
  }

  return prettyJson({
    code: row.code,
    world_id: row.world_id,
    world_title: world?.name ?? row.title,
    world_url: row.world_id ? `${origin}/api/v1/worlds/${encodeURIComponent(row.world_id)}` : null,
    draft_url: `${origin}/api/v1/drafts/${encodeURIComponent(row.code)}`,
    format: room.format ?? 'draft',
    stage: row.phase,
    updated_at: new Date(row.updated).toISOString(),
    ...rec,
    bracket: room.bracket.map((m) => ({
      round: m.round,
      player_a: names.get(m.a) ?? m.a,
      player_b: m.b ? (names.get(m.b) ?? m.b) : null,
      bye: !m.b,
      winner: m.winner ? (names.get(m.winner) ?? m.winner) : null,
      involves_you: m.a === account.id || m.b === account.id,
    })),
    duels: [...myBellDuels, ...myClassicDuels],
    champion_deck: championDeck,
  })
}
