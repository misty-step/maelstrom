import { restore, reuseReviews, type Ballots } from './archive'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { plan, pricedRows, printBriefs } from '../../tests/designer-fixture'
import { seed, ideas, defects, initial, design, type Check } from './design'
import { draft, play } from './draft'
import { compare, paired, type Review, grades } from './judge'
import { client, decode, gm, hash, type Receipt } from './cli'
import { measures } from './report'

const p = {
  ...plan,
  families: [{ name: 'Roar', when: 'raid', condition: 'always', story: 'Sing now' }],
  hook: 'Who sings?',
  illustrators: printBriefs,
  event: 'cards',
  reward: 'cards',
}
const rows = [0, 1, 2, 3, 4].flatMap((i) =>
  pricedRows(i).map((row, k) =>
    row
      .replace('Crab', k === 21 ? 'Legendary Crab' : 'Crab')
      .replace('Flying;die:bottle', 'm1:heal')
      .replace('Haste;attack:heal', 'm1:draw'),
  ),
)
const world = defects(p, rows).world!
test('frozen plan and real compiler: legal control, wrong mana, unknown script, missing legend', () => {
  assert.equal(hash(initial), '56416d3d20f906ff7ff0f6b156b74cb880db6d3648526169d6296131449a8fa2')
  assert.equal(world.cards.length, 120)
  for (const [i, key, val] of [
    [0, 1, 'UU'],
    [2, 4, 'm1:nothing'],
    [21, 2, 'Crab'],
  ] as const) {
    const fields = rows[i].split('|')
    fields[key] = val
    assert.equal(defects(p, rows.with(i, fields.join('|'))).issues[0].slot, i + 1)
  }
})
test('raw schema failure and slot repair remain in the record', async () => {
  const { event, reward, ...contract } = p
  const checks: Check[] = []
  const result = await design(async (key) => {
    if (key === 'plan-0') return '{}'
    if (key === 'plan-1') return JSON.stringify({ ...contract, process: 'woodblock', spot: '#654321' })
    if (key === 'repair0-0') return JSON.stringify({ changes: [{ slot: 1, row: rows[0] }] })
    const i = Number(key[6])
    return JSON.stringify({
      rows: rows.with(0, rows[0].replace('1R', 'UU')).slice(i * 24, i * 24 + 24),
      note: 'a',
    })
  }, checks)
  assert.deepEqual(result.rows, rows)
  assert.deepEqual(
    checks.filter((c) => c.error).map((c) => c.step),
    ['plan', 'compile'],
  )
})
async function exercise() {
  const checks: Check[] = []
  const history = await play(
    world,
    async (key) => {
      const turn = Number(key.slice(4).split('-')[0])
      return JSON.stringify({
        turn,
        story: 'test',
        advice: 'test',
        callback: key === 'turn2-0' ? 2 : turn - 1 || null,
      })
    },
    checks,
  )
  assert.equal(checks.filter((c) => c.error).length, 1)
  return history
}
test('real eight-seat pack rotates, picks commit, callback cannot cite future, no network', async () => {
  const picks = draft(world)
  assert.deepEqual(picks, draft(world))
  assert.equal(picks.length, 15)
  assert.ok(picks.every((h, i) => h.offered.includes(h.pick) && h.offered.length === 15 - i))
  assert.deepEqual(
    picks.filter((h) => h.wildcard).map((h) => h.turn),
    [5, 10, 15],
  )
  assert.equal((await exercise()).length, 15)
})
test('Neon authors arbitrary delegation tasks; no silent solo fallback', async () => {
  const calls: string[] = []
  const ask = gm('C', async (a, k, prompt) => {
    calls.push(a)
    if (a === 'H') {
      assert.match(prompt, /choose a shadow/)
      return 'found'
    }
    if (k.endsWith('final')) {
      assert.ok(prompt.includes(initial) && prompt.includes('found'))
      return 'final'
    }
    return '{"spawn":["choose a shadow"]}'
  })
  assert.equal(await ask('plan-0', initial), 'final')
  assert.deepEqual(calls, ['C', 'H', 'C'])
  await assert.rejects(gm('C', async () => '{}')('plan-0', initial), /delegation/)
})
test('third family sees both orders without identity; missing reverse or invalid grade cannot score', async () => {
  const history = await exercise()
  const entry = { world, history }
  const reviews: Review[] = []
  const grade = {
    voice: 3,
    depth: 2,
    clarity: 1,
    readability: 4,
    originality: 3,
    callbacks: 2,
    wildcards: 4,
    factual: [],
    mechanical: [],
    evidence: 'Example',
  }
  const titles: string[] = []
  await compare(
    { A: entry, B: { world: { ...world, name: 'Other' }, history } },
    async (judge, key, prompt) => {
      assert.equal(judge, 'C')
      assert.doesNotMatch(prompt, /claude|astra|gemini|codex/i)
      titles.push(JSON.parse(prompt.split('\n').at(-1)!).first.title)
      return JSON.stringify({ first: grade, second: { ...grade, depth: 5 } })
    },
    [],
    reviews,
  )
  assert.deepEqual(titles, [world.name, 'Other'])
  assert.equal(paired(reviews.slice(0, 1), 'A').length, 0)
  assert.deepEqual(
    paired(reviews, 'A').map((g) => g.depth),
    [2, 5],
  )
  assert.throws(() => grades({ first: grade, second: { ...grade, voice: 0 } }))
})
test('offline replay binds exact model and prompt; unknown charges are never zero', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'receipt-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const r: Receipt = { model: 'A', ms: 123, tokens: 50, usd: null, text: 'result', digest: hash(initial) }
  writeFileSync(join(dir, 'x.json'), JSON.stringify(r))
  const { call } = client(dir, false)
  assert.equal(await call('A', 'x', initial), 'result')
  await assert.rejects(call('B', 'x', initial), /changed/)
  await assert.rejects(call('A', 'x', 'different'), /changed/)
  await assert.rejects(call('B', 'y', initial), /Missing/)
  await assert.rejects(client(dir, true).call('H', 'z', initial), /authorized/)
  assert.deepEqual(measures([r, { ...r, ms: 200, usd: 1 }]), {
    n: 2,
    p50: 123,
    p95: 200,
    ms: 323,
    tokens: 100,
    usd: null,
  })
})
test('Gemini counts thinking once, Codex counts cached input once, Claude includes both cache fields', () => {
  const g = JSON.stringify({
    status: 'SUCCESS',
    response: '{}',
    num_turns: 1,
    usage: { input_tokens: 29102, output_tokens: 7497, thinking_tokens: 6994, total_tokens: 36599 },
  })
  assert.equal(decode('C', g).tokens, 36599)
  assert.equal(decode('H', g).usd, null)
  assert.throws(() => decode('H', g.replace('SUCCESS', 'FAILED')))
  assert.equal(
    decode(
      'B',
      '{"item":{"type":"agent_message","text":"ok"}}\n{"type":"turn.completed","usage":{"input_tokens":100,"cached_input_tokens":30,"output_tokens":5}}',
    ).tokens,
    105,
  )
  assert.equal(
    decode(
      'A',
      '{"result":"ok","modelUsage":{"claude-opus-5-5":{}},"usage":{"input_tokens":4,"cache_read_input_tokens":10,"cache_creation_input_tokens":3,"output_tokens":6}}',
    ).tokens,
    23,
  )
})

