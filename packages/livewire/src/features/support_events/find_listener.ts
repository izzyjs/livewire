import { store } from '../../store.js'
import { type Component } from '../../component.js'
import { mostDerived } from '../support_decorators/collect_decorators.js'

/** The @on listener that handles an event: a subclass overrides its ancestors. */
export function findListener(component: Component, event: string) {
  const listeners: { name: string; event: string; depth?: number }[] =
    store(component).get('listeners')

  return mostDerived(listeners.filter((listener) => listener.name === event))
}
