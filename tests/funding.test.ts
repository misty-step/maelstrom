import test from 'node:test'
import { timingSafeEqual } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { readFileSync } from 'node:fs'
import worker from '../src/worker'
import { digest, nonce } from '../src/auth'
import checkout from '../src/checkout'
import { SCHOOLS } from '../src/world'
import { plan, rows } from './designer-fixture'

test('Host-funded multiplayer keeps keys private, charges the consenting host alone and survives a seat change', async (t) => {
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', { configurable: true, value: timingSafeEqual })
  t.after(() => {
    Reflect.deleteProperty(crypto.subtle, 'timingSafeEqual')
  })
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
  let cleared = false
  const env = {
    DB,
    CHECKOUT: {
      fetch: async (url: string, init: RequestInit) =>
        checkout.fetch(new Request(url, init), { STRIPE_KEY: 'mock' }),
    } as unknown as Fetcher,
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
  let order = ''
  let editor = 0
  let balance = 8
  const personal = 'sk-or-v1-' + nonce()
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.stripe.com/')) {
      if (init?.method === 'POST') {
        const form = init.body as URLSearchParams
        assert.equal(form.get('line_items[0][price_data][unit_amount]'), '1500')
        order = String(form.get('client_reference_id'))
      }
      return Response.json({
        id: 'cs_live_' + order.replaceAll('-', ''),
        mode: 'payment',
        livemode: true,
        amount_total: 1500,
        currency: 'usd',
        client_reference_id: order,
        metadata: { product: 'maelstrom-set-v1' },
        status: cleared ? 'complete' : 'open',
        payment_status: cleared ? 'paid' : 'unpaid',
        url: 'https://checkout.stripe.com/example',
      })
    }
    if (!String(url).startsWith('https://openrouter.ai/')) return original(url, init)
    const token = new Headers(init?.headers).get('authorization')!
    if (String(url).endsWith('/key'))
      return Response.json({ data: { limit: 10, limit_remaining: balance, limit_reset: null } })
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
  const origin = 'https://maelstrom.mistystep.io'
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
  const connection = 'redeem'
  await host('funding', { action: 'connect', key: personal }, 400)
  await friend('rooms', { studio: true, solo: true, funding: 'studio' }, 403)
  await host('rooms', { studio: true, solo: true, funding: 'studio' }, 402)
  await host('rooms', { solo: true }, 402)
  const free = await friend('rooms', { solo: true, worldId: 'bell' })
  assert.equal(free.view.world.cards.length, 120)
  assert.equal(
    (await host('funding', { action: 'checkout' })).checkout,
    'https://checkout.stripe.com/example',
  )
  assert.equal((await host('funding?paid=true')).available, false)
  await host('rooms', { studio: true, solo: true, funding: connection }, 402)
  cleared = true
  assert.equal((await host('funding')).available, true)
  assert.equal((await host('funding')).available, true)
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
  await host('rooms', { solo: true, studio: true, funding: connection }, 402)
  for (let i = 0; i < 16; i++) {
    const snap = await friend(path)
    assert.ok(!JSON.stringify(snap).includes(order))
    if (!snap.making) break
    await friend(path, { forge: true })
  }
  const world = (await host(path)).view.world
  assert.equal(world.cards.filter((c: any) => c.script).length, 120)
  assert.equal(world.name, plan.name)
  assert.equal(paid.length, 15)
  assert.equal(paid.filter((k) => k === 'Bearer operator-design').length, 9)
  assert.equal(paid.filter((k) => k === 'Bearer operator-art').length, 6)
  assert.equal((await host('funding')).available, false)
  await host('rooms', { solo: true, studio: true, funding: 'redeem' }, 402)
  const player = (await operator('signup', { name: 'Staff', password })).user
  const alias = 'staff@example.invalid'
  await DB.prepare('INSERT INTO studio_hosts(user_id,connection,alias_digest) VALUES(?,?,?)')
    .bind(player.id, nonce(), await digest(alias))
    .run()
  await operator('logout', {})
  assert.equal((await operator('login', { name: alias, password })).user.name, 'Staff')
  assert.equal((await operator('funding')).studio, true)
  await operator('rooms', { solo: true, studio: true, funding: 'redeem' }, 402)
  // A second purchase with a provider outage must remain redeemable.
  cleared = false
  await host('funding', { action: 'checkout' })
  cleared = true
  assert.equal((await host('funding')).available, true)
  const other = await host('rooms', { solo: true, studio: true, funding: 'redeem' })
  const savedKey = env.NEON_KEY
  env.NEON_KEY = ''
  await host('rooms/' + other.code, { forge: true })
  env.NEON_KEY = savedKey
  assert.equal((await host('funding')).available, true)
  assert.equal(paid.length, 15)
  const { code } = await operator('recovery-code', { password })
  await operator('recover', { name: 'Staff', code, password: nonce() })
  assert.equal((await operator('funding')).studio, false)
  // Two buyers compete for the final provider-funded slot. Exactly one can reserve it.
  const buyers = [client(), client()]
  for (const [i, buyer] of buyers.entries()) await buyer('signup', { name: 'Buyer' + i, password })
  cleared = false
  balance = 4.5 // pending unspent host credit plus one last checkout
  const attempts = await Promise.allSettled(buyers.map((b) => b('funding', { action: 'checkout' })))
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(
    await DB.prepare('SELECT count(*) n FROM purchases WHERE paid IS NULL AND expired IS NULL').first(
      'n',
    ),
    1,
  )
  const evidence = await DB.prepare('SELECT detail FROM generation_events').all()
  assert.ok(!JSON.stringify(evidence).includes('operator-art'))
})
