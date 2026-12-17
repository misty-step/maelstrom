import { digest, RequestError, type Body } from './auth'
import type { Room } from './engine'

// Only the server persists this on the existing room revision. No per-seat
// clocks, draft choices, identifiers or extra requests on the play path.
type Pace = {
  sealed?: true
  start: number
  seats: number
  passes: number
  first?: number
  longestWait: number
  build?: number
  battle?: number
  end?: number
}
export type Night = { rehearsal?: boolean; pace?: Pace }

export function measurePace(setup: Night, room: Room, starting: boolean, now: number) {
  if (starting && (room.stage === 'draft' || room.stage === 'build')) {
    const seats = room.players.filter((p) => !p.bot).length
    if (seats > 1) {
      setup.pace = { start: now, seats, passes: 0, longestWait: 0 }
      if (room.stage === 'build') {
        setup.pace.build = now
        setup.pace.sealed = true
      }
    }
    return
  }
  const p = setup.pace
  if (!p) return // Solo games and tables started before measurement.
  if (!p.build) {
    if (room.stage === 'draft' && room.players.some((s) => !s.bot && s.picked)) {
      p.first ??= now
      return
    }
    // Passing a pack clears every player's picked flag. The final pick
    // advances straight to deck building without clearing the flags.
    p.passes++
    if (p.first != null) p.longestWait = Math.max(p.longestWait, now - p.first)
    delete p.first
    if (room.stage === 'build') p.build = now
  }
  if (room.stage === 'battle') p.battle ??= now
  if (room.stage === 'complete') p.end = now
}

export async function sendFeedback(
  db: D1Database,
  { room, setup }: { room: Room; setup: Night },
  actor: string,
  body: Body,
) {
  const { round, experience, note = '' } = body
  if (
    !Number.isSafeInteger(round) ||
    (experience !== 'smooth' && experience !== 'slow' && experience !== 'confusing') ||
    typeof note !== 'string' ||
    note.length > 500 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(note)
  )
    throw new RequestError(400, 'Choose how the duel felt and use up to 500 characters.')
  if (
    setup.rehearsal ||
    !room.world ||
    !room.players.some((p) => p.id === actor && !p.bot) ||
    !room.bracket.some((m) => m.round === round && m.b && m.winner && (m.a === actor || m.b === actor))
  )
    throw new RequestError(403, 'Feedback is available after you finish a duel.')
  await db
    .prepare(
      `INSERT INTO duel_feedback(receipt,day,world_id,seats,round,experience,note)
     VALUES(?,date('now'),?,?,?,?,?)
     ON CONFLICT(receipt) DO UPDATE SET experience=excluded.experience,note=excluded.note`,
    )
    .bind(
      await digest(JSON.stringify(['duel', actor, room.code, round])),
      room.world.id,
      room.players.length,
      round,
      experience,
      note.trim(),
    )
    .run()
  return { ok: true }
}

type Feedback = {
  day: string
  title: string
  seats: number
  round: number
  experience: string
  note: string
}

export async function nightReport(db: D1Database) {
  // Never send an invite, player, precise timestamp or receipt to the desk.
  const [recent, replies] = await db.batch<Record<string, unknown>>([
    db.prepare(`SELECT title,phase,json_extract(setup,'$.pace') AS pace,
       json_extract(setup,'$.rehearsal') AS rehearsal
       FROM rooms WHERE json_extract(setup,'$.pace') IS NOT NULL ORDER BY updated DESC LIMIT 20`),
    db.prepare(`SELECT f.day,w.title,f.seats,f.round,f.experience,f.note
       FROM duel_feedback f JOIN worlds w ON w.id=f.world_id
       ORDER BY f.day DESC,f.rowid DESC LIMIT 50`),
  ])
  const tables = recent.results.map((row) => {
    const p = JSON.parse(String(row.pace)) as Pace
    return {
      ...(p.sealed && { sealed: true }),
      title: String(row.title),
      phase: String(row.phase),
      rehearsal: !!row.rehearsal,
      day: new Date(p.start).toISOString().slice(0, 10),
      seats: p.seats,
      passes: p.passes,
      longestWait: p.passes ? p.longestWait : null,
      draft: !p.sealed && p.build ? p.build - p.start : null,
      build: p.battle && p.build ? p.battle - p.build : null,
      battle: p.end && p.battle ? p.end - p.battle : null,
    }
  })
  return { tables, replies: replies.results as Feedback[] }
}
export type NightReport = Awaited<ReturnType<typeof nightReport>>