test('three candidates require all six counterbalanced readings with the non-participating family', async () => {
  const entry = { world, history: await exercise() }
  const reviews: Review[] = []
  const grade = {
    voice: 3,
    depth: 2,
    clarity: 1,
    readability: 4,
    originality: 3,
    callbacks: 2,
    wildcards: 4,
    factual: [],
    mechanical: [],
    evidence: 'Example',
  }
  const checks: Check[] = []
  await compare(
    { A: entry, B: entry, C: entry },
    async (judge, key) => {
      assert.ok(!key.split('-')[1].includes(judge))
      return JSON.stringify({ first: grade, second: grade })
    },
    checks,
    reviews,
  )
  assert.deepEqual(
    reviews.map((r) => r.order.join('')),
    ['AB', 'BA', 'AC', 'CA', 'BC', 'CB'],
  )
  assert.equal(checks.length, 6)
  assert.equal(paired(reviews, 'C').length, 4)
})

test('a started but unconfirmed submission cannot be dispatched again', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'reservation-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const pending = join(dir, 'C-plan-0.json.started')
  writeFileSync(pending, JSON.stringify({ model: 'C', digest: hash(initial) }))
  await assert.rejects(client(dir, true).call('C', 'C-plan-0', initial), { code: 'EEXIST' })
})

