// Billing: links each account to its Mollie customer + recurring subscription so
// the paid plans (Pro/Business) are actually charged. See src/mollie.js and the
// /api/account/subscribe + /webhooks/mollie routes in server.js.
//
//   mollie_customer_id      — Mollie customer (reused across payments), set once.
//   mollie_subscription_id  — the running recurring subscription, null when none.
//   plan_pending            — the plan the account is paying for but that is not
//                             yet confirmed (set when a first payment starts,
//                             cleared when the webhook confirms or it lapses).
//   mollie_first_payment_id — the mandate-establishing first payment, so the
//                             app can re-check it when the customer returns from
//                             checkout even if the webhook has not fired yet.
//   billing_status          — none | pending | active | past_due | canceled.
//                             'canceled' = cancelled but still running until
//                             plan_renews_at (then lazily downgraded to free).
//   plan_renews_at          — end of the current paid period; also the expiry
//                             date for a 'canceled' plan.
//   billing_failures        — consecutive failed recurring charges; at the
//                             threshold the plan is auto-downgraded to free.

export async function up(knex) {
  await knex.schema.alterTable('accounts', (t) => {
    t.text('mollie_customer_id')
    t.text('mollie_subscription_id')
    t.text('plan_pending')
    t.text('mollie_first_payment_id')
    t.text('billing_status').notNullable().defaultTo('none')
    t.timestamp('plan_renews_at', { useTz: true })
    t.integer('billing_failures').notNullable().defaultTo(0)
  })
}

export async function down(knex) {
  await knex.schema.alterTable('accounts', (t) => {
    t.dropColumn('mollie_customer_id')
    t.dropColumn('mollie_subscription_id')
    t.dropColumn('plan_pending')
    t.dropColumn('mollie_first_payment_id')
    t.dropColumn('billing_status')
    t.dropColumn('plan_renews_at')
    t.dropColumn('billing_failures')
  })
}
