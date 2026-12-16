import { Exception } from '@adonisjs/core/exceptions'

/**
 * How a public property identifies and reloads its record, for data layers
 * without model classes (Kysely, Drizzle, raw SQL, an HTTP API...).
 *
 * The snapshot carries only what `key()` returns; on the next request the
 * record is loaded again with `load()`. The browser never sees the other
 * columns and cannot pick another loader or table: both come from the
 * component class.
 */
export interface EntityDefinition<Row = any, Key = any> {
  /** The value that identifies `row`, usually its primary key. */
  key: (row: Row) => Key
  /** Loads one record. `null`/`undefined` means it no longer exists (404). */
  load: (key: Key) => Promise<Row | null | undefined> | Row | null | undefined
  /**
   * Loads several records at once, for properties holding an array. Optional:
   * without it, each record is loaded with `load()`. The order of the result
   * does not matter; records are matched back by `key()`.
   */
  loadMany?: (keys: Key[]) => Promise<Row[]> | Row[]
}

const ENTITIES = Symbol.for('livewire.entities')

type EntityHost = { [ENTITIES]?: Map<string, EntityDefinition> }

/**
 * Declares that a public property holds a record (or an array of records)
 * from `definition`: only its key travels in the snapshot.
 *
 * ```ts
 * class EditCompany extends Component {
 *   @entity({
 *     key: (row: Company) => row.id,
 *     load: (id: number) =>
 *       db.selectFrom('companies').selectAll().where('id', '=', id).executeTakeFirst(),
 *   })
 *   declare company: Company
 * }
 * ```
 *
 * @experimental The API may change in a minor release.
 */
export function entity<Row, Key>(definition: EntityDefinition<Row, Key>) {
  return function (target: object, propertyKey: string) {
    const host = target as EntityHost
    // Own map per class, so a subclass adds to (never edits) its parent's
    if (!Object.prototype.hasOwnProperty.call(host, ENTITIES)) {
      Object.defineProperty(host, ENTITIES, {
        value: new Map(host[ENTITIES] ?? []),
        enumerable: false,
      })
    }
    host[ENTITIES]!.set(propertyKey, definition as EntityDefinition)
  }
}

/** The definition `@entity()` declared for `property` on the component's class. */
export function entityFor(component: unknown, property: string): EntityDefinition | undefined {
  if (!component || typeof component !== 'object') return undefined
  return (component as EntityHost)[ENTITIES]?.get(property)
}

export function isEntityProperty(component: unknown, property: string): boolean {
  return entityFor(component, property) !== undefined
}

/**
 * A record an `@entity()` property pointed to no longer exists. Rendered as a
 * 404, like Lucid's `E_ROW_NOT_FOUND`.
 */
export class EntityNotFoundException extends Exception {
  static status = 404
  static code = 'E_ENTITY_NOT_FOUND'

  constructor(property: string) {
    super(`Livewire: the record for [${property}] no longer exists`)
  }
}