test('delegation accepts fenced tasks but rejects empty, oversized and excessive batches before spawning', async () => {
  for (const spawn of [[], [' '], ['a', 'b', 'c', 'd'], ['a'.repeat(12001)]]) {
    const ask = gm('C', async (model) => {
      assert.equal(model, 'C')
      return JSON.stringify({ spawn })
    })
    await assert.rejects(ask('plan-0', initial), /delegation/)
  }
  const ask = gm('C', async (model, key) =>
    model === 'H' ? 'reply' : key.endsWith('final') ? 'combined' : '```json\n{"spawn":["task"]}\n```',
  )
  assert.equal(await ask('plan-0', initial), 'combined')
})

test('archived history must agree with the compiler and every committed pick', async () => {
  const artifact = {
    file: { plan: p, rows, seed, ideas },
    history: await exercise(),
    checks: [],
    usage: [{ model: 'A' as const, digest: hash(initial), ms: 1, tokens: 1, usd: null }],
  }
  const run = await restore(artifact, 'A')
  assert.equal(run.entry!.world.name, world.name)
  const pick = artifact.history[10]
  pick.pick = pick.offered.find((slot) => slot !== pick.pick)!
  await assert.rejects(restore(artifact, 'A'), /deep-equal/)
})

test('a different exhibit cannot inherit a stored grade or spend a call', async () => {
  const saved: Ballots = {
    reviews: [{ order: ['A', 'B'], judge: 'C', grades: [] }],
    judgeUsage: [{ model: 'C', digest: hash('original'), ms: 1, tokens: 1, usd: null }],
  }
  const call = reuseReviews(saved, [], async () => assert.fail('provider invoked'))
  await assert.rejects(call('C', 'review-AB-0', 'changed'), /exhibits changed/)
})

test('grounded Draft Night prompt feeds draftedPool and rejects hybrid-mana hallucinations', async () => {
  const checks: Check[] = []
  let sawDraftedPool = false
  const history = await play(
    world,
    async (key, prompt) => {
      const turn = Number(key.slice(4).split('-')[0])
      if (key === 'turn2-0') {
        const payload = JSON.parse(prompt.split('\n').at(-1)!)
        assert.equal(payload.draftedPool.length, 1)
        assert.ok(payload.pickedCard.rules.length > 0)
        assert.ok(!payload.pickedCard.manaCost.includes('/'))
        sawDraftedPool = true
        return JSON.stringify({
          turn: 2,
          story: 'The pack moves on.',
          advice: 'Great hybrid mana pick here.',
          callback: 1,
        })
      }
      return JSON.stringify({
        turn,
        story: 'The pack moves on.',
        advice: 'Clean grounded pick for your curve.',
        callback: turn === 1 ? null : turn - 1,
      })
    },
    checks,
  )
  assert.ok(sawDraftedPool)
  assert.equal(history.length, 15)
  assert.equal(checks.filter((c) => c.error).length, 1)
})
