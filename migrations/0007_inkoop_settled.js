// Inkoop "verrekenen": een inkoopbon is door iemand voorgeschoten en moet worden
// terugbetaald. Met settled markeer je per persoon dat het geld is teruggestort.

export async function up(knex) {
  await knex.schema.alterTable('inkoop', (t) => {
    t.boolean('settled').notNullable().defaultTo(false)
    t.timestamp('settled_at', { useTz: true })
  })
}

export async function down(knex) {
  await knex.schema.alterTable('inkoop', (t) => {
    t.dropColumn('settled')
    t.dropColumn('settled_at')
  })
}
