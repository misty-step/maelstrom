import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import pkg from '../package.json'
import worker from '../src/worker'
import { BETTER_AUTH_BROWSER_ROUTES } from '../src/betterAuth'
import { noonfall } from '../src/catalog'
import { featuredWorld } from '../src/featured'
import { cursor, cursorHeader, expand, type Game } from '../src/snapshot'
import { memoryD1 } from './test-auth'

const ORIGIN = 'https://maelstrom.mistystep.io'

function makeEnv(db: D1Database, inbox: { to: string; text: string }[] = []) {
  return {
    DB: db,
    ASSETS: { fetch: async () => new Response('missing', { status: 404 }) } as unknown as Fetcher,
    ORIGIN,
    COMMIT_SHA: 'testsha123456',
    BETTER_AUTH_SECRET: 'test-secret-for-headless-contract-suite-32bytes!',
    EMAIL_FROM: 'maelstrom@forms.mistystep.io',
    EMAIL: {
      send: async (msg: { to: string; subject: string; text: string }) => {
        inbox.push({ to: msg.to, text: msg.text })
      },
    },
  } as unknown as Parameters<typeof worker.fetch>[1]
}

function makeClient(env: Parameters<typeof worker.fetch>[1], ip = '198.51.100.42') {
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

function resolveRef(ref: string, root: Record<string, any>): any {
  assert.ok(ref.startsWith('#/'), `Unsupported $ref: ${ref}`)
  let cur: any = root
  for (const part of ref.slice(2).split('/')) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~')
    cur = cur?.[key]
  }
  assert.ok(cur !== undefined, `Unresolved $ref: ${ref}`)
  return cur
}

function matchesType(value: unknown, type: string): boolean {
  if (type === 'null') return value === null
  if (type === 'boolean') return typeof value === 'boolean'
  if (type === 'string') return typeof value === 'string'
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'array') return Array.isArray(value)
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
  return false
}

