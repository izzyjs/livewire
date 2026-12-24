import { type Decorator } from './decorator.js'
import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'

/**
 * Symbol to store decorators on both prototype (for class decorators)
 * and instance (for runtime-added decorators)
 */
export const DECORATORS_KEY = Symbol.for('livewire:decorators')
const INSTANCE_DECORATORS_KEY = Symbol.for('livewire:instance-decorators')
const CLASS_DECORATOR_INSTANCES_KEY = Symbol.for('livewire:class-decorator-instances')

export function HandlesDecorators<T extends Constructor<BaseComponent>>(Base: T) {
  return class extends Base {
    /**
     * Get all decorators from both prototype chain and instance
     */
    getDecorators(): Decorator[] {
      // Get prototype decorators (set by @computed, @on, etc. decorators)
      // Only get decorators defined on this specific class, not inherited
      const prototypeDecorators: Decorator[] = Object.hasOwn(
        this.constructor.prototype,
        DECORATORS_KEY
      )
        ? (this.constructor.prototype as any)[DECORATORS_KEY]
        : []

      // Decorators registered by TypeScript decorators live on a prototype and
      // therefore are process-wide templates. Clone once per component so
      // `Decorator.__boot()` and any subclass lifecycle state cannot leak into
      // another request for same component class.
      if (!(this as any)[CLASS_DECORATOR_INSTANCES_KEY]) {
        ;(this as any)[CLASS_DECORATOR_INSTANCES_KEY] = prototypeDecorators.map((decorator) =>
          decorator.clone()
        )
      }
      const classDecoratorInstances: Decorator[] = (this as any)[CLASS_DECORATOR_INSTANCES_KEY]

      // Get instance decorators (added at runtime via addDecorator)
      const instanceDecorators: Decorator[] = (this as any)[INSTANCE_DECORATORS_KEY] || []

      return [...classDecoratorInstances, ...instanceDecorators]
    }

    /**
     * Add a decorator - can be called on prototype (during class decoration)
     * or on instance (at runtime)
     */
    addDecorator(decorator: Decorator): void {
      // If called on prototype (during class decoration), store on prototype
      if (this === this.constructor.prototype) {
        const proto = this.constructor.prototype as any
        // Create own property if not exists (don't inherit from parent)
        if (!Object.hasOwn(proto, DECORATORS_KEY)) {
          proto[DECORATORS_KEY] = []
        }
        proto[DECORATORS_KEY].push(decorator)
      } else {
        // Called on instance, store on instance
        if (!(this as any)[INSTANCE_DECORATORS_KEY]) {
          ;(this as any)[INSTANCE_DECORATORS_KEY] = []
        }
        ;(this as any)[INSTANCE_DECORATORS_KEY].push(decorator)
      }
    }
  }
}
