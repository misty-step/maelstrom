import { Trace, type Receipt } from './trace'
import {
  commissionWorld,
  sheetPrompt,
  SHEET_COUNT,
  SHEET_CENTS,
  paintSheet,
  sheetCards,
} from './gamemaster'
import type { World } from './world'
import { proofTiles, samples } from './proofArt'
import { reserve } from './auth'

export interface StudioEnv {
  DB: D1Database
  AI?: Ai
  IMAGES?: ImagesBinding
  BELL_STUDIO_KEY?: string
}
export interface Work {
  step: number
  lease?: number
  painting?: boolean
  proof?: World
  samples?: string[]
}
const cents = SHEET_COUNT * SHEET_CENTS
export const launchCap = 720

/** Idempotent and global. Never reset the allowance on redeploy or at midnight. */
export async function book(db: D1Database, code: string) {
  await db
    .prepare(
      `INSERT OR IGNORE INTO commissions(code,reserved_cents,created)
    SELECT ?,?,? WHERE (SELECT COALESCE(SUM(reserved_cents),0) FROM commissions) + ? <= ?`,
    )
    .bind(code, cents, Date.now(), cents, launchCap)
    .run()
  return !!(await db.prepare('SELECT 1 FROM commissions WHERE code=?').bind(code).first())
}
async function illustrate(
  env: StudioEnv,
  code: string,
  world: World,
  sheet: number,
  history: string[],
  trace?: Trace,
) {
  const id = crypto.randomUUID()
  const db = env.DB
  const lock = await db
    .prepare(
      `INSERT OR IGNORE INTO paintings(code,sheet,id,created,result)
    SELECT ?,?,?,?,'started' WHERE EXISTS(SELECT 1 FROM commissions WHERE code=?)`,
    )
    .bind(code, sheet, id, Date.now(), code)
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
              ? 'Five lands and three tokens.'
              : 'Illustrate designs ' + (24 * sheet + 1) + '–' + (24 * sheet + 24) + '.',
          prompt: sheetPrompt(world, sheet),
        })
      const { bytes } = await paintSheet(world, sheet, env.BELL_STUDIO_KEY!, receipt)
      const input = () => new Response(bytes as Uint8Array<ArrayBuffer>).body!
      stage = 'dimensions'
      const info = await env.IMAGES!.info(input())
      if (!('width' in info) || info.width < 1500 || Math.abs(info.width / info.height - 1.5) > 0.035)
        throw Error('Unexpected grid size')
      stage = 'resize'
      const optimized = await env
        .IMAGES!.input(input())
        .transform({ width: 2304, height: 1536, fit: 'cover' })
        .output({ format: 'image/webp', quality: 82 })
      const data = await optimized.response().arrayBuffer()
      if (data.byteLength > 1_800_000 || data.byteLength < 1024) throw Error('Unexpected file size')
      stage = 'save'
      saved = data
      await db.prepare("UPDATE paintings SET result='ready', image=? WHERE id=?").bind(data, id).run()
      await receipt?.finish('ok', 'Painting delivered and saved.')
    } catch (error) {
      const status = error instanceof Error && /^Studio unavailable \((\d{3})\)$/.exec(error.message)
      if (status) stage += '-' + status[1]
      else if (error instanceof TypeError) stage += '-type'
      else if (error instanceof Error && error.name === 'TimeoutError') stage += '-timeout'
      await receipt?.finish('fallback', 'Library art used. Failed at ' + stage + '.')
      console.warn('Sheet unavailable', sheet, stage)
      await db
        .prepare('UPDATE paintings SET result=? WHERE id=?')
        .bind('fallback-' + stage, id)
        .run()
    }
  }
  const row = await db
    .prepare("SELECT id FROM paintings WHERE code=? AND sheet=? AND result='ready'")
    .bind(code, sheet)
    .first<{ id: string }>()
  if (!row) return
  const cards = sheetCards(world, sheet)
  let approved: boolean[] = []
  if (world.design?.commission) {
    try {
      // Resume from the stored sheet if we lost the room revision after saving.
      const data =
        saved ??
        (await db
          .prepare('SELECT image FROM paintings WHERE id=?')
          .bind(row.id)
          .first<ArrayBuffer>('image'))
      if (data) {
        const small = await env
          .IMAGES!.input(new Response(Array.isArray(data) ? new Uint8Array(data) : data).body!)
          .transform({ width: 60, height: 40, fit: 'cover' })
          .output({ format: 'rgb' })
        const tiles = samples(new Uint8Array(await small.response().arrayBuffer()))
        if (!tiles.length) throw Error('No samples')
        approved = proofTiles(history, tiles, cards.length)
      }
    } catch {
      // A missing optional thumbnail must never cause a paid retry.
      console.warn('Sheet comparison unavailable', sheet)
    }
  }
  if (lock.meta.changes === 1) {
    const repeats = approved.filter((v) => !v).length
    await trace?.step(
      'Proof ' + (sheet + 1),
      approved.length
        ? cards.length -
            repeats +
            ' of ' +
            cards.length +
            ' paintings retained. ' +
            repeats +
            ' likely repeats replaced.'
        : 'Comparison unavailable. Kept the saved sheet.',
      !approved.length || repeats ? 'fallback' : 'ok',
    )
  }
  cards.forEach((card, tile) => {
    // A repeated tile falls back to the unique library print chosen for this card.
    if (approved[tile] !== false) card.sheet = { id: row.id, tile }
  })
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
  if (!work.proof) {
    const ai = env.AI && ideas.length && (await reserve(env.DB, 'bell-ai', 8)) ? env.AI : undefined
    // Cool down only this table's recent editions. No other group's prompts or identities reach the model.
    const recent = await env.DB.prepare(
      `SELECT w.data FROM worlds w JOIN library l ON l.world_id=w.id
       WHERE l.user_id IN (SELECT user_id FROM seats WHERE code=?) AND json_extract(w.data,'$.design.commission')=2
       GROUP BY w.id ORDER BY MAX(l.created) DESC LIMIT 2`,
    )
      .bind(code)
      .all<{ data: string }>()
    await trace?.step(
      'Game Master',
      ai
        ? 'Writing enabled for ' + ideas.length + ' player ideas.'
        : !ideas.length
          ? 'No player ideas. Using seeded writing.'
          : env.AI
            ? 'Daily writing allowance reached. Using local writing.'
            : 'Writer offline. Using local writing.',
      ai ? 'ok' : 'local',
    )
    work.proof = await commissionWorld(
      ideas,
      ai,
      undefined,
      recent.results.map((row) => JSON.parse(row.data) as World),
      trace,
    )
    work.painting = !!(env.BELL_STUDIO_KEY && env.IMAGES && (await book(env.DB, code)))
    await trace?.step(
      'Art direction',
      work.painting
        ? 'Six sheets reserved. Each sheet is claimed once.'
        : env.BELL_STUDIO_KEY && env.IMAGES
          ? 'Art allowance exhausted. Library paintings assigned.'
          : 'Studio offline. Library paintings assigned.',
      work.painting ? 'ok' : 'local',
      [work.proof.design?.style ?? ''],
    )
    if (!work.painting) return work.proof
  } else if (work.painting) {
    await illustrate(env, code, work.proof, work.step - 1, (work.samples ??= []), trace)
    if (work.step >= SHEET_COUNT) return work.proof
  } else return work.proof
  work.step++
  delete work.lease
}
export async function painting(db: D1Database, id: string) {
  const bytes = await db
    .prepare("SELECT image FROM paintings WHERE id=? AND result='ready'")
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
