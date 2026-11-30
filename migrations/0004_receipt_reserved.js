// Reservations: a receipt can be flagged as a reservation ("reservering").
// It enters the normal receipt list as an unpaid receipt tagged reserved, so it
// can be picked up and paid later.

export async function up(knex) {
  await knex.schema.alterTable('receipts', (t) => {
    t.boolean('reserved').notNullable().defaultTo(false)
  })
}

export async function down(knex) {
  await knex.schema.alterTable('receipts', (t) => {
    t.dropColumn('reserved')
  })
}
