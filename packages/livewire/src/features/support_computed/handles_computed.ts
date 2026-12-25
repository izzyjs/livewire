import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'
import Computed from './computed.js'
import { mostDerived } from '../support_decorators/collect_decorators.js'

export function HandlesComputed<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    /**
     * Clear / forget cached computed property value.
     * Throws an error if the specified property is not a @computed property.
     */
    async forgetComputed(...names: (string | string[])[]): Promise<void> {
      const flattened = names.flat()
      const decorators = (this as any).getDecorators ? (this as any).getDecorators() : []

      if (flattened.length === 0) {
        for (const dec of decorators) {
          if (dec instanceof Computed || dec.constructor?.name === 'Computed') {
            await dec.clearCache()
          }
        }
        return
      }

      for (const name of flattened) {
        const computedDec = mostDerived<Computed>(
          decorators.filter(
            (d: any) =>
              (d instanceof Computed || d.constructor?.name === 'Computed') &&
              (d.name === name || d.method === name)
          )
        )

        if (!computedDec) {
          const compName = (this as any).__name ?? this.constructor.name
          throw new Error(
            `Cannot forget computed property "${name}": "${name}" is not a @computed property on component "${compName}".`
          )
        }

        await computedDec.clearCache()
      }
    }

    /**
     * Alias for forgetComputed.
     */
    async clearComputed(...names: (string | string[])[]): Promise<void> {
      return this.forgetComputed(...names)
    }
  }
}
