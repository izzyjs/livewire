import { type Decorator } from './decorator.js'

/**
 * Decorators registered along the prototype chain, parent first. A subclass
 * replaces its ancestors' decorators of the same decorator class for the same
 * member; repeated decorators within one class are all kept.
 */
export function collectDecorators(prototype: object | null, key: symbol): Decorator[] {
  if (!prototype) return []

  const inherited = collectDecorators(Object.getPrototypeOf(prototype), key)
  if (!Object.hasOwn(prototype, key)) return inherited

  const own: Decorator[] = (prototype as any)[key]

  let depth = 0
  for (let p = prototype; p; p = Object.getPrototypeOf(p)) depth++
  for (const decorator of own) decorator.depth = depth

  return [
    ...inherited.filter(
      (parent) =>
        !own.some(
          (child) => child.constructor === parent.constructor && child.member === parent.member
        )
    ),
    ...own,
  ]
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
