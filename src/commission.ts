import { CommissionError } from './commissionError'
import { Trace, type Receipt } from './trace'
import { sheetPrompt, SHEET_COUNT, SHEET_CENTS, paintSheet, sheetCards } from './gamemasterArt'
import { completeEdition } from './editionSlots'
import { SCHOOLS, type World } from './world'
import { proofTiles, samples } from './proofArt'
import { reserve } from './auth'
import { designMinimum } from './ledger'
import { allowance, type StudioKeys } from './allowance'
import { designTurn, exhausted, openSet, type StudioState } from './studioAgent'
import { provider } from './director'
import { artReview } from './artEditor'

export interface StudioEnv extends StudioKeys {
  DB: D1Database
  payer?: string
  purchase?: string
  IMAGES?: ImagesBinding
}
export interface Work {
  editionVersion?: 2
  step: number
  lease?: number
  painting?: boolean
  proof?: World
  samples?: string[]
  designer?: StudioState
  comparisonIds?: string[]
  retakes?: number[]
  retakeDirections?: Record<number, string>
}
const cents = SHEET_COUNT * SHEET_CENTS
// The provider enforces the money limit. Reserve only outstanding work and
// briefly cover reporting lag. Completed historical rows remain audit evidence.
export async function book(db: D1Database, code: string, availableCents: number, run = code) {
  if (!Number.isSafeInteger(availableCents) || availableCents < cents) return false
  const now = Date.now()
  await db
    .prepare(
      `INSERT OR IGNORE INTO print_runs(run,code,reserved_cents,created)
    SELECT ?,?,?,? WHERE (SELECT COALESCE(SUM(c.reserved_cents),0)
      FROM print_runs c JOIN rooms r ON r.code=c.code
      WHERE c.created>=? OR (r.phase='lobby' AND json_extract(r.setup,'$.runId')=c.run AND json_extract(r.setup,'$.job') IS NOT NULL)) + ? <= ?`,
    )
    .bind(run, code, cents, now, now - 5 * 60_000, cents, availableCents)
    .run()
  return !!(await db.prepare('SELECT 1 FROM print_runs WHERE run=? AND code=?').bind(run, code).first())
}
async function illustrate(
  env: StudioEnv,
  run: string,
  world: World,
  sheet: number,
  history: string[],
  trace?: Trace,
  retakes: number[] = [],
  directions?: Record<number, string>,
) {
  const id = crypto.randomUUID()
  const db = env.DB
  const lock = await db
    .prepare(
      `INSERT OR IGNORE INTO print_sheets(run,sheet,id,created,result)
    SELECT ?,?,?,?,'started' WHERE EXISTS(SELECT 1 FROM print_runs WHERE run=?)`,
    )
    .bind(run, sheet, id, Date.now(), run)
    .run()
  let saved: ArrayBuffer | undefined
  if (lock.meta.changes === 1) {
    let stage = 'provider'
    let receipt: Receipt | undefined
    try {
      if (trace)
        receipt = await trace.begin('Art sheet ' + (sheet + 1), 'art', {
          summary:
            sheet === 5
              ? 'Five lands · ' + (world.extras!.length - 5) + ' tokens.'
              : 'Illustrate slots ' +
                sheetCards(world, sheet)
                  .map((c) => c.bell)
                  .join(', ') +
                '.',
          prompt: sheetPrompt(world, sheet, retakes, directions),
        })
      const { bytes } = await paintSheet(world, sheet, env.BELL_STUDIO_KEY!, receipt, retakes, directions)
      const input = () => new Response(bytes as Uint8Array<ArrayBuffer>).body!
      stage = 'dimensions'
      const info = await env.IMAGES!.info(input())
      if (!('width' in info) || info.width < 1500 || Math.abs(info.width / info.height - 1.5) > 0.035)
        throw new CommissionError('Unexpected grid size')
      stage = 'resize'
      const optimized = await env
        .IMAGES!.input(input())
        .transform({ width: 2304, height: 1536, fit: 'cover' })
        .output({ format: 'image/webp', quality: 82 })
      const data = await optimized.response().arrayBuffer()
      if (data.byteLength > 1_800_000 || data.byteLength < 1024)
        throw new CommissionError('Unexpected file size')
      stage = 'save'
      saved = data
      await db.prepare("UPDATE print_sheets SET result='ready', image=? WHERE id=?").bind(data, id).run()
      await receipt?.finish('ok', 'Painting delivered and saved.')
    } catch (error) {
      const status = error instanceof Error && /^Studio unavailable \((\d{3})\)$/.exec(error.message)
      if (status) stage += '-' + status[1]
      else if (error instanceof TypeError) stage += '-type'
      else if (error instanceof Error && error.name === 'TimeoutError') stage += '-timeout'
      await receipt?.finish('failed', 'Failed at ' + stage + '.')
      console.warn('Sheet unavailable', sheet, stage)
      await db
        .prepare('UPDATE print_sheets SET result=? WHERE id=?')
        .bind('failed-' + stage, id)
        .run()
    }
  }
  const row = await db
    .prepare("SELECT id FROM print_sheets WHERE run=? AND sheet=? AND result='ready'")
    .bind(run, sheet)
    .first<{ id: string }>()
  if (!row) throw new CommissionError('Sheet was not delivered')
  const cards = sheetCards(world, sheet, retakes)
  // A retry of a stale lease reads the saved bytes. Never request another
  // painting to resolve an uncertain delivery or a processing error.
  const data =
    saved ??
    (await db
      .prepare('SELECT image FROM sheet_images WHERE id=?')
      .bind(row.id)
      .first<ArrayBuffer>('image'))
  if (!data) throw new CommissionError('Missing saved sheet')
  const small = await env
    .IMAGES!.input(new Response(Array.isArray(data) ? new Uint8Array(data) : data).body!)
    .transform({ width: 60, height: 40, fit: 'cover' })
    .output({ format: 'rgb' })
  const tiles = samples(new Uint8Array(await small.response().arrayBuffer()))
  if (!tiles.length) throw new CommissionError('Invalid proof samples')
  const approved = proofTiles(history, tiles, cards.length)
  const repeats = approved.filter((v) => !v).length
  await trace?.step(
    'Proof ' + (sheet + 1),
    cards.length - repeats + ' of ' + cards.length + ' paintings accepted.',
    repeats ? 'invalid' : 'ok',
  )
  cards.forEach((card, tile) => {
    if (approved[tile]) card.sheet = { id: row.id, tile }
    else delete card.sheet
  })
  if (sheet === 5 && repeats) throw new CommissionError('Repeated final painting')
}

