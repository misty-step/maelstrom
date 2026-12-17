import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTestHarness } from 'wrangler'
import { Client } from './api-driver'
import type { Game } from '../src/snapshot'
import { compact, cursor, expand } from '../src/snapshot'
import { normalizeRules } from '../src/originality'
import { bellWorld } from '../src/bellSet'
import { autoLands, cardType, symbolsOf } from '../src/edition'
import { provider } from '../src/director'
import { openStudio, exhausted } from '../src/studioAgent'
import { Trace } from '../src/trace'
import {
  comparisonWorlds,
  advanceWork,
  book,
  painting,
  type StudioEnv,
  type Work,
} from '../src/commission'
import { compileFile } from '../src/designFile'
import { plan, rows, proofRGB } from './designer-fixture'
import lines from '../src/bellSheets.json'

test('All printed entries come from the six original design sheets with correct school costs', () => {
  const expected = ['ember', 'tide', 'bloom', 'dusk', 'dawn', 'tokens'].flatMap((s) =>
    readFileSync('design/thirteenth-bell/' + s + '.txt', 'utf8')
      .trim()
      .split(/\r?\n/),
  )
  assert.deepEqual(lines, expected)
  const w = bellWorld()
  assert.equal(w.cards.length, 120)
  assert.equal(w.extras?.length, 8)
  for (const c of [...w.cards, ...w.extras!]) {
    const [, mana, , stats, text] = lines[c.bell! - 1].split('|')
    assert.equal(c.text, normalizeRules(text))
    assert.doesNotMatch(c.text, /\bFlux\b/i)
    assert.equal(c.kind === 'creature', stats !== '-')
    assert.equal(c.symbols?.length, mana.replace(/\d/g, '').length)
    assert.ok(
      readFileSync('design/thirteenth-bell/art/' + String(c.bell).padStart(3, '0') + '.webp').length >
        500,
    )
  }
  assert.equal(w.extras?.filter((c) => cardType(c) === 'Land').length, 5)
  const sign = w.cards.find((c) => c.bell === 23)!
  assert.equal(symbolsOf(sign, 'Ember'), 1)
  assert.equal(symbolsOf(sign, 'Tide'), 1)
  assert.equal(new Set(autoLands([sign])).size, 2)
})

