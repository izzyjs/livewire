import { callWithDependencies, stoppedByOwnHandlers } from '../../utils/invoke.js'
import { recordThrownValidationErrors } from '../../utils/validation_options.js'
import Macroable from '@poppinss/macroable'
import { type Component } from '../../component.js'
import {
  type ComponentConstructor,
  type ComponentEffects,
  type ComponentSnapshot,
} from '../../types.js'
import { ComponentState } from './component_state.js'
import { DataStore, livewireContext } from '../../store.js'
import ComponentContext from '../../component_context.js'
import type ComponentHook from '../../component_hook.js'
import { type HttpContext } from '@adonisjs/core/http'
import Livewire from '../../livewire.js'
import { type ApplicationService, type HttpRouterService } from '@adonisjs/core/types'
import { type Testable } from './testable.js'
import { type MakesAssertions } from './makes_assertions.js'
import { type TestsValidation } from '../support_validation/tests_validation.js'
import { type TestsRedirects } from '../support_redirects/tests_redirects.js'
import edge from 'edge.js'
import { renderTemplate } from '../../request_handler.js'
import Computed from '../support_computed/computed.js'
import { type TestsEvents } from '../support_events/tests_events.js'
import { type TestsJs } from '../support_js_evaluation/tests_js.js'

/**
 * Type helper to convert MakesAssertions methods to return ChainableTest
 */
type ChainableAssertions<T> = {
  [K in keyof T]: T[K] extends (...args: infer Args) => any
    ? (...args: Args) => ChainableTest
    : T[K]
}

/**
 * Chainable promise wrapper for fluent testing API
 * Allows method chaining on asynchronous test operations
 */
export class ChainableTest implements PromiseLike<Testable> {
  constructor(readonly promise: Promise<any>) {
    return new Proxy(this, {
      get: (target, prop, receiver) => {
        const value = Reflect.get(target, prop, receiver)

        // If the property exists on ChainableTest, return it
        if (value !== undefined) {
          return value
        }

        // List of assertion methods that should be chainable
        const assertionMethods = [
          'assertSet',
          'assertNotSet',
          'assertCount',
          'assertSee',
          'assertDontSee',
          'assertSeeHtml',
          'assertDontSeeHtml',
          'assertSeeInOrder',
          'assertDispatched',
          'assertNotDispatched',
          'assertHasErrors',
          'assertHasNoErrors',
          'assertRedirect',
          'assertRedirectContains',
          'assertRedirectToRoute',
          'assertNoRedirect',
          'assertJs',
          'assertNoJs',
        ]

        const isAssertionMethod = assertionMethods.includes(prop as string)

        // For unknown methods, assume they exist on Testable
        // and wrap them to maintain the chain
        return (...args: any[]) => {
          return new ChainableTest(
            target.promise.then((test) => {
              const method = (test as any)[prop]

              if (typeof method !== 'function') {
                throw new Error(`Method '${String(prop)}' does not exist on Testable`)
              }

              const result = method.apply(test, args)

              // For assertion methods, they return 'this' synchronously when in context
              if (isAssertionMethod) {
                return test
              }

              // If the result is a Promise, wait for it and return the test
              if (result && typeof result.then === 'function') {
                return result.then(() => test)
              }

              // Otherwise just return the test for chaining
              return test
            })
          )
        }
      },
    }) as ChainableTest & ChainableAssertions<MakesAssertions>
  }

