import type { Infer, ConstructableSchema } from '@vinejs/vine/types'

/**
 * Opaque type for validated properties.
 *
 * Brands only the non-null/undefined part of `T`, then unions the plain
 * `null`/`undefined` member back in unbranded — NOT `T & Brand` outright.
 * Under strict null checks, `null` is never assignable to an object type
 * (even one with only optional properties), so `null & Brand` is
 * effectively uninhabited: `HasValidate<string | null> = (string | null)
 * & Brand` collapsed assignability checks down to just the string arm,
 * and rejected a real `string | null` value (e.g. `contact.city` off a
 * Lucid model) with "Type 'null' is not assignable to type 'string &
 * {...}'" — confirmed by reproducing it in isolation before landing this
 * fix, not assumed from reading the definition alone. Keeping `null`
 * itself out of the intersection entirely sidesteps that: a plain
 * `null`/`undefined` value satisfies the unbranded union member directly,
 * no brand-compatibility check ever applies to it.
 */
export type HasValidate<T> =
  | (Exclude<T, null | undefined> & {
      readonly __opaque_type?: 'hasValidate'
      readonly __validated_type?: T
    })
  | Extract<T, null | undefined>

/**
 * Check if a type is any
 */
type IsAny<T> = 0 extends 1 & T ? true : false

/**
 * Reads the `__validated_type` marker straight off `NonNullable<Property>`
 * — not by pattern-matching the whole property type against
 * `HasValidate<infer T>` (that reverse-inference doesn't reliably solve
 * back through `HasValidate`'s union shape once a nullable field is
 * involved; confirmed by reproducing the failure before switching to this
 * simpler direct-property read). `NonNullable` is TypeScript's own
 * distributive null/undefined stripper, so this needs no bespoke
 * "extract the branded member" helper of our own.
 */
export type GetValidatedType<Property> =
  NonNullable<Property> extends { readonly __validated_type?: infer T } ? T : never

/**
 * Check if a type has the HasValidate marker properties
 * This checks if BOTH __opaque_type AND __validated_type are present in the type
 * AND that the type is not 'any' or other invalid types
 */
/**
 * Check if a type is exactly the markers we added (not inherited from base types)
 * This is more strict - checks if __validated_type actually holds the validated type
 *
 * The outer two checks are wrapped in single-element tuples (`[X] extends
 * [Y]`) to defeat conditional-type distribution — `T` is a bare type
 * parameter here, so a naked `T extends Y ? ... : ...` would otherwise
 * distribute per-member for a nullable `HasValidate<string | null>`
 * (itself a union: `(string & Brand) | null`), independently evaluating
 * "is `string & Brand` HasValidate-shaped" and "is `null`
 * HasValidate-shaped" and unioning the two booleans together — `true |
 * false` — instead of the single `true` this whole check is meant to
 * produce. Confirmed by reproducing the distributed `true | false` result
 * in isolation before adding the tuple wrap, not assumed.
 */
type IsHasValidate<T> = [IsAny<T>] extends [true]
  ? false
  : [T] extends [(...args: any[]) => any]
    ? false
    : '__opaque_type' extends keyof NonNullable<T>
      ? '__validated_type' extends keyof NonNullable<T>
        ? GetValidatedType<T> extends
            | string
            | number
            | boolean
            | Date
            | Array<any>
            | null
            | undefined
          ? true // Only allow primitives and simple types
          : false
        : false
      : false

/**
 * Extract properties that have HasValidate type
 */
export type ExtractValidatedProperties<Component> = {
  [Key in keyof Component]: IsHasValidate<Component[Key]> extends true ? Key : never
}[keyof Component]

/**
 * Build a type object with validated properties and their types
 * This is used as the return type for validate() method
 */
export type ValidatedProperties<Component> = {
  [Key in ExtractValidatedProperties<Component>]: GetValidatedType<Component[Key]>
}

/**
 * Infer validation return type from component
 * Prioritizes rules() method return type, falls back to ValidatedProperties
 */
export type InferValidationReturnType<Component> = Component extends {
  rules(): infer TSchema
}
  ? TSchema extends ConstructableSchema<any, any, any>
    ? Infer<TSchema>
    : ValidatedProperties<Component>
  : ValidatedProperties<Component>
