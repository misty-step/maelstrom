import { compileFile } from '../../src/designFile'
import type { Entry } from '../../src/ledger'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { simulate, type TrialGame, type TrialCard } from '../../src/simulation'
import { quality } from '../../src/quality'
import { SCHOOLS, type World } from '../../src/world'
import { colorName } from '../../src/colors'
import { proofCost, type proofData } from '../edition-proof.mts'

export const standardSeeds = [172026, 172027, 172028, 172029]
type Proof = ReturnType<typeof proofData>
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
export const ratio = (n: number, d: number) => (d ? n / d : null)
const letter = (s: string) => 'ETBDA'[SCHOOLS.indexOf(s as (typeof SCHOOLS)[number])]
export const pretty = (code: string) =>
  [...code].map((c) => colorName(SCHOOLS['ETBDA'.indexOf(c)])).join(' / ')

// Matchups sharing a draft are correlated. Count a draw as half a win,
// and preserve the independent draft as the resampling unit.
export function rates(batches: TrialGame[][], select: (lane: string) => boolean) {
  const groups = new Map<string, { points: number; games: number }>()
  const perSeed = batches.map((batch, i) => {
    let points = 0,
      games = 0
    for (const g of batch) {
      const a = select(g.first),
        b = select(g.second)
      if (a === b) continue
      const key = i + '/' + g.pod,
        group = groups.get(key) ?? { games: 0, points: 0 }
      const score = g.winner === 'draw' ? 0.5 : Number((g.winner === 'first') === a)
      points += score
      group.points += score
      games++
      group.games++
      groups.set(key, group)
    }
    return { points, games, rate: ratio(points, games) }
  })
  const games = sum(perSeed.map((s) => s.games)),
    points = sum(perSeed.map((s) => s.points))
  const rate = ratio(points, games),
    n = groups.size
  const se =
    rate === null || n < 8
      ? null
      : Math.sqrt(
          (n / (n - 1)) * sum([...groups.values()].map((g) => (g.points - g.games * rate) ** 2)),
        ) / games
  return { rate, points, games, drafts: n, se, perSeed }
}

