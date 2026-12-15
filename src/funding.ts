import { balances, type StudioKeys } from './allowance'
import { RequestError, throttle, type Body, type User } from './auth'
import { artMinimum, designMinimum } from './ledger'
import { price } from './price'

export interface FundingEnv extends StudioKeys {
  DB: D1Database
  CHECKOUT?: Fetcher
}
export type Sponsor = { owner: string; purchase?: string; studio?: string }
export type Funding = {
  studio: boolean
  available: boolean
  ready: boolean
  checkout?: string
  pending: boolean
}
type Order = { id: string; checkout: string | null; owner: string }
async function grant(db: D1Database, owner: string) {
  return db
    .prepare('SELECT connection FROM studio_hosts WHERE user_id=?')
    .bind(owner)
    .first<string>('connection')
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
// Count an order exactly once, including the transition from paid to in progress.
// This expression runs inside the checkout INSERT to arbitrate the last slot.
const held = `(SELECT count(*) FROM purchases p WHERE expired IS NULL AND (paid IS NULL OR (${unspent})))+
 (SELECT count(*) FROM rooms WHERE json_extract(setup,'$.job') IS NOT NULL AND json_extract(setup,'$.sponsor') IS NOT NULL)`

async function slots(env: FundingEnv) {
  const { design, art } = await balances(env)
  if (design.status !== 'ready' || art.status !== 'ready') return 0
  return Math.floor(Math.min(design.left / 2.2, art.left / artMinimum))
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
  if (user.guest) throw new RequestError(403, 'Sign in to commission a set.')
  const studio = choice === 'studio' && (await grant(env.DB, user.id))
  const purchase = choice === 'redeem' && (await credit(env.DB, user.id))
  if (!studio && !purchase) throw new RequestError(402, 'Choose a free edition or purchase a custom set.')
  if (!(await capacity(env)))
    throw new RequestError(409, 'The studio is at capacity. Your credit is safe.')
  return studio ? { owner: user.id, studio } : { owner: user.id, purchase: purchase || undefined }
}
export async function hostKeys(env: FundingEnv, s?: Sponsor, code?: string): Promise<StudioKeys> {
  if (!s) return {}
  if (
    (s.studio && (await grant(env.DB, s.owner)) === s.studio) ||
    (s.purchase &&
      code &&
      (await env.DB.prepare(
        `SELECT 1 FROM purchases p JOIN rooms r ON json_extract(r.setup,'$.sponsor.purchase')=p.id
  WHERE p.id=? AND p.owner=? AND p.paid IS NOT NULL AND r.code=?`,
      )
        .bind(s.purchase, s.owner, code)
        .first()))
  )
    return { NEON_KEY: env.NEON_KEY, BELL_STUDIO_KEY: env.BELL_STUDIO_KEY }
  return {}
}

async function reconcile(env: FundingEnv, o: Order, table?: unknown) {
  const unavailable = () =>
    new RequestError(503, 'Checkout is unavailable. Reopen your account to check a payment.')
  if (!env.CHECKOUT) throw unavailable()
  const response = await env.CHECKOUT.fetch('https://checkout.internal/', {
    method: 'POST',
    body: JSON.stringify({
      order: o.id,
      id: o.checkout,
      table: typeof table === 'string' ? table : undefined,
    }),
  })
  if (!response.ok) throw unavailable()
  const r = await response.json<{ id: string; paid: boolean; expired: boolean; url?: string }>()
  if (!r.id || (o.checkout && o.checkout !== r.id)) throw unavailable()
  const now = Date.now()
  await env.DB.prepare(
    `UPDATE purchases SET checkout=?, paid=?, expired=?
 WHERE id=? AND owner=? AND paid IS NULL AND expired IS NULL AND (checkout IS NULL OR checkout=?)`,
  )
    .bind(r.id, r.paid ? now : null, r.expired ? now : null, o.id, o.owner, r.id)
    .run()
  if (!r.paid && !r.expired && r.url && new URL(r.url).origin === 'https://checkout.stripe.com')
    return r.url
}

// Recover even when the browser closes before returning. Only Stripe can attest payment.
export async function settle(env: FundingEnv) {
  if (!env.CHECKOUT) return
  const orders = await env.DB.prepare(
    'SELECT id,owner,checkout FROM purchases WHERE paid IS NULL AND expired IS NULL AND checkout IS NOT NULL ORDER BY random() LIMIT 8',
  ).all<Order>()
  await Promise.allSettled(orders.results.map((o) => reconcile(env, o)))
}

export async function funding(env: FundingEnv, req: Request, user: User, body: Body): Promise<Funding> {
  if (user.guest) throw new RequestError(403, 'Sign in to buy a custom set.')
  const db = env.DB
  const buy = req.method === 'POST'
  if (buy && (req.headers.get('X-WM-Seat') !== user.id || body.action !== 'checkout'))
    throw new RequestError(400, 'Reopen your account to purchase a set.')
  await throttle(db, req, 'checkout', buy ? 12 : 60)
  const studio = !!(await grant(db, user.id))
  if (
    !studio &&
    (await db
      .prepare(
        "SELECT 1 FROM rooms WHERE json_extract(setup,'$.sponsor.owner')=? AND json_extract(setup,'$.job') IS NOT NULL",
      )
      .bind(user.id)
      .first())
  )
    throw new RequestError(409, 'Your custom set is in progress. Resume it from the main menu.')
  const open = () =>
    db
      .prepare(
        'SELECT id,owner,checkout FROM purchases WHERE owner=? AND expired IS NULL AND paid IS NULL',
      )
      .bind(user.id)
      .first<Order>()
  let o = await open()
  const prior = await credit(db, user.id)
  if (buy && !studio && !prior && !o) {
    const limit = await slots(env)
    if (!env.CHECKOUT || !limit) throw new RequestError(409, 'Custom orders are paused. Try a free set.')
    await db
      .prepare(
        `INSERT OR IGNORE INTO purchases(id,owner,created,amount)
      SELECT ?,?,?,? WHERE (${held}) < ? AND NOT EXISTS
      (SELECT 1 FROM purchases p WHERE owner=? AND ${unspent})
      AND NOT EXISTS (SELECT 1 FROM rooms WHERE json_extract(setup,'$.sponsor.owner')=? AND json_extract(setup,'$.job') IS NOT NULL)`,
      )
      .bind(crypto.randomUUID(), user.id, Date.now(), price, limit, user.id, user.id)
      .run()
    o = await open()
    if (!o) throw new RequestError(409, 'Availability changed. Check your order status.')
  }
  const url = o ? await reconcile(env, o, body.table) : undefined
  const available = !!(prior || (await credit(db, user.id)))
  const ready =
    studio || available ? await capacity(env) : !!env.CHECKOUT && (!!url || (await capacity(env, true)))
  return { studio, available, ready, pending: !!url, ...(buy && url ? { checkout: url } : {}) }
}
