import { type Component } from '../../component.js'
import ComponentHook from '../../component_hook.js'

export abstract class Decorator extends ComponentHook {
  declare component: Component

  /** Decorated property/method name; undefined for class decorators */
  declare member?: string

  /** Prototype depth of the declaring class; higher overrides lower */
  declare depth?: number

  /** Class decorators have no member and replace each other by class alone */
  get classLevel(): boolean {
    return false
  }

  /**
   * True when the decorator changes what the client does with the method body:
   * a subclass redefining the method without it must not inherit that.
   */
  get dropsOnOverride(): boolean {
    return false
  }

  /**
   * What an ancestor's decorator becomes in a subclass that declares `own`
   * decorators; undefined removes it.
   */
  inheritedBy(subclass: object, own: Decorator[]): Decorator | undefined {
    if (this.member !== undefined && this.dropsOnOverride) {
      if (Object.hasOwn(subclass, this.member)) return undefined
    }

    const replaced =
      (this.member !== undefined || this.classLevel) &&
      own.some((child) => child.constructor === this.constructor && child.member === this.member)

    return replaced ? undefined : this
  }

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
