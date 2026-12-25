import { type Decorator } from './decorator.js'

/**
 * Decorators registered along the prototype chain, parent first. A subclass
 * replaces its ancestors' decorators of the same decorator class for the same
 * member (see Decorator.inheritedBy); repeats within one class are all kept.
 */
export function collectDecorators(prototype: object | null, key: symbol): Decorator[] {
  if (!prototype) return []

  const own: Decorator[] = Object.hasOwn(prototype, key) ? (prototype as any)[key] : []

  let depth = 0
  for (let p = prototype; p; p = Object.getPrototypeOf(p)) depth++
  for (const decorator of own) decorator.depth = depth

  const inherited = collectDecorators(Object.getPrototypeOf(prototype), key).flatMap(
    (parent) => parent.inheritedBy(prototype, own) ?? []
  )

  return [...inherited, ...own]
}

/**
 * The entry declared by the most derived class; the first one on a tie.
 * Runtime-added decorators have no depth and lose to class ones.
 */
export function mostDerived<T extends { depth?: number }>(items: T[]): T | undefined {
  return items.reduce<T | undefined>(
    (best, item) => (!best || (item.depth ?? 0) > (best.depth ?? 0) ? item : best),
    undefined
  )
}
