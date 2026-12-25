import { callWithDependencies } from '../../utils/invoke.js'
import ComponentHook from '../../component_hook.js'
import { store } from '../../store.js'

export class SupportEvents extends ComponentHook {
  async call(
    method: string,
    params: any[],
    _returnEarly?: (value?: any) => void | boolean,
    _metadata?: any,
    _componentContext?: any
  ) {
    if (method === '__dispatch') {
      let [name, args] = params
      let ev = store(this.component)
        .get('listeners')
        .find((l) => l.name === name)

      if (ev && typeof this.component[ev.event] === 'function') {
        await callWithDependencies(this.component, ev.event, [args])
      }

      const listeners = this.component.getListeners()
      // `name` comes from the browser: only an own key of the listener map
      // counts, never something inherited like `constructor`
      if (!Object.prototype.hasOwnProperty.call(listeners, name)) return

      const ev2 = listeners[name]
      if (typeof this.component[ev2] !== 'function') return

      await callWithDependencies(this.component, ev2, [args])
    }
  }

  async dehydrate(context) {
    const s = store(this.component)

    if (context.mounting) {
      const listeners = [
        ...new Set([
          ...Object.keys(this.component.getListeners()),
          ...s.get('listeners').map((l) => l.name),
        ]),
      ]

      if (listeners.length > 0) {
        context.addEffect('listeners', listeners)
      }
    }

    if (s.has('dispatched')) {
      context.addEffect('dispatched', store(this.component).get('dispatched'))
    }

    if (s.has('transmitted')) {
      context.addEffect('transmitted', store(this.component).get('transmitted'))
    }
  }
}
