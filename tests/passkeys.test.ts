import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign, timingSafeEqual } from 'node:crypto'
import test from 'node:test'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import worker from '../src/worker'
import { credential, digest, nonce } from '../src/auth'
import { readFileSync } from 'node:fs'
import { memoryD1 } from './test-auth'

type CBOR = Parameters<typeof isoCBOR.encode>[0]
const origin = 'https://maelstrom.mistystep.io'
const rp = new URL(origin).hostname
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest()
const encode = (data: Uint8Array | string) => Buffer.from(data).toString('base64url')

// Disposable ES256 virtual authenticator — exercises real CBOR registration and
// WebAuthn signature verification against Better Auth + D1.
function authenticator(userHandle?: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const bytes = randomBytes(32)
  const id = encode(bytes)
  const cred = { id, rawId: id, type: 'public-key', clientExtensionResults: {} }
  const point = isoCBOR.encode(
    new Map<number, CBOR>([
      [1, 2], // EC2
      [3, -7], // ES256
      [-1, 1], // P-256
      [-2, new Uint8Array(Buffer.from(x!, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(y!, 'base64url'))],
    ]),
  )
  const publicKeyBase64Url = encode(point)
  function register(challenge: string) {
    const authData = Buffer.concat([
      hash(rp),
      Buffer.from([0x45]), // UP + UV + AT
      Buffer.alloc(4 + 16), // Counter + AAGUID
      Buffer.from([0, bytes.length]),
      bytes,
      point,
    ])
    const attestation = isoCBOR.encode(
      new Map<string, CBOR>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', new Uint8Array(authData)],
      ]),
    )
    const response = {
      clientDataJSON: encode(JSON.stringify({ type: 'webauthn.create', challenge, origin })),
      attestationObject: encode(attestation),
      transports: ['internal'],
    }
    return { ...cred, response }
  }
  function assertion(challenge: string, site = origin, verified = true, handle = userHandle) {
    const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: site }))
    const authData = Buffer.concat([hash(rp), Buffer.from([verified ? 5 : 1, 0, 0, 0, 0])])
    const response = {
      authenticatorData: encode(authData),
      clientDataJSON: encode(client),
      signature: encode(sign('sha256', Buffer.concat([authData, hash(client)]), privateKey)),
      ...(handle ? { userHandle: handle } : {}),
    }
    return { ...cred, response }
  }
  return { id, publicKeyBase64Url, register, assertion }
}

