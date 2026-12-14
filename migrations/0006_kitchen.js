// Kitchen display ("keukenscherm"): a live board of incoming orders for the
// kitchen and packing station (Business plan). Each receipt moves through
// kitchen_status new → ready → done, and each line can be ticked prepared.

export async function up(knex) {
  await knex.schema.alterTable('receipts', (t) => {
    // new = net binnen (keuken maakt), ready = klaar (inpakstation), done = afgehaald
    t.text('kitchen_status').notNullable().defaultTo('new')
  })
  await knex.schema.alterTable('receipt_items', (t) => {
    t.boolean('prepared').notNullable().defaultTo(false)
  })
}

export async function down(knex) {
  await knex.schema.alterTable('receipt_items', (t) => {
    t.dropColumn('prepared')
  })
  await knex.schema.alterTable('receipts', (t) => {
    t.dropColumn('kitchen_status')
  })
}
