import { balances, type StudioKeys } from './allowance'
import { RequestError, throttle, type Body, type User } from './auth'
import { validateIdea } from './ideas'
import { artMinimum, designMinimum } from './ledger'
import { price } from './price'

export interface FundingEnv extends StudioKeys {
  DB: D1Database
  CHECKOUT?: Fetcher
  operator?: boolean
}
// A studio sponsor identifies a server-approved operator run or a pre-cutover room.
export type Sponsor = { owner: string; purchase?: string; studio?: string; slotLimit?: number }
export type Funding = {
  operator?: boolean
  available: boolean
  ready: boolean
  checkout?: string
  pending: boolean
}
type Order = {
  id: string
  checkout: string | null
  owner: string
  created: number
  return_table: string | null
  return_legacy: number
  customer: string | null
}
const unspent = `paid IS NOT NULL AND NOT EXISTS
 (SELECT 1 FROM rooms r WHERE json_extract(r.setup,'$.sponsor.purchase')=p.id)`
async function credit(db: D1Database, user: string) {
  return db
    .prepare('SELECT id FROM purchases p WHERE owner=? AND ' + unspent + ' ORDER BY created LIMIT 1')
    .bind(user)
    .first<string>('id')
}
export async function cappedKeys(keys: StudioKeys): Promise<StudioKeys> {
  const { design, art } = await balances(keys)
  return {
    NEON_KEY: design.status === 'ready' && design.left > 0 ? keys.NEON_KEY : undefined,
    BELL_STUDIO_KEY: art.status === 'ready' && art.left > 0 ? keys.BELL_STUDIO_KEY : undefined,
  }
}
// Count a reservation once throughout checkout, payment and generation.
// This expression runs inside the checkout INSERT to arbitrate the last slot.
export const held = `(SELECT count(*) FROM purchases p WHERE expired IS NULL AND (paid IS NULL OR (${unspent})))+
 (SELECT count(*) FROM rooms WHERE json_extract(setup,'$.job') IS NOT NULL AND json_extract(setup,'$.sponsor') IS NOT NULL)`

// $2.20 stops new design requests. Leave another $0.80 for calls in flight.
// The art reserve covers all six independently claimed sheets.
const designReserve = 3
async function slots(env: FundingEnv) {
  const { design, art } = await balances(env)
  if (design.status !== 'ready' || art.status !== 'ready') return 0
  return Math.floor(Math.min(design.left / designReserve, art.left / artMinimum))
}
async function capacity(env: FundingEnv, selling = false) {
  if (selling) {
    const n = await env.DB.prepare('SELECT ' + held + ' AS held').first<number>('held')
    return (n ?? 0) < (await slots(env))
  }
  const { design, art } = await balances(env)
  return (
    design.status === 'ready' &&
    art.status === 'ready' &&
    design.left >= designMinimum &&
    art.left >= artMinimum
  )
}
export async function approve(env: FundingEnv, user: User, choice: unknown): Promise<Sponsor> {
  if (user.guest) throw new RequestError(403, 'Sign in to create a custom set.')
  if (choice === 'operator') {
    if (!env.operator) throw new RequestError(403, 'Unlock the ledger again while signed in.')
    const slotLimit = await slots(env)
    if (!slotLimit) throw new RequestError(409, 'Studio capacity is unavailable. Try again later.')
    return { owner: user.id, studio: crypto.randomUUID(), slotLimit }
  }
  const purchase = choice === 'redeem' && (await credit(env.DB, user.id))
  if (!purchase) throw new RequestError(402, 'Complete checkout to create this set.')
  if (!(await capacity(env))) throw new RequestError(409, 'Try again later. Your set is paid for.')
  return { owner: user.id, purchase }
}
export async function hostKeys(env: FundingEnv, s?: Sponsor, code?: string): Promise<StudioKeys> {
  if (!s || !code) return {}
  // Match the durable claim on this specific unfinished room. A linked email
  // or an old session can never authorize a new generation.
  const valid = s.purchase
    ? await env.DB.prepare(
        `SELECT 1 FROM purchases p JOIN rooms r ON json_extract(r.setup,'$.sponsor.purchase')=p.id
         WHERE p.id=? AND p.owner=? AND p.paid IS NOT NULL AND r.code=?
         AND json_extract(r.setup,'$.sponsor.owner')=p.owner
         AND json_extract(r.setup,'$.job') IS NOT NULL`,
      )
        .bind(s.purchase, s.owner, code)
        .first()
    : s.studio &&
      (await env.DB.prepare(
        `SELECT 1 FROM rooms WHERE code=? AND json_extract(setup,'$.sponsor.owner')=?
         AND json_extract(setup,'$.sponsor.studio')=? AND json_extract(setup,'$.job') IS NOT NULL`,
      )
        .bind(code, s.owner, s.studio)
        .first())
  return valid ? { NEON_KEY: env.NEON_KEY, BELL_STUDIO_KEY: env.BELL_STUDIO_KEY } : {}
}