test('A frozen brief survives racing players. Studio reservations and six sheets are durable and bounded', async (t) => {
  const harness = createTestHarness({
    workers: [
      {
        config: {
          name: 'studio-test',
          main: 'src/worker.ts',
          compatibility_date: '2026-10-05',
          d1_databases: [
            {
              binding: 'DB',
              database_name: 'studio-test',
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
  await harness.getWorker().applyD1Migrations('DB')
  const { DB } = await harness.getWorker<{ DB: D1Database }>().getEnv()
  const [a, b, outsider] = [new Client(origin), new Client(origin), new Client(origin)]
  await Promise.all([a, b, outsider].map((c) => c.call('guest', {})))
  const { code } = await a.call<Game>('rooms', { studio: true, idea: 'Singing clocks' })
  const path = 'rooms/' + code
  await b.call(path + '/join', { idea: 'Sky bridges' })
  await a.act(await a.table(code), { type: 'start' })
  assert.equal((await b.call<Game>(path)).making?.step, 0)
  await b.act(await b.table(code), { type: 'idea', idea: 'Late change' }, 409)
  await outsider.call(path + '/join', {}, 409)
  await outsider.call(path, { forge: true }, 404)
  await Promise.all([a, b].map((c) => c.call(path, { forge: true })))
  const first = await a.call<Game>(path),
    other = await b.call<Game>(path)
  assert.equal(first.view.stage, 'lobby')
  assert.equal(first.failure, 'Set design')
  assert.equal(other.failure, first.failure)
  assert.deepEqual(
    first.view.players.map((p) => p.idea),
    ['Singing clocks', 'Sky bridges'],
  )
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM worlds').first('n'), 0)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM library').first('n'), 0)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM failed_commissions').first('n'), 1)
  const running: Work = { step: 0 }
  const ids = (work: Work) => comparisonWorlds(DB, code, work).then((sets) => sets.map((w) => w.id))
  assert.deepEqual(await ids(running), [])
  const edition = compileFile({
    id: 'stored',
    seed: 33,
    ideas: ['Sky bridges'],
    plan,
    rows: [0, 1, 2, 3, 4].flatMap(rows),
  }).world!
  await DB.prepare("INSERT INTO worlds VALUES('stored','Archive','','','',?)")
    .bind(JSON.stringify(edition))
    .run()
  await DB.prepare("INSERT INTO library VALUES(?,'stored',1)").bind(first.view.me).run()
  assert.deepEqual(await ids(structuredClone(running)), [])
  assert.deepEqual(await ids({ step: 0 }), ['stored'])
  const codes = [code]
  for (let i = 0; i < 10; i++) codes.push((await a.call<Game>('rooms', {})).code)
  assert.equal(await book(DB, code, 83), false)
  assert.ok(await book(DB, code, 840))
  const seats = await Promise.all(codes.map((c) => book(DB, c, 840)))
  assert.equal(seats.filter(Boolean).length, 10)
  assert.equal(
    await DB.prepare('SELECT SUM(reserved_cents) FROM print_runs').first('SUM(reserved_cents)'),
    840,
  )
  // A completed historic commission does not eat into next month's available credit.
  await DB.prepare('UPDATE print_runs SET created=1 WHERE code=?').bind(code).run()
  assert.ok(
    await book(
      DB,
      codes.find((_, i) => !seats[i])!,
      840,
    ),
  )
  assert.equal(await DB.prepare('SELECT COUNT(*) FROM print_runs').first('COUNT(*)'), 11)
  let calls = 0
  const image = readFileSync('design/thirteenth-bell/art/001.webp')
  const work: Work = { step: 1, proof: edition, painting: true }
  const env: StudioEnv = {
    DB,
    BELL_STUDIO_KEY: 'local-only',
    IMAGES: {
      info: async () => ({ width: 3072, height: 2048 }),
      input: () => ({
        transform: () => ({
          output: async ({ format }: { format: string }) => ({
            response: () => new Response(format === 'rgb' ? proofRGB(calls - 1) : image),
          }),
        }),
      }),
    } as unknown as ImagesBinding,
  }
  const real = globalThis.fetch
  t.after(() => {
    globalThis.fetch = real
  })
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url) !== 'https://openrouter.ai/api/v1/chat/completions') return real(url, init)
    calls++
    if (calls === 4) return new Response('unavailable', { status: 503 })
    return Response.json({
      usage: { cost: 0.083, prompt_tokens: 1300, completion_tokens: 100 },
      choices: [
        {
          message: {
            images: [{ image_url: { url: 'data:image/webp;base64,' + image.toString('base64') } }],
          },
        },
      ],
    })
  }) as typeof fetch
  const trace = new Trace(DB, code)
  for (let i = 0; i < 3; i++) {
    const retry = structuredClone(work)
    await advanceWork(env, code, work, [], trace)
    await advanceWork(env, code, retry, [], trace)
    assert.equal(calls, i + 1)
  }
  for (let attempt = 0; attempt < 2; attempt++)
    await assert.rejects(advanceWork(env, code, work, [], trace), /Sheet was not delivered/)
  assert.equal(calls, 4)
  assert.equal(work.step, 4)
  const usage = await DB.prepare(
    "SELECT count(*) calls,count(nanodollars) priced,sum(nanodollars) charge FROM generation_events WHERE run=? AND kind='end' AND service='art'",
  )
    .bind(trace.run)
    .first()
  assert.deepEqual(usage, { calls: 4, priced: 3, charge: 249000000 })
  assert.equal(edition.cards.filter((c) => c.sheet).length, 72)
  const art = await painting(DB, edition.cards.find((c) => c.sheet)!.sheet!.id)
  assert.ok(Buffer.from(await art.arrayBuffer()).equals(image))
  const data = {
    ...first,
    view: { ...first.view, world: edition, pack: [edition.extras![0], edition.cards[5]] },
  }
  const raw = compact(data, cursor(data))
  assert.deepEqual(expand(raw!, data).view.pack, data.view.pack)
  const newRun = crypto.randomUUID()
  assert.ok(await book(DB, code, 2000, newRun))
  assert.equal(
    await DB.prepare('SELECT count(*) n FROM print_sheets WHERE run=?').bind(newRun).first('n'),
    0,
  )
  await t.test(
    'Lost leases restore matching chapters and their charges without another call',
    async () => {
      const run = crypto.randomUUID()
      let fetches = 0
      globalThis.fetch = (async () => {
        fetches++
        if (fetches === 2) return new Response('', { status: 402 })
        return Response.json({
          usage: { cost: 0.145 },
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  { function: { name: 'write_cards', arguments: '{"rows":["chapter"],"note":"Next"}' } },
                ],
              },
            },
          ],
        })
      }) as typeof fetch
      const state = () => openStudio(['silk'])
      const ask = (s = state()) => provider('synthetic', s, new Trace(DB, run))
      const chapter = (s: ReturnType<typeof state>) =>
        ask(s)('Dawn · 2', { school: 'Dawn' }, 16000, [], ['write_cards'])
      const before = state(),
        after = state()
      assert.deepEqual(await chapter(before), { rows: ['chapter'], note: 'Next' })
      assert.deepEqual(await chapter(after), { rows: ['chapter'], note: 'Next' })
      assert.equal(after.nano, 145000000)
      assert.equal(after.calls, 1)
      assert.equal(fetches, 1)
      const changed = state()
      await assert.rejects(ask(changed)('Dawn · 2', { school: 'Tide' }, 16000), /No usable saved/)
      assert.equal(changed.nano, 145000000)
      await new Trace(DB, run).begin('Pending', 'writing', {
        model: 'google/gemini-4-neon',
        summary: 'Waiting',
      })
      const pending = state()
      await assert.rejects(ask(pending)('Pending', {}, 14000))
      assert.equal(pending.unknown, 1)
      assert.equal(fetches, 1)
      const stopped = state()
      await assert.rejects(ask(stopped)('Worlds · 1', {}, 14000), /402/)
      assert.equal(exhausted(stopped), true)
      await assert.rejects(ask(stopped)('Worlds · 2', {}, 14000))
      assert.equal(fetches, 2)
    },
  )
})
