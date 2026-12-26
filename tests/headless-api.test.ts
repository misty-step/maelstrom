import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import pkg from '../package.json'
import worker from '../src/worker'
import { BETTER_AUTH_BROWSER_ROUTES } from '../src/betterAuth'
import { shelf } from '../src/catalog'
import { memoryD1 } from './test-auth'

const ORIGIN = 'https://maelstrom.mistystep.io'

function makeEnv(db: D1Database, inbox: { to: string; text: string }[] = []) {
  return {
    DB: db,
    ASSETS: {
      fetch: async () => new Response('not found', { status: 404 }),
    } as unknown as Fetcher,
    BETTER_AUTH_SECRET: 'k7Qm2xV9pL4tR8wZ1nB6cY3hJ5dF0gSaUeXoIrTyWv',
    EMAIL: { send: async (m: { to: string; text: string }) => inbox.push(m) } as unknown as SendEmail,
    EMAIL_FROM: 'maelstrom@forms.mistystep.io',
    ORIGIN,
    COMMIT_SHA: 'testsha123456',
  }
}

function makeClient(env: ReturnType<typeof makeEnv>, ip = '203.0.113.42') {
  let cookie = ''
  let seat = ''
  const req = async (
    path: string,
    opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET')
    const headers: Record<string, string> = {
      origin: ORIGIN,
      'cf-connecting-ip': ip,
      'user-agent': 'MistyStep-QA/1.0',
      ...(cookie ? { cookie } : {}),
      ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(seat ? { 'X-WM-Seat': seat } : {}),
      ...opts.headers,
    }
    const res = await worker.fetch(
      new Request(ORIGIN + path, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      }),
      env,
    )
    for (const set of res.headers.getSetCookie()) {
      const pair = set.split(';')[0]
      const name = pair.split('=')[0]
      const cleared = /Max-Age=0/i.test(set) || pair.endsWith('=')
      cookie = [
        ...cookie.split('; ').filter((c) => c && !c.startsWith(name + '=')),
        ...(cleared ? [] : [pair]),
      ].join('; ')
    }
    return res
  }
  const json = async <T = any>(
    path: string,
    opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
    expectedStatus = 200,
  ): Promise<T> => {
    const res = await req(path, opts)
    const data = (await res.json()) as T
    assert.equal(res.status, expectedStatus, `${path} -> HTTP ${res.status}: ${JSON.stringify(data)}`)
    if (data && typeof data === 'object' && 'user' in data && 'rooms' in data) {
      seat = (data as { user: { id: string } | null }).user?.id ?? ''
    }
    return data
  }
  return { req, json, getSeat: () => seat }
}

/** Verify an object contains every schema-required property and matches primitive/null/enum types. */
function assertMatchesSchema(
  value: unknown,
  schemaName: string,
  schemas: Record<string, any>,
  label = schemaName,
) {
  const schema = schemas[schemaName]
  assert.ok(schema, `Schema ${schemaName} must exist in OpenAPI components.schemas`)
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), `${label} must be an object`)
  const obj = value as Record<string, unknown>
  for (const key of schema.required ?? []) {
    assert.ok(key in obj, `${label} missing required property "${key}"`)
  }
  for (const [key, prop] of Object.entries<any>(schema.properties ?? {})) {
    if (!(key in obj)) continue
    const v = obj[key]
    if (prop.const !== undefined) assert.equal(v, prop.const, `${label}.${key}`)
    if (Array.isArray(prop.enum))
      assert.ok(prop.enum.includes(v), `${label}.${key}=${String(v)} not in enum`)
    if (prop.type === 'string') assert.equal(typeof v, 'string', `${label}.${key}`)
    else if (prop.type === 'boolean') assert.equal(typeof v, 'boolean', `${label}.${key}`)
    else if (prop.type === 'integer') assert.ok(Number.isInteger(v), `${label}.${key}`)
    else if (prop.type === 'number') assert.equal(typeof v, 'number', `${label}.${key}`)
    else if (prop.type === 'array') assert.ok(Array.isArray(v), `${label}.${key}`)
    else if (Array.isArray(prop.type)) {
      const ok = prop.type.some((t: string) =>
        t === 'null' ? v === null : t === 'integer' ? Number.isInteger(v) : typeof v === t,
      )
      assert.ok(ok, `${label}.${key}=${JSON.stringify(v)} does not match ${JSON.stringify(prop.type)}`)
    }
  }
}