/** Strict recursive OpenAPI 3.1 / JSON Schema 2020-12 validator returning all violations. */
function validateSchema(value: unknown, schema: any, root: Record<string, any>, at = '$'): string[] {
  if (schema === true) return []
  if (schema === false) return [`${at}: value is disallowed by false schema`]
  if (!schema || typeof schema !== 'object') return []
  if (typeof schema.$ref === 'string') {
    return validateSchema(value, resolveRef(schema.$ref, root), root, at)
  }

  const errors: string[] = []

  if (schema.oneOf) {
    const branchErrors = schema.oneOf.map((sub: any) => validateSchema(value, sub, root, at))
    const matches = branchErrors.filter((e: string[]) => e.length === 0).length
    if (matches !== 1) {
      errors.push(
        `${at}: expected to match exactly 1 oneOf branch, matched ${matches} (${branchErrors
          .map((e: string[], i: number) => `branch[${i}]: ${e.slice(0, 2).join('; ') || 'MATCH'}`)
          .join(' | ')})`,
      )
    }
  }

  if (schema.anyOf) {
    const branchErrors = schema.anyOf.map((sub: any) => validateSchema(value, sub, root, at))
    const matches = branchErrors.filter((e: string[]) => e.length === 0).length
    if (matches < 1) {
      errors.push(
        `${at}: expected to match at least 1 anyOf branch (${branchErrors
          .map((e: string[], i: number) => `branch[${i}]: ${e.slice(0, 2).join('; ')}`)
          .join(' | ')})`,
      )
    }
  }

  if (schema.allOf) {
    for (const sub of schema.allOf) {
      errors.push(...validateSchema(value, sub, root, at))
    }
  }

  if (schema.not !== undefined) {
    const subErrors = validateSchema(value, schema.not, root, at)
    if (subErrors.length === 0) {
      errors.push(`${at}: matched forbidden "not" schema`)
    }
  }

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type]
    if (!allowed.some((t: string) => matchesType(value, t))) {
      errors.push(`${at}: expected type ${JSON.stringify(schema.type)}, got ${JSON.stringify(value)}`)
      return errors
    }
  }

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${at}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`)
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${at}: value ${JSON.stringify(value)} not in enum ${JSON.stringify(schema.enum)}`)
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push(`${at}: ${value} < minimum ${schema.minimum}`)
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push(`${at}: ${value} > maximum ${schema.maximum}`)
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push(`${at}: length ${value.length} < minLength ${schema.minLength}`)
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push(`${at}: length ${value.length} > maxLength ${schema.maxLength}`)
    }
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${at}: string ${JSON.stringify(value)} does not match /${schema.pattern}/`)
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push(`${at}: array length ${value.length} < minItems ${schema.minItems}`)
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push(`${at}: array length ${value.length} > maxItems ${schema.maxItems}`)
    }
    if (schema.items !== undefined) {
      for (let i = 0; i < value.length; i++) {
        errors.push(...validateSchema(value[i], schema.items, root, `${at}[${i}]`))
      }
    }
  }

  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>
    for (const key of schema.required ?? []) {
      if (!(key in obj)) {
        errors.push(`${at}: missing required property "${key}"`)
      }
    }
    const props = schema.properties ?? {}
    for (const [key, propSchema] of Object.entries<any>(props)) {
      if (key in obj) {
        errors.push(...validateSchema(obj[key], propSchema, root, `${at}.${key}`))
      }
    }
    if (schema.additionalProperties !== undefined && schema.additionalProperties !== true) {
      for (const [key, val] of Object.entries(obj)) {
        if (key in props) continue
        if (schema.additionalProperties === false) {
          errors.push(`${at}: unexpected additional property "${key}"`)
        } else {
          errors.push(...validateSchema(val, schema.additionalProperties, root, `${at}.${key}`))
        }
      }
    }
  }

  return errors
}

function assertMatchesSchema(
  value: unknown,
  schemaName: string,
  spec: Record<string, any>,
  label = schemaName,
) {
  const schema = spec.components?.schemas?.[schemaName]
  assert.ok(schema, `Schema ${schemaName} must exist in OpenAPI components.schemas`)
  const errors = validateSchema(value, schema, spec, label)
  assert.deepEqual(errors, [], `${label} failed schema ${schemaName}:\n${errors.slice(0, 10).join('\n')}`)
}

function assertMatchesOpResponse(
  spec: Record<string, any>,
  pathKey: string,
  method: string,
  status: number,
  value: unknown,
  label = `${method.toUpperCase()} ${pathKey} [${status}]`,
) {
  const schema =
    spec.paths?.[pathKey]?.[method.toLowerCase()]?.responses?.[String(status)]?.content?.[
      'application/json'
    ]?.schema
  assert.ok(schema, `Missing OpenAPI JSON response schema for ${label}`)
  const errors = validateSchema(value, schema, spec, label)
  assert.deepEqual(
    errors,
    [],
    `${label} failed OpenAPI response schema:\n${errors.slice(0, 10).join('\n')}`,
  )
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
  assertMatchesOpResponse(spec, '/api/health', 'get', 200, health)
  assert.equal(health.sha, 'testsha123456')
  assert.equal(health.release, 'testsha123456')
  assert.equal(health.openapi, '/openapi.json')
  assert.equal(health.llms, '/llms.txt')

  // 3. GET /api/worlds lists playable free sets and every url resolves 200 with WorldResponse schema
  const catalog = await client.json<{ worlds: Array<{ id: string; url: string; engine: string }> }>(
    '/api/worlds',
  )
  assertMatchesOpResponse(spec, '/api/worlds', 'get', 200, catalog)
  assert.ok(catalog.worlds.length >= 8)
  assert.ok(
    !catalog.worlds.some((w) => w.id === noonfall),
    'Freshly migrated DB should not advertise unseeded Noonfall in /api/worlds',
  )
  for (const entry of catalog.worlds) {
    const worldPayload = await client.json<{ world: { id: string; cards: unknown[] } }>(entry.url)
    assertMatchesOpResponse(spec, '/api/worlds/{id}', 'get', 200, worldPayload, `GET ${entry.url}`)
    assert.equal(worldPayload.world.id, entry.id)
    assert.ok(worldPayload.world.cards.length >= 100)
  }

  // 4. /llms.txt stays in sync with /api/worlds — every world link resolves 200 (no broken Noonfall link)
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
  assert.match(llms, /X-WM-Cursor/)
  for (const route of BETTER_AUTH_BROWSER_ROUTES) {
    assert.ok(llms.includes(`/api/auth/${route}`), `/llms.txt missing /api/auth/${route}`)
  }
  function assertGuideLinks(guide: string, worlds: { url: string }[]) {
    const links = [...guide.matchAll(/GET (https?:\/\/[^/\s]+\/api\/worlds\/[^\s`)]+)/g)]
    const urls = worlds.map((w) => ORIGIN + w.url)
    assert.deepEqual(links.map((m) => m[1]).sort(), urls.sort())
    const example = guide.match(/curl -sS (https?:\/\/[^/\s]+\/api\/worlds\/\S+)/)
    assert.ok(example && urls.includes(example[1]))
  }
  assertGuideLinks(llms, catalog.worlds)
  assert.doesNotMatch(llms, /noonfall/i)
  assert.ok(!llms.includes(noonfall))
  assert.equal((await client.req('/api/worlds/' + noonfall)).status, 404)

  // The same server should advertise Noonfall once the edition is present.
  const edition = { ...featuredWorld(), id: noonfall, name: 'Noonfall' }
  raw
    .prepare("INSERT INTO worlds(id,title,description,rule_name,rule_text,data) VALUES(?,?,'','','',?)")
    .run(noonfall, edition.name, JSON.stringify(edition))
  const seeded = await client.json<{ worlds: { id: string; url: string }[] }>('/api/worlds')
  const entry = seeded.worlds.find((w) => w.id === noonfall)
  assert.ok(entry)
  const seededGuide = await (await client.req('/llms.txt')).text()
  assertGuideLinks(seededGuide, seeded.worlds)
  assert.match(seededGuide, /Noonfall/)
  assert.equal((await client.json(entry.url)).world.id, noonfall)
  assert.equal((await client.req('/llms.txt', { method: 'POST', body: {} })).status, 405)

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
  const spec = await client.json<Record<string, any>>('/openapi.json')

  // Anonymous /api/me
  const anon = await client.json('/api/me')
  assertMatchesOpResponse(spec, '/api/me', 'get', 200, anon)
  assert.equal(anon.user, null)

  // Guest session
  const guest = await client.json('/api/guest', { body: {} })
  assertMatchesOpResponse(spec, '/api/guest', 'post', 200, guest)
  assert.equal(guest.user.guest, true)

  // Pick first curated set dynamically from GET /api/worlds
  const catalog = await client.json<{ worlds: Array<{ id: string }> }>('/api/worlds')
  const worldId = catalog.worlds[0].id

  // Open solo draft
  let snap = await client.json<any>('/api/rooms', {
    body: { solo: true, worldId, format: 'draft' },
  })
  assertMatchesOpResponse(spec, '/api/rooms', 'post', 200, snap)
  assertMatchesSchema(snap, 'TableSnapshot', spec)
  assert.equal(snap.view.stage, 'draft')
  assert.equal(snap.view.pack.length, 15)

  // Peek table and poll unchanged
  const peekFound = await client.json(`/api/tables/${snap.code}`)
  assertMatchesOpResponse(spec, '/api/tables/{code}', 'get', 200, peekFound)
  assert.equal(peekFound.found, true)
  assert.deepEqual(await client.json('/api/tables/ZZZZZZ'), { found: false })
  const unchanged = await client.json(`/api/rooms/${snap.code}?since=${snap.version}`)
  assertMatchesOpResponse(spec, '/api/rooms/{code}', 'get', 200, unchanged)

  // Draft all 45 picks (full responses without X-WM-Cursor)
  for (let i = 0; i < 45; i++) {
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'pick', index: 0 } },
    })
    if (i < 2 || i === 44) {
      assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, snap, `full pick ${i + 1}`)
      assertMatchesSchema(snap, 'TableSnapshot', spec)
    }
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
  assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, snap, 'full deck lock')
  assert.equal(snap.view.stage, 'battle')
  assert.ok(snap.view.bell)
  assert.ok(snap.view.bell.legal.length > 0)

  // Play several legal Bell moves (keep opening hand + turns), then finish cleanly
  for (let step = 0; step < 6 && snap.view.stage === 'battle' && snap.view.bell?.legal?.length; step++) {
    const move = snap.view.bell.legal[0]
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'bell', index: move.index } },
    })
    assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, snap, `full bell step ${step + 1}`)
  }
  if (snap.view.stage === 'battle') {
    snap = await client.json(`/api/rooms/${snap.code}`, {
      body: { version: snap.version, seq: snap.view.seq, action: { type: 'concede' } },
    })
    assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, snap, 'full concede')
  }
  assert.equal(snap.view.stage, 'complete')
  assert.ok(snap.view.champion)

  // Rating summary, anonymous visit, retired signup (410), logout
  const rating = await client.json(`/api/ratings/${worldId}`)
  assertMatchesOpResponse(spec, '/api/ratings/{id}', 'get', 200, rating)
  const visit = await client.json('/api/visit', { body: { event: 'sets_opened' } })
  assertMatchesOpResponse(spec, '/api/visit', 'post', 200, visit)
  const retired = await client.json(
    '/api/signup',
    { body: { name: 'Retired', password: 'secret-password-123' } },
    410,
  )
  assertMatchesOpResponse(spec, '/api/signup', 'post', 410, retired)
  const out = await client.json('/api/logout', { body: {} })
  assertMatchesOpResponse(spec, '/api/logout', 'post', 200, out)
  assert.equal(out.user, null)
})

