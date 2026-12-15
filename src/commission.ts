import { commissionWorld, SHEET_COUNT, SHEET_CENTS, paintSheet, sheetCards } from './gamemaster'
import type { World } from './world'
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
}
const cents = SHEET_COUNT * SHEET_CENTS
const launchCap = 720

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
async function illustrate(env: StudioEnv, code: string, world: World, sheet: number) {
  const id = crypto.randomUUID()
  const db = env.DB
  const lock = await db
    .prepare(
      `INSERT OR IGNORE INTO paintings(code,sheet,id,created,result)
    SELECT ?,?,?,?,'started' WHERE EXISTS(SELECT 1 FROM commissions WHERE code=?)`,
    )
    .bind(code, sheet, id, Date.now(), code)
    .run()
  if (lock.meta.changes === 1) {
    let stage = 'provider'
    try {
      const { bytes } = await paintSheet(world, sheet, env.BELL_STUDIO_KEY!)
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
      await db.prepare("UPDATE paintings SET result='ready', image=? WHERE id=?").bind(data, id).run()
    } catch (error) {
      const status = error instanceof Error && /^Studio unavailable \((\d{3})\)$/.exec(error.message)
      if (status) stage += '-' + status[1]
      else if (error instanceof TypeError) stage += '-type'
      else if (error instanceof Error && error.name === 'TimeoutError') stage += '-timeout'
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
  if (row)
    sheetCards(world, sheet).forEach((card, tile) => {
      card.sheet = { id: row.id, tile }
    })
}

// Each committed step can be resumed by any seated client or a scheduled worker.
// Only the finished manifest ever becomes a draft or appears in the archive.
export async function advanceWork(env: StudioEnv, code: string, work: Work, ideas: string[]) {
  if (!work.proof) {
    const ai = env.AI && ideas.length && (await reserve(env.DB, 'bell-ai', 8)) ? env.AI : undefined
    work.proof = await commissionWorld(ideas, ai)
    work.painting = !!(env.BELL_STUDIO_KEY && env.IMAGES && (await book(env.DB, code)))
    if (!work.painting) return work.proof
  } else if (work.painting) {
    await illustrate(env, code, work.proof, work.step - 1)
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
