/*
 * What the Components tab needs to know about a component class: where it is defined, and
 * which properties the browser may not change (`@locked()`) or cannot (`@computed()`).
 */
import { relative } from 'node:path'
import Locked from '../features/support_locked_properties/locked.js'
import Computed from '../features/support_computed/computed.js'

const DECORATORS_KEY = Symbol.for('livewire:decorators')

export interface ComponentMeta {
  name: string
  /** Class file (or single-file `.edge` view), relative to the app root. */
  file: string | null
  locked: string[]
  computed: string[]
}

export interface ComponentSource {
  resolveComponent(name: string): Promise<any>
  componentSource(name: string): string | null
}

export async function componentMeta(
  livewire: ComponentSource,
  appRoot: string,
  name: string
): Promise<ComponentMeta> {
  const source = livewire.componentSource(name)
  const meta: ComponentMeta = {
    name,
    file: source ? relative(appRoot, source).split('\\').join('/') : null,
    locked: [],
    computed: [],
  }
  try {
    const Ctor = await livewire.resolveComponent(name)
    const decorators: unknown[] = Object.hasOwn(Ctor.prototype, DECORATORS_KEY)
      ? Ctor.prototype[DECORATORS_KEY]
      : []
    for (const decorator of decorators) {
      if (decorator instanceof Computed) meta.computed.push(decorator.name)
    }
    // Unlike other decorators, `@locked()` also applies to subclasses
    const locked = new Set<string>()
    for (let proto = Ctor.prototype; proto; proto = Object.getPrototypeOf(proto)) {
      if (!Object.hasOwn(proto, DECORATORS_KEY)) continue
      for (const decorator of proto[DECORATORS_KEY]) {
        if (decorator instanceof Locked) locked.add(decorator.name)
      }
    }
    meta.locked = [...locked]
  } catch {}
  return meta
}
