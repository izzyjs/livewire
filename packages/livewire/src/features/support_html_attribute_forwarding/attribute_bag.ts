import { stringifyHtmlAttributes } from '../../utils/html.js'

/**
 * PHP parity: Illuminate\View\ComponentAttributeBag (simplified — see
 * design doc's "Não faz" for what's intentionally not replicated: no
 * array/conditional-keys form of class(), no renderIsland wiring).
 */
export class AttributeBag {
  constructor(private attributes: Record<string, any> = {}) {}

  get(name: string, defaultValue: any = null): any {
    return name in this.attributes ? this.attributes[name] : defaultValue
  }

  has(name: string): boolean {
    return name in this.attributes
  }

  /**
   * Merges the child's own default classes with whatever `class` value
   * the parent tag passed (if any), keeping every other attribute as-is.
   */
  class(defaultClasses: string): AttributeBag {
    const passed = this.attributes.class
    const merged = passed ? `${defaultClasses} ${passed}` : defaultClasses
    return new AttributeBag({ ...this.attributes, class: merged })
  }

  /**
   * Fills in `defaults` for any key the parent didn't already pass —
   * existing attributes always win.
   */
  merge(defaults: Record<string, any>): AttributeBag {
    return new AttributeBag({ ...defaults, ...this.attributes })
  }

  toString(): string {
    return stringifyHtmlAttributes(this.attributes)
  }
}
