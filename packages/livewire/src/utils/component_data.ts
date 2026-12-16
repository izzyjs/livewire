/**
 * The variables a component's template sees: its properties, its getters and
 * its methods (bound to the component).
 *
 * Built at render time, so it always reflects the component's current state.
 * The list of names on the prototype chain is computed once per class, and
 * the bound methods once per instance; a render only reads values.
 */

const EXCLUDED = new Set([
  'constructor',
  'render',
  'ctx',
  'view',
  'setId',
  'setName',
  'addDecorator',
  'redirect',
  'setViewPath',
  'dispatch',
  'getListeners',
  'skipRender',
  'skipMount',
  'skipHydrate',
  'js',
  'getDecorators',
  'app',
])

const prototypeNames = new WeakMap<object, readonly string[]>()
const boundMethods = new WeakMap<object, Map<string, { fn: Function; bound: Function }>>()

function namesFor(component: object): readonly string[] {
  const ctor = (component as any).constructor
  const cached = prototypeNames.get(ctor)
  if (cached) return cached

  const names = new Set<string>()
  let prototype = Object.getPrototypeOf(component)
  while (prototype && prototype !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (!EXCLUDED.has(name)) names.add(name)
    }
    prototype = Object.getPrototypeOf(prototype)
  }

  const list = [...names]
  prototypeNames.set(ctor, list)
  return list
}

function bind(component: any, name: string, fn: Function): Function {
  let cache = boundMethods.get(component)
  if (!cache) {
    cache = new Map()
    boundMethods.set(component, cache)
  }

  const hit = cache.get(name)
  if (hit && hit.fn === fn) return hit.bound

  const bound = fn.bind(component)
  cache.set(name, { fn, bound })
  return bound
}

export function componentTemplateData(component: any): Record<string, any> {
  const data: Record<string, any> = {}

  for (const name of namesFor(component)) {
    const value = component[name]
    data[name] = typeof value === 'function' ? bind(component, name, value) : value
  }

  for (const key of Object.keys(component)) {
    const value = component[key]
    // Only exclude methods that start with __ (like __dispatch, __lazyLoad)
    if (key.startsWith('__') && typeof value === 'function') continue
    if (key === 'app' || key === 'ctx') continue
    data[key] = value
  }

  return data
}
