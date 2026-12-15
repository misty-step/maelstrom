import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { generateWorld, SCHOOLS } from '../src/world.ts'
import { renderWorld } from './render-world.mjs'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'maelstrom-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'src'))
  const manifest = join(root, 'src/editions.json')
  await writeFile(manifest, '[91]\n')
  const cache = join(root, 'cache')
  const world = generateWorld([], [], 3610)
  world.ideas.push('PRIVATE LOBBY')
  const attempts = []
  const testing = { interrupt: null, remaining: 0.6 }
  const run = (args) => {
    const get = (key) => args[args.indexOf(key) + 1]
    const arm = get('--arm')
    assert.equal(arm, 'maelstrom-world-3610')
    if (args.includes('--balance'))
      return { arm, cap_usd: Number(get('--cap')), remaining_usd: testing.remaining }
    const model = get('--model')
    const out = get('--out')
    const key = basename(out, '.png')
    const prompt = get('--prompt')
    assert.equal(get('--fallbacks'), 'none')
    assert.equal(get('--size'), '4K')
    assert.equal(get('--aspect'), '3:2')
    assert.equal(model, 'google/gemini-nano-banana-3')
    assert.ok(prompt.includes(world.name))
    assert.ok(prompt.includes(world.lore))
    assert.ok(!prompt.includes('PRIVATE LOBBY'))
    for (const card of world.cards.filter((card) => card.school.toLowerCase() === key))
      assert.ok(prompt.includes(card.name))
    const plan = { model, arm, estimated_usd: 0.12, provider: 'gemini' }
    if (args.includes('--dry-run')) {
      assert.ok(!args.includes('--approved'))
      return { ...plan, status: 'dry_run' }
    }
    assert.ok(args.includes('--approved'))
    if (testing.interrupt === key) throw new Error('simulated disconnect')
    attempts.push(key)
    const input = process.env.MAELSTROM_TEST_ATLASES
      ? join(process.env.MAELSTROM_TEST_ATLASES, key + '0.png')
      : join(root, 'sample.png')
    copyFileSync(input, out)
    const sha256 = createHash('sha256').update(readFileSync(out)).digest('hex')
    return { ...plan, status: 'ok', sha256 }
  }
  const options = { root, cache, run }
  return { world, root, cache, attempts, testing, manifest, options }
}

test('default plan does not invoke image generation or touch the cache', async (t) => {
  const { world, cache, attempts, manifest, options } = await fixture(t)
  const plan = await renderWorld({ world }, options)
  assert.equal(plan.status, 'dry_run')
  assert.equal(plan.estimated_usd, 0.6)
  assert.equal(plan.sheets.length, 5)
  assert.deepEqual(attempts, [])
  assert.equal(existsSync(cache), false)
  assert.equal(existsSync(plan.output), false)
  assert.deepEqual(JSON.parse(await readFile(manifest)), [91])
})

test('invalid art slots, unsigned seed overflow, missing cap and insufficient balance stop before the first charge', async (t) => {
  const { world, attempts, options, testing } = await fixture(t)
  await assert.rejects(renderWorld({ ...world, seed: 2 ** 32 }, options), /numeric seed/)
  const bad = structuredClone(world)
  bad.cards[4].art = 1
  await assert.rejects(renderWorld(bad, options), /Invalid Ember/)
  await assert.rejects(renderWorld(world, { ...options, approved: true }), /explicit/)
  await assert.rejects(renderWorld(world, { ...options, approved: true, cap: '1.50' }), /cap between/)
  testing.remaining = 0.47
  await assert.rejects(renderWorld(world, { ...options, approved: true, cap: '0.60' }), /Insufficient/)
  assert.deepEqual(attempts, [])
})

test('offline render resumes without double generation and publishes 115 WebP files as one edition', async (t) => {
  const { world, root, attempts, testing, manifest, options } = await fixture(t)
  if (!process.env.MAELSTROM_TEST_ATLASES)
    await sharp({
      create: {
        width: 3000,
        height: 2000,
        channels: 3,
        background: '#408c8b',
      },
    })
      .png()
      .toFile(join(root, 'sample.png'))
  world.cards.reverse()
  const job = { ...options, approved: true, cap: '0.60' }
  testing.interrupt = 'bloom'
  await assert.rejects(renderWorld({ view: { world } }, job), /simulated disconnect/)
  assert.deepEqual(attempts, ['ember', 'tide'])
  assert.deepEqual(JSON.parse(await readFile(manifest)), [91])
  assert.equal(existsSync(join(root, 'public')), false)
  await assert.rejects(renderWorld(world, job), /Reconcile/)
  // Simulate reconciliation. The test provider never charged the interrupted call.
  await rm(join(options.cache, String(world.seed), 'pending'))
  testing.interrupt = null
  testing.remaining = 0.36
  const result = await renderWorld(world, job)
  assert.equal(result.status, 'complete')
  assert.deepEqual(
    attempts,
    SCHOOLS.map((s) => s.toLowerCase()),
  )
  assert.deepEqual(result.sheets, ['bloom', 'dusk', 'dawn'])
  assert.deepEqual(JSON.parse(await readFile(manifest)), [91, 3610])
  assert.equal((await readdir(result.output)).length, 115)
  for (const card of world.cards) {
    const image = join(result.output, card.school.toLowerCase() + '-' + card.art + '.webp')
    const { format, width, height } = await sharp(image).metadata()
    assert.deepEqual([format, width, height], ['webp', 440, 440])
  }
  const noCalls = { ...job, run: () => assert.fail('unexpected provider invocation') }
  await renderWorld(world, noCalls)
  await assert.rejects(
    renderWorld({ ...world, lore: 'Different world.' }, noCalls),
    /Different art brief/,
  )
  // Loss of the delivery directory is recoverable from the private cache.
  await rm(result.output, { recursive: true })
  await renderWorld(world, noCalls)
  assert.equal((await readdir(result.output)).length, 115)
  assert.deepEqual(JSON.parse(await readFile(manifest)), [91, 3610])
})
