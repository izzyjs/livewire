import { type Constructor } from '../../types.js'
import { type BaseComponent } from '../../base_component.js'

/** PHP parity: HandlesHtmlAttributeForwarding trait */
export function HandlesHtmlAttributeForwarding<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    #htmlAttributes: Record<string, any> = {}

    withHtmlAttributes(attributes: Record<string, any>): this {
      this.#htmlAttributes = attributes
      return this
    }

    getHtmlAttributes(): Record<string, any> {
      return this.#htmlAttributes
    }
  }
}
