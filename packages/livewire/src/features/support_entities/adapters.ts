import type { EntityDefinition } from './entity.js'

/**
 * Ready-made `@entity()` definitions. Neither library is imported: they only
 * call the methods of the `db` object the app passes in, so this package has
 * no runtime dependency on Kysely or Drizzle.
 */

/**
 * Kysely: `@entity(kyselyEntity(db, 'companies'))`.
 *
 * Loads with `selectFrom(table).selectAll().where(keyColumn, '=', key)`, and
 * arrays with a single `where(keyColumn, 'in', keys)`.
 *
 * @experimental The API may change in a minor release.
 */
export function kyselyEntity<Row = any>(
  db: any,
  table: string,
  keyColumn: string = 'id'
): EntityDefinition<Row> {
  return {
    key: (row: any) => row[keyColumn],
    load: (key) => db.selectFrom(table).selectAll().where(keyColumn, '=', key).executeTakeFirst(),
    loadMany: (keys) => db.selectFrom(table).selectAll().where(keyColumn, 'in', keys).execute(),
  }
}

/**
 * Drizzle: `@entity(drizzleEntity(db, companies, 'id', { eq, inArray }))`.
 *
 * `eq` and `inArray` come from the app's own `drizzle-orm`, so the column
 * objects and the operators always belong to the same copy of the library.
 * `inArray` is optional; without it, arrays load one row at a time.
 *
 * @experimental The API may change in a minor release.
 */
export function drizzleEntity<Row = any>(
  db: any,
  table: any,
  key: string,
  operators: { eq: (column: any, value: any) => any; inArray?: (column: any, values: any[]) => any }
): EntityDefinition<Row> {
  const column = table[key]
  if (!column) {
    throw new Error(`Livewire: drizzleEntity() could not find column "${key}" on the table`)
  }

  const definition: EntityDefinition<Row> = {
    key: (row: any) => row[key],
    load: async (value) => {
      const rows = await db.select().from(table).where(operators.eq(column, value)).limit(1)
      return rows[0]
    },
  }

  if (operators.inArray) {
    const inArray = operators.inArray
    definition.loadMany = (values) => db.select().from(table).where(inArray(column, values))
  }

  return definition
}
