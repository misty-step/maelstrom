import assert from 'node:assert/strict'
import test from 'node:test'
import checkout from '../src/checkout'

test('Stripe Checkout saves a card only with permission and asks again for every new set', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  const order = crypto.randomUUID()
  const created = Date.now()
  const id = 'cs_live_example'
  const customer = 'cus_example'
  const paid = {
    id,
    mode: 'payment',
    amount_total: 1500,
    currency: 'usd',
    client_reference_id: order,
    metadata: { product: 'maelstrom-set-v2' },
    livemode: true,
    status: 'complete',
    payment_status: 'paid',
    customer,
  }
  let result: object = paid
  const calls: { path: string; method: string; form?: URLSearchParams; headers: Headers }[] = []
  globalThis.fetch = async (url, init) => {
    calls.push({
      path: String(url),
      method: init?.method ?? '',
      form: init?.body as URLSearchParams | undefined,
      headers: new Headers(init?.headers),
    })
    return Response.json(result)
  }
  const send = (body: object) =>
    checkout.fetch(
      new Request('https://checkout.internal/', {
        method: 'POST',
        body: JSON.stringify({ order, created, ...body }),
      }),
      { STRIPE_KEY: 'mock' },
    )
  const first = await send({ table: 'ABC234' })
  assert.equal(first.status, 200)
  assert.deepEqual(await first.json(), { id, paid: true, expired: false, url: null, customer })
  const initial = calls[0]
  assert.equal(initial.path, 'https://api.stripe.com/v1/checkout/sessions')
  assert.equal(initial.method, 'POST')
  assert.equal(initial.headers.get('idempotency-key'), 'maelstrom-set-v2-' + order)
  const form = initial.form!
  assert.equal(form.get('customer_creation'), 'always')
  assert.equal(form.has('customer'), false)
  assert.equal(form.get('saved_payment_method_options[payment_method_save]'), 'enabled')
  assert.equal(form.get('mode'), 'payment')
  assert.equal(form.get('branding_settings[display_name]'), 'Maelstrom')
  assert.equal(form.get('adaptive_pricing[enabled]'), 'false')
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), '1500')
  assert.equal(form.get('line_items[0][price_data][currency]'), 'usd')
  assert.equal(form.get('line_items[0][quantity]'), '1')
  assert.equal(initial.headers.get('stripe-version'), '2026-11-18.endive')
  assert.equal(form.get('allowed_payment_method_types[0]'), 'card')
  assert.equal(form.has('payment_method_types[0]'), false)
  assert.equal(form.get('success_url'), 'https://maelstrom.mistystep.io/?table=ABC234&purchase=return')
  assert.equal(form.get('cancel_url'), 'https://maelstrom.mistystep.io/?table=ABC234&purchase=cancel')
  assert.equal(form.get('expires_at'), String(Math.floor(created / 1000) + 3600))
  assert.doesNotMatch(String(form), /setup_future_usage|off_session|subscription/)
  const next = await send({ customer, table: 'https://other.invalid/' })
  assert.equal(next.status, 200)
  const returning = calls[1].form!
  assert.equal(returning.get('customer'), customer)
  assert.equal(returning.has('customer_creation'), false)
  assert.equal(returning.get('saved_payment_method_options[payment_method_remove]'), 'enabled')
  assert.equal(returning.get('saved_payment_method_options[payment_method_save]'), 'enabled')
  assert.equal(returning.get('success_url'), 'https://maelstrom.mistystep.io/?purchase=return')
  assert.doesNotMatch(String(returning), /setup_future_usage|off_session|subscription/)

  // An existing session can only be checked. A client-side redirect is never a receipt.
  await send({ id, customer })
  assert.equal(calls[2].path, 'https://api.stripe.com/v1/checkout/sessions/' + id)
  assert.equal(calls[2].method, 'GET')
  assert.equal(calls[2].headers.has('idempotency-key'), false)
  assert.equal(calls[2].form, undefined)
  assert.equal((await send({ customer: 'other' })).status, 400)
  assert.equal((await send({ id: 'cs_test_example' })).status, 400)
  assert.equal(calls.length, 3)
  for (const changed of [
    { id: 'cs_live_other' },
    { amount_total: 1499 },
    { mode: 'setup' },
    { livemode: false },
    { currency: 'eur' },
    { client_reference_id: crypto.randomUUID() },
    { metadata: {} },
    { customer: 'cus_someoneelse' },
    { customer: null },
  ]) {
    result = { ...paid, ...changed }
    assert.equal((await send({ id, customer })).status, 409)
  }
  result = { ...paid, customer: null }
  assert.equal((await send({ id })).status, 409)
  result = { ...paid, payment_status: 'unpaid' }
  assert.deepEqual(await (await send({ id })).json(), { id, paid: false, expired: false, url: null })

  result = paid
  await send({ legacy: true })
  assert.equal(calls.at(-1)?.form?.get('cancel_url'), 'https://wildmagic.mistystep.io/?purchase=cancel')
  await send({ legacy: 'https://other.invalid' })
  assert.equal(calls.at(-1)?.form?.get('success_url'), 'https://maelstrom.mistystep.io/?purchase=return')
  // A live v1 payment can still settle. It cannot bind a new saved payment method.
  result = { ...paid, metadata: { product: 'maelstrom-set-v1' }, customer: null }
  assert.equal((await send({ id })).status, 409)
  assert.deepEqual(await (await send({ id, created: undefined })).json(), {
    id,
    paid: true,
    expired: false,
    url: null,
  })
})