  then<TResult1 = Testable, TResult2 = never>(
    onfulfilled?: ((value: Testable) => TResult1 | PromiseLike<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.promise.then(onfulfilled, onrejected)
  }

  catch<TResult = never>(
    onrejected?: ((reason: any) => TResult | PromiseLike<TResult>) | undefined | null
  ): PromiseLike<Testable | TResult> {
    return this.promise.catch(onrejected)
  }

  finally(onfinally?: (() => void) | undefined | null): PromiseLike<Testable> {
    return this.promise.finally(onfinally)
  }

  // Chainable mutation methods - these just pass through to the test methods
  mount(...params: any[]): ChainableTest {
    return new ChainableTest(
      this.promise.then(async (test) => {
        const chainable = test.mount(...params)
        await chainable
        return test
      })
    )
  }

  set(propertyName: string, value: any): ChainableTest {
    return new ChainableTest(
      this.promise.then(async (test) => {
        const chainable = test.set(propertyName, value)
        await chainable
        return test
      })
    )
  }

  call(method: string, ...params: any[]): ChainableTest {
    return new ChainableTest(
      this.promise.then(async (test) => {
        const chainable = test.call(method, ...params)
        await chainable
        return test
      })
    )
  }

  toggle(propertyName: string): ChainableTest {
    return new ChainableTest(
      this.promise.then(async (test) => {
        const chainable = test.toggle(propertyName)
        await chainable
        return test
      })
    )
  }

  // Terminal methods that return values (wrapped in promises)
  async get(propertyName: string): Promise<any> {
    const test = await this.promise
    return test.get(propertyName)
  }

  async snapshot(): Promise<ComponentSnapshot> {
    const test = await this.promise
    return test.snapshot()
  }

  async effects(): Promise<ComponentEffects> {
    const test = await this.promise
    return test.effects()
  }

  async html(): Promise<string> {
    const test = await this.promise
    return test.html()
  }

  async instance(): Promise<Component> {
    const test = await this.promise
    return test.instance()
  }
}

// Add interface declaration to extend ChainableTest with MakesAssertions methods
export interface ChainableTest
  extends ChainableAssertions<MakesAssertions>,
    ChainableAssertions<TestsValidation>,
    ChainableAssertions<TestsRedirects>,
    ChainableAssertions<TestsEvents>,
    ChainableAssertions<TestsJs> {}

export class BaseTestable extends Macroable {
  #state: ComponentState
  #dataStore: DataStore
  #componentContext: ComponentContext

  #app: ApplicationService
  #ctx: HttpContext
  // #router: HttpRouterService

  #features: ComponentHook[] = []
  #mountParams: any[] = []

  constructor(
    componentClass: ComponentConstructor,
    app: ApplicationService,
    router: HttpRouterService,
    ctx: HttpContext
  ) {
    super()

    const initialComponent = new componentClass({
      ctx,
      app,
      router,
      id: BaseTestable.#generateId(),
      name: 'test-component',
    })

    // Configure Edge renderer for template compilation
    const renderer = 'clone' in ctx.view ? ctx.view.clone() : edge.createRenderer()
    renderer.share(Livewire.generateComponentData(initialComponent))
    initialComponent.view = renderer

    const initialSnapshot: ComponentSnapshot = {
      data: {},
      memo: {
        id: initialComponent.__id,
        name: initialComponent.__name,
      },
      checksum: '',
    }

    this.#app = app
    this.#ctx = ctx
    // this.#router = router

    this.#state = new ComponentState(initialComponent, initialSnapshot)
    this.#dataStore = new DataStore(BaseTestable.#generateId())
    this.#componentContext = new ComponentContext(initialComponent)

    this.#features.push(...this.#createFeatures(initialComponent))
  }

  get mountParams() {
    return this.#mountParams
  }

  get state(): ComponentState {
    return this.#state
  }

  /**
   * Initialize the component with mount lifecycle
   */
  mount(...params: any[]): ChainableTest {
    const promise = livewireContext.run(
      {
        dataStore: this.#dataStore,
        context: this.#componentContext,
        features: this.#features,
        ctx: this.#ctx,
      },
      () => this.#executeMount(...params)
    )
    return new ChainableTest(promise)
  }

  /**
   * Set a component property value
   */
  set(propertyName: string, value: any): ChainableTest {
    const promise = livewireContext.run(
      {
        dataStore: this.#dataStore,
        context: this.#componentContext,
        features: this.#features,
        ctx: this.#ctx,
      },
      () => this.#executeSet(propertyName, value)
    )
    return new ChainableTest(promise)
  }

