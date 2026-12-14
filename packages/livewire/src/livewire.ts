import { type ApplicationService, type HttpRouterService } from '@adonisjs/core/types'
import { type HttpContext } from '@adonisjs/core/http'
import { type Component } from './component.js'
import type ComponentContext from './component_context.js'
import { getLivewireContext } from './store.js'
import { Checksum } from './checksum.js'
import { Secret } from '@adonisjs/core/helpers'
import type { Config } from './define_config.js'
import edge from 'edge.js'
import { type Synth } from '../index.js'
import { ComponentRegistry } from './component_registry.js'
import { SnapshotManager } from './snapshot_manager.js'
import { RequestHandler } from './request_handler.js'
import debug from './debug.js'
import type {
  ComponentSnapshot,
  ComponentCall,
  MountOptions,
  ComponentHookConstructor,
  ComponentConstructor,
} from './types.js'
import { Testable } from './features/support_testing/testable.js'
import { ChainableTest } from './features/support_testing/base_testable.js'
import { SupportLazyLoading } from './features/support_lazy_loading/support_lazy_loading.js'
import { SupportScriptsAndAssets } from './features/support_scripts_and_assets/support_scripts_and_assets.js'
import { SupportStyles } from './features/support_styles/support_styles.js'
import { HttpContextFactory } from '@adonisjs/http-server/factories'
import { insertAttributesIntoHtmlRoot as insertAttributesIntoHtml } from './utils/html.js'
import { ModelSynth } from './synthesizers/model.js'

export default class Livewire {
  app: ApplicationService
  router: HttpRouterService
  config: Config
  checksum: Checksum
  #registry: ComponentRegistry
  #snapshotManager: SnapshotManager
  #requestHandler: RequestHandler
  static FEATURES: ComponentHookConstructor[] = []
  static PROPERTY_SYNTHESIZERS: Array<typeof Synth> = []

  /**
   * Testing state - query params to pass to test context
   */
  #queryParamsForTesting: Record<string, any> = {}

  /**
   * Testing state - cookies to pass to test context
   */
  #cookiesForTesting: Record<string, string> = {}

  /**
   * Testing state - headers to pass to test context
   */
  #headersForTesting: Record<string, string> = {}

  /**
   * Testing state - whether lazy loading is disabled
   */
  #disableLazyLoading = false

  /**
   * Testing state - authenticated user for tests
   */
  #actingAsUser: { user: any; guard?: string } | null = null

  #ctxForTesting: HttpContext | null = null

