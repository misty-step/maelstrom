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
import { sheetCards } from '../src/gamemaster'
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
  const first = await a.table(code),
    other = await b.table(code)
  assert.equal(first.view.stage, 'draft')
  assert.deepEqual(first.view.world, other.view.world)
  assert.equal(first.view.world?.ideas.length, 2)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM worlds').first('n'), 1)
  assert.equal(await DB.prepare('SELECT COUNT(*) n FROM library').first('n'), 2)
  const running: Work = { step: 0 }
  const ids = (work: Work) => comparisonWorlds(DB, code, work).then((sets) => sets.map((w) => w.id))
  assert.deepEqual(await ids(running), [first.view.world!.id])
  // Reuse only a participant's own recent design history. A fresh room
  // must rotate the rule and the cast even when the same players return.
  const next = await b.call<Game>('rooms', { studio: true, idea: 'Sky bridges' })
  await a.call('rooms/' + next.code + '/join', { idea: 'Singing clocks' })
  await b.act(await b.table(next.code), { type: 'start' })
  await a.call('rooms/' + next.code, { forge: true })
  const later = (await a.table(next.code)).view.world!
  // A different table just finished. A lease retry must see exactly the
  // earlier history even if the participant now has a new edition.
  assert.deepEqual(await ids(structuredClone(running)), [first.view.world!.id])
  assert.deepEqual(new Set(await ids({ step: 0 })), new Set([later.id, first.view.world!.id]))
  assert.notEqual(later.bellLaw?.event, first.view.world?.bellLaw?.event)
  const older = first.view.world!.extras!.slice(5).map((c) => c.name)
  assert.ok(later.extras!.slice(5).every((c) => !older.includes(c.name)))
  assert.deepEqual((await a.table(code)).view.world, first.view.world)
  const codes = [code]
  for (let i = 0; i < 10; i++) codes.push((await a.call<Game>('rooms', {})).code)
  assert.equal(await book(DB, code, 83), false)
  assert.ok(await book(DB, code, 840))
  const seats = await Promise.all(codes.map((c) => book(DB, c, 840)))
  assert.equal(seats.filter(Boolean).length, 10)
  assert.equal(
    await DB.prepare('SELECT SUM(reserved_cents) FROM commissions').first('SUM(reserved_cents)'),
    840,
  )
  // A completed historic commission does not eat into next month's available credit.
  await DB.prepare('UPDATE commissions SET created=1 WHERE code=?').bind(code).run()
  assert.ok(
    await book(
      DB,
      codes.find((_, i) => !seats[i])!,
      840,
    ),
  )
  assert.equal(await DB.prepare('SELECT COUNT(*) FROM commissions').first('COUNT(*)'), 11)
  let calls = 0
  const image = readFileSync('design/thirteenth-bell/art/001.webp')
  const work: Work = { step: 1, proof: first.view.world!, painting: true }
  const env: StudioEnv = {
    DB,
    BELL_STUDIO_KEY: 'local-only',
    IMAGES: {
      info: async () => ({ width: 3072, height: 2048 }),
      input: () => ({
        transform: () => ({ output: async () => ({ response: () => new Response(image) }) }),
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
  const trace = new Trace(DB, crypto.randomUUID())
  let final
  for (let i = 0; i < 6; i++) {
    const retry = structuredClone(work)
    final = await advanceWork(env, code, work, [], trace)
    await advanceWork(env, code, retry, [], trace)
    assert.equal(calls, i + 1)
  }
  assert.ok(final)
  const usage = await DB.prepare(
    "SELECT count(*) calls,count(nanodollars) priced,sum(nanodollars) charge FROM generation_events WHERE run=? AND kind='end' AND service='art'",
  )
    .bind(trace.run)
    .first()
  assert.deepEqual(usage, { calls: 6, priced: 5, charge: 415000000 })
  assert.equal(final.cards.filter((c) => c.sheet).length, 96)
  assert.equal(sheetCards(final, 3).filter((c) => c.sheet).length, 0)
  assert.ok(final.extras?.every((c) => c.sheet))
  assert.equal(new Set(final.cards.filter((c) => c.sheet).map((c) => JSON.stringify(c.sheet))).size, 96)
  const art = await painting(DB, final.cards[0].sheet!.id)
  assert.ok(Buffer.from(await art.arrayBuffer()).equals(image))
  const data = {
    ...first,
    view: { ...first.view, world: final, pack: [final.extras![0], final.cards[5]] },
  }
  const raw = compact(data, cursor(data))
  assert.deepEqual(expand(raw!, data).view.pack, data.view.pack)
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