  /**
   * Call a component method
   */
  call(method: string, ...params: any[]): ChainableTest {
    const promise = livewireContext.run(
      {
        dataStore: this.#dataStore,
        context: this.#componentContext,
        features: this.#features,
        ctx: this.#ctx,
      },
      () => this.#executeCall(method, ...params)
    )
    return new ChainableTest(promise)
  }

  /**
   * Toggle a boolean property
   */
  toggle(propertyName: string): ChainableTest {
    const promise = livewireContext.run(
      {
        dataStore: this.#dataStore,
        context: this.#componentContext,
        features: this.#features,
        ctx: this.#ctx,
      },
      () => this.#executeToggle(propertyName)
    )
    return new ChainableTest(promise)
  }

  /**
   * Re-render the component without changing any property
   * PHP parity: refresh()
   */
  refresh(): ChainableTest {
    const promise = livewireContext.run(
      {
        dataStore: this.#dataStore,
        context: this.#componentContext,
        features: this.#features,
        ctx: this.#ctx,
      },
      () => this.#executeRefresh()
    )
    return new ChainableTest(promise)
  }

  /**
   * Get a component property value
   */
  get(propertyName: string): any {
    return this.state.get(propertyName)
  }

  /**
   * Get the current component snapshot
   */
  snapshot(): ComponentSnapshot {
    return this.state.getSnapshot()
  }

  /**
   * Get the current component effects
   */
  effects(): ComponentEffects {
    return this.state.getEffects()
  }

  /**
   * Get the rendered HTML
   */
  html(): string {
    return this.state.getHtml()
  }

  /**
   * Get the component instance
   */
  instance(): Component {
    return this.state.getComponent()
  }

  /**
   * Get the component state
   */
  getState(): ComponentState {
    return this.state
  }

  // Private execution methods

  async #executeMount(...params: any[]): Promise<this> {
    this.#mountParams = params

    const component = this.state.getComponent()
    this.#componentContext.mounting = true

    // Call boot and mount hooks on all features
    for (const feature of this.#features) {
      await feature.callBoot()
      await feature.callMount(params[0] || {})
    }

    if (this.hasMethod(component, 'mount')) {
      await callWithDependencies(component, 'mount', params)
    }

    await this.#updateComponentState(component, this.#componentContext)

    // `mounting` must only be true for the mount call itself — production's
    // RequestHandler.mount() builds a fresh, mounting=true context per mount
    // request, while the update path's context defaults to mounting=false.
    // BaseTestable reuses a single #componentContext for its whole lifetime,
    // so it must be reset here or every later .set()/.call()/.toggle()/.refresh()
    // would keep re-triggering mount-only dehydrate effects (e.g. SupportEvents'
    // `listeners` effect).
    this.#componentContext.mounting = false

    return this
  }

  async #executeSet(propertyName: string, value: any): Promise<this> {
    const component = this.state.getComponent() as any

    // Handle nested properties like 'form.name'
    if (propertyName.includes('.')) {
      const parts = propertyName.split('.')
      let target = component
      for (let i = 0; i < parts.length - 1; i++) {
        target = target[parts[i]]
        if (target === undefined) {
          throw new Error(`Property '${parts.slice(0, i + 1).join('.')}' is undefined`)
        }
      }
      target[parts[parts.length - 1]] = value
    } else {
      component[propertyName] = value
    }

