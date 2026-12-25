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
      method = findListener(this.component, event)?.event ?? this.component.getListeners()[event]
    }

    if (this.name && method !== this.name) return
    this.component.skipRender()
  }
}