test('Headless-by-Default discovery: /api/health, /openapi.json, /llms.txt, and /api/worlds', async (t) => {
  const { db, raw } = memoryD1()
  t.after(() => raw.close())
  const env = makeEnv(db)
  const client = makeClient(env)

  // 1. /openapi.json
  const specRes = await client.req('/openapi.json')
  assert.equal(specRes.status, 200)
  assert.match(specRes.headers.get('content-type') ?? '', /application\/json/)
  const spec = (await specRes.json()) as {
    openapi: string
    info: { version: string; title: string }
    paths: Record<string, Record<string, any>>
    components: { schemas: Record<string, any>; securitySchemes: Record<string, any> }
  }
  assert.equal(spec.openapi, '3.1.0')
  assert.equal(spec.info.version, pkg.version)
  assert.equal((await client.req('/openapi.json', { method: 'POST', body: {} })).status, 405)

  // Every operation must declare explicit security, operationId, summary, and tags
  const opIds = new Set<string>()
  let opCount = 0
  for (const [pathKey, pathItem] of Object.entries(spec.paths)) {
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const op = pathItem[method]
      if (!op) continue
      opCount++
      assert.ok(
        Array.isArray(op.security),
        `${method.toUpperCase()} ${pathKey} missing explicit security`,
      )
      assert.ok(
        typeof op.operationId === 'string' && op.operationId.length > 0,
        `${method} ${pathKey} missing operationId`,
      )
      assert.ok(!opIds.has(op.operationId), `Duplicate operationId: ${op.operationId}`)
      opIds.add(op.operationId)
      assert.ok(Array.isArray(op.tags) && op.tags.length > 0, `${method} ${pathKey} missing tags`)
    }
  }
  assert.ok(opCount >= 55, `Expected at least 55 documented operations, got ${opCount}`)

  // Every Better Auth browser route must be documented in OpenAPI
  for (const route of BETTER_AUTH_BROWSER_ROUTES) {
    assert.ok(spec.paths['/api/auth/' + route], `OpenAPI missing Better Auth route /api/auth/${route}`)
  }

  // 2. /api/health matches OpenAPI HealthResponse schema
  const health = await client.json('/api/health')
  assertMatchesSchema(health, 'HealthResponse', spec.components.schemas)
  assert.equal(health.sha, 'testsha123456')
  assert.equal(health.release, 'testsha123456')
  assert.equal(health.openapi, '/openapi.json')
  assert.equal(health.llms, '/llms.txt')

  // 3. /llms.txt matches routes and curated sets
  const llmsRes = await client.req('/llms.txt')
  assert.equal(llmsRes.status, 200)
  assert.match(llmsRes.headers.get('content-type') ?? '', /^text\/plain;\s*charset=utf-8/i)
  const llms = await llmsRes.text()
  assert.match(llms, /\/api\/health/)
  assert.match(llms, /\/openapi\.json/)
  assert.match(llms, /\/api\/worlds/)
  assert.match(llms, /\/api\/guest/)
  assert.match(llms, /\/api\/rooms/)
  assert.match(llms, /\/api\/v1\/matches\/\{code\}/)
  for (const route of BETTER_AUTH_BROWSER_ROUTES) {
    assert.ok(llms.includes(`/api/auth/${route}`), `/llms.txt missing /api/auth/${route}`)
  }
  for (const s of shelf) {
    assert.ok(llms.includes(s.id), `/llms.txt missing curated set ${s.title} (${s.id})`)
  }
  assert.equal((await client.req('/llms.txt', { method: 'POST', body: {} })).status, 405)

  // 4. GET /api/worlds lists playable free sets and every url resolves 200 with WorldResponse schema
  const catalog = await client.json<{ worlds: Array<{ id: string; url: string; engine: string }> }>(
    '/api/worlds',
  )
  assertMatchesSchema(catalog, 'CatalogResponse', spec.components.schemas)
  assert.ok(catalog.worlds.length >= 8)
  for (const entry of catalog.worlds) {
    assertMatchesSchema(entry, 'CatalogWorld', spec.components.schemas)
    const worldPayload = await client.json<{ world: { id: string; cards: unknown[] } }>(entry.url)
    assertMatchesSchema(worldPayload, 'WorldResponse', spec.components.schemas)
    assertMatchesSchema(worldPayload.world, 'World', spec.components.schemas)
    assert.equal(worldPayload.world.id, entry.id)
    assert.ok(worldPayload.world.cards.length >= 100)
  }

  // Verify wrangler.jsonc routes /openapi.json and /llms.txt to the Worker first
  const wranglerRaw = readFileSync('wrangler.jsonc', 'utf8')
  assert.match(wranglerRaw, /"\/openapi\.json"/)
  assert.match(wranglerRaw, /"\/llms\.txt"/)
})