test('Better Auth passkeys support passwordless signup, enrollment, removal, and zero-lockout legacy passkey migration', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => {
    Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual')
  })

  // Start from migrations 0001..0013 and seed a real pre-migration account with
  // a legacy passkey in `passkeys`, then apply 0014_better_auth.sql.
  const { db, raw } = memoryD1('0013_dashboard.sql')
  t.after(() => raw.close())
  const legacyId = crypto.randomUUID()
  const legacyPass = nonce()
  const legacyCred = authenticator(encode(legacyId))
  const storedPw = await credential(legacyPass, nonce())
  raw
    .prepare('INSERT INTO accounts(id, name, password, created) VALUES(?, ?, ?, ?)')
    .run(legacyId, 'Wayfinder', storedPw, Date.now() - 86_400_000)
  raw
    .prepare('INSERT INTO passkeys(id, user_id, public_key, counter, created) VALUES(?, ?, ?, 0, ?)')
    .run(legacyCred.id, legacyId, legacyCred.publicKeyBase64Url, Date.now() - 3_600_000)

  // Apply 0014_better_auth.sql on top of the populated legacy database.
  raw.exec(readFileSync('migrations/0014_better_auth.sql', 'utf8'))
  assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(), [])

  const inbox: { to: string; text: string }[] = []
  const env = {
    DB: db,
    ASSETS: {} as Fetcher,
    BETTER_AUTH_SECRET: 'k7Qm2xV9pL4tR8wZ1nB6cY3hJ5dF0gSaUeXoIrTyWv',
    EMAIL: { send: async (m: { to: string; text: string }) => inbox.push(m) } as unknown as SendEmail,
    EMAIL_FROM: 'maelstrom@forms.mistystep.io',
    ORIGIN: origin,
  }

  function browser(ip = '203.0.113.10') {
    let cookie = ''
    let seat = ''
    const send = async (path: string, method = 'GET', body?: object, expectedSeat = seat) => {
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
    const json = async <T = any>(path: string, method = 'GET', body?: object, expectedStatus = 200) => {
      const res = await send(path, method, body)
      const data = (await res.json()) as T
      assert.equal(res.status, expectedStatus, path + ' ' + JSON.stringify(data))
      if (data && typeof data === 'object' && 'rooms' in data && 'user' in data) {
        seat = (data as { user: { id: string } | null }).user?.id ?? ''
      }
      return data
    }
    return { send, json, getSeat: () => seat }
  }

  // 1. Migrated legacy passkey signs straight into Better Auth in ONE tap (no re-enrollment!).
  const returning = browser('203.0.113.11')
  const authOpts = await returning.json('/api/auth/passkey/generate-authenticate-options', 'GET')
  assert.equal(authOpts.rpId, rp)
  const verified = await returning.json('/api/auth/passkey/verify-authentication', 'POST', {
    response: legacyCred.assertion(authOpts.challenge),
  })
  assert.equal(verified.user.id, legacyId)
  assert.doesNotMatch(JSON.stringify(verified), /token|@legacy\.invalid/i)
  const me = await returning.json('/api/me')
  assert.equal(me.user.id, legacyId)
  assert.equal(me.user.name, 'Wayfinder')
  assert.equal(me.user.guest, false)
  assert.equal(me.user.passkeys, 1)

  // 2. Signed-in user can add a second passkey with NO password prompt!
  const secondKey = authenticator()
  const regOpts = await returning.json(
    '/api/auth/passkey/generate-register-options?name=Laptop',
    'GET',
  )
  assert.equal(regOpts.rp.id, rp)
  await returning.json('/api/auth/passkey/verify-registration', 'POST', {
    name: 'Laptop',
    response: secondKey.register(regOpts.challenge),
  })
  const listed = await returning.json('/api/passkeys')
  assert.equal(listed.keys.length, 2)

  // 3. Removing the migrated legacy passkey deletes it from BOTH Better Auth AND legacy `passkeys`!
  const migratedRow = listed.keys.find((k: { name: string }) => k.name === 'Saved passkey')
  assert.ok(migratedRow)
  const afterRemove = await returning.json(
    '/api/passkeys/' + encodeURIComponent(migratedRow.id),
    'DELETE',
  )
  assert.equal(afterRemove.keys.length, 1)
  // Revoked legacy passkey can no longer sign in through Better Auth.
  const fresh = browser('203.0.113.12')
  const retryOpts = await fresh.json('/api/auth/passkey/generate-authenticate-options', 'GET')
  const rejected = await fresh.send('/api/auth/passkey/verify-authentication', 'POST', {
    response: legacyCred.assertion(retryOpts.challenge),
  })
  assert.equal(rejected.status, 401)
  // 4. Second Better Auth passkey signs in cleanly on a fresh browser!
  const secondOpts = await fresh.json('/api/auth/passkey/generate-authenticate-options', 'GET')
  await fresh.json('/api/auth/passkey/verify-authentication', 'POST', {
    response: secondKey.assertion(secondOpts.challenge),
  })
  assert.equal((await fresh.json('/api/me')).user.id, legacyId)

  // 5. Guest creates a passwordless account directly with a passkey (zero email!) and keeps their guest seat & world!
  const guest = browser('203.0.113.13')
  const g = await guest.json('/api/guest', 'POST', {})
  assert.equal(g.user.guest, true)
  const room = await guest.json('/api/rooms', 'POST', { solo: true, worldId: 'bell' })
  assert.equal(room.view.world.id, 'bell')
  const guestKey = authenticator()
  const guestReg = await guest.json('/api/auth/passkey/generate-register-options', 'GET')
  const created = await guest.json('/api/auth/passkey/verify-registration', 'POST', {
    name: 'iPhone',
    createSession: true,
    response: guestKey.register(guestReg.challenge),
  })
  assert.doesNotMatch(JSON.stringify(created), /token|@passkey\.invalid/i)
  const promoted = await guest.json('/api/me')
  assert.equal(promoted.user.id, g.user.id)
  assert.equal(promoted.user.guest, false)
  assert.equal(promoted.user.email, null)
  assert.equal(promoted.user.passkeys, 1)
  assert.equal(promoted.rooms[0].code, room.code)
  assert.equal(promoted.worlds[0].id, 'bell')

  // 6. With no email or password, the only passkey is the only way back and stays.
  const only = (await guest.json('/api/passkeys')).keys[0]
  await guest.json('/api/passkeys/' + encodeURIComponent(only.id), 'DELETE', undefined, 409)
  assert.equal((await guest.json('/api/passkeys')).keys.length, 1)
})
