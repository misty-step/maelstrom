import { RequestError, throttle, type Body, type User } from './auth'
export type Ticket = {
  id: string
  topic: 'help' | 'bug' | 'feedback'
  message: string
  created: number
  reply: string | null
}
const fields = 'id,topic,message,created,reply'
const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
function note(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 2000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
  )
    throw new RequestError(400, 'Use 1–2,000 characters for your message.')
  return value.trim()
}
export async function support(db: D1Database, req: Request, user: User, body: Body) {
  if (user.guest) throw new RequestError(403, 'Save your account before contacting the studio.')
  if (req.method === 'GET')
    return (
      await db
        .prepare(`SELECT ${fields} FROM support_requests WHERE owner=? ORDER BY created DESC LIMIT 50`)
        .bind(user.id)
        .all<Ticket>()
    ).results
  await throttle(db, req, 'support', 10)
  const { id, topic } = body
  if (!validId(id) || (topic !== 'help' && topic !== 'bug' && topic !== 'feedback'))
    throw new RequestError(400, 'Check the message topic.')
  const message = note(body.message)
  const [, read] = await db.batch<Ticket>([
    db
      .prepare(
        'INSERT INTO support_requests(id,owner,created,topic,message) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING',
      )
      .bind(id, user.id, Date.now(), topic, message),
    db.prepare(`SELECT ${fields} FROM support_requests WHERE id=? AND owner=?`).bind(id, user.id),
  ])
  const row = read.results[0]
  if (!row || row.message !== message || row.topic !== topic)
    throw new RequestError(
      409,
      'That request was already submitted. Reopen Settings to check your messages.',
    )
  return row
}
export async function inbox(db: D1Database, req: Request, body: Body) {
  if (req.method === 'POST') {
    if (req.headers.get('origin') !== new URL(req.url).origin)
      throw new RequestError(403, 'Open the studio directly.')
    if (!validId(body.id)) throw new RequestError(400, 'Choose a request.')
    const result = await db
      .prepare('UPDATE support_requests SET reply=?,replied=? WHERE id=? AND replied IS NULL')
      .bind(note(body.reply), Date.now(), body.id)
      .run()
    if (!result.meta.changes)
      throw new RequestError(409, 'That request is no longer open. Refresh the inbox.')
  }
  return (
    await db
      .prepare(`SELECT ${fields} FROM support_requests WHERE replied IS NULL ORDER BY created LIMIT 50`)
      .all<Ticket>()
  ).results
}