test('Compact X-WM-Cursor replies match OpenAPI contract across Draft, Build, Bell Duel, and Classic Duel', async (t) => {
  const { db, raw } = memoryD1()
  t.after(() => raw.close())
  const env = makeEnv(db)
  const client = makeClient(env, '198.51.100.77')
  const spec = await client.json<Record<string, any>>('/openapi.json')

  await client.json('/api/guest', { body: {} })
  const catalog = await client.json<{ worlds: Array<{ id: string }> }>('/api/worlds')
  const bellWorldId = catalog.worlds[0].id

  // 1. Open solo Bell draft (initial response is full TableSnapshot)
  let base: Game = await client.json<Game>('/api/rooms', {
    body: { solo: true, worldId: bellWorldId, format: 'draft' },
  })
  assertMatchesOpResponse(spec, '/api/rooms', 'post', 200, base)
  assertMatchesSchema(base, 'TableSnapshot', spec)
  // Full snapshot must NOT match CompactTableSnapshot (world is present)
  assert.ok(
    validateSchema(base, spec.components.schemas.CompactTableSnapshot, spec).length > 0,
    'Full TableSnapshot must not match CompactTableSnapshot',
  )

  const compactAction = async (body: unknown, label: string) => {
    const res = await client.req(`/api/rooms/${base.code}`, {
      body,
      headers: { [cursorHeader]: cursor(base) },
    })
    assert.equal(res.status, 200, `${label}: unexpected HTTP ${res.status}`)
    assert.equal(res.headers.get(cursorHeader), '1', `${label}: expected X-WM-Cursor: 1`)
    const text = await res.text()
    const rawCompact = JSON.parse(text)
    assert.equal('world' in rawCompact.view, false, `${label}: compact reply must omit view.world`)
    assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, rawCompact, label)
    assertMatchesSchema(rawCompact, 'CompactTableSnapshot', spec, label)
    assert.ok(
      validateSchema(rawCompact, spec.components.schemas.TableSnapshot, spec).length > 0,
      `${label}: compact reply must not match full TableSnapshot`,
    )
    base = expand(text, base)
    return rawCompact
  }

  // 2. Lock all 45 draft picks with X-WM-Cursor (like browser Chrome)
  for (let i = 0; i < 45; i++) {
    const rawCompact = await compactAction(
      { version: base.version, seq: base.view.seq, action: { type: 'pick', index: 0 } },
      `compact draft pick ${i + 1}`,
    )
    if (i < 44) {
      assert.ok(rawCompact.view.pack.length > 0)
      assert.equal(typeof rawCompact.view.pack[0].$card, 'string')
    }
    assert.equal(rawCompact.view.pool.length, i + 1)
    assert.equal(typeof rawCompact.view.pool[0].$card, 'string')
  }
  assert.equal(base.view.stage, 'build')

  // 3. Poll GET /api/rooms/{code} with X-WM-Cursor -> compact response matches GET schema
  const pollRes = await client.req(`/api/rooms/${base.code}`, {
    headers: { [cursorHeader]: cursor(base) },
  })
  assert.equal(pollRes.status, 200)
  assert.equal(pollRes.headers.get(cursorHeader), '1')
  const pollRaw = JSON.parse(await pollRes.text())
  assertMatchesOpResponse(spec, '/api/rooms/{code}', 'get', 200, pollRaw, 'compact GET room')
  assertMatchesSchema(pollRaw, 'CompactTableSnapshot', spec)

  // 4. Lock deck with X-WM-Cursor -> enters Bell battle with compact BellView + CardRefs
  const duelStartRaw = await compactAction(
    {
      version: base.version,
      seq: base.view.seq,
      action: { type: 'deck', indices: base.view.recommended },
    },
    'compact Bell deck lock',
  )
  assert.equal(base.view.stage, 'battle')
  assert.ok(duelStartRaw.view.bell)
  assert.ok(Array.isArray(duelStartRaw.view.bell.legal))

  // 5. Play Bell moves with X-WM-Cursor -> verify incremental bell.since delta and frames
  let sawBellSince = false
  for (let step = 0; step < 8 && base.view.stage === 'battle' && base.view.bell?.legal?.length; step++) {
    const rawStep = await compactAction(
      {
        version: base.version,
        seq: base.view.seq,
        action: { type: 'bell', index: base.view.bell.legal[0].index },
      },
      `compact Bell move ${step + 1}`,
    )
    if (typeof rawStep.view.bell?.since === 'number') sawBellSince = true
  }
  assert.ok(sawBellSince, 'Expected at least one compact Bell move to return incremental bell.since')
  if (base.view.stage === 'battle') {
    await compactAction(
      { version: base.version, seq: base.view.seq, action: { type: 'concede' } },
      'compact Bell concede',
    )
  }
  assert.equal(base.view.stage, 'complete')

  // 6. Classic engine (moonfall) Sealed -> Battle with X-WM-Cursor -> CompactBattleView + battle.after
  base = await client.json<Game>('/api/rooms', {
    body: { solo: true, worldId: 'moonfall', format: 'sealed' },
  })
  assertMatchesOpResponse(spec, '/api/rooms', 'post', 200, base, 'classic sealed open')
  const classicBattle = await compactAction(
    {
      version: base.version,
      seq: base.view.seq,
      action: { type: 'deck', indices: base.view.recommended },
    },
    'compact Classic deck lock',
  )
  assert.equal(base.view.stage, 'battle')
  assert.ok(classicBattle.view.battle)
  assert.ok(classicBattle.view.battle.hand.length > 0)
  assert.equal(typeof classicBattle.view.battle.hand[0].$card, 'string')
  const classicAction =
    base.view.battle?.phase === 'block'
      ? { type: 'block', blocks: {} }
      : base.view.battle?.phase === 'main' && !base.view.battle.stack?.length
        ? { type: 'attack', attackers: [] }
        : { type: 'pass' }
  const classicMove = await compactAction(
    { version: base.version, seq: base.view.seq, action: classicAction },
    'compact Classic move',
  )
  assert.ok(classicMove.view.battle)
  assert.equal(typeof classicMove.view.battle.after, 'number')

  // 7. Negative test: hybrid invalid payload (omits world but puts full Card in pack) must fail BOTH schemas
  const hybridBroken = structuredClone(classicBattle)
  hybridBroken.view.pack = [base.view.world!.cards[0]]
  assert.ok(
    validateSchema(
      hybridBroken,
      spec.paths['/api/rooms/{code}'].post.responses['200'].content['application/json'].schema,
      spec,
    ).length > 0,
    'Hybrid payload mixing omitted world with full Card must be rejected',
  )
})

