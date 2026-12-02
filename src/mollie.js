// ─── Mollie (recurring subscription billing) ───────────────────────────────────
// Thin wrapper around the Mollie API for charging the paid plans (Pro/Business).
// Flow for recurring billing:
//   1. createCustomer()        → a Mollie customer, stored on the account once.
//   2. createFirstPayment()    → a `sequenceType: first` payment. The customer
//      pays once via the returned checkout URL; a successful payment establishes
//      a *mandate* that lets us charge again without the customer present.
//   3. once that payment is `paid` (confirmed via webhook), createSubscription()
//      starts the recurring charge at the plan's interval. Mollie then bills
//      automatically and calls our webhook on every recurring payment.
//   4. cancelSubscription()    → stops future charges (on downgrade to free).
//
// Every call throws an Error with a readable (Dutch) message on failure so the
// route can surface it. Amounts are strings in euros with 2 decimals, the format
// Mollie expects ({ currency: 'EUR', value: '12.00' }).
//
// Docs: https://docs.mollie.com/reference/create-customer
//       https://docs.mollie.com/reference/create-payment
//       https://docs.mollie.com/reference/create-subscription
//       https://docs.mollie.com/payments/recurring

const MOLLIE_API = 'https://api.mollie.com/v2'

export const mollieConfigured = () => !!process.env.MOLLIE_API_KEY

// Shared request helper: JSON in/out, Bearer auth, readable errors.
async function mollie(path, { apiKey, method = 'GET', body } = {}) {
  if (!apiKey) throw new Error('Mollie is niet geconfigureerd')
  let res
  try {
    res = await fetch(`${MOLLIE_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch (err) {
    throw new Error(`Kan Mollie niet bereiken: ${err.message}`)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = data?.detail || data?.title || `Mollie gaf status ${res.status}`
    throw new Error(msg)
  }
  return data
}

// Create a Mollie customer (reused for all of the account's payments).
export async function createCustomer({ apiKey, name, email }) {
  const data = await mollie('/customers', {
    apiKey, method: 'POST',
    body: { name: name || 'Kassa-account', ...(email ? { email } : {}) },
  })
  return { id: data.id, raw: data }
}

// Start a first (mandate-establishing) payment. Returns the checkout URL the
// customer is redirected to, plus the payment id. `metadata` is echoed back on
// the payment so the webhook can tell which account/plan it belongs to.
export async function createFirstPayment({ apiKey, customerId, amount, description, redirectUrl, webhookUrl, metadata }) {
  const data = await mollie('/payments', {
    apiKey, method: 'POST',
    body: {
      amount: { currency: 'EUR', value: amount },
      description,
      redirectUrl,
      ...(webhookUrl ? { webhookUrl } : {}),
      customerId,
      sequenceType: 'first',
      ...(metadata ? { metadata } : {}),
    },
  })
  return { id: data.id, checkoutUrl: data?._links?.checkout?.href || null, status: data.status, raw: data }
}

// Fetch a payment's current status (pending | paid | failed | expired | canceled …)
// and its metadata, so a webhook can act on it.
export async function getPayment({ apiKey, paymentId }) {
  const data = await mollie(`/payments/${encodeURIComponent(paymentId)}`, { apiKey })
  return {
    id: data.id,
    status: data.status,
    sequenceType: data.sequenceType,
    customerId: data.customerId || null,
    subscriptionId: data.subscriptionId || null,
    metadata: data.metadata || {},
    raw: data,
  }
}

// Start a recurring subscription on a customer that already has a valid mandate.
export async function createSubscription({ apiKey, customerId, amount, interval, description, webhookUrl, metadata }) {
  const data = await mollie(`/customers/${encodeURIComponent(customerId)}/subscriptions`, {
    apiKey, method: 'POST',
    body: {
      amount: { currency: 'EUR', value: amount },
      interval,
      description,
      ...(webhookUrl ? { webhookUrl } : {}),
      ...(metadata ? { metadata } : {}),
    },
  })
  return { id: data.id, status: data.status, nextPaymentDate: data.nextPaymentDate || null, raw: data }
}

// Cancel a running subscription (idempotent-ish: a 404/410 is treated as "gone").
export async function cancelSubscription({ apiKey, customerId, subscriptionId }) {
  try {
    await mollie(`/customers/${encodeURIComponent(customerId)}/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      apiKey, method: 'DELETE',
    })
  } catch (err) {
    if (/status 4(04|10)/.test(err.message)) return { alreadyGone: true }
    throw err
  }
  return { alreadyGone: false }
}
