import test from 'node:test'
import assert from 'node:assert/strict'
import { provider } from '../src/director'
import { openStudio } from '../src/studioAgent'
import { readCall, functions, type ToolName } from '../src/studioTools'

const call = (name: string, input: unknown) => ({ function: { name, arguments: JSON.stringify(input) } })
test('The agent gets one bounded tool action at a time. Proofs cannot publish, write gameplay or smuggle edits.', () => {
  const allowed: ToolName[] = ['inspect', 'playtest', 'revise']
  assert.deepEqual(
    functions(allowed).map((t) => t.function.name),
    allowed,
  )
  const note = 'A public decision.'
  const ok = call('inspect', { slots: [5], note })
  for (const bad of [
    [ok, ok],
    [],
    [call('publish', { note })],
    [call('inspect_proofs', { note })],
    [call('inspect', { slots: [5], note, changes: [] })],
    [call('constructor', { note })],
    [call('inspect', { note, slots: [1.5] })],
    [call('revise', { note, changes: [{ slot: 2 }] })],
    [call('revise', { note, changes: [{ slot: 2, row: 'a', extra: 1 }] })],
    [
      call('revise', {
        note,
        changes: [
          { slot: 2, row: 'a' },
          { slot: 2, row: 'b' },
        ],
      }),
    ],
  ])
    assert.throws(() => readCall(allowed, bad))
  assert.deepEqual(JSON.parse(readCall(allowed, [ok])), { tool: 'inspect', slots: [5], note })
  assert.deepEqual(
    JSON.parse(readCall(allowed, [call('revise', { changes: [{ slot: 3, row: 'new card' }], note })]))
      .changes,
    [[3, 'new card']],
  )
  assert.deepEqual(
    JSON.parse(
      readCall(
        ['inspect_proofs'],
        [
          call('inspect_proofs', {
            slots: [2],
            changes: [{ slot: 2, direction: 'inside a narrow spire' }],
            note,
          }),
        ],
      ),
    ).changes,
    [[2, 'inside a narrow spire']],
  )
  assert.throws(() =>
    readCall(['publish'], [call('publish', { note, changes: [{ slot: 9, row: 'new' }] })]),
  )
})

test('Provider preserves creative material verbatim and meters truncated actions without executing them', async (t) => {
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
  })
  const data = { ideas: ['A library at the end of the world is burning.'], used: ['The Library|2|Crab'] }
  let finish_reason = 'length'
  globalThis.fetch = async (_, init) => {
    const request = JSON.parse(String(init?.body))
    assert.deepEqual(JSON.parse(request.messages[1].content), data)
    return Response.json({
      choices: [{ finish_reason, message: { tool_calls: [call('publish', { note: 'Approved.' })] } }],
      usage: { cost: 0.05 },
    })
  }
  const s = openStudio(data.ideas)
  const ask = provider('synthetic', s)
  await assert.rejects(ask('Test', data, 400, [], ['publish']), /Output token limit reached \(400\)/)
  for (finish_reason of ['content_filter', 'error'])
    await assert.rejects(ask('Test', data, 400, [], ['publish']))
  assert.equal(s.nano, 150000000)
  assert.equal(s.unknown, 0)
  finish_reason = 'tool_calls'
  assert.deepEqual(await ask('Test', data, 400, [], ['publish']), { tool: 'publish', note: 'Approved.' })
})
