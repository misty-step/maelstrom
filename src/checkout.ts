// Private service binding only. No public routes, no database or game secrets.
// Only create one fixed-price checkout or inspect that exact order.
import { price } from './price'
const origin = 'https://maelstrom.mistystep.io'
export default {
  async fetch(req: Request, env: { STRIPE_KEY: string }) {
    const { order, id, table } = await req.json<{ order: string; id?: string; table?: string }>()
    if (!/^[a-f0-9-]{36}$/.test(order) || (id && !/^cs_live_[a-zA-Z0-9]+$/.test(id)))
      return new Response(null, { status: 400 })
    const back = origin + '/?' + (table && /^[A-Z2-9]{6}$/.test(table) ? 'table=' + table + '&' : '')
    const body = new URLSearchParams({
      mode: 'payment',
      'payment_method_types[0]': 'card',
      client_reference_id: order,
      'metadata[product]': 'maelstrom-set-v1',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(price),
      'line_items[0][price_data][product_data][name]': 'Maelstrom · One custom draft set',
      'line_items[0][price_data][product_data][description]':
        '120 cards for one new draft environment. Invite up to seven friends. Replay as often as you like.',
      success_url: back + 'purchase=return',
      cancel_url: back + 'purchase=cancel',
    })
    const response = await fetch('https://api.stripe.com/v1/checkout/sessions' + (id ? '/' + id : ''), {
      method: id ? 'GET' : 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + env.STRIPE_KEY,
        ...(id ? {} : { 'Idempotency-Key': 'maelstrom-' + order }),
      },
      body: id ? undefined : body,
    })
    if (!response.ok) return new Response(null, { status: 502 })
    const s = await response.json<{
      id: string
      client_reference_id: string
      mode: string
      amount_total: number
      currency: string
      livemode: boolean
      payment_status: string
      status: string
      url: string
      metadata?: { product?: string }
    }>()
    if (
      s.client_reference_id !== order ||
      !s.livemode ||
      s.mode !== 'payment' ||
      s.amount_total !== price ||
      s.currency !== 'usd' ||
      s.metadata?.product !== 'maelstrom-set-v1' ||
      (id && id !== s.id)
    )
      return new Response(null, { status: 409 })
    return Response.json({
      id: s.id,
      paid: s.status === 'complete' && s.payment_status === 'paid',
      expired: s.status === 'expired',
      url: s.url,
    })
  },
}