  constructor(app: ApplicationService, router: HttpRouterService, config: Config) {
    this.app = app
    this.router = router
    this.config = config

    const appKey = this.app.config.get<string | Secret<string>>('app.appKey', 'appKey')
    const key = appKey instanceof Secret ? appKey.release() : appKey

    this.checksum = new Checksum(key)
    this.#registry = new ComponentRegistry(app, config)
    this.#snapshotManager = new SnapshotManager(
      app,
      this.checksum,
      () => Livewire.PROPERTY_SYNTHESIZERS
    )
    this.#requestHandler = new RequestHandler(
      app,
      config,
      this.checksum,
      this.#registry,
      this.#snapshotManager,
      () => Livewire.FEATURES,
      (component, ctx) => Livewire.setOrUpdateComponentView(component, ctx)
    )
  }

  static componentHook(feature: ComponentHookConstructor) {
    this.FEATURES.push(feature)
  }

  componentHook(feature: ComponentHookConstructor) {
    Livewire.FEATURES.push(feature)
  }

  static registerPropertySynthesizer(synth: typeof Synth | (typeof Synth)[]) {
    if (Array.isArray(synth)) {
      synth.forEach((s) => this.PROPERTY_SYNTHESIZERS.push(s))
    } else {
      this.PROPERTY_SYNTHESIZERS.push(synth)
    }
  }

  registerPropertySynthesizer(synth: typeof Synth | (typeof Synth)[]) {
    if (Array.isArray(synth)) {
      synth.forEach((s) => Livewire.PROPERTY_SYNTHESIZERS.push(s))
    } else {
      Livewire.PROPERTY_SYNTHESIZERS.push(synth)
    }
  }

  /**
   * Check if a component exists by name
   * PHP parity: exists($componentNameOrClass)
   */
  exists(name: string): boolean {
    return this.#registry.has(name)
  }

  /** The class of a component by name (the devtools read its decorators). */
  resolveComponent(name: string): Promise<ComponentConstructor> {
    return this.#registry.resolve(name)
  }

  /** The file a component is defined in, for "Open in editor". */
  componentSource(name: string): string | null {
    return this.#registry.sourceFile(name)
  }

  /**
   * Set query params for testing
   * PHP parity: withQueryParams($params)
   *
   * @example
   * ```ts
   * await Livewire
   *   .withQueryParams({ page: 1, sort: 'name' })
   *   .test(SearchComponent)
   * ```
   */
  withQueryParams(params: Record<string, any>): this {
    this.#queryParamsForTesting = params
    return this
  }

  /**
   * Set a cookie for testing
   * PHP parity: withCookie($name, $value)
   *
   * Applied as a raw `Cookie` request header. Components should read cookies via
   * `request.plainCookie(name, { encoded: false })`. Does not support AdonisJS's
   * signed/encrypted `request.cookie()`, which needs the app's APP_KEY to produce
   * a value the decrypt step accepts.
   */
  withCookie(name: string, value: string): this {
    this.#cookiesForTesting[name] = value
    return this
  }

  /**
   * Set cookies for testing
   * PHP parity: withCookies($cookies)
   *
   * Applied as a raw `Cookie` request header. Components should read cookies via
   * `request.plainCookie(name, { encoded: false })`. Does not support AdonisJS's
   * signed/encrypted `request.cookie()`, which needs the app's APP_KEY to produce
   * a value the decrypt step accepts.
   *
   * @example
   * ```ts
   * await Livewire
   *   .withCookies({ session_id: 'abc123' })
   *   .test(MyComponent)
   * ```
   */
  withCookies(cookies: Record<string, string>): this {
    this.#cookiesForTesting = { ...this.#cookiesForTesting, ...cookies }
    return this
  }

  /**
   * Set headers for testing
   * PHP parity: withHeaders($headers)
   *
   * @example
   * ```ts
   * await Livewire
   *   .withHeaders({ 'Accept-Language': 'pt-BR' })
   *   .test(MyComponent)
   * ```
   */
  withHeaders(headers: Record<string, string>): this {
    this.#headersForTesting = { ...this.#headersForTesting, ...headers }
    return this
  }

  /**
   * Disable lazy loading for testing
   * PHP parity: withoutLazyLoading()
   *
   * @example
   * ```ts
   * await Livewire
   *   .withoutLazyLoading()
   *   .test(LazyComponent)
   * ```
   */
  withoutLazyLoading(): this {
    this.#disableLazyLoading = true
    return this
  }

  withHttpContext(ctx: HttpContext): this {
    this.#ctxForTesting = ctx
    return this
  }

  /**
   * Set the authenticated user for testing
   * PHP parity: actingAs($user, $driver = null)
   *
   * @example
   * ```ts
   * const user = await User.find(1)
   * await Livewire
   *   .actingAs(user)
   *   .test(ProfileComponent)
   * ```
   */
  actingAs(user: any, guard?: string): this {
    this.#actingAsUser = { user, guard }
    return this
  }

  /**
   * Reset testing state
   * Called internally after test() to clean up
   */
  #resetTestingState(): void {
    this.#queryParamsForTesting = {}
    this.#cookiesForTesting = {}
    this.#headersForTesting = {}
    this.#disableLazyLoading = false
    SupportLazyLoading.disableWhileTesting = false
    this.#actingAsUser = null
  }

  /**
   * Test a Livewire component
   * PHP parity: Livewire::test($name, $params = [])
   *
   * Creates a Testable instance, mounts it immediately with the given params, and
   * returns a chainable fluent testing API. Do NOT call `.mount()` again on the
   * result — it will re-run boot/mount lifecycle hooks a second time.
   *
   * @example
   * ```ts
   * import Livewire from 'adonisjs-livewire/services/main'
   * import Counter from '#livewire/counter'
   *
   * await Livewire.test(Counter)
   *   .call('increment')
   *   .assertSet('count', 1)
   * ```
   */
  test(componentClass: ComponentConstructor, params: Record<string, any> = {}): ChainableTest {
    debug('test: preparing testable for component %s', componentClass.name)

    const ctx = this.#ctxForTesting || new HttpContextFactory().create()

    // Apply query params to request
    if (Object.keys(this.#queryParamsForTesting).length > 0) {
      for (const [key, value] of Object.entries(this.#queryParamsForTesting)) {
        ctx.request.updateQs({ [key]: value })
      }
    }

    // Apply headers to request
    if (Object.keys(this.#headersForTesting).length > 0) {
      for (const [key, value] of Object.entries(this.#headersForTesting)) {
        ctx.request.request.headers[key.toLowerCase()] = value
      }
    }

    // Apply cookies to request
    if (Object.keys(this.#cookiesForTesting).length > 0) {
      const cookieHeader = Object.entries(this.#cookiesForTesting)
        .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
        .join('; ')
      ctx.request.request.headers['cookie'] = cookieHeader
    }

    // Handle authenticated user (applied asynchronously, before mount)
    const actingAs = this.#actingAsUser

    // Capture state before reset
    const disableLazyLoading = this.#disableLazyLoading

    // Reset testing state for next test
    this.#resetTestingState()

    const testable = new Testable(componentClass, this.app, this.router, ctx)

    // Apply lazy loading setting
    if (disableLazyLoading) {
      SupportLazyLoading.disableForTesting()
    }

    if (!actingAs) {
      return testable.mount(params)
    }

    return new ChainableTest(
      authenticateForTesting(this.app, ctx, actingAs.user, actingAs.guard).then(() =>
        testable.mount(params)
      )
    )
  }

  /**
   * Check if current request is a Livewire request
   * PHP parity: isLivewireRequest()
   */
  static isLivewireRequest(ctx?: HttpContext): boolean {
    const context = ctx || getLivewireContext()?.ctx
    if (!context) return false
    return context.request.header('x-livewire') !== undefined
  }

  /**
   * Instance method for isLivewireRequest
   */
  isLivewireRequest(ctx?: HttpContext): boolean {
    return Livewire.isLivewireRequest(ctx)
  }

  /**
   * Get the current component from the Livewire context
   * PHP parity: current()
   */
  static current(): Component | null {
    const context = getLivewireContext()
    return context?.context?.component ?? null
  }

  /**
   * Flush static state between requests (useful for testing)
   * PHP parity: flushState()
   */
  static flushState(): void {
    debug('flushState: clearing static state')
    Livewire.FEATURES = []
    Livewire.PROPERTY_SYNTHESIZERS = []
    SupportScriptsAndAssets.flushState()
    SupportStyles.flushState()
  }

  /**
   * Instance method to flush state and clear component cache
   */
  flushState(): void {
    debug('flushState: clearing instance and static state')
    this.#registry.clear()
    Livewire.flushState()
  }

  static generateComponentData(component: Component) {
    let data: Record<string, any> = {}
    let prototype = Object.getPrototypeOf(component)

    while (prototype && prototype !== Object.prototype) {
      const props = Object.getOwnPropertyNames(prototype)

      for (const prop of props) {
        // Properties starting with # are automatically excluded by runtime
        // Only exclude methods that start with __ (like __dispatch, __lazyLoad)
        if (
          [
            'constructor',
            'render',
            'ctx',
            'view',
            'setId',
            'setName',
            'addDecorator',
            'redirect',
            'setViewPath',
            'dispatch',
            'getListeners',
            'skipRender',
            'skipMount',
            'skipHydrate',
            'js',
            'getDecorators',
            'app',
          ].includes(prop)
        ) {
          continue
        }

        const descriptor = Object.getOwnPropertyDescriptor(prototype, prop)

        if (descriptor && (descriptor.get || descriptor.set)) {
          data = Object.assign(data, {
            get [prop]() {
              return component[prop]
            },
          })
        } else if (typeof component[prop] === 'function') {
          data[prop] = component[prop].bind(component)
        } else {
          data[prop] = component[prop]
        }
      }

      prototype = Object.getPrototypeOf(prototype)
    }

    for (const key of Object.keys(component)) {
      // Properties starting with # are automatically excluded by runtime
      // Only exclude methods that start with __ (like __dispatch, __lazyLoad)
      if (key.startsWith('__') && typeof component[key] === 'function') {
        continue
      }

      if (['app', 'ctx'].includes(key)) continue

      // if ([].includes(key)) {
      //   continue
      // }

      data[key] = component[key]
    }

    return data
  }

  async mount(
    ctx: HttpContext,
    name: string,
    params: Record<string, any> = {},
    options: MountOptions = {},
    slots: Record<string, string> = {}
  ) {
    return this.#requestHandler.mount(ctx, name, params, options, slots)
  }

  async new(ctx: HttpContext, name: string, id: string | null = null) {
    return this.#requestHandler.new(ctx, name, id)
  }

  static extractRequestViewLocals(ctx?: HttpContext) {
    const context = ctx || getLivewireContext()?.ctx

    if (!context || !context.view) {
      return {}
    }

    const view = context.view as any
    if (typeof view.getState === 'function') {
      return view.getState()
    }
    if (view.state && typeof view.state === 'object') {
      return view.state
    }

    let extracted = {
      locals: {},
    }

    context.view.renderRawSync(`@eval(extracted.locals = state)`, {
      extracted,
    })

    return extracted.locals
  }

  static setOrUpdateComponentView(component: Component, ctx?: HttpContext) {
    const context = ctx || getLivewireContext()?.ctx

    if (!context) {
      throw new Error(
        'Cannot access http context. ctx must be passed explicitly or available in livewireContext.'
      )
    }

    const renderer = 'clone' in context.view ? context.view.clone() : edge.createRenderer()

    if (!('clone' in context.view)) {
      console.warn(
        `Livewire: The view renderer is not a clone. This may cause unexpected behavior, upgrade to Edge.js v6.2.0 or higher.`
      )
      renderer.share(Livewire.extractRequestViewLocals(context))
    }
    renderer.share(Livewire.generateComponentData(component))

    component.view = renderer
  }

  async update(
    ctx: HttpContext,
    snapshot: ComponentSnapshot,
    updates: Record<string, any>,
    calls: ComponentCall[]
  ) {
    return this.#requestHandler.update(ctx, snapshot, updates, calls)
  }

  async snapshot(
    component: Component,
    context: ComponentContext | null = null
  ): Promise<ComponentSnapshot> {
    return this.#snapshotManager.snapshot(component, context)
  }

  /**
   * Register a component class under the given name.
   *
   * @remarks Prior to the ComponentRegistry extraction this returned the
   * internal Map from `Map.prototype.set()`. That was accidental exposure
   * of an implementation detail; no code in this repo or its tests
   * consumed the return value. This method is now `void` by design.
   */
  component(name: string, component: ComponentConstructor) {
    return this.#registry.register(name, component)
  }

  /**
   * Register a Lucid model class under the given name, so ModelSynth can
   * resolve it without relying on the models_namespace directory
   * convention. Mirrors component().
   */
  registerModel(name: string, Ctor: any): void {
    ModelSynth.register(name, Ctor)
  }

  insertAttributesIntoHtmlRoot(html: string, attributes: { [key: string]: string }): string {
    return insertAttributesIntoHtml(html, attributes)
  }
}

// function getPublicMethods(obj: any) {
//   const proto = Object.getPrototypeOf(obj)
//   return Object.getOwnPropertyNames(proto).filter(
//     (prop) => typeof proto[prop] === 'function' && prop !== 'constructor'
//   )
// }

/**
 * Signs `user` in for an in-process test. The context built by `test()` has no
 * `auth` (the auth middleware never runs), so an authenticator is created from
 * the app's auth manager when needed. The guard is then marked as
 * authenticated directly: in-process tests have no session store or cookie
 * jar for `login()` to write to.
 */
async function authenticateForTesting(app: any, ctx: any, user: any, guard?: string) {
  let auth = ctx.auth
  if (!auth) {
    if (!app?.container?.hasBinding?.('auth.manager')) {
      throw new Error(
        'Livewire.actingAs() needs @adonisjs/auth: register its provider to authenticate test requests'
      )
    }
    const manager = await app.container.make('auth.manager')
    auth = manager.createAuthenticator(ctx)
    ctx.auth = auth
  }

  const guardName = guard ?? auth.defaultGuard
  const guardInstance = auth.use(guardName)
  guardInstance.user = user
  guardInstance.isAuthenticated = true
  guardInstance.authenticationAttempted = true
  guardInstance.isLoggedOut = false
  await auth.checkUsing([guardName])
}