export async function comparisonWorlds(db: D1Database, code: string, work: Work) {
  // Freeze the comparison set before the first paid call. A different room
  // finishing mid-job must not change a replay, simulation or scene assignment.
  const recent = work.comparisonIds
    ? await db
        .prepare(`SELECT w.id,w.data FROM json_each(?) j JOIN worlds w ON w.id=j.value ORDER BY j.key`)
        .bind(JSON.stringify(work.comparisonIds))
        .all<{ id: string; data: string }>()
    : await db
        .prepare(
          `SELECT w.id,w.data FROM worlds w JOIN library l ON l.world_id=w.id
         WHERE l.user_id IN (SELECT user_id FROM seats WHERE code=?) AND json_extract(w.data,'$.design.commission')=2
         GROUP BY w.id ORDER BY MAX(l.created) DESC,w.id LIMIT 2`,
        )
        .bind(code)
        .all<{ id: string; data: string }>()
  work.comparisonIds ??= recent.results.map((r) => r.id)
  return recent.results.map((row) => JSON.parse(row.data) as World)
}

export function workStage(work: Work) {
  if (!work.proof) {
    if (!work.designer?.plan) return 'Set design'
    const next = SCHOOLS.findIndex((_, i) => !work.designer!.rows[i * 24])
    return next === -1 ? 'Playtesting and revision' : SCHOOLS[next] + ' card design'
  }
  if (!work.painting) return 'Art reservation'
  if (work.step === 6 && !work.retakes) return 'Art review'
  return 'Illustration sheet ' + work.step
}