test('Full headless guest Draft -> Build -> Bell Duel workflow matches OpenAPI schemas verbatim', async (t) => {
  const { db, raw } = memoryD1()
  t.after(() => raw.close())
  const env = makeEnv(db)
  const client = makeClient(env)
  const spec = await client.json<{ components: { schemas: Record<string, any> } }>('/openapi.json')
  const schemas = spec.components.schemas

  // Anonymous /api/me
  const anon = await client.json('/api/me')
  assertMatchesSchema(anon, 'HomeResponse', schemas)
  assert.equal(anon.user, null)

  // Guest session
  const guest = await client.json('/api/guest', { body: {} })
  assertMatchesSchema(guest, 'HomeResponse', schemas)
  assertMatchesSchema(guest.user, 'UserProfile', schemas)
  assert.equal(guest.user.guest, true)

  // Pick first curated set dynamically from GET /api/worlds
  const catalog = await client.json<{ worlds: Array<{ id: string }> }>('/api/worlds')
  const worldId = catalog.worlds[0].id

  // Open solo draft
  let snap = await client.json<any>('/api/rooms', {
    body: { solo: true, worldId, format: 'draft' },
  })
  assertMatchesSchema(snap, 'TableSnapshot', schemas)
  assertMatchesSchema(snap.view, 'TableView', schemas)
  assert.equal(snap.view.stage, 'draft')
  assert.equal(snap.view.pack.length, 15)

  // Peek table and poll unchanged
  const peekFound = await client.json(`/api/tables/${snap.code}`)
  assertMatchesSchema(peekFound, 'TablePeekResponse', schemas)
  assert.equal(peekFound.found, true)
  assert.deepEqual(await client.json('/api/tables/ZZZZZZ'), { found: false })
  const unchanged = await client.json(`/api/rooms/${snap.code}?since=${snap.version}`)
  assertMatchesSchema(unchanged, 'TablePollUnchanged', schemas)

  // Draft all 45 picks
  for (let i = 0; i < 45; i++) {
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'pick', index: 0 } },
    })
  }
  assert.equal(snap.view.stage, 'build')
  assert.equal(snap.view.pool.length, 45)
  assert.equal(snap.view.recommended.length, 23)

  // Lock deck using view.recommended -> enters Bell battle
  snap = await client.json(`/api/rooms/${snap.code}`, {
    body: {
      version: snap.version,
      seq: snap.view.seq,
      action: { type: 'deck', indices: snap.view.recommended },
    },
  })
  assert.equal(snap.view.stage, 'battle')
  assert.ok(snap.view.bell)
  assertMatchesSchema(snap.view.bell, 'BellView', schemas)
  assert.ok(snap.view.bell.legal.length > 0)

  // Play several legal Bell moves (keep opening hand + turns), then finish cleanly
  for (let step = 0; step < 6 && snap.view.stage === 'battle' && snap.view.bell?.legal?.length; step++) {
    const move = snap.view.bell.legal[0]
    assertMatchesSchema(move, 'BellPlayOption', schemas)
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'bell', index: move.index } },
    })
  }
  if (snap.view.stage === 'battle') {
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'concede' } },
    })
  }
  assert.equal(snap.view.stage, 'complete')
  assert.ok(snap.view.champion)

  // Rating summary, anonymous visit, retired signup (410), logout
  const rating = await client.json(`/api/ratings/${worldId}`)
  assertMatchesSchema(rating, 'RatingSummary', schemas)
  const visit = await client.json('/api/visit', { body: { event: 'sets_opened' } })
  assertMatchesSchema(visit, 'OkResponse', schemas)
  const retired = await client.json(
    '/api/signup',
    { body: { name: 'Retired', password: 'secret-password-123' } },
    410,
  )
  assertMatchesSchema(retired, 'ErrorResponse', schemas)
  const out = await client.json('/api/logout', { body: {} })
  assertMatchesSchema(out, 'HomeResponse', schemas)
  assert.equal(out.user, null)
})

