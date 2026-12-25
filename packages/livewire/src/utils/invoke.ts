/** What a parameter typed as one of these holds comes from the caller, never the container */
const VALUE_TYPES: unknown[] = [String, Number, Boolean, Object, Array, Function, Symbol, Date]

/**
 * Calls a method of a component. With `@inject()`, its class typed parameters
 * come from the container and only the others take the given values, in order:
 * what the browser sends can never stand in for a service. A model is a value
 * too, resolved by `@bind()`.
 */
export async function callWithDependencies(component: any, method: string, values: unknown[] = []) {
  const injections = component.constructor.containerInjections
  if (!injections || !Object.hasOwn(injections, method)) return component[method](...values)

  const resolver = component.ctx?.containerResolver ?? component.app.container.createResolver()
  const remaining = [...values]
  const args: unknown[] = []

  for (const dependency of injections[method].dependencies) {
    const injectable =
      typeof dependency === 'function' &&
      !VALUE_TYPES.includes(dependency) &&
      typeof dependency.findOrFail !== 'function'

    args.push(
      injectable ? await resolver.resolveFor(component.constructor, dependency) : remaining.shift()
    )
  }

  return component[method](...args, ...remaining)
}

/**
 * Asks who is closest to an exception thrown by an action: the component's
 * `exception()`, then the exception's own `handleLivewire()`, as `handle` does
 * in AdonisJS. True when one of them called `stopPropagation()`.
 */
export async function stoppedByOwnHandlers(
  component: any,
  error: any,
  stopPropagation: () => void,
  isStopped: () => boolean
) {
  await component.exception?.(error, stopPropagation)
  if (!isStopped()) await error?.handleLivewire?.(component, stopPropagation)

  return isStopped()
}
