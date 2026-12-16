// Private service binding only. The browser cannot choose the order, price,
// customer, return host or charge an attached card without a new Checkout.
import { price } from './price'

const sessionID = /^cs_live_[a-zA-Z0-9]+$/
const customerID = /^cus_[a-zA-Z0-9]+$/

type Order = {
  order: string
  id?: string | null
  table?: string
  legacy?: boolean
  // Omitted for checkout sessions started by the previous release.
  created?: number
  customer?: string
}

export default {
  async fetch(req: Request, env: { STRIPE_KEY: string }) {
    const { order, id, table, created, customer, legacy } = await req.json<Order>()
    const current = created !== undefined
    if (
      !/^[a-f0-9-]{36}$/.test(order) ||
      (id != null && !sessionID.test(id)) ||
      (current && !Number.isSafeInteger(created)) ||
      (customer != null && (!current || !customerID.test(customer)))
    )
      return new Response(null, { status: 400 })
    const origin =
      current && legacy === true ? 'https://wildmagic.mistystep.io' : 'https://maelstrom.mistystep.io'
    const back = origin + '/?' + (table && /^[A-Z2-9]{6}$/.test(table) ? 'table=' + table + '&' : '')
    const product = current ? 'maelstrom-set-v2' : 'maelstrom-set-v1'
    const body = new URLSearchParams({
      mode: 'payment',
      [current ? 'allowed_payment_method_types[0]' : 'payment_method_types[0]']: 'card',
      client_reference_id: order,
      'metadata[product]': product,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(price),
      'line_items[0][price_data][product_data][name]': 'Maelstrom · One custom draft set',
      'line_items[0][price_data][product_data][description]':
        '120 cards for one new draft environment. Invite up to seven friends. Replay as often as you like.',
      success_url: back + 'purchase=return',
      cancel_url: back + 'purchase=cancel',
    })
    if (current) {
      // Match the amount shown in the editor even when a host travels.
      // Apply the game identity here without rebranding the shared Stripe account.
      body.set('adaptive_pricing[enabled]', 'false')
      body.set('branding_settings[display_name]', 'Maelstrom')
      body.set('branding_settings[background_color]', '#0c1e2b')
      body.set('branding_settings[button_color]', '#e4b66d')
      // Checkout asks for consent to save. Never set setup_future_usage or
      // issue an off-session charge. Reuse only this player's Stripe Customer.
      body.set('saved_payment_method_options[payment_method_save]', 'enabled')
      if (customer) {
        body.set('customer', customer)
        body.set('saved_payment_method_options[payment_method_remove]', 'enabled')
      } else {
        body.set('customer_creation', 'always')
      }
      body.set('expires_at', String(Math.floor(created / 1000) + 3600))
    }
    const response = await fetch('https://api.stripe.com/v1/checkout/sessions' + (id ? '/' + id : ''), {
      method: id ? 'GET' : 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + env.STRIPE_KEY,
        ...(current ? { 'Stripe-Version': '2026-11-18.endive' } : {}),
        ...(id ? {} : { 'Idempotency-Key': (current ? 'maelstrom-set-v2-' : 'maelstrom-') + order }),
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
      url: string | null
      customer: string | null
      metadata?: { product?: string }
    }>()
    const paid = s.status === 'complete' && s.payment_status === 'paid'
    if (
      !sessionID.test(s.id) ||
      s.client_reference_id !== order ||
      s.livemode !== true ||
      s.mode !== 'payment' ||
      s.amount_total !== price ||
      s.currency !== 'usd' ||
      s.metadata?.product !== product ||
      (id && id !== s.id) ||
      (customer && s.customer !== customer) ||
      (current && paid && !customerID.test(s.customer ?? ''))
    )
      return new Response(null, { status: 409 })
    return Response.json({
      id: s.id,
      paid,
      expired: s.status === 'expired',
      url: s.status === 'open' ? s.url : null,
      ...(current && paid ? { customer: s.customer } : {}),
    })
  },
}