// Each committed step can be resumed by any seated client or a scheduled worker.
// Only the finished manifest ever becomes a draft or appears in the archive.
export async function advanceWork(
  env: StudioEnv,
  code: string,
  work: Work,
  ideas: string[],
  trace?: Trace,
) {
  const run = trace?.run ?? code
  if (!work.proof) {
    const neon = env.NEON_KEY
    if (!neon) throw new CommissionError('Design provider unavailable')
    const prior = await comparisonWorlds(env.DB, code, work)
    if (!work.designer) {
      const funds = await allowance(neon)
      if (funds.status !== 'ready' || funds.left < designMinimum)
        throw new CommissionError('Design allowance unavailable')
      if (
        !(await reserve(
          env.DB,
          env.purchase ? 'order:' + env.purchase : 'neon:' + (env.payer ?? 'local'),
          8,
        ))
      )
        throw new CommissionError('Design daily limit reached')
      // A funded job can be waiting for its first design turn at cutover.
      work.designer = openSet(ideas, undefined, work.editionVersion ?? 1)
      await trace?.step(
        'Game Master',
        'Gemini 4 Neon · medium effort · ' + prior.length + ' prior editions available.',
      )
      delete work.lease
      return
    }
    const state = work.designer
    if (exhausted(state)) throw new CommissionError('Design budget exhausted')
    work.proof = await designTurn(state, provider(neon, state, trace), prior, trace)
    if (!work.proof) {
      if (state.declined) throw new CommissionError('Design declined')
      if (exhausted(state)) throw new CommissionError('Design budget exhausted')
      delete work.lease
      return
    }
    await trace?.step('Design handoff', work.proof.name, 'ok', [], state.calls)
    const funds = await allowance(env.BELL_STUDIO_KEY)
    if (
      !env.IMAGES ||
      funds.status !== 'ready' ||
      !(await book(env.DB, code, Math.floor(funds.left * 100), run))
    )
      throw new CommissionError('Art allowance unavailable')
    work.painting = true
    await trace?.step('Art direction', 'Six sheets reserved. Each sheet is claimed once.', 'ok', [
      work.proof.design?.style ?? '',
    ])
  } else {
    if (!work.painting || !env.BELL_STUDIO_KEY || !env.IMAGES)
      throw new CommissionError('Art provider unavailable')
    if (!completeEdition(work.proof) || !work.proof.cards.every((c) => c.script))
      throw new CommissionError('Incomplete commissioned design')
    if (work.step === SHEET_COUNT && !work.retakes) {
      if (!work.designer || !env.NEON_KEY) throw new CommissionError('Visual review unavailable')
      const review = await artReview(env, work.proof, work.designer, trace)
      work.retakes = review.slots
      work.retakeDirections = review.directions
      await trace?.step(
        'Illustration handoff',
        review.slots.length + ' replacement slots requested.',
        'ok',
        [],
        work.designer.calls,
      )
      delete work.lease
      return
    }
    await illustrate(
      env,
      run,
      work.proof,
      work.step - 1,
      (work.samples ??= []),
      trace,
      work.retakes,
      work.retakeDirections,
    )
    if (work.step === SHEET_COUNT) {
      const cards = work.proof.cards.concat(work.proof.extras!)
      if (
        !cards.every(
          (c) => c.sheet && Number.isInteger(c.sheet.tile) && c.sheet.tile >= 0 && c.sheet.tile < 24,
        ) ||
        new Set(cards.map((c) => c.sheet!.id + ':' + c.sheet!.tile)).size !== cards.length
      )
        throw new CommissionError('Incomplete commissioned paintings')
      return work.proof
    }
  }
  work.step++
  delete work.lease
}
export async function painting(db: D1Database, id: string) {
  const bytes = await db
    .prepare('SELECT image FROM sheet_images WHERE id=?')
    .bind(id)
    .first<ArrayBuffer>('image')
  if (!bytes) return new Response(null, { status: 404 })
  return new Response(Array.isArray(bytes) ? new Uint8Array(bytes) : bytes, {
    headers: {
      'content-type': 'image/webp',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  })
}
