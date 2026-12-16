import test from 'node:test'
import assert from 'node:assert/strict'
import { createTestHarness } from 'wrangler'
import { digest, nonce } from '../src/auth'
import { coverage, deliveredMargin, operations, type Index } from '../src/ledger'
import { revenueFixture } from './revenue-fixture'

test('Only the operator sees gross payments, their delivery status and all recorded generation costs', async (t) => {
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'receipts-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'receipts-test',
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
  const key = nonce()
  await DB.prepare('INSERT INTO studio_operators VALUES(?,0)')
    .bind(await digest(key))
    .run()
  const unlocked = await fetch(origin + '/api/admin/unlock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ key }),
  })
  assert.equal(unlocked.status, 200)
  const cookie = unlocked.headers.get('set-cookie')!.split(';')[0]
  const read = async (offset = 0) => {
    const response = await fetch(origin + '/api/admin?offset=' + offset, { headers: { cookie } })
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    return response.json() as Promise<Index>
  }

  const empty = operations(await read())
  assert.equal(empty.gross, 0)
  assert.equal(empty.costs, 0)
  assert.equal(empty.margin, null)
  await DB.batch(revenueFixture().map((sql) => DB.prepare(sql)))
  assert.equal((await fetch(origin + '/api/admin')).status, 401)
  const data = await read()
  assert.doesNotMatch(
    JSON.stringify(data),
    /private-|TRACE\d|Private Player|Second Player|delivered-id|active-id|available-id/,
  )
  assert.deepEqual(data.sales, {
    delivered: 1,
    making: 1,
    unused: 1,
    openOrders: 1,
    expiredOrders: 1,
    deliveredCents: 1500,
    makingCents: 1500,
    unusedCents: 1500,
  })
  assert.deepEqual(data.spend, {
    calls: 12,
    priced: 11,
    artCalls: 6,
    artPriced: 6,
    writingNano: 2320000000,
    artNano: 480000000,
  })
  assert.equal(data.unlinked, 1)
  assert.equal(data.unlinkedNano, 40000000)
  const summary = operations(data)
  assert.equal(summary.gross, 45e9)
  assert.equal(summary.outstandingNano, 30e9)
  assert.equal(summary.difference, 42.2e9)
  assert.equal(summary.margin, 12.7e9 / 15e9)
  const edition = (id: string) => data.items.find((item) => item.id === id)!
  const set = edition('lattice')
  assert.equal(set.tables, 2)
  assert.equal(set.receiptCents, 1500)
  assert.equal(set.funding, 'paid')
  assert.equal(deliveredMargin(set), summary.margin)
  assert.equal(deliveredMargin(edition('working')), null)
  assert.equal(edition('legacy').funding, 'studio')
  assert.equal(edition('released').funding, 'released')
  assert.equal(edition('released').receiptCents, null)
  assert.equal(coverage(edition('archival')), 'Historical')
  const next = await read(1)
  assert.deepEqual(next.spend, data.spend)
  assert.deepEqual(next.sales, data.sales)
  assert.equal(operations(next).margin, null)

  // The fulfilled set now has an unpriced call. Gross and known expenses
  // survive, but neither its margin nor the aggregate ratio is trustworthy.
  await DB.prepare(
    `INSERT INTO generation_events(run,at,kind,stage,service,detail) VALUES('first',9,'begin','New call','writing','{}')`,
  ).run()
  const partial = await read()
  assert.equal(operations(partial).margin, null)
  assert.equal(operations(partial).difference, summary.difference)
  assert.equal(deliveredMargin(partial.items.find((item) => item.id === 'lattice')!), null)
  assert.equal(
    operations({
      ...data,
      spend: { calls: 1, priced: 0, artCalls: 0, artPriced: 0, writingNano: 0, artNano: 0 },
    }).difference,
    null,
  )
})
