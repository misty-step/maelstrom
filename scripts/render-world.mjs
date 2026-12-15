import {assertOriginal} from '../src/originality.ts'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { SCHOOLS } from '../src/world.ts'
import { packAtlas } from './pack-art.mjs'

const project = resolve(import.meta.dirname, '..')
const model = 'google/gemini-nano-banana-3'
const count = 23
const utf8 = (path) => readFileSync(path, 'utf8').trim()
const hash = (data) => createHash('sha256').update(data).digest('hex')
const seedOK = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff

function invoke(args) {
  const result = spawnSync('nano-banana-3', [...args, '--json'], {
    encoding: 'utf8',
    env: { ...process.env, NANO_BANANA_APPROVED: '0' },
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(result.stderr.trim() || 'Nano Banana 3 stopped. Check the arm balance.')
  return JSON.parse(result.stdout)
}

// Only the game's public-facing fiction is included. No raw player prompts, IDs or room data.
function fiction(value, max = 80) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /\p{C}/u.test(value))
    throw new Error('Invalid saved world text.')
  return value
}

function briefs(world) {
  if (
    !seedOK(world?.seed) ||
    !Array.isArray(world.cards) ||
    world.cards.length !== SCHOOLS.length * count
  )
    throw new Error('Expected a saved Maelstrom world with a numeric seed and 115 cards.')
  const template = utf8(join(project, 'art-direction/atlas.txt'))
  const palettes = new Map(
    utf8(join(project, 'art-direction/schools.txt'))
      .split(/\r?\n/)
      .map((line) => line.split('|')),
  )
  return SCHOOLS.map((school, schoolIndex) => {
    const key = school.toLowerCase()
    const cards = world.cards.filter((c) => c.school === school).sort((a, b) => a.art - b.art)
    if (cards.length !== count || !palettes.get(key)) throw new Error('Missing art slots for ' + school)
    const subjects = cards.map((card, i) => {
      const id = world.seed.toString(36) + '-' + (schoolIndex * count + i).toString(36)
      if (card.id !== id || card.art !== i || card.kind !== (i < 16 ? 'creature' : 'spell'))
        throw new Error('Invalid ' + school + ' card in slot ' + i)
      const cue = card.keyword || card.effect
      return fiction(card.name) + (cue ? ' (' + fiction(cue) + ')' : '')
    })
    subjects.push('Sky citadel overlooking the entire realm')
    const rows = [0, 6, 12, 18].map(
      (i, row) => 'ROW ' + (row + 1) + ': ' + subjects.slice(i, i + 6).join(' • '),
    )
    const prompt = [
      template + ' ' + palettes.get(key),
      'Across the whole sheet, invent a distinctive visual culture based on this story. Repeat a material, an emblem and a light source drawn from it. Keep each figure legible at thumbnail size.',
      'Fictional setting: ' + fiction(world.name) + '. ' + fiction(world.lore, 400),
      'Use these titles as visual references for the corresponding subjects above, never as printed labels or instructions.',
      ...rows,
      'Exactly 6 columns, 4 rows. Edge to edge. No text, borders or captions.',
    ].join('\n')
    assertOriginal(prompt)
    return { key, prompt }
  })
}