    await this.#updateComponentState(component, this.#componentContext)
    return this
  }

  async #executeCall(method: string, ...params: any[]): Promise<this> {
    const component = this.state.getComponent() as any

    if (!this.hasMethod(component, method)) {
      throw new Error(`Method '${method}' does not exist on component`)
    }

    try {
      await callWithDependencies(component, method, params)
    } catch (error: any) {
      // Same as an HTTP request: `validate()` has already filled the error
      // bag before rethrowing, so the action simply ends there and
      // `assertHasErrors()` can inspect the bag.
      let stopped = false
      const stopPropagation = () => {
        stopped = true
      }
      const handled = await stoppedByOwnHandlers(component, error, stopPropagation, () => stopped)
      if (!handled) {
        if (error?.code !== 'E_VALIDATION_ERROR') throw error
        recordThrownValidationErrors(component, error)
      }
    }
    await this.#updateComponentState(component, this.#componentContext)

    return this
  }

  async #executeToggle(propertyName: string): Promise<this> {
    const currentValue = this.get(propertyName)
    return this.#executeSet(propertyName, !currentValue)
  }

  async #executeRefresh(): Promise<this> {
    const component = this.state.getComponent()
    await this.#updateComponentState(component, this.#componentContext)
    return this
  }

  async #updateComponentState(
    component: Component,
    componentContext: ComponentContext
  ): Promise<void> {
    // The "render" hooks, as RequestHandler.render() runs them: features share what the template reads (a
    // @computed() value) before the render, and their callbacks see the HTML after it
    const finish: unknown[] = []
    for (const feature of this.#features) {
      feature.setComponent(component)
      feature.setApp(this.#app)
      finish.push(await feature.callRender(component.view, []))
    }

    // Same rule as a real request: Edge output is never compiled again
    let html = await renderTemplate(component, '', this.#getComponentState(component))

    for (const callback of finish) {
      if (typeof callback === 'function') {
        await callback(html, (newHtml: string) => {
          html = newHtml
        })
      }
    }

    // Production builds a fresh ComponentContext per request, so `effects` always
    // starts empty before dehydrate runs. BaseTestable reuses one #componentContext
    // for its whole lifetime, so without clearing `effects` here, a mount-only key
    // like SupportEvents' `listeners` (gated on `context.mounting`) would stay
    // stuck in `effects` forever after being written once during mount — the
    // `mounting` reset below `#executeMount` would otherwise have no observable
    // effect at all. Cumulative effects (e.g. `dispatched`, `xjs`) are unaffected:
    // their owning features recompute the full value from the (also cumulative)
    // store on every dehydrate pass regardless.
    componentContext.effects = {}

    // Same reasoning applies to `memo`: production builds a fresh ComponentContext
    // per request, so memo entries only ever reflect the current dehydrate pass.
    // Without resetting it here, a key like SupportValidation's `errors` (only
    // written to memo while the error bag is non-empty) would stay stuck at its
    // last non-empty value forever after being written once, even once the live
    // error bag has been cleared by a later call — SnapshotManager.snapshot()
    // supplies defaults for every memo key it needs (e.g. `errors: {}`) and falls
    // back to the persistent per-component store for `children`, so clearing
    // `memo` here does not lose anything a feature can't recompute from scratch.
    componentContext.memo = {}

    // Give every feature a chance to write its effects onto the context before
    // snapshotting, mirroring RequestHandler.trigger('dehydrate', ...) in the real
    // request lifecycle (e.g. SupportJsEvaluation's `xjs` effect, SupportRedirects'
    // `redirect` effect). Without this, effects written by ComponentHook.dehydrate()
    // never surface through Testable's `effects()`/`getEffects()` accessor.
    for (const feature of this.#features) {
      feature.setComponent(component)
      feature.setApp(this.#app)
      await feature.callDehydrate(componentContext)
    }

    const livewire = await component.app.container.make('livewire')
    const snapshot = await livewire.snapshot(component, componentContext)
    const effects = componentContext.effects

    this.state.update(snapshot, effects, html)

    // a real request ends here and the next one builds a new component: its @computed() values start over
    for (const decorator of component.getDecorators()) {
      if (decorator instanceof Computed) decorator.endRequest()
    }
  }

  /**
   * Get component state for template rendering
   */
  #getComponentState(component: Component): Record<string, any> {
    const state: Record<string, any> = {}

    // Get all enumerable properties from the component
    for (const key of Object.keys(component)) {
      if (key.startsWith('_') || key.startsWith('#')) continue
      const value = (component as any)[key]
      if (typeof value !== 'function') {
        state[key] = value
      }
    }

    return state
  }

  #createFeatures(component: Component) {
    return Livewire.FEATURES.map((Feature) => new Feature(component, this.#app))
  }

  hasMethod(obj: any, methodName: string): boolean {
    return typeof obj[methodName] === 'function'
  }

  static #generateId(): string {
    return 'test-' + Math.random().toString(36).substring(2, 11)
  }
}
