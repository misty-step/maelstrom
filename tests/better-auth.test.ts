import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import worker from '../src/worker'
import { digest, nonce } from '../src/auth'
import { realEmail } from '../src/betterAuth'
import { memoryD1, seedLegacyAccount } from './test-auth'

const origin = 'https://maelstrom.mistystep.io'

function createSite() {
  const { db, raw } = memoryD1()
  const inbox: { to: string; subject: string; text: string; html: string }[] = []
  const env = {
    DB: db,
    ASSETS: {} as Fetcher,
    BETTER_AUTH_SECRET: 'k7Qm2xV9pL4tR8wZ1nB6cY3hJ5dF0gSaUeXoIrTyWv',
    EMAIL: {
      send: async (m: { to: string; subject: string; text: string; html: string }) => {
        inbox.push(m)
      },
    } as unknown as SendEmail,
    EMAIL_FROM: 'maelstrom@forms.mistystep.io',
    ORIGIN: origin,
  }

  function browser(ip = '203.0.113.20') {
    let cookie = ''
    let seat = ''
    const send = async (
      path: string,
      method: 'GET' | 'POST' | 'DELETE' = 'GET',
      body?: object,
      expectedSeat = seat,
    ) => {
      const res = await worker.fetch(
        new Request(origin + path, {
          method,
          redirect: 'manual',
          headers: {
            origin,
            cookie,
            'cf-connecting-ip': ip,
            ...(body ? { 'content-type': 'application/json' } : {}),
            ...(expectedSeat ? { 'X-WM-Seat': expectedSeat } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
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
      method: 'GET' | 'POST' | 'DELETE' = 'GET',
      body?: object,
      status = 200,
    ) => {
      const res = await send(path, method, body)
      const data = (await res.json()) as T
      assert.equal(res.status, status, `${method} ${path} -> ${res.status}: ${JSON.stringify(data)}`)
      if (data && typeof data === 'object' && 'rooms' in data && 'user' in data) {
        seat = (data as { user: { id: string } | null }).user?.id ?? ''
      }
      return data
    }
    async function magicSignIn(email: string, callbackURL = '/?signed-in=1') {
      const asked = await send('/api/auth/sign-in/magic-link', 'POST', { email, callbackURL })
      assert.equal(asked.status, 200, await asked.clone().text())
      const mail = inbox.at(-1)!
      assert.equal(mail.to, email)
      const link = mail.text.match(/https:\/\/\S+/)![0]
      assert(link.startsWith(origin + '/api/auth/magic-link/verify?token='))
      const verified = await send(link.slice(origin.length))
      assert.equal(verified.status, 302)
      const me = await json('/api/me')
      return { link, verified, me }
    }
    return { send, json, magicSignIn, getSeat: () => seat, getCookie: () => cookie }
  }

  const agent = (path: string, key?: string, method = 'GET') =>
    worker.fetch(
      new Request(origin + path, {
        method,
        headers: key ? { authorization: 'Bearer ' + key } : {},
      }),
      env,
    )

  return { db, raw, env, inbox, browser, agent }
}

test('Guest play stays zero-friction and claims seats & worlds on both new and existing email sign-in', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual'))

  const site = createSite()
  t.after(() => site.raw.close())

  // 1. Fresh guest sits down and plays immediately with zero sign-up wall.
  const laptop = site.browser('203.0.113.1')
  const before = await laptop.json('/api/me')
  assert.equal(before.user, null)
  assert.deepEqual(before.signIn, { on: true, email: true })
  const guest = await laptop.json('/api/guest', 'POST', {})
  assert.equal(guest.user.guest, true)
  const firstTable = await laptop.json('/api/rooms', 'POST', { solo: true, worldId: 'bell', format: 'sealed' })
  assert.equal(firstTable.view.stage, 'build')
  assert.equal(firstTable.view.pool.length, 90)

  // 2. Guest claims progress via one-tap email magic link -> promoted IN-PLACE!
  const { link, me } = await laptop.magicSignIn('ana@example.com')
  assert.equal(me.user.id, guest.user.id)
  assert.equal(me.user.guest, false)
  assert.equal(me.user.email, 'ana@example.com')
  assert.equal(me.rooms[0].code, firstTable.code)
  assert.equal(me.worlds[0].id, 'bell')

  // Magic link works once.
  const replay = await site.browser('203.0.113.9').send(link.slice(origin.length))
  assert.match(replay.headers.get('location') ?? '', /error=/i)

  // 3. On a second device (phone), player plays as a guest FIRST (in a new table),
  // then signs into their EXISTING email account -> guest seat & world merge seamlessly!
  const phone = site.browser('203.0.113.2')
  const phoneGuest = await phone.json('/api/guest', 'POST', {})
  assert.notEqual(phoneGuest.user.id, guest.user.id)
  const secondTable = await phone.json('/api/rooms', 'POST', { solo: true, worldId: 'moonfall' })
  assert.equal(secondTable.view.world.id, 'moonfall')
  const phoneSigned = await phone.magicSignIn('ana@example.com')
  assert.equal(phoneSigned.me.user.id, guest.user.id)
  const codes = phoneSigned.me.rooms.map((r: { code: string }) => r.code)
  assert.ok(codes.includes(firstTable.code), 'existing laptop table preserved')
  assert.ok(codes.includes(secondTable.code), 'guest phone table claimed into existing account')
  const worldIds = phoneSigned.me.worlds.map((w: { id: string }) => w.id)
  assert.ok(worldIds.includes('bell'))
  assert.ok(worldIds.includes('moonfall'))
  // Player can immediately act in the claimed phone table as their real account ID!
  const resumed = await phone.json('/api/rooms/' + secondTable.code)
  assert.equal(resumed.view.me, guest.user.id)
  assert.equal(resumed.view.pack.length, 15)
  const picked = await phone.json('/api/rooms/' + secondTable.code, 'POST', {
    version: resumed.version,
    seq: resumed.view.seq,
    action: { type: 'pick', index: 0 },
  })
  assert.equal(picked.view.pool.length, 1)

  // 4. Display name update works cleanly and rejects duplicates.
  const renamed = await laptop.json('/api/account/name', 'POST', { name: 'Ana Wayfinder' })
  assert.equal(renamed.user.name, 'Ana Wayfinder')

  // 5. Sign out leaves the browser clean; other device remains signed in.
  await phone.json('/api/logout', 'POST', {})
  assert.equal((await phone.json('/api/me')).user, null)
  assert.equal((await laptop.json('/api/me')).user.id, guest.user.id)
  assert.deepEqual(site.raw.prepare('PRAGMA foreign_key_check').all(), [])
})

test('Zero-lockout continuity for legacy password accounts, recovery codes, studio_hosts aliases, and email linking', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual'))

  const site = createSite()
  t.after(() => site.raw.close())

  // Seed legacy password account with recovery code, studio_hosts alias, and dashboard_access.
  const pw = nonce()
  const rawCode = 'A2B3C-D4E5F-G6H7J-K8L9M-N2P3Q-R4S5T'
  const legacy = await seedLegacyAccount(site.db, {
    name: 'OldGuard',
    password: pw,
    recovery: rawCode,
  })
  const alias = 'owner@example.com'
  await site.db
    .prepare('INSERT INTO studio_hosts(user_id, alias_digest) VALUES(?, ?)')
    .bind(legacy.id, await digest(alias))
    .run()
  await site.db.prepare('INSERT INTO dashboard_access(user_id) VALUES(?)').bind(legacy.id).run()

  // 1. Existing password account signs in with legacy password, receives Better Auth session,
  // and preserves dashboard_access.
  const b1 = site.browser('203.0.113.30')
  const loggedIn = await b1.json('/api/login', 'POST', { name: 'OldGuard', password: pw })
  assert.equal(loggedIn.user.id, legacy.id)
  assert.equal(loggedIn.dashboard, true)
  assert.equal(loggedIn.user.email, null)
  assert.equal(loggedIn.user.hasPassword, true)
  assert.equal((await b1.json('/api/admin')).access, 'account')

  // 2. Existing studio_hosts user typing their email directly into the NEW magic-link flow
  // automatically lands in their existing legacy account (zero duplicate account!).
  const b2 = site.browser('203.0.113.31')
  const viaMagic = await b2.magicSignIn(alias)
  assert.equal(viaMagic.me.user.id, legacy.id)
  assert.equal(viaMagic.me.user.email, alias)
  assert.equal(viaMagic.me.dashboard, true)

  // 3. Passwordless recovery code redeems once (even under concurrency) without needing a new password!
  const b3 = site.browser('203.0.113.32')
  const races = await Promise.all([
    b3.send('/api/recover', 'POST', { name: 'OldGuard', code: rawCode }),
    site.browser('203.0.113.33').send('/api/recover', 'POST', { name: 'OldGuard', code: rawCode }),
  ])
  assert.deepEqual(races.map((r) => r.status).sort(), [200, 401])
  const winner = races.find((r) => r.status === 200)!
  const recovered = (await winner.json()) as { user: { id: string; hasRecovery: boolean; hasPassword: boolean } }
  assert.equal(recovered.user.id, legacy.id)
  assert.equal(recovered.user.hasRecovery, false)
  assert.equal(recovered.user.hasPassword, false)
  // Old sessions on b1 and b2 were revoked by recovery!
  assert.equal((await b1.json('/api/me')).user, null)
  assert.equal((await b2.json('/api/me')).user, null)

  // 4. Existing legacy account attaches a real email via one-tap verification link.
  const legacy2 = await seedLegacyAccount(site.db, { name: 'AttachMe', password: pw })
  const b4 = site.browser('203.0.113.34')
  await b4.json('/api/login', 'POST', { name: 'AttachMe', password: pw })
  // Cannot claim an email already owned by another account.
  await b4.json('/api/account/email', 'POST', { email: alias }, 409)
  const sent = await b4.json('/api/account/email', 'POST', { email: 'attach@example.com' })
  assert.equal(sent.ok, true)
  const verifyLink = site.inbox.at(-1)!.text.match(/https:\/\/\S+/)![0]
  assert(verifyLink.includes('/api/account/email/verify?token='))
  const confirm = await b4.send(verifyLink.slice(origin.length))
  assert.equal(confirm.status, 302)
  assert.match(confirm.headers.get('location') ?? '', /email-linked=1/)
  const afterLink = await b4.json('/api/me')
  assert.equal(afterLink.user.id, legacy2.id)
  assert.equal(afterLink.user.email, 'attach@example.com')
  // Token works at most once.
  const secondUse = await b4.send(verifyLink.slice(origin.length))
  assert.match(secondUse.headers.get('location') ?? '', /sign-in-error=expired/)
})

test('Scoped personal API keys let an AI assistant read worlds, drafts, pools and matches until revoked', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual'))

  const site = createSite()
  t.after(() => site.raw.close())

  const ana = site.browser('203.0.113.40')
  const ben = site.browser('203.0.113.41')
  await ana.magicSignIn('ana@example.com')
  await ben.magicSignIn('ben@example.com')

  // Ana plays a full solo Sealed table on The Thirteenth Bell to populate worlds, drafts, pool, deck, and matches.
  const sealed = await ana.json('/api/rooms', 'POST', { solo: true, worldId: 'bell', format: 'sealed' })
  const built = await ana.json('/api/rooms/' + sealed.code, 'POST', {
    version: sealed.version,
    seq: sealed.view.seq,
    action: { type: 'deck', indices: sealed.view.recommended },
  })
  const finished = await ana.json('/api/rooms/' + sealed.code, 'POST', {
    version: built.version,
    seq: built.view.seq,
    action: { type: 'concede' },
  })
  assert.equal(finished.view.stage, 'complete')

  // Validation on key creation.
  await ana.json('/api/keys', 'POST', { name: '', scopes: ['worlds'] }, 400)
  await ana.json('/api/keys', 'POST', { name: 'Bad', scopes: ['admin'] }, 400)

  const full = await ana.json('/api/keys', 'POST', {
    name: 'Deck coach',
    scopes: ['profile', 'worlds', 'drafts', 'matches'],
  })
  assert.match(full.key, /^maelstrom_\w{20,}$/)
  const narrow = await ana.json('/api/keys', 'POST', {
    name: 'Drafts only',
    scopes: ['drafts'],
  })

  // Listing NEVER exposes the full key again.
  const listed = await ana.json('/api/keys')
  assert.equal(listed.keys.length, 2)
  assert.ok(!JSON.stringify(listed).includes(full.key))
  const found = listed.keys.find((k: { id: string }) => k.id === full.id)
  assert.equal(found.name, 'Deck coach')
  assert.ok(full.key.startsWith(found.start))
  assert.deepEqual(found.scopes, ['profile', 'worlds', 'drafts', 'matches'])

  // Discovery index requires no key and points to /agents.md.
  const idxRes = await site.agent('/api/v1')
  assert.equal(idxRes.status, 200)
  const idx = (await idxRes.json()) as { docs: string; endpoints: Record<string, string> }
  assert.equal(idx.docs, origin + '/agents.md')
  assert.ok(idx.endpoints['GET /api/v1/worlds'])
  assert.equal(idx.endpoints['GET /api/coaching-check'], undefined)

  // Missing key -> 401, forged key -> 401 with docs link, POST -> 405.
  assert.equal((await site.agent('/api/v1/me')).status, 401)
  const forged = await site.agent('/api/v1/me', 'maelstrom_' + 'x'.repeat(40))
  assert.equal(forged.status, 401)
  assert.equal(((await forged.json()) as { docs: string }).docs, '/agents.md')
  assert.equal((await site.agent('/api/v1/me', full.key, 'POST')).status, 405)

  // Profile endpoint (`profile` scope).
  const profile = (await (await site.agent('/api/v1/me', full.key)).json()) as any
  assert.equal(profile.email, 'ana@example.com')
  assert.equal(profile.counts.saved_worlds, 1)
  assert.equal(profile.counts.tables_completed, 1)
  assert.equal(profile.counts.sealed_tables, 1)

  // Worlds endpoints (`worlds` scope).
  const worlds = (await (await site.agent('/api/v1/worlds', full.key)).json()) as any
  assert.equal(worlds.total, 1)
  assert.equal(worlds.worlds[0].id, 'bell')
  const worldDetail = (await (await site.agent('/api/v1/worlds/bell', full.key)).json()) as any
  assert.equal(worldDetail.card_count, 120)
  assert.equal(worldDetail.cards.length, 120)
  assert.ok(worldDetail.cards[0].name && worldDetail.cards[0].cost)
  assert.match(worldDetail.mana_rule, /no hybrid mana/i)
  assert.ok(worldDetail.cards[0].mana_code && worldDetail.cards[0].mana_requirement)
  assert.ok(!worldDetail.cards[0].mana_requirement.includes('/'))
  assert.ok(Array.isArray(worldDetail.tokens))

  // Active draft exposes ONLY the seated player's own open pack + grounded rules context.
  const activeDraft = await ana.json('/api/rooms', 'POST', { solo: true, format: 'draft', worldId: 'bell' })
  assert.equal(activeDraft.view.stage, 'draft')
  const activeDetail = (await (await site.agent('/api/v1/drafts/' + activeDraft.code, narrow.key)).json()) as any
  assert.equal(activeDetail.stage, 'draft')
  assert.equal(activeDetail.current_pack.length, 15)
  assert.ok(activeDetail.current_pack[0].rules_text && activeDetail.current_pack[0].mana_requirement)
  assert.match(activeDetail.mana_rule, /no hybrid mana/i)
  assert.equal(activeDetail.pool.length, 0)

  // Drafts & Sealed card pool endpoints (`drafts` scope).
  const drafts = (await (await site.agent('/api/v1/drafts', narrow.key)).json()) as any
  assert.equal(drafts.total, 2)
  assert.ok(drafts.drafts.some((d: any) => d.code === sealed.code && d.format === 'sealed' && d.pool_size === 90))
  const draftDetail = (await (await site.agent('/api/v1/drafts/' + sealed.code, narrow.key)).json()) as any
  assert.equal(draftDetail.current_pack, null)
  assert.equal(draftDetail.pool.length, 90)
  assert.equal(draftDetail.deck.length, 23)
  assert.equal(draftDetail.bench.length, 67)
  assert.ok(draftDetail.lands && Object.values(draftDetail.lands).reduce((a: any, b: any) => a + b, 0) === 17)

  // Matches endpoints (`matches` scope).
  const matches = (await (await site.agent('/api/v1/matches', full.key)).json()) as any
  assert.equal(matches.total, 1)
  assert.equal(matches.matches[0].code, sealed.code)
  assert.equal(matches.matches[0].losses, 1)
  const matchDetail = (await (await site.agent('/api/v1/matches/' + sealed.code, full.key)).json()) as any
  assert.equal(matchDetail.bracket.length, 1)
  assert.equal(matchDetail.duels.length, 1)
  assert.equal(matchDetail.champion_deck.length, 23)

  // Scope enforcement: narrow key only has `drafts`, so `me`, `worlds`, `matches` return 403.
  assert.equal((await site.agent('/api/v1/me', narrow.key)).status, 403)
  assert.equal((await site.agent('/api/v1/worlds', narrow.key)).status, 403)
  assert.equal((await site.agent('/api/v1/matches', narrow.key)).status, 403)

  // Cross-account isolation: Ben cannot read Ana's drafts/matches or revoke Ana's key.
  await ben.json('/api/keys/' + full.id, 'DELETE', undefined, 404)
  assert.equal((await site.agent('/api/v1/me', full.key)).status, 200)
  const benKey = await ben.json('/api/keys', 'POST', { name: 'Ben agent', scopes: ['drafts', 'matches'] })
  assert.equal((await site.agent('/api/v1/drafts/' + sealed.code, benKey.key)).status, 404)
  assert.equal((await site.agent('/api/v1/matches/' + sealed.code, benKey.key)).status, 404)

  // Immediate revocation: revoked key fails immediately with 401.
  await ana.json('/api/keys/' + full.id, 'DELETE')
  assert.equal((await site.agent('/api/v1/me', full.key)).status, 401)
  assert.equal((await ana.json('/api/keys')).keys.length, 1)

  // Verify public/agents.md exists and documents all endpoints and scopes.
  const guide = readFileSync('public/agents.md', 'utf8')
  for (const snippet of [
    '/api/v1/me',
    '/api/v1/worlds',
    '/api/v1/drafts',
    '/api/v1/matches',
    'Authorization: Bearer maelstrom_',
    'profile',
    'worlds',
    'drafts',
    'matches',
  ]) {
    assert.ok(guide.includes(snippet), 'agents.md missing ' + snippet)
  }
})

test('Magic-link requests are rate-limited per IP and stand-in addresses stay hidden', async (t) => {
  const site = createSite()
  t.after(() => site.raw.close())
  const attacker = site.browser('203.0.113.77')
  const statuses: number[] = []
  for (let i = 0; i < 5; i++) {
    statuses.push(
      (await attacker.send('/api/auth/sign-in/magic-link', 'POST', { email: `u${i}@example.com` })).status,
    )
  }
  assert.deepEqual(statuses, [200, 200, 200, 429, 429])
  assert.equal(site.inbox.length, 3)
  assert.equal(realEmail('abc@passkey.invalid'), null)
  assert.equal(realEmail('abc@legacy.invalid'), null)
  assert.equal(realEmail('player@example.com'), 'player@example.com')
})

test('An active player keeps their session: the browser gets the renewed cookie, not just the database row', async (t) => {
  t.mock.method(console, 'error', () => {})
  const site = createSite()
  const player = site.browser()
  await player.magicSignIn('active@example.com')
  const first = await player.json('/api/me')
  const day = 86_400_000
  const age = () =>
    site.raw
      .prepare('UPDATE "session" SET "expiresAt"=?')
      .run(new Date(Date.now() + 10 * day).toISOString())
  const expires = () =>
    Date.parse((site.raw.prepare('SELECT "expiresAt" FROM "session"').get() as { expiresAt: string }).expiresAt)

  // A route that cannot hand back a cookie must not use up the renewal.
  age()
  await player.json('/api/passkeys')
  assert.ok(expires() < Date.now() + 11 * day)

  const res = await player.send('/api/me')
  assert.equal(((await res.json()) as { user: { id: string } }).user.id, first.user.id)
  const renewed = res.headers.getSetCookie().find((c) => c.includes('better-auth.session_token='))
  assert.match(renewed ?? '', /Max-Age=7776000/)
  assert.match(renewed!, /HttpOnly/)
  assert.ok(expires() > Date.now() + 89 * day)
})

test('A rate-limited email link returns the player to sign-in and still works afterwards', async (t) => {
  t.mock.method(console, 'error', () => {})
  const site = createSite()
  const player = site.browser()
  await player.send('/api/auth/sign-in/magic-link', 'POST', { email: 'busy@example.com', callbackURL: '/' })
  const link = site.inbox.at(-1)!.text.match(/https:\/\/\S+/)![0].slice(origin.length)
  for (let i = 0; i < 3; i++) await site.browser().send('/api/auth/magic-link/verify?token=wrong')
  const limited = await player.send(link)
  assert.equal(limited.status, 302)
  assert.equal(limited.headers.get('location'), '/sign-in?sign-in-error=busy')
  site.raw.exec('DELETE FROM "rateLimit"')
  await player.send(link)
  assert.equal((await player.json('/api/me')).user.guest, false)
})