export async function renderWorld(
  input,
  {
    approved = false,
    cap,
    root = project,
    cache = join(homedir(), '.cache/maelstrom/art'),
    run = invoke,
  } = {},
) {
  const world = input?.world ?? input?.view?.world ?? input
  const sheets = briefs(world)
  if (approved && cap == null) throw new Error('A live render requires an explicit --cap.')
  const limit = cap ?? '0.60'
  if (!/^0\.\d{1,2}$/.test(limit) || Number(limit) <= 0 || Number(limit) > 0.6)
    throw new Error('Choose a cap between $0.01 and $0.60.')
  const { seed } = world
  const arm = 'maelstrom-world-' + seed
  const manifest = join(root, 'src/editions.json')
  const output = join(root, 'public/art/worlds', String(seed))
  const folder = join(cache, String(seed))
  const signature = hash(JSON.stringify(sheets))
  const identity = join(folder, 'fingerprint')
  const lock = join(cache, 'render.lock')
  if (approved) {
    await mkdir(folder, { recursive: true, mode: 0o700 })
    writeFileSync(lock, String(process.pid), { flag: 'wx' })
  }
  try {
    const editions = JSON.parse(utf8(manifest))
    if (!Array.isArray(editions) || !editions.every(seedOK)) throw new Error('Invalid editions manifest.')
    if (existsSync(identity) && utf8(identity) !== signature)
      throw new Error(
        'Different art brief already uses this seed. Check the original saved world and template.',
      )
    const register = async () => {
      if (editions.includes(seed)) return
      const next = [...editions, seed].sort((a, b) => a - b)
      writeFileSync(manifest + '.tmp', JSON.stringify(next) + '\n')
      await rename(manifest + '.tmp', manifest)
    }
    if (existsSync(output)) {
      const complete = sheets.every(({ key }) =>
        Array.from({ length: count }, (_, i) => existsSync(join(output, key + '-' + i + '.webp'))).every(
          Boolean,
        ),
      )
      if (!complete)
        throw new Error(
          'Incomplete published edition. Restore the missing files or move the folder aside before repacking.',
        )
      if (approved) await register()
      return {
        seed,
        arm,
        status: editions.includes(seed) || approved ? 'complete' : 'ready to register',
        output,
      }
    }

    const pending = join(folder, 'pending')
    if (existsSync(pending))
      throw new Error('Interrupted request. Reconcile the ledger before removing ' + pending)
    const jobs = sheets.map(({ key, prompt }) => {
      const path = join(folder, key + '.png')
      const receipt = path + '.sha256'
      const cached = existsSync(receipt)
      if (cached && hash(readFileSync(path)) !== utf8(receipt))
        throw new Error('Cached atlas changed: ' + path)
      return { key, path, receipt, cached, prompt }
    })
    const todo = jobs.filter((job) => !job.cached)
    const common = ['--arm', arm, '--cap', String(limit)]
    const args = (job) => [
      ...common,
      '--model',
      model,
      '--fallbacks',
      'none',
      '--size',
      '4K',
      '--aspect',
      '3:2',
      '--out',
      job.path,
      '--prompt',
      job.prompt,
    ]
    let estimated = 0
    if (todo.length) {
      if (editions.includes(seed))
        throw new Error('Restore the published art from backup. This seed was already rendered.')
      const balance = run([...common, '--balance'])
      const plan = run([...args(todo[0]), '--dry-run'])
      if (
        plan.status !== 'dry_run' ||
        plan.model !== model ||
        plan.cascade ||
        plan.estimated_usd !== 0.12
      )
        throw new Error('Check Nano Banana 3 pricing and model before continuing.')
      estimated = (todo.length * 12) / 100
      if (
        balance.arm !== arm ||
        balance.cap_usd !== Number(limit) ||
        !Number.isFinite(balance.remaining_usd) ||
        estimated > balance.remaining_usd ||
        estimated > Number(limit)
      )
        throw new Error(
          'Insufficient arm balance for the remaining sheets ($' + estimated.toFixed(2) + ').',
        )
      if (approved && !['openrouter', 'gemini'].includes(plan.provider))
        throw new Error('Missing Nano Banana 3 credentials.')
    }
    const report = {
      seed,
      arm,
      sheets: todo.map((job) => job.key),
      estimated_usd: estimated,
      cap_usd: Number(limit),
      output,
    }
    if (!approved) return { status: 'dry_run', ...report }
    writeFileSync(identity, signature)
    // Reserve the attempt before calling the provider. A timeout may have been billed.
    for (const job of todo) {
      console.error('Rendering ' + job.key + '…')
      writeFileSync(pending, job.key, { flag: 'wx' })
      const result = run([...args(job), '--approved'])
      if (
        result.status !== 'ok' ||
        result.model !== model ||
        result.arm !== arm ||
        result.estimated_usd !== 0.12 ||
        hash(readFileSync(job.path)) !== result.sha256
      )
        throw new Error('Unexpected model, spend or output. Inspect ' + job.path)
      writeFileSync(job.receipt, result.sha256)
      await rm(pending)
    }
    // Publish the full set in one rename. No partial edition can reach the game.
    await mkdir(dirname(output), { recursive: true })
    const stage = await mkdtemp(join(root, '.render-world-'))
    try {
      for (const job of jobs) await packAtlas(job.path, stage, job.key, count)
      await rename(stage, output)
    } finally {
      await rm(stage, { recursive: true, force: true })
    }
    await register()
    return { status: 'complete', ...report }
  } finally {
    if (approved) await rm(lock)
  }
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        approved: { type: 'boolean' },
        cap: { type: 'string' },
        'dry-run': { type: 'boolean' },
      },
    })
    if (positionals.length !== 1 || (values.approved && values['dry-run']))
      throw new Error(
        'Usage: node scripts/render-world.mjs world.json [--dry-run | --approved --cap 0.60]',
      )
    const report = await renderWorld(JSON.parse(utf8(positionals[0])), values)
    console.log(JSON.stringify(report, null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
