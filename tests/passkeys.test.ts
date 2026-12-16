import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import test from 'node:test'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import { createTestHarness } from 'wrangler'
import { digest, nonce } from '../src/auth'

type CBOR = Parameters<typeof isoCBOR.encode>[0]
const origin = 'https://maelstrom.mistystep.io'
const rp = new URL(origin).hostname
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest()
const encode = (data: Uint8Array | string) => Buffer.from(data).toString('base64url')

// A disposable ES256 authenticator. Only the browser side is simulated. The real
// Worker verifies the CBOR registration and signed assertions against local D1.
function authenticator(userHandle: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const bytes = randomBytes(32)
  const id = encode(bytes)
  const credential = { id, rawId: id, type: 'public-key', clientExtensionResults: {} }
  const point = isoCBOR.encode(
    new Map<number, CBOR>([
      [1, 2], // EC2
      [3, -7], // ES256
      [-1, 1], // P-256
      [-2, new Uint8Array(Buffer.from(x!, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(y!, 'base64url'))],
    ]),
  )
  function register(challenge: string) {
    const authData = Buffer.concat([
      hash(rp),
      Buffer.from([0x45]), // User present and verified, attested credential data included
      Buffer.alloc(4 + 16), // Counter and AAGUID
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
    return { challenge, response: { ...credential, response } }
  }
  function assertion(challenge: string, site = origin, verified = true) {
    const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: site }))
    // Synced credentials can leave their counter at zero. A replay must still fail.
    const authData = Buffer.concat([hash(rp), Buffer.from([verified ? 5 : 1, 0, 0, 0, 0])])
    const response = {
      authenticatorData: encode(authData),
      clientDataJSON: encode(client),
      signature: encode(sign('sha256', Buffer.concat([authData, hash(client)]), privateKey)),
      userHandle,
    }
    return { challenge, response: { ...credential, response } }
  }
  return { register, assertion }
}

test('Passkeys preserve the player identity and require fresh, verified ceremonies', async (t) => {
  const server = createTestHarness({
    workers: [
      {
        config: {
          name: 'passkey-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'passkey-test',
              database_id: '00000000-0000-4000-9000-000000000000',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => server.close())
  await server.listen()
  const worker = server.getWorker<{ DB: D1Database }>()
  await worker.applyD1Migrations('DB')
  const { DB } = await worker.getEnv()

  function browser() {
    let cookie = ''
    let seat = ''
    return async (path: string, body?: object, status = 200, expectedSeat = seat, site = origin) => {
      const res = await worker.fetch(origin + '/api/' + path, {
        headers: {
          'content-type': 'application/json',
          origin: site,
          cookie,
          ...(expectedSeat ? { 'X-WM-Seat': expectedSeat } : {}),
        },
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
      })
      const data = (await res.json()) as any
      assert.equal(res.status, status, path + ' ' + (data.error || res.status))
      assert.match(res.headers.get('cache-control') || '', /no-store/)
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
      if ('rooms' in data) seat = data.user?.id ?? ''
      return data
    }
  }

  const start = 'passkeys/enroll/start'
  const finish = 'passkeys/enroll/finish'
  const login = 'passkeys/login/finish'
  const owner = browser()
  const other = browser()
  const fresh = browser()
  const profile = { name: 'Wayfinder', password: nonce() }
  const alias = 'host@example.invalid'
  await owner('passkeys', undefined, 401)
  await owner('guest', {})
  await owner(start, profile, 403)
  const { user } = await owner('signup', profile)
  await DB.prepare('INSERT INTO studio_hosts(user_id,connection,alias_digest) VALUES(?,?,?)')
    .bind(user.id, nonce(), await digest(alias))
    .run()
  await other('login', { name: 'unlinked@example.invalid', password: profile.password }, 401)
  assert.equal((await other('login', { name: alias, password: profile.password })).user.id, user.id)
  await owner(start, { password: nonce() }, 403)
  await owner(start, profile, 401, crypto.randomUUID())
  await owner(start, profile, 403, user.id, 'https://other.invalid')

  const options = await owner(start, profile)
  assert.equal(options.rp.id, rp)
  assert.equal(options.user.id, encode(user.id))
  assert.equal(options.user.name, profile.name)
  assert.ok(!JSON.stringify(options).includes(alias))
  assert.equal(options.authenticatorSelection.residentKey, 'required')
  assert.equal(options.authenticatorSelection.userVerification, 'required')
  const key = authenticator(options.user.id)
  await other(finish, key.register(options.challenge), 401)
  assert.deepEqual((await owner('passkeys')).keys, [])
  const registration = key.register((await owner(start, profile)).challenge)
  const { keys } = await owner(finish, registration)
  assert.equal(keys.length, 1)
  assert.ok(keys[0].id && keys[0].created)
  assert.deepEqual((await other('passkeys')).keys, keys)
  await owner(finish, registration, 401)

  async function challenge() {
    const options = await fresh('passkeys/login/start', {})
    assert.equal(options.rpId, rp)
    assert.equal(options.userVerification, 'required')
    assert.equal(options.allowCredentials?.length ?? 0, 0)
    return options.challenge as string
  }
  const expired = await challenge()
  await DB.prepare('UPDATE passkey_challenges SET expires=0 WHERE challenge=?').bind(expired).run()
  await fresh(login, key.assertion(expired), 401)
  const signedOut = await challenge()
  await other(login, key.assertion(signedOut), 401)
  assert.equal((await other('me')).user.id, user.id)
  await fresh(login, key.assertion(await challenge(), 'https://other.invalid'), 401)
  await fresh(login, key.assertion(await challenge(), origin, false), 401)
  const mismatched = key.assertion(await challenge())
  mismatched.response.response.userHandle = encode(crypto.randomUUID())
  await fresh(login, mismatched, 401)
  const forged = key.assertion(await challenge())
  forged.response.response.signature = authenticator(options.user.id).assertion(
    forged.challenge,
  ).response.response.signature
  await fresh(login, forged, 401)
  await fresh(login, key.assertion(forged.challenge), 401)
  assert.equal((await fresh('me')).user, null)

  const valid = key.assertion(await challenge())
  assert.equal((await fresh(login, valid)).user.id, user.id)
  assert.equal((await fresh('me')).user.name, profile.name)
  await fresh('logout', {})
  await fresh(login, valid, 401)
  assert.equal((await fresh('me')).user, null)

  const id = keys[0].id
  await owner('passkeys/remove', { id, password: nonce() }, 403)
  assert.deepEqual(
    (await owner('passkeys')).keys.map((key: { id: string }) => key.id),
    [id],
  )
  assert.deepEqual((await owner('passkeys/remove', { id, password: profile.password })).keys, [])
  await fresh(login, key.assertion(await challenge()), 401)

  const replacement = authenticator(options.user.id)
  await owner(finish, replacement.register((await owner(start, profile)).challenge))
  const pending = replacement.assertion(await challenge())
  const { code } = await owner('recovery-code', profile)
  const recovered = browser()
  await recovered('recover', { name: profile.name, code, password: nonce() })
  assert.equal((await other('me')).user, null)
  assert.deepEqual((await recovered('passkeys')).keys, [])
  await fresh(login, pending, 401)
  await fresh(login, replacement.assertion(await challenge()), 401)
})