const openOrders = `SELECT p.id,p.owner,p.checkout,p.created,p.return_table,p.return_legacy,c.customer
 FROM purchases p LEFT JOIN stripe_customers c ON c.owner=p.owner
 WHERE p.paid IS NULL AND p.expired IS NULL`

async function reconcile(env: FundingEnv, o: Order) {
  const unavailable = () =>
    new RequestError(503, 'Checkout is unavailable. Reopen your account to check a payment.')
  if (!env.CHECKOUT) throw unavailable()
  const current = o.return_table !== null
  const response = await env.CHECKOUT.fetch('https://checkout.internal/', {
    method: 'POST',
    body: JSON.stringify({
      order: o.id,
      id: o.checkout,
      ...(current && {
        table: o.return_table,
        legacy: !!o.return_legacy,
        created: o.created,
        customer: o.customer ?? undefined,
      }),
    }),
  })
  if (!response.ok) throw unavailable()
  const r = await response.json<{
    id: string
    paid: boolean
    expired: boolean
    url?: string
    customer?: string
  }>()
  if (!r.id || (o.checkout && o.checkout !== r.id)) throw unavailable()
  const now = Date.now()
  const writes = [
    env.DB.prepare(
      `UPDATE purchases SET checkout=?, paid=?, expired=?
     WHERE id=? AND owner=? AND paid IS NULL AND expired IS NULL AND (checkout IS NULL OR checkout=?)`,
    ).bind(r.id, r.paid ? now : null, r.expired ? now : null, o.id, o.owner, r.id),
  ]
  if (r.paid && current) {
    if (!r.customer || (o.customer && r.customer !== o.customer)) throw unavailable()
    // Only a verified, paid order can bind a Customer. The same Customer may
    // never be attached to two players, even during concurrent reconciliation.
    writes.push(
      env.DB.prepare(
        `INSERT INTO stripe_customers(owner,customer,first_purchase)
       SELECT owner,?,id FROM purchases WHERE id=? AND owner=? AND checkout=? AND paid IS NOT NULL
       AND NOT EXISTS(SELECT 1 FROM stripe_customers WHERE owner=? AND customer=?)`,
      ).bind(r.customer, o.id, o.owner, r.id, o.owner, r.customer),
    )
  }
  const [saved] = await env.DB.batch(writes)
  if (!saved.meta.changes || r.paid || r.expired) return
  if (!r.url) throw new RequestError(409, 'Stripe is confirming your payment. Check again in a moment.')
  if (new URL(r.url).origin !== 'https://checkout.stripe.com') throw unavailable()
  return r.url
}

// An interrupted creation cannot have handed out a URL before it saved the
// Session ID. Release only those orphaned reservations, never a real Checkout.
async function releaseOrphans(db: D1Database) {
  const now = Date.now()
  await db
    .prepare(
      'UPDATE purchases SET expired=? WHERE checkout IS NULL AND paid IS NULL AND expired IS NULL AND created<?',
    )
    .bind(now, now - 15 * 60_000)
    .run()
}

