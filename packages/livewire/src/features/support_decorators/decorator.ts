import { type Component } from '../../component.js'
import ComponentHook from '../../component_hook.js'

export abstract class Decorator extends ComponentHook {
  declare component: Component

  /**
   * Class decorators are registered once on a component prototype. They are
   * templates, not lifecycle instances: each component instance must receive
   * its own copy before SupportDecorators binds `component` or a subclass
   * stores request-local state.
   */
  clone(): this {
    return Object.defineProperties(
      Object.create(Object.getPrototypeOf(this)),
      Object.getOwnPropertyDescriptors(this)
    )
  }

  __boot(component: Component): void {
    this.component = component
  }
}
