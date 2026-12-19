import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { digest, nonce } from '../src/auth'
import { commissionWorld } from '../src/gamemaster'
import { createWorld } from '../src/generation'
import { measure, Trace } from '../src/trace'
import { coverage, total, type Index, type Entry } from '../src/ledger'
import type { Game } from '../src/snapshot'
import { Client } from './api-driver'
import { seedLegacyAccount } from './test-auth'

test('Charge only returned art cost, estimate text from both counts, distinguish zero and missing', () => {
  assert.equal(
    measure('writing', { usage: { prompt_tokens: 1000, completion_tokens: 100 } }).nano,
    518300,
  )
  assert.equal(measure('writing', { usage: { input_tokens: 0, output_tokens: 0 } }).nano, 0)
  assert.equal(measure('writing', { usage: { prompt_tokens: 1000 } }).nano, null)
  assert.equal(measure('art', { usage: { cost: 0.0799999, prompt_tokens: 9999 } }).nano, 79999900)
  assert.equal(measure('art', { usage: { cost: 0 } }).nano, 0)
  for (const cost of [undefined, null, -1, NaN, Infinity, '0.5'])
    assert.equal(measure('art', { usage: { cost } }).nano, null)
})

test('Operator isolation, incomplete receipts, live work and one edition across many tables', async (t) => {
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'ledger-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'ledger-test',
              database_id: '00000000-0000-4000-9000-000000000000',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => harness.close())
  const {
    url: { origin },
  } = await harness.listen()
  const worker = harness.getWorker<{ DB: D1Database }>()
  await worker.applyD1Migrations('DB')
  const { DB } = await worker.getEnv()
  const host = new Client(origin),
    desk = new Client(origin)
  await desk.call('admin', undefined, 401)
  await host.call('guest', {})
  await host.call('admin', undefined, 401)
  const adminCreds = { name: 'Administrator', password: nonce() }
  await seedLegacyAccount(DB, adminCreds)
  const player = await host.call('login', adminCreds)
  await host.call('admin/sets/bell', undefined, 401)
  const key = nonce()
  await DB.prepare('INSERT INTO studio_operators VALUES(?,0)')
    .bind(await digest(key))
    .run()
  await desk.call('admin/unlock', { key: 'wrong' }, 401)
  const unlock = await fetch(origin + '/api/admin/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://another.invalid' },
    body: JSON.stringify({ key }),
  })
  assert.equal(unlock.status, 403)
  const session = await fetch(origin + '/api/admin/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ key }),
  })
  assert.equal(session.status, 200)
  const cookie = session.headers.get('set-cookie')!
  assert.match(cookie, /HttpOnly; SameSite=Strict/)
  assert.ok(!cookie.includes(key))
  desk.cookie = cookie.split(';')[0]
  assert.equal((await desk.call('me')).user, null)
  assert.equal((await desk.call<Index>('admin')).items.length, 0)
  await host.call('admin/signals', undefined, 401)
  await host.call('admin/support', undefined, 401)
  const ticket = { id: crypto.randomUUID(), message: 'Private help needed with drafting.', topic: 'help' }
  const support = async (client: Client, id: string, body?: unknown) => {
    const response = await fetch(origin + '/api/support', {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', origin, cookie: client.cookie, 'X-WM-Seat': id },
      body: body ? JSON.stringify(body) : undefined,
    })
    return {
      status: response.status,
      data: (await response.json()) as { message: string; reply: string }[],
    }
  }
  const me = player.user!.id
  const other = new Client(origin)
  const observerCreds = { name: 'Observer', password: nonce() }
  await seedLegacyAccount(DB, observerCreds)
  const visitor = (await other.call('login', observerCreds)).user!.id
  assert.equal((await support(host, visitor, ticket)).status, 401)
  assert.equal((await support(host, me, ticket)).status, 200)
  assert.equal((await support(host, me, ticket)).status, 200)
  assert.equal((await support(other, visitor, ticket)).status, 409)
  assert.deepEqual((await support(other, visitor)).data, [])
  const queue = await desk.call<{ message: string }[]>('admin/support')
  assert.equal(queue.length, 1)
  assert.equal(queue[0].message, ticket.message)
  const pulse = await desk.call<{ waiting: number }>('admin/signals')
  assert.equal(pulse.waiting, 1)
  assert(!JSON.stringify(pulse).includes('Private help'))
  const answer = { id: ticket.id, reply: 'Please open the guide.' }
  assert.deepEqual(await desk.call('admin/support', answer), [])
  await desk.call('admin/support', answer, 409)
  assert.equal((await support(host, me)).data[0].reply, answer.reply)
  assert.deepEqual((await support(other, visitor)).data, [])
  await desk.call('visit', { event: 'purchase_paid' }, 400)
  await desk.call('admin?offset=-2', undefined, 400)
  await desk.call('admin', {}, 405)
  const make = () => host.call<Game>('rooms', { solo: true, studio: true, idea: 'Timekeeping otters' })
  const pending = await make()
  const waiting = await desk.call<Index>('admin')
  assert.deepEqual(waiting.balances, { design: { status: 'offline' }, art: { status: 'offline' } })
  assert.equal(waiting.items[0].drafting, 1)
  assert.ok(!JSON.stringify(waiting).includes(pending.code))
  await host.call('rooms/' + pending.code, { forge: true })
  const failed = (await desk.call<Index>('admin')).items[0]
  assert.equal(failed.failure, 'Set design')
  assert.equal(failed.drafting, 0)
  const receipt = await desk.call<Entry>('admin/sets/' + failed.id)
  assert.equal(receipt.world, null)
  assert.equal(receipt.steps.at(-1)?.request.status, 'failed')
  const next = await host.call<Game>('rooms', { solo: true, idea: 'Timekeeping otters' })
  const world = next.view.world!
  await host.call('rooms', { solo: true, worldId: world.id })
  const snapshot = async () => (await desk.call<Index>('admin')).items.find((x) => x.id === world.id)!
  const item = await snapshot()
  assert.equal(item.tables, 2)
  assert.equal(item.cards, world.cards.length)
  assert.equal(coverage(item), 'Local')
  assert.equal(total(item), '$0.00')
  const detail = () => desk.call<Entry>('admin/sets/' + world.id)
  const saved = await detail()
  assert.equal(saved.world!.name, world.name)
  assert.ok(saved.steps.length)
  for (const secret of [
    key,
    next.code,
    player.user!.id,
    player.user!.name,
    host.cookie,
    '"password"',
    '"recovery_digest"',
  ])
    assert.ok(!JSON.stringify(saved).includes(secret), secret)
  const run = await DB.prepare("SELECT json_extract(setup,'$.runId') id FROM rooms WHERE code=?")
    .bind(next.code)
    .first<string>('id')
  const trace = new Trace(DB, run!)
  let calls = 0
  const ai = {
    run: async () => {
      calls++
      return {
        usage: { prompt_tokens: 1000, completion_tokens: 100 },
        response: calls === 1 ? { name: 'A Shore' } : 'bad response',
        reasoning: 'HIDDEN_TEXT',
        other: 'PROVIDER_SECRET',
      }
    },
  }
  await commissionWorld(['Timekeeping otters'], ai, 101, [], trace)
  assert.equal(calls, 6)
  const art = await trace.begin('Art sheet 1', 'art', { summary: 'Issue this sheet' })
  await DB.prepare('INSERT INTO print_runs VALUES(?,?,72,5)').bind(run, next.code).run()
  await DB.prepare("INSERT INTO print_sheets(run,sheet,id,created,result) VALUES(?,0,'test',5,'started')")
    .bind(run)
    .run()
  const incomplete = await snapshot()
  assert.equal(incomplete.writing, 6 * 518300)
  assert.equal(incomplete.input, 6000)
  assert.equal(incomplete.output, 600)
  assert.equal(incomplete.held, 72)
  assert.equal(incomplete.priced, 6)
  assert.equal(incomplete.art, 0)
  assert.equal(coverage(incomplete), 'Partial')
  art.read({ usage: { cost: 0.092, prompt_tokens: 28, completion_tokens: 900 } })
  await art.finish('fallback', 'Invalid dimensions')
  assert.equal((await snapshot()).art, 92000000)
  assert.equal((await snapshot()).input, 6000)
  const log = await detail()
  assert.ok(!/HIDDEN_TEXT|PROVIDER_SECRET|bad response/.test(JSON.stringify(log)))
  assert.equal(log.steps.filter((s) => s.result?.status === 'invalid').length, 5)
  assert.equal(log.steps.find((s) => s.service === 'art')?.output, 900)
  const quick = await host.call<Game>('rooms', { solo: true, idea: 'Wild peaches' })
  const classic = quick.view.world!
  const classicId = await DB.prepare("SELECT json_extract(setup,'$.runId') id FROM rooms WHERE code=?")
    .bind(quick.code)
    .first<string>('id')
  await createWorld(['Wild peaches'], [], ai, [], new Trace(DB, classicId!))
  const row = (await desk.call<Index>('admin')).items.find((s) => s.id === classic.id)!
  assert.equal(coverage(row), 'Estimated')
  assert.equal(row.writing, 518300)
  await DB.prepare("UPDATE rooms SET setup='{}' WHERE code=?").bind(quick.code).run()
  const old = await desk.call<Index>('admin')
  assert.equal(coverage(old.items.find((s) => s.id === classic.id)!), 'Historical')
  assert.equal(old.unlinkedNano, 518300)
  await desk.call('admin/sets/absent', undefined, 404)
  const stolen = new Client(origin)
  stolen.cookie = desk.cookie
  const revoke = await fetch(origin + '/api/admin/lock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin, cookie: desk.cookie },
    body: '{}',
  })
  assert.equal(revoke.status, 200)
  assert.match(revoke.headers.get('set-cookie')!, /Max-Age=0/)
  await stolen.call('admin', undefined, 401)
  const again = await fetch(origin + '/api/admin/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ key }),
  })
  desk.cookie = again.headers.get('set-cookie')!.split(';')[0]
  await DB.prepare('UPDATE studio_sessions SET expires=0').run()
  await desk.call('admin', undefined, 401)
  await host.call('admin', undefined, 401)
})