export function evaluate(world: World, seeds: number[], games: number, prior: World[] = []) {
  assert(
    seeds.length &&
      seeds.every((n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff) &&
      new Set(seeds).size === seeds.length,
    'Supply distinct 32-bit seeds',
  )
  assert(
    games > 0 && games <= 10000 && games % 16 === 0,
    'Use full 16-game pods, up to 10000 games per seed',
  )
  const batches = seeds.map((seed) => {
    const log = { games: [] as TrialGame[], cards: [] as TrialCard[] }
    const sim = simulate(world, games, seed, log)
    if (sim.completed !== games || sim.failed || sim.replayError || log.games.length !== games)
      throw Error(
        'Incomplete simulation ' + seed + ' ' + (sim.replayError ?? JSON.stringify(sim.failures)),
      )
    return { sim, log }
  })
  const plays = batches.map((b) => b.log.games)
  const sims = batches.map((b) => b.sim)
  const total = games * seeds.length
  const colors = SCHOOLS.map((s) => ({
    name: colorName(s),
    ...rates(plays, (t) => t.includes(letter(s))),
  }))
  const pairs = sims[0].pairs.map(({ lane }, i) => ({
    lane,
    name: pretty(lane),
    decks: sum(sims.map((s) => s.pairs[i].decks)),
    ...rates(plays, (t) => t === lane),
  }))
  const mechanics = sims[0].families.map(({ name, printed, commons }, i) => {
    const rows = sims.map((s) => s.families[i])
    const hits = new Map<number, number>()
    for (const r of rows)
      for (const c of r.bySlot) if (c.triggers) hits.set(c.slot, (hits.get(c.slot) ?? 0) + c.triggers)
    const leader = [...hits].sort((a, b) => b[1] - a[1])[0]
    const triggers = sum(rows.map((r) => r.triggers))
    return {
      name,
      printed,
      commons,
      used: hits.size,
      triggeredGames: sum(rows.map((r) => r.games)),
      triggers,
      leader: world.cards.find((c) => c.bell === leader?.[0])?.name,
      share: leader ? leader[1] / triggers : null,
      replays: sum(rows.map((r) => r.withoutBusiest.completed)),
      before: sum(rows.map((r) => r.withoutBusiest.baselineGames)),
      after: sum(rows.map((r) => r.withoutBusiest.games)),
    }
  })
  const cards = world.cards.map((c, i) => {
    const rows = batches.map((b) => b.log.cards[i])
    assert(rows.every((row) => row.slot === c.bell))
    return {
      slot: c.bell!,
      name: c.name,
      cost: proofCost(c).signs.join(''),
      rarity: c.rarity,
      decks: sum(rows.map((c) => c.decks)),
      casts: sum(rows.map((c) => c.casts)),
      games: sum(rows.map((c) => c.games)),
      wins: sum(rows.map((c) => c.wins)),
    }
  })
  const prices = new Map<string, number>()
  for (const c of world.cards) {
    const shape = proofCost(c).signs.join('')
    prices.set(shape, (prices.get(shape) ?? 0) + 1)
  }
  const comparison = quality(world, prior)
  return {
    world: world.name,
    seeds,
    games,
    total,
    drafts: sum(sims.map((s) => s.drafts)),
    decks: sum(sims.map((s) => s.decks.total)),
    draws: sum(sims.map((s) => s.draws)),
    first: sum(sims.map((s) => s.firstSeat.wins)) / total,
    colors,
    pairs,
    mechanics,
    cards,
    costs: Object.fromEntries(prices),
    comparison,
    references: prior.map((w) => w.name),
    warnings: [...new Set(sims.flatMap((s) => s.warnings))],
    batches,
  }
}

// An illustration's nearest neighbor by visible pigment mix. Ignore the
// edge of each crop and compare square-root histograms (Hellinger distance).
// No semantic or artistic quality judgment is inferred from these numbers.
export async function pigments(dir: string, proof: Proof) {
  const cards = proof.data.cards.filter((c) => !c.extra)
  const hashes: string[] = []
  const hist = new Map<number, number[]>()
  for (const [i, id] of proof.sheets.entries()) {
    assert(/^[a-f0-9-]{36}$/i.test(id), 'Invalid sheet id')
    const b = readFileSync(join(dir, id + '.webp'))
    hashes.push(createHash('sha256').update(b).digest('hex'))
    const img = sharp(b, { limitInputPixels: 32000000 })
    const meta = await img.metadata()
    assert(
      meta.format === 'webp' && Math.abs(meta.width / meta.height - 1.5) < 0.035,
      'Wrong sheet format or grid',
    )
    const pixels = await img
      .removeAlpha()
      .toColourspace('srgb')
      .resize(384, 256, { fit: 'fill' })
      .raw()
      .toBuffer()
    for (const c of cards.filter((c) => c.image === i)) {
      const bins = Array<number>(64).fill(0)
      for (let y = 3; y < 61; y++)
        for (let x = 3; x < 61; x++) {
          const p = 3 * ((Math.floor(c.tile / 6) * 64 + y) * 384 + (c.tile % 6) * 64 + x)
          bins[(pixels[p] >> 6) * 16 + (pixels[p + 1] >> 6) * 4 + (pixels[p + 2] >> 6)]++
        }
      hist.set(
        c.n,
        bins.map((n) => Math.sqrt(n / (58 * 58))),
      )
    }
  }
  assert.equal(new Set(hashes).size, proof.data.incomplete ? 5 : 6, 'Identical sheet content')
  const cross: { a: number; b: number; distance: number }[] = []
  const rows = cards.map((c) => {
    const a = hist.get(c.n)!
    let best = Infinity,
      nearest = 0
    for (const d of cards) {
      if (c === d) continue
      const b = hist.get(d.n)!
      const distance = Math.sqrt(sum(a.map((v, i) => (v - b[i]) ** 2)) / 2)
      if (distance < best) {
        best = distance
        nearest = d.n
      }
      if (c.image !== d.image && c.n < d.n) cross.push({ a: c.n, b: d.n, distance })
    }
    const match = cards.find((d) => d.n === nearest)!
    return { n: c.n, nearest, distance: best, same: c.image === match.image }
  })
  const counts = hashes.map((_, i) => cards.filter((c) => c.image === i).length)
  const used = new Set<number>()
  const similar = cross
    .sort((a, b) => a.distance - b.distance)
    .filter(({ a, b }) => {
      if (used.has(a) || used.has(b) || used.size >= 8) return false
      used.add(a)
      used.add(b)
      return true
    })
  return {
    hashes,
    counts,
    rows,
    similar,
    same: rows.filter((r) => r.same).length / cards.length,
    chance: sum(counts.map((n) => n * (n - 1))) / (cards.length * (cards.length - 1)),
    packStyles: new Set(cards.filter((c) => proof.data.pack.includes(c.n)).map((c) => c.image)).size,
  }
}

// Replay complete playable files actually seen by the editor. Skip validation
// turns with no simulation and deduplicate repeated inspections of one file.
export function versions(entry: Entry, published: ReturnType<typeof evaluate>) {
  const world = entry.world!
  const seen = new Set<string>()
  const results = []
  const rules = (w: World) =>
    JSON.stringify(
      w.cards.map((c) => [
        c.name,
        c.kind,
        c.subtype,
        c.lanes,
        c.cost,
        c.symbols,
        c.power,
        c.health,
        c.script,
      ]),
    )
  const final = rules(world)
  for (const step of entry.steps) {
    if (step.service !== 'writing' || !step.stage.startsWith('Editor · ')) continue
    const request = JSON.parse(step.request.prompt!)
    if (!request.feedback?.simulation?.completed) continue
    assert(request.file?.length === 120, 'Incomplete historical file')
    const rows = request.file.map(([slot, row]: [number, string], i: number) => {
      assert.equal(slot, world.cards[i].bell, 'Historical slot order changed')
      return row
    })
    const { world: candidate, issues } = compileFile({
      id: world.id,
      ideas: world.ideas,
      seed: world.seed,
      plan: request.plan,
      rows,
      format: world.design?.independentArt ? 'authored' : 'cards',
    })
    assert(candidate, step.stage + ' cannot be recompiled. ' + JSON.stringify(issues.slice(0, 3)))
    const key = rules(candidate)
    if (key === final || seen.has(key)) continue
    seen.add(key)
    const { colors, pairs, mechanics } = evaluate(candidate, published.seeds, published.games)
    results.push({ stage: step.stage, colors, pairs, mechanics })
  }
  return results
}
