import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { bellWorld } from '../src/bellSet'
import type { TrialGame } from '../src/simulation'
import type { Entry, Stage, LedgerItem } from '../src/ledger'
import { sheetCards } from '../src/gamemasterArt'
import { main, validateTrial } from '../scripts/studio.mts'
import { proofData } from '../scripts/edition-proof.mts'
import { commission } from '../scripts/studio/commission.mts'
import { evaluate, rates } from '../scripts/studio/study.mts'

test('Offline balance counts only exposed matchups, half a draw and independent draft pods', () => {
  const game = (first: string, second: string, winner: TrialGame['winner']): TrialGame => ({
    pod: 0,
    first,
    second,
    winner,
    draftSeed: 3,
    gameSeed: 4,
  })
  const rows = [
    game('ET', 'TA', 'second'),
    game('DB', 'EB', 'first'),
    game('TA', 'EA', 'second'),
    game('EA', 'TA', 'second'),
    game('TA', 'BA', 'draw'),
  ]
  const blue = (t: string) => t.includes('T')
  const stats = rates([rows, rows], blue)
  assert.deepEqual([stats.points, stats.games, stats.rate, stats.drafts, stats.se], [3, 6, 0.5, 2, null])
  assert.equal(rates([rows], () => false).rate, null)
  assert.equal(rates(Array(8).fill(rows), blue).se, 0)
  const world = bellWorld()
  const result = evaluate(world, [20], 16)
  const { log, sim } = result.batches[0]
  assert.equal(log.games.filter((g) => g.winner === 'first').length, sim.firstSeat.wins)
  assert.equal(log.games[0].first, log.games[1].second)
  assert.equal(log.games[0].gameSeed, log.games[1].gameSeed)
  assert.equal(log.cards.length, 120)
  assert.deepEqual(
    sim.colorsWithoutMirrors.map((c) => [c.games, c.points]),
    result.colors.map((c) => [c.games, c.points]),
  )
  assert.throws(() => evaluate(world, [20, 20], 16))
})

test('A study is only a failed visual review with five real draft sheets and its own receipt', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'study-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const world = bellWorld()
  const sheets = Array.from({ length: 5 }, (_, sheet) => {
    const id = randomUUID()
    sheetCards(world, sheet).forEach((c, tile) => (c.sheet = { id, tile }))
    return { sheet, created: 1, result: 'ready' }
  })
  const store = (file: string, data: unknown) =>
    writeFileSync(join(dir, file + '.json'), JSON.stringify(data))
  store('world', world)
  const proof = proofData(dir, '', '', true)
  assert.equal(proof.data.cards.length, 120)
  assert.deepEqual(proof.data.pack, [])
  assert.throws(() => proofData(dir, ''), /pack.json/)
  const pack = world.cards.slice(0, 15).map((c) => ({ ...c }))
  pack[1].subject = 'private material'
  store('pack', pack)
  assert.throws(
    () => proofData(dir, ''),
    (e: Error) => e.message.includes('differs') && !e.message.includes('private material'),
  )
  const step = (name: string, service: Stage['service'] = 'writing'): Stage => ({
    stage: name,
    at: 1,
    service,
    input: 1,
    output: 1,
    nano: 1,
    request: {
      model: 'model',
      summary: 'test',
      instructions: 'test\n' + JSON.stringify([{ function: { name } }]),
    },
    result: {
      summary: 'test',
      duration: 1,
      status: 'ok',
      ...(service === 'writing' ? { selected: ['{}'] } : {}),
    },
  })
  const review = step('Visual review')
  review.result = { summary: 'Incomplete response', duration: 1, status: 'invalid' }
  const steps = [
    step('design_set'),
    ...Array.from({ length: 5 }, () => step('write_cards')),
    step('publish'),
    ...sheets.map(() => step('paint', 'art')),
    review,
  ]
  steps[6].request.expected = 7
  const entry: Entry = { steps, world, sheets }
  const item = {
    id: 'run',
    generation: 'run',
    seed: world.seed,
    drafting: 0,
    funding: 'studio',
    receiptCents: null,
    failure: 'Art review',
    ready: 5,
    calls: 13,
    priced: 13,
    artCalls: 5,
    writing: 8,
    art: 5,
    input: 8,
    output: 8,
  } as LedgerItem
  assert.equal(validateTrial(entry, world, item, true).writing.calls, 8)
  assert.throws(() => validateTrial(entry, world, item), /Missing delivered art/)
  assert.throws(() => validateTrial(entry, world, undefined, true), /original receipt/)
  assert.throws(() => validateTrial(entry, world, { ...item, seed: 0 }, true), /Receipt/)
  assert.throws(
    () => validateTrial(entry, { ...world, ideas: ['private idea'] }, item, true),
    (e: Error) => e.message.includes('do not match') && !e.message.includes('private idea'),
  )
  review.nano = null
  assert.throws(() => validateTrial(entry, world, item, true), /Unknown spend/)
})

test('Studio funding is explicit and a lost response never submits a second commission', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'studio-'))
  const prior = process.env.HOME
  process.env.HOME = home
  t.after(() => {
    if (prior === undefined) delete process.env.HOME
    else process.env.HOME = prior
    rmSync(home, { recursive: true, force: true })
  })
  const dir = join(home, 'trial')
  const config = join(home, '.config', 'maelstrom')
  mkdirSync(config, { recursive: true })
  writeFileSync(join(config, 'operator-key.txt'), 'k'.repeat(43), { mode: 0o600 })
  const requests: string[] = []
  let operator = false
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const route = url.split('/api/')[1]
    requests.push(route)
    assert.equal(options.redirect, 'error')
    if (route === 'signup' || route === 'login') return Response.json({ user: { id: 'test' }, rooms: [] })
    if (route === 'funding') return Response.json({ operator, available: false, pending: false })
    if (route === 'admin/unlock' || route === 'admin/lock') {
      operator = route === 'admin/unlock'
      return Response.json({ ok: true })
    }
    if (route === 'logout') return Response.json({ ok: true })
    if (route === 'admin')
      return Response.json({
        items: [],
        balances: { design: { status: 'ready' }, art: { status: 'ready' } },
      })
    if (route === 'rooms') {
      assert.equal(JSON.parse(String(options.body)).funding, 'operator')
      throw Error('Lost response')
    }
    throw Error('Unexpected endpoint')
  })
  await assert.rejects(main(['new', dir, 'animal assembly']), /studio-funds/)
  await assert.rejects(main(['review', dir, '--studio-funds']), /studio-funds/)
  assert.equal(requests.length, 0)
  await assert.rejects(commission(dir, 'animal assembly'), /Lost response/)
  assert.deepEqual(requests.slice(-3), ['admin/lock', 'funding', 'logout'])
  assert(!readFileSync(join(dir, 'attempt.json'), 'utf8').includes('password'))
  await assert.rejects(commission(dir, 'animal assembly'), /EEXIST/)
  await assert.rejects(commission(dir), /Cannot identify/)
  assert.equal(requests.filter((r) => r === 'rooms').length, 1)
  assert.deepEqual(requests.slice(-3), ['admin/lock', 'funding', 'logout'])
})
