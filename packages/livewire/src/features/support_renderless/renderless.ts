import { findListener } from '../support_events/find_listener.js'
import { Decorator } from '../support_decorators/decorator.js'

export default class Renderless extends Decorator {
  get dropsOnOverride() {
    return true
  }

  constructor(public name?: string) {
    super()
  }

  async call(method?: string, params?: any[]) {
    // Events arrive as '__dispatch'; resolve the listening method like SupportEvents does
    if (method === '__dispatch') {
      const event = params?.[0]
      const listeners = this.component.getListeners()
      method =
        findListener(this.component, event)?.event ??
        (Object.hasOwn(listeners, event) ? listeners[event] : undefined)
    }

    if (this.name && method !== this.name) return
    this.component.skipRender()
  }
}
