/**
 * Development-only check for database rows sitting in public properties.
 *
 * Everything in a public property is written into the page (`wire:snapshot`)
 * for anyone to read. A row from Kysely, Drizzle or `serialize()` put there
 * as is takes every selected column with it, password hashes and tokens
 * included. Lucid models and `@entity()` properties only send their key.
 */

const SENSITIVE =
  /(^|_)(password|passwd|pwd|secret|token|api_?key|hash|salt|otp|ssn|cpf|cvv|card_number)($|_)/

const ROW_ID = /^(id|uuid)$|_id$/

/** `secretToken` → `secret_token`, so both styles match the same names. */
function snake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/**
 * The sensitive-looking fields of `value` when it looks like a row (or an
 * array of rows): it must have an id-like field, so a login form's
 * `{ email, password }` is not reported. Only keys are read, never values.
 */
export function sensitiveRowFields(value: unknown): string[] {
  const row = Array.isArray(value) ? value[0] : value
  if (!isPlainObject(row)) return []

  const keys = Object.keys(row)
  if (!keys.some((key) => ROW_ID.test(snake(key)))) return []
  return keys.filter((key) => SENSITIVE.test(snake(key)))
}

const warned = new Set<string>()

export function warnSensitiveRowOnce(
  componentName: string,
  property: string,
  fields: string[],
  warn: (message: string) => void = console.warn
) {
  const id = `${componentName}.${property}`
  if (warned.has(id)) return
  warned.add(id)
  warn(
    `Livewire: [${id}] sends a database row to the browser, including [${fields.join(', ')}]. ` +
      `Public properties are written into the page. Use @entity() to send only its key, ` +
      `select fewer columns, or keep it out of public properties.`
  )
}