test('Better Auth and Personal API v1 live responses match OpenAPI schemas', async (t) => {
  const { db, raw } = memoryD1()
  t.after(() => raw.close())
  const inbox: { to: string; text: string }[] = []
  const env = makeEnv(db, inbox)
  const client = makeClient(env, '203.0.113.55')
  const spec = await client.json<Record<string, any>>('/openapi.json')

  // Unauthenticated /api/auth/get-session -> null
  const unauthSess = await client.json('/api/auth/get-session')
  assert.equal(unauthSess, null)
  assertMatchesOpResponse(spec, '/api/auth/get-session', 'get', 200, unauthSess)

  // Magic link send + verify
  const sent = await client.json('/api/auth/sign-in/magic-link', {
    body: { email: 'agent@example.com', callbackURL: '/?signed-in=1' },
  })
  assertMatchesOpResponse(spec, '/api/auth/sign-in/magic-link', 'post', 200, sent)
  assert.equal(sent.status, true)
  const link = inbox[0].text.match(/https:\/\/\S+/)?.[0]
  assert.ok(link)
  const verifyRes = await client.req(new URL(link).pathname + new URL(link).search)
  assert.equal(verifyRes.status, 302)

  // Authenticated get-session & passkey option generation
  const sess = await client.json('/api/auth/get-session')
  assertMatchesOpResponse(spec, '/api/auth/get-session', 'get', 200, sess)
  const me = await client.json('/api/me')
  assertMatchesOpResponse(spec, '/api/me', 'get', 200, me)
  assert.equal(me.user.email, 'agent@example.com')

  const regOpts = await client.json('/api/auth/passkey/generate-register-options?name=TestKey')
  assertMatchesOpResponse(spec, '/api/auth/passkey/generate-register-options', 'get', 200, regOpts)
  assert.equal(typeof regOpts.challenge, 'string')
  const authOpts = await client.json('/api/auth/passkey/generate-authenticate-options')
  assertMatchesOpResponse(spec, '/api/auth/passkey/generate-authenticate-options', 'get', 200, authOpts)
  assert.equal(typeof authOpts.challenge, 'string')

  // Create a solo Sealed table so worlds, drafts, and matches are populated
  const sealed = await client.json<any>('/api/rooms', {
    body: { solo: true, worldId: 'bell', format: 'sealed' },
  })
  assertMatchesOpResponse(spec, '/api/rooms', 'post', 200, sealed)
  const battle = await client.json<any>(`/api/rooms/${sealed.code}`, {
    body: {
      version: sealed.version,
      seq: sealed.view.seq,
      action: { type: 'deck', indices: sealed.view.recommended },
    },
  })
  assertMatchesOpResponse(spec, '/api/rooms/{code}', 'post', 200, battle)
  assert.equal(battle.view.stage, 'battle')

  // Personal API key management + /api/v1/* contract check
  const v1Index = await client.json('/api/v1')
  assertMatchesOpResponse(spec, '/api/v1', 'get', 200, v1Index)
  const keysList = await client.json('/api/keys')
  assertMatchesOpResponse(spec, '/api/keys', 'get', 200, keysList)
  const createdKey = await client.json<{ id: string; key: string }>('/api/keys', {
    body: { name: 'ContractBot', scopes: ['profile', 'worlds', 'drafts', 'matches'] },
  })
  assertMatchesOpResponse(spec, '/api/keys', 'post', 200, createdKey)

  const authHeader = { Authorization: `Bearer ${createdKey.key}` }
  assertMatchesOpResponse(
    spec,
    '/api/v1/me',
    'get',
    200,
    await client.json('/api/v1/me', { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/worlds',
    'get',
    200,
    await client.json('/api/v1/worlds', { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/worlds/{id}',
    'get',
    200,
    await client.json('/api/v1/worlds/bell', { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/drafts',
    'get',
    200,
    await client.json('/api/v1/drafts', { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/drafts/{code}',
    'get',
    200,
    await client.json(`/api/v1/drafts/${sealed.code}`, { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/matches',
    'get',
    200,
    await client.json('/api/v1/matches', { headers: authHeader }),
  )
  assertMatchesOpResponse(
    spec,
    '/api/v1/matches/{code}',
    'get',
    200,
    await client.json(`/api/v1/matches/${sealed.code}`, { headers: authHeader }),
  )

  // Revoke key and sign out via Better Auth
  const revoked = await client.json(`/api/keys/${createdKey.id}`, { method: 'DELETE' })
  assertMatchesOpResponse(spec, '/api/keys/{id}', 'delete', 200, revoked)
  const signedOut = await client.json('/api/auth/sign-out', { body: {} })
  assertMatchesOpResponse(spec, '/api/auth/sign-out', 'post', 200, signedOut)
  assert.equal(signedOut.success, true)
})