// Recover even when the browser closes before returning. Only Stripe can attest payment.
export async function settle(env: FundingEnv) {
  if (!env.CHECKOUT) return
  await releaseOrphans(env.DB)
  const orders = await env.DB.prepare(
    openOrders + ' AND p.checkout IS NOT NULL ORDER BY random() LIMIT 8',
  ).all<Order>()
  await Promise.allSettled(orders.results.map((o) => reconcile(env, o)))
}

export async function funding(env: FundingEnv, req: Request, user: User, body: Body): Promise<Funding> {
  if (user.guest) throw new RequestError(403, 'Sign in to create a custom set.')
  const db = env.DB
  const buy = req.method === 'POST'
  if (buy) {
    if (req.headers.get('X-WM-Seat') !== user.id || body.action !== 'checkout')
      throw new RequestError(400, 'Reopen your account to purchase a set.')
    const issue = validateIdea(body.idea)
    if (issue) throw new RequestError(400, issue)
  }
  await throttle(db, req, buy ? 'checkout-start' : 'checkout-status', buy ? 12 : 60)
  if (
    await db
      .prepare(
        "SELECT 1 FROM rooms WHERE json_extract(setup,'$.sponsor.owner')=? AND json_extract(setup,'$.job') IS NOT NULL",
      )
      .bind(user.id)
      .first()
  )
    throw new RequestError(409, 'Your custom set is in progress. Resume it from the main menu.')
  const open = () =>
    db
      .prepare(openOrders + ' AND p.owner=?')
      .bind(user.id)
      .first<Order>()
  const legacy = Number(new URL(req.url).hostname === 'wildmagic.mistystep.io')
  const table = typeof body.table === 'string' && /^[A-Z2-9]{6}$/.test(body.table) ? body.table : ''
  if (buy) await releaseOrphans(db)
  let o = await open()
  const prior = await credit(db, user.id)
  if (buy && !prior && !o) {
    const limit = await slots(env)
    if (!env.CHECKOUT || !limit) throw new RequestError(409, 'Custom orders are paused. Try a free set.')
    await db
      .prepare(
        `INSERT OR IGNORE INTO purchases(id,owner,created,amount,return_table,return_legacy)
      SELECT ?,?,?,?,?,? WHERE (${held}) < ? AND NOT EXISTS
      (SELECT 1 FROM purchases p WHERE owner=? AND ${unspent})
      AND NOT EXISTS (SELECT 1 FROM rooms WHERE json_extract(setup,'$.sponsor.owner')=? AND json_extract(setup,'$.job') IS NOT NULL)`,
      )
      .bind(crypto.randomUUID(), user.id, Date.now(), price, table, legacy, limit, user.id, user.id)
      .run()
    o = await open()
    if (!o) throw new RequestError(409, 'Availability changed. Check your order status.')
  }
  // GET and cron may retrieve a Session, but creating one requires a deliberate POST.
  const url = !prior && o && (buy || o.checkout) ? await reconcile(env, o) : undefined
  if (buy && url && o) {
    if (o.return_legacy !== legacy)
      throw new RequestError(
        409,
        'Resume this checkout on ' + (o.return_legacy ? 'wildmagic' : 'maelstrom') + '.mistystep.io.',
      )
    if (table) {
      // The same pending order may be reopened from a different table. Protect
      // the current host, never a client-selected seat or a non-host player.
      const now = Date.now()
      await db
        .prepare(
          `UPDATE seats SET checkout_until=?, last_seen=? WHERE user_id=? AND code=?
         AND EXISTS (SELECT 1 FROM rooms r WHERE r.code=seats.code AND r.phase='lobby'
           AND json_extract(r.state,'$.host')=seats.user_id AND json_extract(r.setup,'$.studio')=1)`,
        )
        .bind(Math.min(now + 3600000, o.created + 3600000), now, user.id, table)
        .run()
    }
  }
  const operator = !buy && env.operator && (await capacity(env, true))
  const available = !!(prior || (await credit(db, user.id)))
  const ready = available
    ? await capacity(env)
    : !!env.CHECKOUT && ((!!o && !o.checkout && !buy) || !!url || (await capacity(env, true)))
  return {
    available,
    ...(operator && { operator: true }),
    ready,
    pending: !available && !!url,
    ...(buy && !available && url ? { checkout: url } : {}),
  }
}
