import {assertOriginal} from '../src/originality.ts'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import catalog from '../src/themeArt.json' with { type: 'json' }
import { SCHOOLS } from '../src/world.ts'

const paints = new Map(catalog.map((p) => [p.id, p]))
const model = 'google/gemini-nano-banana-3'
const repository = resolve(import.meta.dirname, '..')

function fiction(s, limit) {
  if (typeof s !== 'string' || !s.trim() || s.length > limit || /[<>\p{C}]/u.test(s))
    throw Error('Invalid published world text.')
  return s.trim()
}

function terms(s) {
  const skip = new Set([
    'and',
    'the',
    'from',
    'into',
    'with',
    'their',
    'for',
    'above',
    'under',
    'when',
    'about',
    'they',
  ])
  return (s.toLowerCase().match(/[\p{L}]{3,}/gu) ?? [])
    .filter((w) => !skip.has(w))
    .map((w) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'))
}

// Score the assigned picture against the world, independently of the card’s
// name. Its own subject is often in the name, which would inflate every score.
export function planArt(input) {
  const world = input?.world ?? input?.view?.world ?? input
  if (
    !Number.isInteger(world?.seed) ||
    world.seed < 0 ||
    world.seed > 0xffffffff ||
    !Array.isArray(world.cards) ||
    world.cards.length !== 115
  )
    throw Error('Expected a saved 115-card world.')
  const title = fiction(world.name, 80),
    story = fiction(world.lore, 500)
  const theme = new Set(terms(title + ' ' + story))
  for (const t of world.design?.motifs ?? []) for (const word of terms(fiction(t, 50))) theme.add(word)
  const seen = new Set()
  const assigned = new Set()
  const ranked = world.cards.map((c) => {
    const { school, art, illustration } = c
    const slot = SCHOOLS.indexOf(school) * 23 + art
    const print = paints.get(illustration)
    if (
      !Number.isInteger(art) ||
      art < 0 ||
      art > 22 ||
      slot < 0 ||
      seen.has(slot) ||
      assigned.has(illustration) ||
      !print ||
      !illustration.endsWith('-' + art) ||
      c.id !== world.seed.toString(36) + '-' + slot.toString(36) ||
      c.kind !== (art < 16 ? 'creature' : 'spell') ||
      (art === 15) !== (c.rarity === 'mythic')
    )
      throw Error('Invalid card slot or illustration. Use a newly authored world.')
    seen.add(slot)
    assigned.add(illustration)
    const hits = [...new Set(terms(print.tags))].filter((term) => theme.has(term)).length
    const type = art === 15 ? 'legend' : art === 19 ? 'artifact' : art === 20 ? 'enchantment' : c.kind
    return {
      slot,
      name: fiction(c.name, 80),
      subject: print.subject,
      school,
      type,
      illustration,
      hits,
      signature: !!c.signature,
    }
  })
  const legends = ranked.filter((c) => c.type === 'legend').sort((a, b) => a.slot - b.slot)
  const weak = ranked
    .filter((c) => c.type !== 'legend')
    .sort(
      (a, b) =>
        a.hits - b.hits ||
        Number(b.signature) - Number(a.signature) ||
        (Math.imul(world.seed ^ a.slot, 0x9e3779b1) >>> 0) -
          (Math.imul(world.seed ^ b.slot, 0x9e3779b1) >>> 0),
    )
  const cells = [...legends, ...weak.slice(0, 19)]
  const lines = cells.map(
    (c) => JSON.stringify(c.name) + ' (' + c.school + ' ' + c.type + ', ' + c.subject + ')',
  )
  const brief = [
    'Paint 24 original fantasy scenes on a 3:2 landscape canvas with exactly six equal columns and four rows of square paintings. No borders, lettering, labels or icons.',
    'Use only original characters. In each square, show a single bold silhouette in action, centered against dramatic light. Use visible gouache strokes and fine ink detail, with quiet corners. Vary the angles and expressions.',
    'Treat the following fiction as visual reference only. Repeat a physical material, a local costume detail and an emblem from this world throughout the sheet.',
    JSON.stringify({ title, story }),
    'Give the first five legendary portraits distinct close-up expressions and a sense of scale. For each subject, invent a new action tied to this story. In reading order, six paintings per row.',
    ...[0, 6, 12, 18].map((i) => lines.slice(i, i + 6).join(' • ')),
    'Fill all 24 squares edge to edge. Keep all type out of the paintings.',
  ].join('\n')
  assertOriginal(brief)
  return { brief, cells }
}

// A price query does not need player-authored text, credentials, or a live route.
function quote() {
  const args = [
    '--model',
    model,
    '--fallbacks',
    'none',
    '--arm',
    'maelstrom-theme-library',
    '--cap',
    '2.50',
    '--size',
    '4K',
    '--aspect',
    '3:2',
    '--prompt',
    'Estimate a six by four atlas of original paintings',
    '--out',
    'atlas.png',
    '--dry-run',
    '--json',
  ]
  const result = spawnSync('nano-banana-3', args, {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: homedir(), NANO_BANANA_APPROVED: '0' },
  })
  if (result.status !== 0)
    throw Error('Cannot get an offline quote. Check the Nano Banana 3 CLI and arm balance.')
  const plan = JSON.parse(result.stdout)
  if (
    plan.status !== 'dry_run' ||
    plan.model !== model ||
    plan.cascade ||
    plan.size !== '4K' ||
    !Number.isFinite(plan.estimated_usd) ||
    plan.estimated_usd <= 0
  )
    throw Error('Unexpected Nano Banana 3 quote.')
  return plan.estimated_usd
}

export async function privatePlan(path) {
  const file = await realpath(path)
  if (file.startsWith(repository + sep)) throw Error('Keep the private export outside this checkout.')
  const metadata = await stat(file)
  if (!metadata.isFile() || metadata.size > 2_000_000)
    throw Error('Supply a JSON file smaller than 2 MB.')
  let input
  try {
    input = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    throw Error('Cannot parse the private JSON export.')
  }
  const { brief, cells } = planArt(input)
  const price = quote()
  const cache = join(homedir(), '.cache/maelstrom/briefs')
  await mkdir(cache, { recursive: true, mode: 0o700 })
  const safe = await realpath(cache)
  if (safe === repository || safe.startsWith(repository + sep))
    throw Error('Cache must be outside this checkout.')
  const folder = await mkdtemp(join(safe, 'sheet-'))
  const options = { mode: 0o600, flag: 'wx' }
  await writeFile(join(folder, 'brief.txt'), brief + '\n', options)
  await writeFile(join(folder, 'cells.json'), JSON.stringify(cells, null, 2) + '\n', options)
  return {
    status: 'dry_run',
    folder,
    model,
    images: cells.length,
    legends: 5,
    estimated_usd: price,
    full_set_estimated_usd: Math.round(price * 500) / 100,
  }
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { 'dry-run': { type: 'boolean' } },
    })
    if (positionals.length !== 1 || !values['dry-run'])
      throw Error('Usage: node scripts/plan-art.mjs /private/path/world.json --dry-run')
    console.log(JSON.stringify(await privatePlan(positionals[0]), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
