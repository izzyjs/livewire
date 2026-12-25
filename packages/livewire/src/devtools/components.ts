/*
 * What the Components tab needs to know about a component class: where it is defined, and
 * which properties the browser may not change (`@locked()`) or cannot (`@computed()`).
 */
import { relative } from 'node:path'
import Locked from '../features/support_locked_properties/locked.js'
import Computed from '../features/support_computed/computed.js'

import { collectDecorators } from '../features/support_decorators/collect_decorators.js'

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
    const locked = new Set<string>()
    for (const decorator of collectDecorators(Ctor.prototype, DECORATORS_KEY)) {
      if (decorator instanceof Computed) meta.computed.push(decorator.name)
      if (decorator instanceof Locked) locked.add(decorator.name)
    }
    meta.locked = [...locked]
  } catch {}
  return meta
}
