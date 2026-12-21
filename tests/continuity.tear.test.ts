import assert from 'node:assert/strict'
import { timingSafeEqual } from 'node:crypto'
import test from 'node:test'
import { checkProperty, gen } from '@anomaly/tear/pbt'
import worker from '../src/worker'
import { memoryD1, seedLegacyAccount } from './test-auth'

const origin = 'https://maelstrom.mistystep.io'

type Action =
  | 'guest_a_play_bell'
  | 'guest_a_play_moonfall'
  | 'a_magic_signin'
  | 'guest_b_play_same_lobby'
  | 'guest_b_play_solo'
  | 'b_claim_into_a'
  | 'legacy_recover_race'
  | 'create_narrow_key'
  | 'create_full_key'
  | 'revoke_latest_key'
  | 'logout_a'

const actionStream = gen.array(
  gen.constantFrom<Action>(
    'guest_a_play_bell',
    'guest_a_play_moonfall',
    'a_magic_signin',
    'guest_b_play_same_lobby',
    'guest_b_play_solo',
    'b_claim_into_a',
    'legacy_recover_race',
    'create_narrow_key',
    'create_full_key',
    'revoke_latest_key',
    'logout_a',
  ),
  { minLength: 4, maxLength: 12 },
)

test('Tear: passwordless continuity, guest claims, concurrent recovery, and API key isolation invariants', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual'))

  let report: Awaited<ReturnType<typeof checkProperty>>
  try {
    report = await checkProperty(
      {
        name: 'maelstrom-auth-continuity',
        seed: Number(process.env.TEAR_SEED) || 42071,
        maxRuns: Number(process.env.TEAR_RUNS) || 40,
        replay: process.env.TEAR_REPLAY,
      },
      actionStream,
      async (actions) => {
      const { db, raw } = memoryD1()
      const inbox: { to: string; text: string }[] = []
      const env = {
        DB: db,
        ASSETS: {} as Fetcher,
        BETTER_AUTH_SECRET: 'k7Qm2xV9pL4tR8wZ1nB6cY3hJ5dF0gSaUeXoIrTyWv',
        EMAIL: { send: async (m: { to: string; text: string }) => inbox.push(m) } as unknown as SendEmail,
        EMAIL_FROM: 'maelstrom@forms.mistystep.io',
        ORIGIN: origin,
      }

      let ipCounter = 10
      const makeBrowser = () => {
        let cookie = ''
        let seat = ''
        const ip = `198.51.100.${++ipCounter}`
        const send = async (path: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: object) => {
          const res = await worker.fetch(
            new Request(origin + path, {
              method,
              redirect: 'manual',
              headers: {
                origin,
                cookie,
                'cf-connecting-ip': ip,
                ...(body ? { 'content-type': 'application/json' } : {}),
                ...(seat ? { 'X-WM-Seat': seat } : {}),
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
        ) => {
          const res = await send(path, method, body)
          const data = (await res.json()) as T
          if (data && typeof data === 'object' && 'rooms' in data && 'user' in data) {
            seat = (data as { user: { id: string } | null }).user?.id ?? ''
          }
          return { status: res.status, data }
        }
        let magicCalls = 0
        const magic = async (email: string) => {
          magicCalls++
          const ask = await send('/api/auth/sign-in/magic-link', 'POST', { email })
          if (magicCalls > 3) {
            assert.equal(ask.status, 429, 'rate limit blocks >3 magic links per minute per IP')
            return null
          }
          assert.equal(ask.status, 200)
          const link = inbox.at(-1)!.text.match(/https:\/\/\S+/)![0]
          const verify = await send(link.slice(origin.length))
          assert.equal(verify.status, 302)
          const session = await json('/api/auth/get-session')
          assert.equal(session.status, 200)
          assert.ok(session.data?.user?.id)
          assert.ok(!JSON.stringify(session.data).includes('"token":'), 'session token must stay in the HttpOnly cookie')
          return json('/api/me')
        }
        return { send, json, magic, getSeat: () => seat }
      }

      const agent = (path: string, key: string) =>
        worker.fetch(new Request(origin + path, { headers: { authorization: 'Bearer ' + key } }), env)

      try {
        const a = makeBrowser()
        const b = makeBrowser()
        const recoveryCode = 'B2C3D-E4F5G-H6J7K-L8M9N-P2Q3R-S4T5V'
        const legacy = await seedLegacyAccount(db, {
          name: 'Veteran',
          password: 'legacy-password-1234',
          recovery: recoveryCode,
        })

        // Model state tracking invariants across all transitions.
        let aEmailSigned = false
        let aSignedInNow = false
        let aAccountId: string | null = null
        let sharedLobbyCode: string | null = null
        const expectedWorldsForAlice = new Set<string>()
        const aGuestWorlds = new Set<string>()
        const bGuestWorlds = new Set<string>()
        let recoveryUsed = false
        const activeKeys: { id: string; key: string; scopes: string[] }[] = []
        const revokedKeys: string[] = []

        for (const step of actions) {
          if (step === 'guest_a_play_bell' || step === 'guest_a_play_moonfall') {
            const worldId = step === 'guest_a_play_bell' ? 'bell' : 'moonfall'
            if (!a.getSeat()) await a.json('/api/guest', 'POST', {})
            const r = await a.json('/api/rooms', 'POST', { solo: true, worldId })
            assert.equal(r.status, 200)
            if (aSignedInNow) expectedWorldsForAlice.add(worldId)
            else aGuestWorlds.add(worldId)
            if (!sharedLobbyCode) {
              const lobby = await a.json('/api/rooms', 'POST', { worldId: 'bell' })
              if (lobby.status === 200) sharedLobbyCode = lobby.data.code
            }
          } else if (step === 'a_magic_signin') {
            const beforeId = a.getSeat()
            const res = await a.magic('alice@example.com')
            if (!res) continue
            assert.equal(res.status, 200)
            assert.equal(res.data.user.guest, false)
            assert.equal(res.data.user.email, 'alice@example.com')
            if (!aEmailSigned) {
              if (beforeId) assert.equal(res.data.user.id, beforeId, 'guest promoted in-place')
              aAccountId = res.data.user.id
              aEmailSigned = true
            } else {
              assert.equal(res.data.user.id, aAccountId, 'returning user keeps canonical ID')
            }
            aSignedInNow = true
            for (const w of aGuestWorlds) expectedWorldsForAlice.add(w)
            aGuestWorlds.clear()
          } else if (step === 'guest_b_play_same_lobby') {
            if (!b.getSeat()) await b.json('/api/guest', 'POST', {})
            if (sharedLobbyCode) {
              await b.json('/api/rooms/' + sharedLobbyCode + '/join', 'POST', {})
            }
          } else if (step === 'guest_b_play_solo') {
            if (!b.getSeat()) await b.json('/api/guest', 'POST', {})
            const r = await b.json('/api/rooms', 'POST', { solo: true, worldId: 'moonfall' })
            if (r.status === 200) bGuestWorlds.add('moonfall')
          } else if (step === 'b_claim_into_a') {
            const bMeBefore = await b.json('/api/me')
            const wasGuest = !!bMeBefore.data.user?.guest
            const res = await b.magic('alice@example.com')
            if (!res) continue
            assert.equal(res.status, 200)
            assert.equal(res.data.user.guest, false)
            if (!aEmailSigned) {
              aAccountId = res.data.user.id
              aEmailSigned = true
            } else {
              assert.equal(res.data.user.id, aAccountId)
            }
            if (wasGuest) {
              for (const w of bGuestWorlds) expectedWorldsForAlice.add(w)
              bGuestWorlds.clear()
            }
          } else if (step === 'legacy_recover_race') {
            const r1 = makeBrowser()
            const r2 = makeBrowser()
            const [res1, res2] = await Promise.all([
              r1.send('/api/recover', 'POST', { name: legacy.name, code: recoveryCode }),
              r2.send('/api/recover', 'POST', { name: legacy.name, code: recoveryCode }),
            ])
            const okCount = [res1.status, res2.status].filter((s) => s === 200).length
            if (!recoveryUsed) {
              assert.equal(okCount, 1, 'one-time recovery code succeeds exactly once under race')
              recoveryUsed = true
            } else {
              assert.equal(okCount, 0, 'consumed recovery code never succeeds again')
            }
          } else if (step === 'create_narrow_key' || step === 'create_full_key') {
            if (aSignedInNow && aAccountId && activeKeys.length < 8) {
              const scopes =
                step === 'create_narrow_key' ? ['drafts'] : ['profile', 'worlds', 'drafts', 'matches']
              const created = await a.json('/api/keys', 'POST', {
                name: 'Key ' + activeKeys.length,
                scopes,
              })
              if (created.status === 200) {
                activeKeys.push({ id: created.data.id, key: created.data.key, scopes })
              }
            }
          } else if (step === 'revoke_latest_key') {
            if (aSignedInNow && aAccountId && activeKeys.length > 0) {
              const target = activeKeys.pop()!
              const del = await a.json('/api/keys/' + target.id, 'DELETE')
              assert.equal(del.status, 200)
              revokedKeys.push(target.key)
            }
          } else if (step === 'logout_a') {
            await a.json('/api/logout', 'POST', {})
            assert.equal((await a.json('/api/me')).data.user, null)
            aSignedInNow = false
            aGuestWorlds.clear()
          }

          // Invariant checks after every transition:
          // 1. Foreign key integrity in SQLite/D1.
          assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(), [])

          // 2. No duplicate player IDs inside any room's players array.
          const allRooms = raw.prepare('SELECT code, state FROM rooms').all() as {
            code: string
            state: string
          }[]
          for (const rm of allRooms) {
            const parsed = JSON.parse(rm.state) as { players: { id: string }[] }
            const ids = parsed.players.map((p) => p.id)
            assert.equal(new Set(ids).size, ids.length, 'no duplicate player seats in room ' + rm.code)
          }

          // 3. Every expected world for Alice is preserved in Alice's library once signed in.
          if (aEmailSigned && aAccountId) {
            const lib = raw
              .prepare('SELECT world_id FROM library WHERE user_id=?')
              .all(aAccountId) as { world_id: string }[]
            const libSet = new Set(lib.map((x) => x.world_id))
            for (const w of expectedWorldsForAlice) {
              assert.ok(libSet.has(w), `world ${w} preserved in library for ${aAccountId}`)
            }
          }

          // 4. Every revoked API key fails immediately with 401.
          for (const dead of revokedKeys) {
            assert.equal((await agent('/api/v1/me', dead)).status, 401, 'revoked key rejected')
          }

          // 5. Active narrow key enforces scopes strictly (403 on profile, 200 on drafts).
          for (const live of activeKeys) {
            if (!live.scopes.includes('profile')) {
              assert.equal((await agent('/api/v1/me', live.key)).status, 403, 'narrow key cannot read /me')
              assert.equal((await agent('/api/v1/drafts', live.key)).status, 200, 'narrow key reads /drafts')
            } else {
              assert.equal((await agent('/api/v1/me', live.key)).status, 200, 'full key reads /me')
            }
          }
        }
      } finally {
        raw.close()
      }
    },
    )
  } catch (err) {
    if (process.env.TEAR_REPORT_OUT && err && typeof err === 'object' && 'propertyReport' in err) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(
        process.env.TEAR_REPORT_OUT,
        JSON.stringify(
          (err as { propertyReport: unknown }).propertyReport,
          (_, v) => (typeof v === 'bigint' ? v.toString() : v),
          2,
        ),
      )
    }
    throw err
  }

  t.diagnostic(`Tear ${report.status}: ${report.runs} histories, seed ${report.seed}`)
  if (process.env.TEAR_REPORT_OUT) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(
      process.env.TEAR_REPORT_OUT,
      JSON.stringify(report, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2),
    )
  }
})
