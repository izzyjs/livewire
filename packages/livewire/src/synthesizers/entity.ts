import { Synth } from './synth.js'
import {
  entityFor,
  EntityNotFoundException,
  type EntityDefinition,
} from '../features/support_entities/entity.js'

type EncodedKey = string | number | boolean | null | { bigint: string }

/** Keys go through JSON; `bigint` (common with Drizzle and Kysely) does not. */
function encodeKey(key: unknown): EncodedKey {
  if (typeof key === 'bigint') return { bigint: key.toString() }
  if (key === null || ['string', 'number', 'boolean'].includes(typeof key)) {
    return key as EncodedKey
  }
  throw new Error(`Livewire: an @entity() key must be a string, number or bigint`)
}

function decodeKey(key: EncodedKey): unknown {
  if (key && typeof key === 'object' && typeof key.bigint === 'string') return BigInt(key.bigint)
  return key
}

/** Same key in a Map, whatever its type (`1n` and `'1'` included). */
function mapKey(key: unknown): string {
  return `${typeof key}:${String(key)}`
}

/**
 * Records of `@entity()` properties. Chosen by the property declaration, not
 * by the value: rows from Kysely or Drizzle are plain objects with nothing
 * to match on. Only the key is put in the snapshot; the definition (and so
 * the table and the loader) is looked up on the component class, never taken
 * from the request.
 */
export class EntitySynth extends Synth {
  static key = 'ent'

  static match(_target: any) {
    return false
  }

  get(_target?: any, _key?: string): never {
    throw new Error("Can't access entity properties directly")
  }

  set(_target?: any, _key?: string, _value?: any): never {
    throw new Error("Can't set entity properties directly")
  }

  call(..._args: any[]): never {
    throw new Error("Can't call entity methods directly")
  }

  #definition(): EntityDefinition {
    const definition = entityFor(this.context.component, this.path)
    if (!definition) {
      throw new Error(`Livewire: [${this.path}] is not declared with @entity()`)
    }
    return definition
  }

  async dehydrate(target: any) {
    const definition = this.#definition()
    if (Array.isArray(target)) {
      return [null, { keys: target.map((row) => encodeKey(definition.key(row))) }]
    }
    return [null, { key: encodeKey(definition.key(target)) }]
  }

  async hydrate(_value: any, meta: { key?: EncodedKey; keys?: EncodedKey[] }) {
    const definition = this.#definition()

    if (Array.isArray(meta.keys)) {
      const keys = meta.keys.map(decodeKey)
      if (keys.length === 0) return []

      if (definition.loadMany) {
        const rows = await definition.loadMany(keys)
        const byKey = new Map(rows.map((row) => [mapKey(definition.key(row)), row]))
        return keys.map((key) => {
          const row = byKey.get(mapKey(key))
          if (row === undefined) throw new EntityNotFoundException(this.path)
          return row
        })
      }

      return await Promise.all(keys.map((key) => this.#loadOne(definition, key)))
    }

    return await this.#loadOne(definition, decodeKey(meta.key ?? null))
  }

  async #loadOne(definition: EntityDefinition, key: unknown) {
    const row = await definition.load(key)
    if (row === null || row === undefined) throw new EntityNotFoundException(this.path)
    return row
  }
}