test('Better Auth and Personal API v1 live responses match OpenAPI schemas', async (t) => {
  const { db, raw } = memoryD1()
  t.after(() => raw.close())
  const inbox: { to: string; text: string }[] = []
  const env = makeEnv(db, inbox)
  const client = makeClient(env, '203.0.113.55')
  const spec = await client.json<{ components: { schemas: Record<string, any> } }>('/openapi.json')
  const schemas = spec.components.schemas

  // Unauthenticated /api/auth/get-session -> null
  assert.equal(await client.json('/api/auth/get-session'), null)

  // Magic link send + verify
  const sent = await client.json('/api/auth/sign-in/magic-link', {
    body: { email: 'agent@example.com', callbackURL: '/?signed-in=1' },
  })
  assert.equal(sent.status, true)
  const link = inbox[0].text.match(/https:\/\/\S+/)?.[0]
  assert.ok(link)
  const verifyRes = await client.req(new URL(link).pathname + new URL(link).search)
  assert.equal(verifyRes.status, 302)

  // Authenticated get-session & passkey option generation
  const sess = await client.json('/api/auth/get-session')
  assertMatchesSchema(sess, 'BetterAuthSessionView', schemas)
  const me = await client.json('/api/me')
  assertMatchesSchema(me, 'HomeResponse', schemas)
  assert.equal(me.user.email, 'agent@example.com')

  const regOpts = await client.json('/api/auth/passkey/generate-register-options?name=TestKey')
  assert.equal(typeof regOpts.challenge, 'string')
  const authOpts = await client.json('/api/auth/passkey/generate-authenticate-options')
  assert.equal(typeof authOpts.challenge, 'string')

  // Create a solo Sealed table so worlds, drafts, and matches are populated
  const sealed = await client.json<any>('/api/rooms', {
    body: { solo: true, worldId: 'bell', format: 'sealed' },
  })
  const battle = await client.json<any>(`/api/rooms/${sealed.code}`, {
    body: {
      version: sealed.version,
      seq: sealed.view.seq,
      action: { type: 'deck', indices: sealed.view.recommended },
    },
  })
  assert.equal(battle.view.stage, 'battle')

  // Personal API key management + /api/v1/* contract check
  const v1Index = await client.json('/api/v1')
  assertMatchesSchema(v1Index, 'V1Discovery', schemas)
  const keysList = await client.json('/api/keys')
  assertMatchesSchema(keysList, 'ApiKeysListResponse', schemas)
  const createdKey = await client.json<{ id: string; key: string }>('/api/keys', {
    body: { name: 'ContractBot', scopes: ['profile', 'worlds', 'drafts', 'matches'] },
  })
  assertMatchesSchema(createdKey, 'ApiKeyCreated', schemas)

  const authHeader = { Authorization: `Bearer ${createdKey.key}` }
  assertMatchesSchema(await client.json('/api/v1/me', { headers: authHeader }), 'V1Me', schemas)
  assertMatchesSchema(
    await client.json('/api/v1/worlds', { headers: authHeader }),
    'V1WorldsList',
    schemas,
  )
  assertMatchesSchema(
    await client.json('/api/v1/worlds/bell', { headers: authHeader }),
    'V1WorldDetail',
    schemas,
  )
  assertMatchesSchema(
    await client.json('/api/v1/drafts', { headers: authHeader }),
    'V1DraftsList',
    schemas,
  )
  assertMatchesSchema(
    await client.json(`/api/v1/drafts/${sealed.code}`, { headers: authHeader }),
    'V1DraftDetail',
    schemas,
  )
  assertMatchesSchema(
    await client.json('/api/v1/matches', { headers: authHeader }),
    'V1MatchesList',
    schemas,
  )
  assertMatchesSchema(
    await client.json(`/api/v1/matches/${sealed.code}`, { headers: authHeader }),
    'V1MatchDetail',
    schemas,
  )

  // Revoke key and sign out via Better Auth
  const revoked = await client.json(`/api/keys/${createdKey.id}`, { method: 'DELETE' })
  assertMatchesSchema(revoked, 'OkResponse', schemas)
  const signedOut = await client.json('/api/auth/sign-out', { body: {} })
  assert.equal(signedOut.success, true)
})
