import 'reflect-metadata'
import { type Component } from '../component.js'
import { type Decorator } from '../features/support_decorators/decorator.js'
import Computed, { type ComputedOptions } from '../features/support_computed/computed.js'
export type { ComputedOptions }
import On from '../features/support_events/on.js'
import Lazy from '../features/support_lazy_loading/lazy.js'
import Defer from '../features/support_lazy_loading/defer.js'
import Isolate from '../features/support_isolate/isolate.js'
import Js from '../features/support_js/js.js'
import Json from '../features/support_json/json.js'
import Session from '../features/support_session/session.js'
import Transition from '../features/support_transition/transition.js'
import Locked from '../features/support_locked_properties/locked.js'
import Modelable from '../features/support_models/modelable.js'
import Layout from '../features/support_page_components/layout.js'
import Title from '../features/support_page_components/title.js'
import Url from '../features/support_query_string/url.js'
import Renderless from '../features/support_renderless/renderless.js'
import Validate from '../features/support_validation/validate.js'
import type { HasValidate } from '../features/support_validation/types.js'
import type { ConstructableSchema, Infer } from '@vinejs/vine/types'

import Reactive from '../features/support_reactive_props/reactive.js'
import Async from '../features/support_async/async.js'

// Re-export form decorator from support_form_objects
export { form } from '../features/support_form_objects/form_decorator.js'
export { entity } from '../features/support_entities/entity.js'

function addMember(target: Component, member: string, decorator: Decorator) {
  decorator.member = member
  target.addDecorator(decorator)
}

export function title(value: string) {
  return function (constructor: typeof Component) {
    constructor.prototype.addDecorator(new Title(value))
  }
}

export function layout(name: string = 'main', props: Record<string, any> = {}) {
  return function (constructor: typeof Component) {
    constructor.prototype.addDecorator(new Layout(name, props))
  }
}

export function lazy(shouldIsolate: boolean = true, options?: { bundle?: boolean }) {
  return function (constructor: typeof Component) {
    constructor.prototype.addDecorator(new Lazy(shouldIsolate, options?.bundle))
  }
}

/**
 * Like `@lazy()`, but the component's placeholder is swapped for the real
 * render immediately after the initial page load finishes — not when it
 * scrolls into the viewport. Use `@lazy()` for below-the-fold content,
 * `@defer()` for above-the-fold content that's just slow to compute.
 */
export function defer(shouldIsolate: boolean = true, options?: { bundle?: boolean }) {
  return function (constructor: typeof Component) {
    constructor.prototype.addDecorator(new Defer(shouldIsolate, options?.bundle))
  }
}

/**
 * Prevents this component's update requests from bundling with sibling
 * components updating in the same tick — it always gets its own solo
 * request. Trades a bit more network overhead for components with slow
 * actions, independent polling, or listeners that shouldn't be blocked
 * waiting on someone else's update.
 */
export function isolate() {
  return function (constructor: typeof Component) {
    constructor.prototype.addDecorator(new Isolate())
  }
}

/**
 * Marks a method as client-only: it never runs on the server. Its source
 * is shipped to the browser and registered on `$wire.$js`, so
 * `$wire.methodName()` calls run entirely client-side with `$wire`/`$js`
 * in scope - no request round-trip. The method body must be
 * self-contained JS; it can't touch the database, this.someOtherMethod(),
 * or anything else that only exists on the server.
 *
 * @example
 * ```typescript
 * class ContactForm extends Component {
 *   @js()
 *   resetForm() {
 *     $wire.name = ''
 *     $wire.email = ''
 *   }
 * }
 * ```
 */
export function js() {
  return function (target: Component, propertyKey: string, descriptor?: PropertyDescriptor) {
    // Fields and getters have no function here to ship
    if (typeof descriptor?.value !== 'function') {
      throw new Error(
        `@js() can only decorate a method: "${propertyKey}" on ${target.constructor.name} is not one.`
      )
    }
    addMember(target, propertyKey, new Js(propertyKey, descriptor.value))
  }
}

/**
 * Marks a server action as a JSON endpoint: its return value resolves
 * directly on `$wire.methodName()` instead of triggering a re-render, and
 * it runs outside the request queue (like `@async()`). Use for actions
 * whose only purpose is fetching/computing data the client wants back,
 * with no UI update of its own.
 *
 * @example
 * ```typescript
 * class Search extends Component {
 *   @json()
 *   async search(query: string) {
 *     return Post.query().where('title', 'like', `%${query}%`).limit(10)
 *   }
 * }
 * ```
 * ```js
 * let results = await $wire.search('adonis')
 * ```
 */
export function json() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Json(propertyKey))
  }
}

/**
 * Persists a property's value in the user's session across requests -
 * private per-user state, unlike `@url()`'s query-string persistence.
 * Hydrated from the session on mount if a value is already stored;
 * written back on every update.
 *
 * @param key - Optional custom session key. Defaults to
 *   `${componentName}.${propertyName}`. Supports `{otherProperty}`
 *   placeholders, resolved against the component's own properties.
 *
 * @example
 * ```typescript
 * class PostFilters extends Component {
 *   @session()
 *   declare sortBy: string
 *
 *   @session('search-{authorId}')
 *   declare query: string
 * }
 * ```
 */
