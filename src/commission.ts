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
import { designMinimum } from './ledger'
import { allowance, type StudioKeys } from './allowance'
import { designTurn, exhausted, openStudio, type StudioState } from './studioAgent'
import { provider } from './director'
import { artReview } from './artEditor'

export interface StudioEnv extends StudioKeys {
  DB: D1Database
  payer?: string
  purchase?: string
  IMAGES?: ImagesBinding
}
export interface Work {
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
export async function book(db: D1Database, code: string, availableCents: number) {
  if (!Number.isSafeInteger(availableCents) || availableCents < cents) return false
  const now = Date.now()
  await db
    .prepare(
      `INSERT OR IGNORE INTO commissions(code,reserved_cents,created)
    SELECT ?,?,? WHERE (SELECT COALESCE(SUM(c.reserved_cents),0)
      FROM commissions c JOIN rooms r ON r.code=c.code
      WHERE c.created>=? OR (r.phase='lobby' AND json_extract(r.setup,'$.job') IS NOT NULL)) + ? <= ?`,
    )
    .bind(code, cents, now, now - 5 * 60_000, cents, availableCents)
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
  retakes: number[] = [],
  directions?: Record<number, string>,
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
          prompt: sheetPrompt(world, sheet, retakes, directions),
        })
      const { bytes } = await paintSheet(world, sheet, env.BELL_STUDIO_KEY!, receipt, retakes, directions)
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
      await receipt?.finish('fallback', 'archive art used. Failed at ' + stage + '.')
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
  if (sheet === 5)
    for (const n of retakes) {
      const c = world.cards.find((c) => c.bell === n)
      if (c && !cards.includes(c)) cards.push(c)
    }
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
    const neon = env.NEON_KEY
    const prior = await comparisonWorlds(env.DB, code, work)
    if (neon && !work.designer) {
      const funds = await allowance(neon)
      if (funds.status !== 'ready' || funds.left < designMinimum) {
        await trace?.step(
          'Design allowance',
          funds.status === 'ready'
            ? 'Less than $' + designMinimum.toFixed(2) + ' available for a new design.'
            : 'Cannot verify a capped design key. Using local writing.',
          'fallback',
        )
      } else if (
        await reserve(
          env.DB,
          env.purchase ? 'order:' + env.purchase : 'neon:' + (env.payer ?? 'local'),
          8,
        )
      ) {
        work.designer = openStudio(ideas)
        await trace?.step(
          'Game Master',
          'Gemini 4 Neon · medium effort · ' + prior.length + ' prior editions available.',
        )
        // Commit the seed and reservation before making a billable request.
        delete work.lease
        return
      } else
        await trace?.step('Design allowance', 'Daily limit of eight new designs reached.', 'fallback')
    }
    const state = work.designer
    if (state && neon && !exhausted(state)) {
      try {
        work.proof = await designTurn(state, provider(neon, state, trace), prior, trace)
      } catch (e) {
        state.error =
          e instanceof Error &&
          /^(Invalid|Incomplete|Unknown|Publish|Provider status|Missing|Use |No usable|Empty|Design budget|Revision)/.test(
            e.message,
          )
            ? e.message.slice(0, 112)
            : 'No usable result'
        await trace?.step('Design checkpoint', state.error, 'invalid')
      }
      if (!work.proof && !exhausted(state)) {
        delete work.lease
        return
      }
    }
    const expected = state?.calls ?? 0
    if (!work.proof) {
      if (state)
        await trace?.step(
          'Design fallback',
          (state.stopped ? 'Provider status ' + state.stopped + '. ' : '') +
            'A tested file was unavailable. Preparing an older-format edition.',
          'fallback',
        )
      await trace?.step('Game Master', 'Using local writing and archive art.', 'local')
      work.proof = await commissionWorld(ideas, undefined, undefined, prior, trace)
    }
    if (state)
      await trace?.step(
        'Design handoff',
        work.proof.name,
        state.log.at(-1)?.startsWith('publish') ? 'ok' : 'fallback',
        [],
        expected,
      )
    // Do not spend the host's illustration balance on a failed design.
    const funds = await allowance(
      env.IMAGES && (!env.payer || work.proof.cards[0]?.script) ? env.BELL_STUDIO_KEY : undefined,
    )
    work.painting = funds.status === 'ready' && (await book(env.DB, code, Math.floor(funds.left * 100)))
    await trace?.step(
      'Art direction',
      work.painting
        ? 'Six sheets reserved. Each sheet is claimed once.'
        : funds.status === 'ready'
          ? 'Insufficient art allowance after reservations. archive paintings assigned.'
          : funds.status === 'offline'
            ? 'Studio offline. archive paintings assigned.'
            : 'Cannot verify a capped art key. archive paintings assigned.',
      work.painting ? 'ok' : 'local',
      [work.proof.design?.style ?? ''],
    )
    if (!work.painting) return work.proof
  } else if (work.painting) {
    if (!env.BELL_STUDIO_KEY || !env.IMAGES) {
      await trace?.step(
        'Art stopped',
        'Connection unavailable. Kept delivered paintings and archive prints.',
        'fallback',
      )
      return work.proof
    }
    if (work.step === 6 && work.designer && work.proof.cards[0].script && !work.retakes) {
      const review = await artReview(env, work.proof, work.designer, trace)
      work.retakes = review.slots
      work.retakeDirections = review.directions
      await trace?.step(
        'Illustration handoff',
        work.retakes.length + ' replacement slots requested.',
        'ok',
        [],
        work.designer.calls,
      )
      delete work.lease
      return
    }
    await illustrate(
      env,
      code,
      work.proof,
      work.step - 1,
      (work.samples ??= []),
      trace,
      work.retakes,
      work.retakeDirections,
    )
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
