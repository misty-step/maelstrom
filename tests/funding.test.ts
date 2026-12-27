import test from 'node:test'
import { timingSafeEqual } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { readFileSync } from 'node:fs'
import worker from '../src/worker'
import { digest, nonce } from '../src/auth'
import checkout from '../src/checkout'
import { hostKeys, settle } from '../src/funding'
import { SCHOOLS } from '../src/world'
import { pairs } from '../src/director'
import { plan, pricedRows, paintedBriefs, proofRGB } from './designer-fixture'
import { seedLegacyAccount } from './test-auth'

// Each chapter contributes different common payoffs to the same mechanic.
function chapter(i: number) {
  const partners = pairs.filter((pair) => pair.includes('ETBDA'[i]))
  return pricedRows(i).map((row, k) => {
    const fields = row.split('|')
    if (k < 12) fields[7] = partners[k % partners.length]
    if (k < 3) fields[4] = 'm1:' + ['heal', 'drain', 'summon'][k]
    return fields.join('|')
  })
}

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
  const inbox: { to: string; text: string }[] = []
  const env = {
    DB,
    BETTER_AUTH_SECRET: 'k7Qm2xV9pL4tR8wZ1nB6cY3hJ5dF0gSaUeXoIrTyWv',
    EMAIL: { send: async (m: { to: string; text: string }) => inbox.push(m) } as unknown as SendEmail,
    EMAIL_FROM: 'maelstrom@forms.mistystep.io',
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
        transform: () => ({
          output: async ({ format }: { format: string }) => ({
            response: () =>
              new Response(format === 'rgb' ? proofRGB((imageBriefs.length - 1) % 6) : image),
          }),
        }),
      }),
    } as unknown as ImagesBinding,
  }
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  const imageBriefs: string[] = []
  const paid: string[] = []
  let order = ''
  const sessions = new Map<string, URLSearchParams>()
  let failNext = false
  let expired = false
  let created = 0
  let editor = 0
  const calls: { id: string; name: string; tools: string[]; school?: string; used?: string[] }[] = []
  function designResponse(body: any) {
    const input = body.messages[1].content
    const prompt = JSON.parse(typeof input === 'string' ? input : input[0].text)
    function tool(name: string, args: object) {
      calls.push({
        id: prompt.session?.id,
        name,
        tools: body.tools?.map((t: any) => t.function.name) ?? [],
        school: prompt.school,
        used: prompt.used,
      })
      return {
        tool_calls: [
          {
            id: 'call_' + calls.length,
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      }
    }
    if (Array.isArray(input)) {
      assert.equal(body.max_tokens, 18000)
      assert.deepEqual(body.reasoning, { effort: 'medium', exclude: true })
      assert.equal(prompt.set, undefined)
      assert.equal(prompt.layout.flat().length, 120)
      assert.equal(prompt.style.length, 5)
      return tool('inspect_proofs', { slots: [], changes: [], note: 'Each illustration is distinct.' })
    }
    if (prompt.school)
      return tool('write_cards', {
        rows: chapter(SCHOOLS.indexOf(prompt.school)),
        note: 'Added the next voice in the chorus.',
      })
    if (prompt.file)
      return ++editor === 1
        ? tool('refine', {
            lanes: plan.lanes,
            changes: [{ slot: 1, row: chapter(0)[0].replace('Shrimp 1|1R', 'Conductor|RR') }],
            note: 'Bring the conductor to the front.',
          })
        : tool('publish', { note: 'Playtested the revised file.' })
    const { event, reward, ...design } = plan
    return tool('design_edition', {
      ...design,
      illustrators: paintedBriefs,
      process: 'cyanotype',
      spot: '#1a67e9',
      hook: 'Can you fill the reef with music before the tide turns?',
      families: [
        {
          name: 'Chorus',
          when: 'enter',
          condition: 'creatures >= 2',
          story: 'Each new voice strengthens the song.',
        },
      ],
    })
  }
  let balance = 8
  const personal = 'sk-or-v1-' + nonce()
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.stripe.com/')) {
      let id = String(url).split('/').at(-1)!
      if (init?.method === 'POST') {
        const form = init.body as URLSearchParams
        assert.equal(form.get('line_items[0][price_data][unit_amount]'), '1500')
        order = String(form.get('client_reference_id'))
        id = 'cs_live_' + order.replaceAll('-', '')
        assert.equal(new Headers(init.headers).get('Idempotency-Key'), 'maelstrom-set-v2-' + order)
        if (sessions.has(id)) assert.equal(String(form), String(sessions.get(id)))
        sessions.set(id, form)
        created++
        if (failNext) {
          failNext = false
          return new Response(null, { status: 502 })
        }
      }
      const form = sessions.get(id)!
      return Response.json({
        id,
        mode: 'payment',
        livemode: true,
        amount_total: 1500,
        currency: 'usd',
        client_reference_id: form.get('client_reference_id'),
        metadata: { product: form.get('metadata[product]') },
        status: expired ? 'expired' : cleared ? 'complete' : 'open',
        payment_status: cleared ? 'paid' : 'unpaid',
        customer: form.get('customer') ?? (cleared ? 'cus_' + id.slice(8) : null),
        url: 'https://checkout.stripe.com/example',
      })
    }
    if (!String(url).startsWith('https://openrouter.ai/')) return original(url, init)
    const token = new Headers(init?.headers).get('authorization')!
    if (String(url).endsWith('/key'))
      return Response.json({ data: { limit: 10, limit_remaining: balance, limit_reset: null } })
    paid.push(token)
    const body = JSON.parse(String(init?.body))
    if (body.modalities) imageBriefs.push(JSON.stringify(body.messages))
    const message = body.modalities
      ? { images: [{ image_url: { url: 'data:image/webp;base64,' + image.toString('base64') } }] }
      : designResponse(body)
    return Response.json({
      usage: { cost: 0.1, prompt_tokens: 30, completion_tokens: 70 },
      choices: [{ message }],
    })
  }
  const origin = 'https://maelstrom.mistystep.io'
  let ipSeq = 1
  function client() {
    const ip = '198.51.100.' + ipSeq++
    let cookie = '',
      id = ''
    return async (path: string, body?: object, expected = 200) => {
      const req = new Request(origin + '/api/' + path, {
        headers: {
          'Content-Type': 'application/json',
          origin,
          cookie,
          'cf-connecting-ip': ip,
          ...(id ? { 'X-WM-Seat': id } : {}),
        },
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
      })
      const res = await worker.fetch(req, env)
      for (const set of res.headers.getSetCookie()) {
        const pair = set.split(';')[0]
        const keyName = pair.split('=')[0]
        const cleared = /Max-Age=0/i.test(set) || pair.endsWith('=')
        cookie = [
          ...cookie.split('; ').filter((c) => c && !c.startsWith(keyName + '=')),
          ...(cleared ? [] : [pair]),
        ].join('; ')
      }
      if (path.startsWith('auth/') && res.status === 302)
        return { status: 302, location: res.headers.get('location') }
      const result = await res.json<any>()
      assert.equal(res.status, expected, path + ' ' + result.error)
      assert.ok(!JSON.stringify(result).includes(personal))
      if (result.user) id = result.user.id
      return result
    }
  }
  async function magicSignIn(c: ReturnType<typeof client>, email: string) {
    await c('auth/sign-in/magic-link', { email, callbackURL: '/?signed-in=1' })
    const link = inbox.at(-1)!.text.match(/https:\/\/\S+/)![0]
    await c(link.slice((origin + '/api/').length), undefined, 302)
    return c('me')
  }
  const host = client(),
    friend = client(),
    operator = client()
  const password = nonce()
  const u = (await magicSignIn(host, 'conductor@example.com')).user
  const v = (await friend('guest', {})).user
  await friend('funding', undefined, 403)
  await friend('funding', { action: 'connect', key: personal }, 403)
  const connection = 'redeem'
  const idea = 'A reef of singing clams'
  const buy = { action: 'checkout', idea }
  const solo = { solo: true, studio: true, idea }
  await host('funding', { action: 'checkout' }, 400)
  await host('funding', { action: 'checkout', idea: '  ' }, 400)
  await host('funding', { action: 'checkout', idea: 'x'.repeat(161) }, 400)
  await host('rooms', { studio: true, solo: true, idea: ' ' }, 400)
  assert.equal(created, 0)
  await host('funding', { action: 'connect', key: personal }, 400)
  await friend('rooms', { ...solo, funding: 'studio' }, 403)
  await host('rooms', { ...solo, funding: 'studio' }, 402)
  await host('rooms', { solo: true }, 402)
  const free = await friend('rooms', { solo: true, worldId: 'bell' })
  assert.equal(free.view.world.cards.length, 120)
  // An interrupted first response stays private. Read-only status checks can't
  // create new checkouts. A retry must send the exact same Stripe parameters.
  failNext = true
  await host('funding', { ...buy, table: 'ABC234', customer: 'cus_wrong' }, 503)
  await host('funding')
  assert.equal(created, 1)
  assert.equal(
    (await host('funding', { ...buy, table: 'XYZ234' })).checkout,
    'https://checkout.stripe.com/example',
  )
  assert.equal(sessions.size, 1)
  const first = sessions.values().next().value!
  assert.match(first.get('success_url')!, /table=ABC234/)
  assert.equal(first.has('customer'), false)
  assert.equal(first.get('customer_creation'), 'always')
  assert.equal(decodeURIComponent(String(first)).includes('clams'), false)
  assert.equal((await host('funding', buy)).checkout, 'https://checkout.stripe.com/example')
  assert.equal(created, 2)
  assert.equal(await DB.prepare('SELECT count(*) n FROM stripe_customers').first('n'), 0)
  assert.equal((await host('funding?paid=true')).available, false)
  await host('rooms', { ...solo, funding: connection }, 402)
  const held = await host('rooms', { studio: true, idea })
  const heldPath = 'rooms/' + held.code
  await friend(heldPath + '/join', {})
  await host('funding', { ...buy, table: held.code })
  await DB.prepare('UPDATE seats SET last_seen=0 WHERE code=? AND user_id=?').bind(held.code, u.id).run()
  const away = await friend(heldPath)
  assert.ok(away.online.includes(u.id))
  await friend(heldPath, { action: { type: 'claim' }, version: away.version }, 400)
  assert.equal((await host(heldPath)).view.host, u.id)
  assert.equal(
    await DB.prepare('SELECT checkout_until FROM seats WHERE code=? AND user_id=?')
      .bind(held.code, u.id)
      .first('checkout_until'),
    0,
  )
  cleared = true
  const firstCustomer = 'cus_' + order.replaceAll('-', '')
  await Promise.all([settle(env), settle(env)])
  const available = await host('funding')
  assert.equal(available.available, true)
  assert.ok(!JSON.stringify(available).includes(firstCustomer))
  assert.equal(
    await DB.prepare('SELECT customer FROM stripe_customers WHERE owner=?').bind(u.id).first('customer'),
    firstCustomer,
  )
  assert.equal((await host('funding', buy)).available, true)
  assert.equal(created, 2)
  assert.equal(paid.length, 0)
  const lobby = await host('rooms', { studio: true, idea: 'Reef', format: 'sealed' })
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
  await host('rooms', { ...solo, funding: connection }, 402)
  for (let i = 0; i < 20; i++) {
    const snap = await friend(path)
    assert.ok(!JSON.stringify(snap).includes(order))
    if (!snap.making) break
    await friend(path, { forge: true })
  }
  const delivered = await host(path)
  assert.ok(
    delivered.view.world?.cards.every((c: any) => c.sheet),
    JSON.stringify(delivered.failure),
  )
  assert.equal('creditReleased' in delivered, false)
  assert.equal(delivered.view.stage, 'build')
  assert.equal(delivered.view.format, 'sealed')
  assert.equal(delivered.view.pool.length, 90)
  const guestPool = (await friend(path)).view.pool
  assert.equal(guestPool.length, 90)
  assert.notDeepEqual(guestPool, delivered.view.pool)
  const world = delivered.view.world
  assert.equal(world.cards.filter((c: any) => c.script).length, 120)
  assert.equal(world.name, plan.name)
  assert.equal(world.design.process, 'cyanotype')
  assert.equal(world.design.spot, '#1a67e9')
  assert.equal(imageBriefs.length, 6)
  assert.deepEqual(world.design.illustrators, paintedBriefs)
  assert.deepEqual(world.cards[0].symbols, ['Ember', 'Ember'])
  assert.deepEqual(world.cards[1].symbols, ['Ember'])
  assert.equal(world.cards[0].cost, 2)
  assert.equal(world.cards[1].cost, 2)
  assert.equal(new Set(world.design.illustrators).size, 6)
  for (const [i, brief] of imageBriefs.entries()) {
    assert.ok(brief.includes(world.design.illustrators[i]))
    assert.doesNotMatch(brief, /#1a67e9|Copperplate in grey|Follow each camera direction/)
    for (const [j, b] of paintedBriefs.entries()) assert.equal(brief.includes(b), i === j)
  }
  const replayed = await host('rooms', { solo: true, worldId: world.id })
  assert.deepEqual(replayed.view.world.design, world.design)
  assert.match(world.cards[0].text, /if your creature count is at least 2/)
  assert.equal(world.cards[0].name, 'Conductor')
  assert.equal(world.cards.filter((c: any) => c.invocation).length, 0)
  assert.equal(world.cards.filter((c: any) => c.script.rules.some((r: any) => r.family === 0)).length, 15)
  assert.deepEqual(
    calls.map((c) => c.name),
    ['design_edition', ...SCHOOLS.map(() => 'write_cards'), 'refine', 'publish', 'inspect_proofs'],
  )
  assert.ok(calls[0].id)
  assert.ok(calls.every((c) => c.id === calls[0].id && c.tools.includes(c.name)))
  for (const [i, school] of SCHOOLS.entries()) {
    const step = calls[i + 1]
    assert.equal(step.school, school)
    assert.equal(step.used?.length, i * 24)
    if (i) assert.ok(JSON.stringify(step.used).includes('Shrimp ' + ((i - 1) * 25 + 1)))
  }
  assert.equal(paid.length, 15)
  assert.equal(paid.filter((k) => k === 'Bearer operator-design').length, 9)
  assert.equal(paid.filter((k) => k === 'Bearer operator-art').length, 6)
  assert.equal((await host('funding')).available, false)
  await host('rooms', { ...solo, funding: 'redeem' }, 402)
  await seedLegacyAccount(DB, { name: 'Staff', password })
  const player = (await operator('login', { name: 'Staff', password })).user
  const alias = 'staff@example.invalid'
  await DB.prepare('INSERT INTO studio_hosts(user_id,connection,alias_digest) VALUES(?,?,?)')
    .bind(player.id, nonce(), await digest(alias))
    .run()
  await operator('logout', {})
  assert.equal((await operator('login', { name: alias, password })).user.name, 'Staff')
  assert.equal('studio' in (await operator('funding')), false)
  await operator('rooms', { ...solo, funding: 'studio' }, 402)
  // A pre-upgrade job may finish only on its own table. A former grant
  // cannot start another generation or bind another customer's saved card.
  const legacy = { owner: player.id, studio: nonce() }
  await DB.prepare(
    `INSERT INTO rooms(code,updated,phase,title,players,setup,state)
   VALUES ('LEG234',?,'lobby','In progress',2,?,'{}')`,
  )
    .bind(Date.now(), JSON.stringify({ sponsor: legacy, job: { step: 1 } }))
    .run()
  assert.equal((await hostKeys(env, legacy, 'LEG234')).NEON_KEY, env.NEON_KEY)
  assert.deepEqual(await hostKeys(env, legacy, lobby.code), {})
  await operator('funding', buy, 409)
  await DB.prepare("UPDATE rooms SET setup=json_remove(setup,'$.job') WHERE code='LEG234'").run()
  assert.deepEqual(await hostKeys(env, legacy, 'LEG234'), {})
  cleared = false
  assert.equal(
    (await operator('funding', { ...buy, customer: firstCustomer })).checkout,
    'https://checkout.stripe.com/example',
  )
  assert.equal([...sessions.values()].at(-1)!.has('customer'), false)
  expired = true
  await settle(env)
  expired = false
  await operator('rooms', { ...solo, funding: 'redeem' }, 402)
  // A second purchase with a provider outage must remain redeemable.
  cleared = false
  await host('funding', { ...buy, customer: 'cus_wrong' })
  const next = [...sessions.values()].at(-1)!
  assert.equal(next.get('customer'), firstCustomer)
  assert.equal(next.has('customer_creation'), false)
  assert.equal(next.get('saved_payment_method_options[payment_method_save]'), 'enabled')
  assert.equal(next.get('saved_payment_method_options[payment_method_remove]'), 'enabled')
  cleared = true
  assert.equal((await host('funding')).available, true)
  const started = await host(heldPath, {
    action: { type: 'start' },
    version: (await host(heldPath)).version,
    funding: 'redeem',
  })
  assert.equal('creditReleased' in started, false)
  const savedKey = env.NEON_KEY
  env.NEON_KEY = ''
  await friend(heldPath, { forge: true })
  env.NEON_KEY = savedKey
  const failure = await host(heldPath)
  assert.equal(failure.creditReleased, true)
  assert.equal(failure.failure, 'Set design')
  assert.equal(failure.view.stage, 'lobby')
  assert.ok(!failure.making && !failure.view.world)
  assert.equal('creditReleased' in (await friend(heldPath)), false)
  assert.equal((await friend(heldPath, { forge: true })).ok, false)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM failed_commissions').first('n'), 1)
  assert.equal(
    await DB.prepare('SELECT COUNT(*) n FROM worlds WHERE id<>? AND id<>?')
      .bind(world.id, 'bell')
      .first('n'),
    0,
  )
  assert.equal((await host('funding')).available, true)
  assert.equal(paid.length, 15)
  const { code } = await operator('recovery-code', { password })
  await operator('recover', { name: 'Staff', code, password: nonce() })
  assert.equal('studio' in (await operator('funding')), false)
  assert.equal(await DB.prepare('SELECT count(*) n FROM stripe_customers').first('n'), 1)
  // Two buyers compete for the final provider-funded slot. Exactly one can reserve it.
  const buyers = [client(), client()]
  for (const [i, buyer] of buyers.entries()) await magicSignIn(buyer, `buyer${i}@example.com`)
  cleared = false
  balance = 6 // pending unspent host credit plus one last checkout
  const attempts = await Promise.allSettled(buyers.map((b) => b('funding', buy)))
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal(
    await DB.prepare('SELECT count(*) n FROM purchases WHERE paid IS NULL AND expired IS NULL').first(
      'n',
    ),
    1,
  )
  // A lost create with no URL is safe to expire. A real session stays open
  // until Stripe confirms its outcome, even when its D1 row is equally old.
  const orphan = crypto.randomUUID()
  await DB.prepare('INSERT INTO purchases(id,owner,created,amount,return_table) VALUES(?,?,1,1500,?)')
    .bind(orphan, player.id, '')
    .run()
  await DB.prepare(
    'UPDATE purchases SET created=1 WHERE paid IS NULL AND expired IS NULL AND checkout IS NOT NULL',
  ).run()
  const attemptsBefore = created
  await settle(env)
  assert.equal(created, attemptsBefore)
  assert.ok(await DB.prepare('SELECT expired FROM purchases WHERE id=?').bind(orphan).first('expired'))
  assert.equal(
    await DB.prepare('SELECT count(*) n FROM purchases WHERE paid IS NULL AND expired IS NULL').first(
      'n',
    ),
    1,
  )
  await host('rooms', { ...solo, funding: 'operator' }, 403)
  await friend('rooms', { ...solo, funding: 'operator' }, 403)
  const key = nonce()
  await DB.prepare('INSERT INTO studio_operators VALUES(?,0)')
    .bind(await digest(key))
    .run()
  await host('admin/unlock', { key })
  // Two outstanding commitments already consume the two available slots.
  assert.equal((await host('funding')).operator, undefined)
  await host('rooms', { ...solo, funding: 'operator' }, 409)
  balance = 10
  assert.equal((await host('funding')).operator, true)
  const beforeOrders = created
  const sponsored = await host('rooms', { ...solo, funding: 'operator' })
  assert.ok(sponsored.making)
  assert.equal(created, beforeOrders)
  assert.equal((await host('admin')).items[0].funding, 'studio')
  await host('rooms', { ...solo, funding: 'operator' }, 409)
  const writer = env.NEON_KEY
  env.NEON_KEY = ''
  await host('rooms/' + sponsored.code, { forge: true })
  env.NEON_KEY = writer
  assert.equal((await host('funding')).available, true)
  assert.equal((await host('rooms/' + sponsored.code)).creditReleased, undefined)
  const switched = client()
  await magicSignIn(switched, 'operatortwo@example.com')
  await switched('admin/unlock', { key })
  assert.equal((await switched('funding')).operator, true)
  await switched('logout', {})
  await magicSignIn(switched, 'operatortwo@example.com')
  assert.equal((await switched('funding')).operator, undefined)
  await switched('rooms', { ...solo, funding: 'operator' }, 403)
  await host('admin/lock', {})
  await host('rooms', { ...solo, funding: 'operator' }, 403)
  const retry = await host(heldPath, {
    action: { type: 'start' },
    version: failure.version,
    funding: 'redeem',
  })
  assert.ok(retry.making)
  assert.ok(!retry.failure && !retry.creditReleased)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM failed_commissions').first('n'), 2)
  const evidence = await DB.prepare('SELECT detail FROM generation_events').all()
  assert.ok(!JSON.stringify(evidence).includes('operator-art'))
})