export function session(key?: string) {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Session(propertyKey, key ?? null))
  }
}

/**
 * Configures the browser View Transition used for the DOM morph that
 * follows this action - a `type` (matched against `wire:transition`'s
 * own `types` on the animated element) or `skip: true` for an instant
 * update with no animation at all. Only has any visible effect on
 * elements marked `wire:transition` in the template; see
 * docs/attribute-transition.md.
 *
 * @example
 * ```typescript
 * class Wizard extends Component {
 *   @transition({ type: 'forward' })
 *   next() {
 *     this.step++
 *   }
 *
 *   @transition({ skip: true })
 *   jumpToStep(step: number) {
 *     this.step = step
 *   }
 * }
 * ```
 */
export function transition(options?: { type?: string; skip?: boolean }) {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Transition(propertyKey, options?.type, options?.skip))
  }
}

export function computed(nameOrOptions?: string | ComputedOptions, options?: ComputedOptions) {
  return function (target: Component, propertyKey: string, _descriptor?: PropertyDescriptor) {
    let name = propertyKey
    let opts: ComputedOptions = {}

    if (typeof nameOrOptions === 'string') {
      name = nameOrOptions
      if (options && typeof options === 'object') {
        opts = { ...options }
      }
    } else if (nameOrOptions && typeof nameOrOptions === 'object') {
      opts = { ...nameOrOptions }
      if (opts.name) {
        name = opts.name
      }
    }

    addMember(target, propertyKey, new Computed(name, propertyKey, opts))
  }
}

export function on(name?: string) {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new On(name || propertyKey, propertyKey))
  }
}

export function modelable() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Modelable('wire:model', propertyKey))
  }
}

export function locked() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Locked(propertyKey))
  }
}

export function reactive() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Reactive(propertyKey))
  }
}

export function url(
  as: string | null = null,
  options?: { history?: boolean; keep?: boolean; except?: string[]; nullable?: boolean }
) {
  return function (target: Component, propertyKey: string) {
    addMember(
      target,
      propertyKey,
      new Url(propertyKey, as, options?.history, options?.keep, options?.except, options?.nullable)
    )
  }
}

export function bind() {
  return function (target: Component, propertyKey: string, descriptor: PropertyDescriptor) {
    const methodParams = Reflect.getMetadata('design:paramtypes', target, propertyKey)

    if (!methodParams) {
      return
    }

    const functionString = descriptor.value.toString()
    const match = functionString.match(/\(([^)]*)\)/)
    if (!match || !match[1]) {
      return
    }

    const args = match[1].split(',').map((param: any) => param.trim())

    const parentBindings: any = target['bindings']

    if (!target.hasOwnProperty('bindings')) {
      Object.defineProperty(target, 'bindings', {
        value: parentBindings ? Object.assign({}, parentBindings) : {},
      })
    }

    // A fresh array: the copy above is shallow and the parent's must not grow
    target['bindings'][propertyKey] = methodParams.map((param: any, index: number) => ({
      name: args[index],
      type: param,
    }))
  }
}

export function renderless() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Renderless(propertyKey))
  }
}

/**
 * Marks an action method as safe to run outside the normal request queue
 * (parallel, non-blocking). Only use on methods that perform pure side
 * effects — never on actions that mutate state reflected in the UI, since
 * async responses can arrive out of order. See docs/attribute-async.md.
 *
 * @example
 * ```typescript
 * class Post extends Component {
 *   @async()
 *   logView() {
 *     // fire-and-forget, doesn't touch UI-visible state
 *   }
 * }
 * ```
 */
export function async() {
  return function (target: Component, propertyKey: string) {
    addMember(target, propertyKey, new Async(propertyKey))
  }
}

/**
 * Validate decorator for properties
 *
 * Stores a schema factory function that will be called when building
 * the validation schema from decorators.
 *
 * The schema factory function is called when building the validation schema.
 *
 * @param schemaFactory - Function that returns a Vine.js schema for this property
 * @param options - Optional configuration (onUpdate: whether to validate on property update)
 *
 * @example
 * ```typescript
 * class MyComponent extends Component {
 *   @validate(() => vine.string().minLength(3))
 *   declare name: HasValidate<string>
 *
 *   @validate(() => vine.string().email(), { onUpdate: false })
 *   declare email: HasValidate<string>
 * }
 * ```
 */
export function validate<TSchema extends ConstructableSchema<any, any, any>>(
  schemaFactory: () => TSchema,
  options?: { onUpdate?: boolean }
): <TKey extends string>(
  target: { [K in TKey]: HasValidate<Infer<TSchema>> },
  propertyKey: TKey
) => void {
  return function (target: Component, propertyKey: string) {
    addMember(
      target,
      propertyKey,
      new Validate(propertyKey, schemaFactory, options?.onUpdate ?? true)
    )
  } as any
}
