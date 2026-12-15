import test from 'node:test'
import { timingSafeEqual } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { readFileSync } from 'node:fs'
import worker from '../src/worker'
import { digest, nonce } from '../src/auth'
import { hostKeys } from '../src/funding'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

test('Host-funded multiplayer keeps keys private, charges the consenting host alone and survives a seat change', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => { Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual') })
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'funding-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'funding-test',
              database_id: '00000000-0000-4000-9000-000000000000',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => harness.close())
  await harness.listen()
  const w = harness.getWorker<{ DB: D1Database }>()
  await w.applyD1Migrations('DB')
  const { DB } = await w.getEnv()
  const image = readFileSync('design/thirteenth-bell/art/001.webp')
  const env = {
    DB,
    KEY_VAULT: btoa(nonce().slice(0, 32)),
    ASSETS: {} as Fetcher,
    NEON_KEY: 'operator-design',
    BELL_STUDIO_KEY: 'operator-art',
    IMAGES: {
      info: async () => ({ width: 2304, height: 1536 }),
      input: () => ({
        transform: () => ({ output: async () => ({ response: () => new Response(image) }) }),
      }),
    } as unknown as ImagesBinding,
  }
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  const paid: string[] = []
  let editor = 0
  const personal = 'sk-or-v1-' + nonce()
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://openrouter.ai/')) return original(url, init)
    const token = new Headers(init?.headers).get('authorization')!
    if (String(url).endsWith('/key'))
      return Response.json({ data: { limit: 10, limit_remaining: 8, limit_reset: null } })
    paid.push(token)
    const body = JSON.parse(String(init?.body))
    const input = body.messages[1]?.content
    const prompt = typeof input === 'string' ? JSON.parse(input) : null
    const out = !prompt
      ? { slots: [], note: 'ok' }
      : prompt.school
        ? { rows: rows(SCHOOLS.indexOf(prompt.school)) }
        : prompt.file
          ? ++editor === 1
            ? {
                tool: 'revise',
                changes: [[1, rows(0)[0].replace('Shrimp 1', 'Conductor')]],
                note: 'focus',
              }
            : { tool: 'publish', note: 'tested' }
          : plan
    const message = body.modalities
      ? { images: [{ image_url: { url: 'data:image/webp;base64,' + image.toString('base64') } }] }
      : { content: JSON.stringify(out) }
    return Response.json({
      usage: { cost: 0.1, prompt_tokens: 30, completion_tokens: 70 },
      choices: [{ message }],
    })
  }
  const origin = 'https://wildmagic.mistystep.io'
  function client() {
    let cookie = '',
      id = ''
    return async (path: string, body?: object, expected = 200) => {
      const req = new Request(origin + '/api/' + path, {
        headers: {
          'Content-Type': 'application/json',
          origin,
          cookie,
          ...(id ? { 'X-WM-Seat': id } : {}),
        },
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
      })
      const res = await worker.fetch(req, env)
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
      const result = await res.json<any>()
      assert.equal(res.status, expected, path + ' ' + result.error)
      assert.ok(!JSON.stringify(result).includes(personal))
      if (result.user) id = result.user.id
      return result
    }
  }
  const host = client(),
    friend = client(),
    operator = client()
  const password = nonce()
  const u = (await host('signup', { name: 'Conductor', password })).user
  const v = (await friend('guest', {})).user
  await friend('funding', undefined, 403)
  await friend('funding', { action: 'connect', key: personal }, 403)
  const connected = await host('funding', { action: 'connect', key: personal })
  const connection = connected.connection
  assert.equal(connected.source, 'personal')
  const record = await DB.prepare('SELECT sealed FROM host_keys WHERE user_id=?')
    .bind(u.id)
    .first<string>('sealed')
  assert.ok(record && !record.includes(personal))
  assert.deepEqual(
    await hostKeys({ ...env, KEY_VAULT: btoa(nonce().slice(0, 32)) }, { owner: u.id, connection }),
    {},
  )
  await friend('rooms', { studio: true, solo: true, funding: connection }, 403)
  const free = await friend('rooms', { studio: true, solo: true })
  await friend('rooms/' + free.code, { forge: true })
  assert.equal((await friend('rooms/' + free.code)).view.world.cards.length, 120)
  assert.equal(paid.length, 0)
  const lobby = await host('rooms', { studio: true, idea: 'Reef' })
  const path = 'rooms/' + lobby.code
  await friend(path + '/join', { idea: 'Conductor' })
  const move = async (c: ReturnType<typeof client>, action: object, expect = 200) => {
    const state = await c(path)
    return c(path, { action, version: state.version, seq: state.view.seq, funding: connection }, expect)
  }
  await move(friend, { type: 'start' }, 400)
  await move(host, { type: 'transfer', id: v.id })
  await move(friend, { type: 'start' }, 403)
  await move(friend, { type: 'transfer', id: u.id })
  await move(host, { type: 'start' })
  assert.equal(paid.length, 0)
  await host('rooms', { solo: true, studio: true, funding: connection }, 409)
  for (let i = 0; i < 16; i++) {
    const snap = await friend(path)
    assert.ok(!JSON.stringify(snap).includes(connection))
    if (!snap.making) break
    await friend(path, { forge: true })
  }
  const world = (await host(path)).view.world
  assert.equal(world.cards.filter((c: any) => c.script).length, 120)
  assert.equal(world.name, plan.name)
  assert.equal(paid.length, 15)
  assert.ok(paid.every((key) => key === 'Bearer ' + personal))
  const usage = await host('funding')
  assert.equal(usage.runs[0].calls, 15)
  assert.equal(usage.runs[0].writing, 900000000)
  assert.equal(usage.runs[0].art, 600000000)
  assert.equal(usage.runs[0].pending, 0)
  const player = (await operator('signup', { name: 'Staff', password })).user
  const alias = 'staff@example.invalid'
  await DB.prepare('INSERT INTO host_keys(user_id,connection,alias_digest) VALUES(?,?,?)')
    .bind(player.id, nonce(), await digest(alias))
    .run()
  await operator('logout', {})
  assert.equal((await operator('login', { name: alias, password })).user.name, 'Staff')
  assert.equal((await operator('funding')).source, 'studio')
  assert.equal((await operator('funding')).runs.length, 0)
  await operator('rooms', { solo: true, studio: true, funding: connection }, 409)
  await operator('funding', { action: 'connect', key: personal }, 403)
  const other = await host('rooms', { solo: true, studio: true, funding: connection })
  await host('funding', { action: 'disconnect' })
  await host('rooms/' + other.code, { forge: true })
  assert.equal(paid.length, 15)
  assert.equal((await host('rooms/' + other.code)).view.world.cards.length, 120)
  assert.deepEqual(await hostKeys(env, { owner: u.id, connection }), {})
  assert.equal((await host('funding')).runs.length, 2)
  const newLink = await host('funding', { action: 'connect', key: personal })
  const {code} = await host('recovery-code', {password})
  await host('recover', {name:u.name, code, password:nonce()})
  assert.equal((await host('funding')).source, null)
  assert.deepEqual(await hostKeys(env, {owner:u.id,connection:newLink.connection}), {})
  const evidence = await DB.prepare('SELECT detail FROM generation_events').all()
  assert.ok(!JSON.stringify(evidence).includes(personal))
})