test('Dashboard membership follows the signed-in owner only and never issues spending authority', async (t) => {
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'desk-access',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'desk',
              database_id: '00000000-0000-4000-9000-000000000000',
              migrations_dir: 'migrations',
            },
          ],
        },
      },
    ],
  })
  t.after(() => harness.close())
  const {
    url: { origin },
  } = await harness.listen()
  const w = harness.getWorker<{ DB: D1Database }>()
  await w.applyD1Migrations('DB')
  const { DB } = await w.getEnv()
  const owner = new Client(origin),
    other = new Client(origin)
  const profile = { name: 'Curator', password: nonce() }
  await seedLegacyAccount(DB, profile)
  const saved = await owner.call('login', profile)
  const uid = saved.user!.id
  const paths = ['admin', 'admin/support', 'admin/signals', 'admin/draft-night', 'admin/sets/missing']
  const reject = async (client: Client) => {
    for (const path of paths) await client.call(path, undefined, 401)
    assert.equal((await client.call<{ dashboard?: boolean }>('me')).dashboard, undefined)
  }
  await DB.prepare('INSERT INTO studio_hosts(user_id,alias_digest) VALUES(?,?)').bind(uid, nonce()).run()
  await reject(owner)
  const grant = () => DB.prepare('INSERT INTO dashboard_access VALUES(?)').bind(uid).run()
  await grant()
  const otherCreds = { name: 'Owner', password: nonce() }
  await seedLegacyAccount(DB, otherCreds)
  await other.call('login', { ...otherCreds, dashboard: true })
  await reject(other)
  assert.equal((await owner.call<{ dashboard: boolean }>('me')).dashboard, true)
  const desk = await owner.call<Index>('admin')
  assert.equal(desk.access, 'account')
  assert.ok(desk.sessionMs > 2147483647)
  await owner.call('admin/sets/missing', undefined, 404)
  await owner.call('admin/signals')
  await owner.call('admin/draft-night')
  assert.deepEqual(await owner.call('admin/support'), [])
  const crossOrigin = await fetch(origin + '/api/admin', {
    headers: { cookie: owner.cookie, 'Sec-Fetch-Site': 'cross-site' },
  })
  assert.equal(crossOrigin.status, 403)
  const status = await fetch(origin + '/api/funding', {
    headers: { cookie: owner.cookie, 'X-WM-Seat': uid },
  })
  assert.equal(status.status, 200)
  assert.ok(!((await status.json()) as { operator?: boolean }).operator)
  assert.equal(await DB.prepare('SELECT count(*) n FROM studio_sessions').first('n'), 0)
  await DB.prepare('DELETE FROM dashboard_access').run()
  await reject(owner)
  await grant()
  const prior = new Client(origin)
  prior.cookie = owner.cookie
  await owner.call('logout', {})
  await reject(prior)
  assert.equal((await owner.call<{ dashboard: boolean }>('login', profile)).dashboard, true)
  await DB.prepare('UPDATE sessions SET expires=0 WHERE user_id=?').bind(uid).run()
  await DB.prepare('UPDATE "session" SET expiresAt=0 WHERE userId=?').bind(uid).run()
  await reject(owner)
})
