/**
 * Rules for what a browser request may touch on a component. Everything in
 * `updates` and `calls` comes straight from the client, without a checksum,
 * so these checks are the only thing standing between a crafted request and
 * the component's internals.
 */

import { isFormProperty } from '../features/support_form_objects/form_decorator.js'
import { isEntityProperty } from '../features/support_entities/entity.js'

/**
 * Path segments that reach an object's prototype. Writing through any of
 * them pollutes every object of that class (or every object, full stop),
 * for the whole process.
 */
const PROTOTYPE_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * Own properties every component carries that are plumbing, not state.
 */
const RESERVED_PROPERTIES = new Set([
  'ctx',
  'app',
  'router',
  'view',
  'viewData',
  'viewPath',
  'bindings',
])

/**
 * Methods the client may call that are not declared by the component class
 * itself: magic actions and the hooks that features answer to.
 */
export const MAGIC_METHODS: ReadonlySet<string> = new Set([
  '__dispatch',
  '__lazyLoad',
  '$refresh',
  '$commit',
  '$set',
  '$toggle',
  '$sync',
  '_startUpload',
  '_finishUpload',
  '_uploadErrored',
  '_removeUpload',
])

/**
 * Lifecycle hooks are public methods, but calling them from the browser
 * would let anyone re-run `mount()` or fake an `updated*()` notification.
 * PHP parity: SupportLifecycleHooks refuses the same names.
 */
const LIFECYCLE_METHOD =
  /^(mount|boot|booted|exception|render|rendering|rendered|placeholder)$|^(hydrate|dehydrate|updating|updated)/

export class UnsafeClientInputException extends Error {
  readonly status = 422

  constructor(message: string) {
    super(message)
    this.name = 'UnsafeClientInputException'
  }
}

export function isPrototypeSegment(segment: string): boolean {
  return PROTOTYPE_SEGMENTS.has(segment)
}

/**
 * Throws when an update path tries to walk into a prototype.
 */
export function assertSafePath(path: string, segments: string[]): void {
  for (const segment of segments) {
    if (isPrototypeSegment(segment)) {
      throw new UnsafeClientInputException(`Livewire: refusing to update [${path}]`)
    }
  }
}

/**
 * One step of a nested write. Only an object can be written into: a primitive
 * would be a 500, and a function reaches what every object shares
 * (`profile.toString.x`). An array takes no index far past its end, which
 * would make a list of any length out of a few bytes of payload.
 */
export function assertWritableKey(
  target: unknown,
  key: string,
  value: unknown,
  path: string,
  maxArrayLength: number
): void {
  const refuse = () => {
    throw new UnsafeClientInputException(`Livewire: [${path}] cannot be updated from the browser`)
  }

  if (target === null || typeof target !== 'object') refuse()
  if (!Array.isArray(target)) return

  const limit = Math.max(target.length, maxArrayLength)
  if (key === 'length') {
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > limit) refuse()
    return
  }

  if (/^\d+$/.test(key) && Number(key) >= Math.max(target.length + 1, maxArrayLength)) refuse()
}

/**
 * Names that are never component state for the browser, whether or not the
 * component currently has a value for them.
 */
export function isReservedProperty(component: object, name: string): boolean {
  if (name.startsWith('__') || isPrototypeSegment(name)) return true
  if (RESERVED_PROPERTIES.has(name)) return true
  // A record is reloaded from its signed key; the browser never writes it
  return isEntityProperty(component, name)
}

/**
 * Whether `name` is component state the client may write: an own, non
 * function property that is not framework plumbing. Accessors on the
 * prototype (`viewPath`, `__id`, ...) are never own properties, so they are
 * out by construction.
 */
export function isClientWritableProperty(component: object, name: string): boolean {
  if (typeof name !== 'string' || name.length === 0) return false
  if (isReservedProperty(component, name)) return false
  // `@form()` declares its property as an accessor on the class prototype,
  // so it is component state without being an own property.
  if (isFormProperty(component, name)) return true
  if (!Object.prototype.hasOwnProperty.call(component, name)) return false
  return typeof (component as any)[name] !== 'function'
}

export function isLifecycleMethod(name: string): boolean {
  return LIFECYCLE_METHOD.test(name)
}

/**
 * Methods declared by the component's own classes, between the concrete
 * class and `stop` (the framework's `Component.prototype`). Framework
 * methods (`setViewPath`, `__setRouter`, `redirect`, ...) live at or below
 * `stop` and are never callable. Cached per class: the prototype chain of a
 * class does not change between requests.
 */
const callableCache = new WeakMap<object, ReadonlySet<string>>()
const frameworkCache = new WeakMap<object, ReadonlySet<string>>()

function frameworkMemberNames(stop: object): ReadonlySet<string> {
  const cached = frameworkCache.get(stop)
  if (cached) return cached

  const names = new Set<string>()
  let prototype: any = stop
  while (prototype && prototype !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(prototype)) names.add(name)
    prototype = Object.getPrototypeOf(prototype)
  }

  frameworkCache.set(stop, names)
  return names
}

export function clientCallableMethods(component: object, stop: object): ReadonlySet<string> {
  const ctor = (component as any).constructor
  const cached = callableCache.get(ctor)
  if (cached) return cached

  const framework = frameworkMemberNames(stop)
  const methods = new Set<string>(MAGIC_METHODS)
  let prototype = Object.getPrototypeOf(component)

  while (prototype && prototype !== stop && prototype !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name === 'constructor') continue
      // An override of framework API (`getListeners`, `render`,
      // `validate`...) is still framework API, not an action
      if (framework.has(name)) continue
      if (name.startsWith('_') || name.startsWith('$')) continue
      if (isLifecycleMethod(name)) continue

      const descriptor = Object.getOwnPropertyDescriptor(prototype, name)
      if (descriptor && typeof descriptor.value === 'function') {
        methods.add(name)
      }
    }

    prototype = Object.getPrototypeOf(prototype)
  }

  callableCache.set(ctor, methods)
  return methods
}

/**
 * Copies a client object onto `target` key by key, skipping prototype keys
 * (`JSON.parse` turns `"__proto__"` into an own key, and assigning it would
 * swap the target's prototype).
 */
export function assignClientObject(target: any, source: Record<string, any>): void {
  for (const key of Object.keys(source)) {
    if (isPrototypeSegment(key) || key.startsWith('__')) continue
    if (typeof target[key] === 'function') continue
    target[key] = source[key]
  }
}
