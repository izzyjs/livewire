import { callWithDependencies, stoppedByOwnHandlers } from './utils/invoke.js'
import { recordThrownValidationErrors } from './utils/validation_options.js'
import type { ApplicationService } from '@adonisjs/core/types'
import type { HttpContext } from '@adonisjs/core/http'
import type { Component } from './component.js'
import { getLivewireContext } from './store.js'
import { EventBus } from './event_bus.js'
import type { Config } from './define_config.js'
import type { Checksum } from './checksum.js'
import type { ComponentRegistry } from './component_registry.js'
import type { SnapshotManager } from './snapshot_manager.js'
import debug from './debug.js'
import type {
  ComponentHookConstructor,
  ComponentSnapshot,
  ComponentCall,
  MountOptions,
  ComponentEffects,
} from './types.js'
import ComponentContext from './component_context.js'
import string from '@adonisjs/core/helpers/string'
import {
  assertSafePath,
  assertWritableKey,
  assignClientObject,
  clientCallableMethods,
  isClientWritableProperty,
  isReservedProperty,
  UnsafeClientInputException,
} from './utils/client_input.js'
import { Component as ComponentClass } from './component.js'
import { Form } from './form.js'
import Json from './features/support_json/json.js'
import Url from './features/support_query_string/url.js'
import { findListener } from './features/support_events/find_listener.js'
import {
  isPaginationMethod,
  inheritsPaginationMethod,
  navigatingComponents,
  refusedPageNames,
} from './features/support_pagination/with_pagination.js'
import Locked from './features/support_locked_properties/locked.js'
import { CannotUpdateLockedPropertyException } from './features/support_locked_properties/cannot_update_locked_property_exception.js'
import { ucfirst } from './utils/string.js'
import { DataStore, livewireContext, store } from './store.js'
import { insertAttributesIntoHtmlRoot } from './utils/html.js'
import { errors } from '@adonisjs/core/http'
import { mostDerived } from './features/support_decorators/collect_decorators.js'
import Layout from './features/support_page_components/layout.js'
import { Island } from './features/support_islands/island.js'
import { SupportLazyLoading } from './features/support_lazy_loading/support_lazy_loading.js'
import { getStreamWriter } from './features/support_stream/stream_writer.js'
import { lifecycle, PhaseClock } from './devtools/lifecycle.js'

/**
 * Thrown when a route middleware interrupts a Livewire update — either by
 * returning without calling `next()` or by writing an explicit HTTP response
 * (redirect, error status, 204, or custom body) onto `ctx.response`.
 *
 * `POST /livewire/update` catches this and leaves `ctx.response` untouched so
 * AdonisJS sends the middleware's exact status, headers, cookies, and body
 * without clearing session flash messages. Its `handle()` is a no-op if it
 * reaches AdonisJS's exception handler directly.
 */
export class MiddlewareInterruptedException extends Error {
  readonly status: number
  readonly body: any

  constructor(status: number, body: any) {
    super('Livewire update interrupted by route middleware')
    this.name = 'MiddlewareInterruptedException'
    this.status = status
    this.body = body
  }

  handle(_error: this, _ctx: HttpContext) {}
}

const VIEW_DELEGATED_METHODS = [
  'share',
  'clone',
  'getState',
  'render',
  'renderSync',
  'renderRaw',
  'renderRawSync',
] as const

function isResponseInterrupted(ctx: HttpContext): boolean {
  const response = ctx.response
  if (!response) return false
  if (response.hasLazyBody) return true
  const status = response.getStatus()
  if (status === 204 || status >= 300) return true
  if (response.response?.headersSent && !getStreamWriter(ctx).used) return true
  return false
}

/**
 * Isolates `ctx.view` locals for a single component update so `ctx.view.share(...)`
 * called by one component's route middleware never leaks to sibling components
 * in the same `POST /livewire/update` batch — even when AdonisJS's `edge_provider`
 * defined `ctx.view` as a non-configurable singleton own property.
 */
function isolateContextView(ctx: HttpContext): () => void {
  const baseView = (ctx as any).view
  if (!baseView || typeof baseView.clone !== 'function' || !Object.isExtensible(baseView)) {
    return () => {}
  }

  const scopedView = baseView.clone()
  const saved = new Map<string, PropertyDescriptor | undefined>()

  for (const method of VIEW_DELEGATED_METHODS) {
    saved.set(method, Object.getOwnPropertyDescriptor(baseView, method))
    Object.defineProperty(baseView, method, {
      configurable: true,
      writable: true,
      enumerable: false,
      value:
        method === 'share'
          ? (...args: any[]) => {
              scopedView.share(...args)
              return baseView
            }
          : (...args: any[]) => scopedView[method](...args),
    })
  }

  return () => {
    for (const [method, desc] of saved) {
      if (desc) {
        Object.defineProperty(baseView, method, desc)
      } else {
        delete baseView[method]
      }
    }
  }
}

function captureContextDescriptors(ctx: HttpContext): Map<string | symbol, PropertyDescriptor> {
  const saved = new Map<string | symbol, PropertyDescriptor>()
  for (const key of Reflect.ownKeys(ctx)) {
    const desc = Object.getOwnPropertyDescriptor(ctx, key)
    if (desc) saved.set(key, desc)
  }
  return saved
}

function restoreContextDescriptors(
  ctx: HttpContext,
  saved: Map<string | symbol, PropertyDescriptor>
): void {
  for (const key of Reflect.ownKeys(ctx)) {
    if (!saved.has(key)) {
      const current = Object.getOwnPropertyDescriptor(ctx, key)
      if (current?.configurable) {
        delete (ctx as any)[key]
      }
    }
  }

  for (const [key, desc] of saved) {
    const current = Object.getOwnPropertyDescriptor(ctx, key)
    if (current?.configurable) {
      Object.defineProperty(ctx, key, desc)
    } else if (current?.writable && 'value' in desc) {
      ;(ctx as any)[key] = desc.value
    }
  }
}

/**
 * Browser-callable methods that write the property named by one of their
 * arguments, and the position of that argument.
 */
const PROPERTY_NAME_ARGUMENT = new Map([
  ['_finishUpload', 0],
  ['_removeUpload', 0],
  ['setPage', 1],
  ['gotoPage', 1],
  ['nextPage', 0],
  ['previousPage', 0],
  ['resetPage', 0],
])

/**
 * Routes owned by Livewire itself. A snapshot's `memo.path` must never resolve
 * back to one of these endpoints (for example, a child accidentally capturing
 * `POST /livewire/update`), because they do not carry the page's route
 * middleware.
 */
const INTERNAL_LIVEWIRE_ROUTES = new Set([
  '/livewire/update',
  '/livewire/upload-file',
  '/livewire/preview-file',
  '/livewire.js',
  '/livewire.css',
  '/livewire-styles.js',
  '/livewire-updates.js',
  '/livewire-transmit.js',
])

function normalizePathForCheck(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

function isInternalLivewireRoute(patternOrPath: string): boolean {
  const normalized = normalizePathForCheck(patternOrPath)
  return (
    INTERNAL_LIVEWIRE_ROUTES.has(normalized) ||
    normalized === '/__livewire' ||
    normalized.startsWith('/__livewire/')
  )
}

function normalizeHttpMethod(method: unknown): string {
  return typeof method === 'string' && method.length > 0 ? method.toUpperCase() : 'GET'
}

/**
 * Owns the request-lifecycle cluster — trigger/mount/fromSnapshot/new/
 * update/callMethods/updateProperties/recursivelySetValue/render/
 * getPublicMethods — for `Livewire`. Extracted from the `Livewire` god
 * object to give this cluster of responsibilities its own file and direct
 * test coverage. See the design doc for the full rationale.
 */
/**
 * Runs `component.render()` and returns HTML, compiling through Edge exactly
 * once.
 *
 * `render()` usually returns HTML that Edge already produced
 * (`this.view.render(...)` / `this.view.renderRaw(...)`); that output must
 * not be compiled again, or `{{ }}` that reached it through the component's
 * data (text typed by a user) would run on the server. Only a `render()`
 * that returned template source without calling the view is compiled here.
 */
export async function renderTemplate(
  component: Component,
  defaultValue?: string,
  state?: Record<string, any>
): Promise<string> {
  const before = component.__edgeRenders()
  const output = (await component.render()) || defaultValue || '<div></div>'
  if (component.__edgeRenders() !== before) return output
  return await component.view.renderRaw(output, state)
}

export class RequestHandler {
  constructor(
    private app: ApplicationService,
    private config: Config,
    private checksum: Checksum,
    private registry: ComponentRegistry,
    private snapshotManager: SnapshotManager,
    private getFeatures: () => ComponentHookConstructor[],
    private setOrUpdateComponentView: (component: Component, ctx?: HttpContext) => void
  ) {}

  #eventBus: EventBus | null = null

  /**
   * The EventBus singleton, resolved once instead of on every trigger (a
   * request fires dozens). Only cached once the container actually has the
   * binding, so an app that registers it late still gets the real one.
   */
  protected async eventBus(): Promise<EventBus> {
    if (this.#eventBus) return this.#eventBus

    const eventBus = await this.app.container.make(EventBus)
    if (this.app.container.hasBinding(EventBus)) this.#eventBus = eventBus
    return eventBus
  }

  async trigger(event: string, component: Component, ...params: any[]) {
    debug('trigger: event=%s component=%s', event, component.getName())
    const context = getLivewireContext()
    if (!context) return []

    const eventBus = await this.eventBus()
    await eventBus.trigger(event, component, ...params)

    const { features } = context
    const callbacks: any[] = []
    for (const feature of features) {
      feature.setComponent(component)
      feature.setApp(this.app)

      const callback = await feature.dispatch(event, ...params)
      if (callback) {
        callbacks.push(callback)
      }
    }

    return callbacks
  }

  /**
   * Methods the browser may call on this component.
   * PHP parity: getPublicMethodsDefinedBySubClass + magic actions.
   */
  protected getPublicMethods(component: Component): ReadonlySet<string> {
    return clientCallableMethods(component, ComponentClass.prototype)
  }

  /**
   * `@locked` properties refuse every client write: direct updates, nested
   * paths (`owner.id`), `$set`, `$toggle`, `$sync`, uploads and pagination.
   * Checked before the value is assigned, so a refused write leaves no trace
   * on the component.
   */
  protected assertNotLocked(component: Component, path: string) {
    const locked = this.lockedProperty(component, path)
    if (locked) throw new CannotUpdateLockedPropertyException(locked)
  }

  /**
   * The `@locked` property that covers `path`, if any.
   */
  protected lockedProperty(component: Component, path: string): string | undefined {
    const decorators: any[] = (component as any).getDecorators?.() ?? []

    return decorators.find(
      (decorator) =>
        decorator instanceof Locked &&
        (path === decorator.name || path.startsWith(`${decorator.name}.`))
    )?.name
  }

  /**
   * Same rules as `updates` for the methods in PROPERTY_NAME_ARGUMENT. A name
   * the component has no value for yet (`declare photo`) is accepted. The name
   * is compared as a string because that is how it is used as a property key.
   */
  protected assertWritableArgument(component: Component, method: string, params: any[]) {
    if (method === '__dispatch') {
      // The listener receives the event payload as its first argument
      const [event, payload] = params ?? []
      // A navigation method only takes a page name from a payload that is a string
      const args = (listener: string) =>
        isPaginationMethod((component as any)[listener]) && typeof payload !== 'string'
          ? []
          : [payload]
      const listeners: Record<string, any> = (component as any).getListeners?.() ?? {}
      if (Object.hasOwn(listeners, event)) {
        this.assertWritableArgument(component, listeners[event], args(listeners[event]))
      }
      // `@on()` listeners receive the payload too
      const attribute = findListener(component, event)
      if (attribute) this.assertWritableArgument(component, attribute.event, args(attribute.event))
      return
    }

    const index = PROPERTY_NAME_ARGUMENT.get(method)
    if (index === undefined) return

    let name = params?.[index]
    const paginates = isPaginationMethod((component as any)[method])
    if (paginates) {
      if (Array.isArray(name)) {
        throw new UnsafeClientInputException(
          `Livewire: property [${name}] cannot be updated from the browser`
        )
      }
      // As the trait does: no name, or an event payload object, means `page`
      if (name === undefined || name === null || typeof name === 'object') name = 'page'
    }
    if (name === undefined || name === null) return

    const path = String(name)
    const segments = path.split('.')
    const property = segments[0]

    assertSafePath(path, segments)

    if (
      isReservedProperty(component, property) ||
      (property in component && !isClientWritableProperty(component, property)) ||
      // Would replace the Form object itself
      (segments.length === 1 && component[property] instanceof Form)
    ) {
      throw new UnsafeClientInputException(
        `Livewire: property [${path}] cannot be updated from the browser`
      )
    }

    this.assertNotLocked(component, path)

    // Only the navigation methods are left that can be overridden and end in `Page`
    const overridesPagination = !paginates && method.endsWith('Page')
    if ((paginates || overridesPagination) && !this.isPageProperty(component, path)) {
      if (overridesPagination) {
        refusedPageNames.set(component, path)
        return
      }
      throw new UnsafeClientInputException(
        `Livewire: property [${path}] cannot be updated from the browser`
      )
    }
  }

  /**
   * What the browser may name as a paginator: `page`, a property holding a
   * number, or one bound to the query string with `@url()`.
   */
  protected isPageProperty(component: Component, name: string): boolean {
    if (name === 'page') return true

    const decorators: any[] = (component as any).getDecorators?.() ?? []
    if (decorators.some((decorator) => decorator instanceof Url && decorator.name === name)) {
      return true
    }

    if (!isClientWritableProperty(component, name)) return false
    const value = component[name]
    return (
      (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
      Number.isFinite(Number(value))
    )
  }

  /**
   * Recursively set a deeply nested value, using synthesizers when available
   * PHP parity: recursivelySetValue
   *
   * This ensures Form objects and other synthesized types have their
   * set() methods called correctly when updating nested properties
   */
  protected async recursivelySetValue(
    baseProperty: string,
    target: any,
    leafValue: any,
    segments: string[],
    index: number = 0,
    context: ComponentContext
  ): Promise<any> {
    const isLastSegment = index === segments.length - 1
    const property = segments[index]
    const path = segments.slice(0, index + 1).join('.')

    // Try to get a synthesizer for this target
    const synth = this.snapshotManager.tryGetSynthesizerByTarget(target, context, path)

    const config = this.config || this.app?.config?.get<Config>('livewire', {}) || ({} as any)
    assertWritableKey(
      target,
      property,
      leafValue,
      `${baseProperty}.${path}`,
      config.limits?.maxArrayLength ?? 10_000
    )

    let toSet: any
    if (isLastSegment) {
      toSet = leafValue
    } else {
      // Get the nested property value
      let propertyTarget = synth ? synth.get(target, property) : target[property]

      // If the nested value doesn't exist, create an empty object
      if (propertyTarget === null || propertyTarget === undefined) {
        propertyTarget = {}
      }

      toSet = await this.recursivelySetValue(
        baseProperty,
        propertyTarget,
        leafValue,
        segments,
        index + 1,
        context
      )
    }

    // Use synthesizer's set() if available, otherwise set directly
    if (synth) {
      synth.set(target, property, toSet)
    } else {
      target[property] = toSet
    }

    return target
  }

  protected async updateProperties(
    component: Component,
    updates: Record<string, any>,
    data: Record<string, any>,
    context: ComponentContext,
    navigation = false
  ) {
    // A generic hook that resets the page on any change would undo the navigation itself.
    // shortcut: resetPage() is ignored there; `this.page = 1` or setPage(1) still pins the
    // page. Revisit if PHP parity needs generic hooks to veto a navigation.
    const genericHook = async (hook: 'updating' | 'updated', property: string, value: unknown) => {
      if (typeof component[hook] !== 'function') return
      if (navigation) navigatingComponents.add(component)
      try {
        await component[hook](property, value)
      } finally {
        navigatingComponents.delete(component)
      }
    }

    for (const key of Object.keys(updates)) {
      const segments = key.split('.')
      const property = segments[0]

      assertSafePath(key, segments)

      if (!isClientWritableProperty(component, property)) {
        // Framework plumbing (`viewPath`, `ctx`, methods...) is never
        // writable; a key the component simply doesn't have is skipped
        // without dropping the updates that come after it.
        if (property in component) {
          throw new UnsafeClientInputException(
            `Livewire: property [${property}] cannot be updated from the browser`
          )
        }
        debug('updateProperties: skipping unknown property %s', property)
        continue
      }

      this.assertNotLocked(component, key)

      let child = await this.snapshotManager.hydrateForUpdate(data, segments, updates[key], context)

      if (Array.isArray(component[property]) && segments.length === 2 && child === '__rm__') {
        const index = Number(segments[1])
        if (Number.isInteger(index) && index >= 0) component[property].splice(index, 1)
        continue
      }

      await genericHook('updating', property, child)

      let updatingPropMethod = `updating${ucfirst(property)}`

      if (typeof component[updatingPropMethod] === 'function') {
        await component[updatingPropMethod](child)
      }

      if (segments.length > 1) {
        // An empty property becomes an object, as an empty nested value does
        const propertyValue = component[property] ?? {}
        component[property] = await this.recursivelySetValue(
          property,
          propertyValue,
          child,
          segments.slice(1),
          0,
          context
        )
      } else {
        const currentValue = component[property]

        if (currentValue instanceof Form) {
          if (child && typeof child === 'object') {
            // Only the form's own fields: its proxy hands any other key over
            // to the component, past the checks above.
            const fields = Object.entries(child).filter(
              ([name]) =>
                currentValue.hasProperty(name) &&
                !this.lockedProperty(component, `${property}.${name}`)
            )
            assignClientObject(currentValue, Object.fromEntries(fields))
          }
        } else {
          component[property] = child
        }
      }

      const finish = await this.trigger('update', component, key, key, child)
      for (const callback of finish) {
        if (typeof callback === 'function') await callback()
      }

      await genericHook('updated', property, child)

      let updatedPropMethod = `updated${ucfirst(property)}`

      if (typeof component[updatedPropMethod] === 'function') {
        await component[updatedPropMethod](child)
      }
    }
  }

  async render(component: Component, defaultValue?: string) {
    debug('rendering component %s', component.getName())
    // let isRedirect = (store(component).get('redirect') ?? []).length > 0
    let skipRenderHtml = store(component).get('skipRender') ?? false
    skipRenderHtml = Array.isArray(skipRenderHtml) ? skipRenderHtml[0] : skipRenderHtml

    if (skipRenderHtml) {
      skipRenderHtml = skipRenderHtml ?? defaultValue ?? '<div></div>'

      if (skipRenderHtml === true) {
        return
      }

      return insertAttributesIntoHtmlRoot(skipRenderHtml, {
        'wire:id': component.getId(),
      })
    }

    let session: any = component.ctx['session']

    if (session) {
      //@ts-ignore
      const isLivewireRequest =
        typeof component.ctx.request.request.headers['x-livewire'] !== 'undefined'

      component.view.share({
        flashMessages: isLivewireRequest ? session.responseFlashMessages : session.flashMessages,
        old: function (key: string, defaultVal?: any) {
          return (isLivewireRequest ? session.responseFlashMessages : session.flashMessages).get(
            key,
            defaultVal
          )
        },
      })
    }

    let finish = (await this.trigger('render', component, component.view, [])) as any
    let html = await renderTemplate(component, defaultValue)

    html = insertAttributesIntoHtmlRoot(html, {
      'wire:id': component.getId(),
    })

    for (const callback of finish) {
      if (typeof callback === 'function') {
        await callback(html, (newHtml: string) => {
          html = newHtml
        })
      }
    }

    return html
  }

  async new(ctx: HttpContext, name: string, id: string | null = null) {
    debug('new: creating component=%s id=%s', name, id || 'auto-generated')

    const LivewireComponent = await this.registry.resolve(name)

    let componentId = id ?? string.generateRandom(20)
    const router = await this.app.container.make('router')

    let component = new LivewireComponent({
      ctx,
      app: this.app,
      router,
      id: componentId,
      name,
    })
    debug('new: instantiated component=%s with id=%s', name, componentId)

    let viewPath = name
      .split('.')
      .map((s) => string.dashCase(s))
      .join('/')

    component.setViewPath(`livewire/${viewPath}`)

    this.setOrUpdateComponentView(component, ctx)

    return component
  }

  /**
   * Resolves the original page route recorded in the signed snapshot so its
   * route middleware can be re-executed.
   *
   * Uses `router.match()` (not `router.find()`) so parameterized routes,
   * matchers, wildcards, optional params, percent-encoded segments, non-GET
   * routes and domain routes all match with their extracted `params` and
   * `subdomains`.
   *
   * Fail-closed: once the router is committed (always true on any booted HTTP
   * server), an empty, missing, unmatched or internal Livewire route is
   * refused with 404 (`E_ROUTE_NOT_FOUND`) instead of silently skipping
   * middleware.
   */
  protected async resolveRoute(ctx: HttpContext, memo: ComponentSnapshot['memo']) {
    const router = await this.app.container.make('router')
    if (!router.commited) {
      return null
    }

    const path = typeof memo.path === 'string' ? memo.path : ''
    const method = normalizeHttpMethod(memo.method)

    if (!path || !path.startsWith('/') || isInternalLivewireRoute(path)) {
      throw new errors.E_ROUTE_NOT_FOUND([method, path])
    }

    let hostname: string | undefined
    if (router.usingDomains) {
      const signedHost =
        typeof memo.host === 'string' && memo.host.length > 0 ? memo.host.toLowerCase() : null
      const requestHost = ctx.request.hostname()?.toLowerCase() ?? null

      // Fail-closed: domain-scoped apps must match the exact signed hostname so
      // a snapshot cannot be replayed across tenants or downgraded to root.
      if (!signedHost || !requestHost || signedHost !== requestHost) {
        throw new errors.E_ROUTE_NOT_FOUND([method, path])
      }
      hostname = signedHost
    }

    const shouldDecodeParam = path.includes('%')

    let matched: ReturnType<typeof router.match> = null
    try {
      matched = router.match(path, method, shouldDecodeParam, hostname)
    } catch {
      matched = null
    }

    // The same route must still serve the path: a removed or renamed one would
    // otherwise fall into a wildcard route with weaker middleware. Snapshots
    // from <= 2.6.1 have no `memo.route`, so only static routes accept them.
    const signedPattern = typeof memo.route === 'string' ? memo.route : path

    if (
      !matched ||
      matched.route.pattern !== signedPattern ||
      isInternalLivewireRoute(matched.route.pattern)
    ) {
      throw new errors.E_ROUTE_NOT_FOUND([method, path])
    }

    return matched
  }

  protected validateSnapshotShapeAndChecksum(snapshot: ComponentSnapshot): void {
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      '__lazyLoadToken' in snapshot ||
      !snapshot.memo ||
      typeof snapshot.memo !== 'object' ||
      Array.isArray(snapshot.memo) ||
      !snapshot.data ||
      typeof snapshot.data !== 'object' ||
      Array.isArray(snapshot.data)
    ) {
      throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
    }
    debug('fromSnapshot: restoring component=%s id=%s', snapshot.memo.name, snapshot.memo.id)
    this.checksum.verify(snapshot)
    debug('fromSnapshot: checksum verified for %s', snapshot.memo.name)
  }

  /**
   * Executes `work` inside the matched route's middleware `next()` pipeline
   * with per-component isolation of `ctx` properties and `ctx.view` locals.
   *
   * Any AsyncLocalStorage scope, database transaction, error handler, or
   * before/after logic opened around `await next()` wraps the entire component
   * lifecycle (`hydrateProperties`, `hydrate`, `update`, `call`, `render`,
   * `dehydrate`, and `snapshot`).
   */
  protected async runWithRouteMiddleware<T>(
    ctx: HttpContext,
    memo: ComponentSnapshot['memo'],
    work: () => Promise<T>
  ): Promise<T> {
    const matched = await this.resolveRoute(ctx, memo)
    if (!matched) {
      return await work()
    }

    const restoreView = isolateContextView(ctx)
    const savedDescriptors = captureContextDescriptors(ctx)

    ctx.params = matched.params
    ctx.subdomains = matched.subdomains
    ctx.route = matched.route
    ctx.routeKey = matched.routeKey

    let finalHandlerRan = false
    let hasResult = false
    let result!: T

    try {
      await matched.route.middleware
        .runner()
        .finalHandler(async () => {
          if (isResponseInterrupted(ctx)) {
            return
          }
          finalHandlerRan = true
          result = await work()
          hasResult = true
        })
        .run((handler, next) => {
          if (typeof handler === 'function') {
            return handler(ctx, next)
          }
          if ('args' in handler) {
            return handler.handle(ctx.containerResolver, ctx, next, handler.args)
          }
          // Skip global router middleware (`router.use(...)`), which already
          // ran on the incoming `POST /livewire/update` request.
          return next()
        })
    } finally {
      restoreContextDescriptors(ctx, savedDescriptors)
      restoreView()
    }

    if (!finalHandlerRan || !hasResult || isResponseInterrupted(ctx)) {
      throw new MiddlewareInterruptedException(ctx.response.getStatus(), ctx.response.getBody())
    }

    return result
  }

  protected async hydrateFromSnapshot(
    ctx: HttpContext,
    snapshot: ComponentSnapshot,
    beforeHydrate?: () => Promise<void> | void
  ): Promise<[Component, ComponentContext]> {
    if (beforeHydrate) {
      await beforeHydrate()
    }

    // Hydration writes into what it reads: the verified snapshot stays as signed
    let data = structuredClone(snapshot['data'])
    let name = snapshot['memo']['name']
    let id = snapshot['memo']['id']

    let component = await this.new(ctx, name, id)
    let context = new ComponentContext(component)

    await this.snapshotManager.hydrateProperties(component, data, context)

    return [component, context]
  }

  async fromSnapshot(
    ctx: HttpContext,
    snapshot: ComponentSnapshot,
    beforeHydrate?: () => Promise<void> | void
  ) {
    this.validateSnapshotShapeAndChecksum(snapshot)
    return await this.runWithRouteMiddleware(ctx, snapshot.memo, () =>
      this.hydrateFromSnapshot(ctx, snapshot, beforeHydrate)
    )
  }

  /**
   * Validates lazy-load lifecycle invariants and `__lazyLoad` tokens before
   * property hydration or any `hydrate` hooks (such as `@form()` or
   * `@reactive()`) execute, ensuring refused requests have zero side effects.
   */
  protected validateLazyLoadRequest(
    ctx: HttpContext,
    memo: Record<string, any>,
    updates: Record<string, any>,
    calls: ComponentCall[]
  ): Record<string, any> | undefined {
    const lazyLoaded = memo?.lazyLoaded

    if (lazyLoaded === false) {
      const hasPlainUpdates =
        updates === undefined ||
        (updates !== null && typeof updates === 'object' && !Array.isArray(updates))

      if (!hasPlainUpdates || (updates && Object.keys(updates).length > 0)) {
        throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
      }

      const config = this.config || this.app?.config?.get<Config>('livewire', {}) || ({} as any)
      const maxCalls = config.limits?.maxCalls ?? 20

      if (
        !Array.isArray(calls) ||
        calls.length === 0 ||
        calls.length > maxCalls ||
        !calls.every((c) => c && typeof c === 'object' && c.method === '__lazyLoad')
      ) {
        throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
      }

      let mountParams: Record<string, any> | undefined
      for (const call of calls) {
        const encoded = Array.isArray(call.params) ? call.params[0] : undefined
        const verified = SupportLazyLoading.verifyToken(
          this.checksum,
          ctx,
          { id: memo.id, name: memo.name },
          encoded
        )
        mountParams ??= verified
      }

      return mountParams
    }

    if (
      lazyLoaded !== true &&
      Array.isArray(calls) &&
      calls.some((c) => c && c.method === '__lazyLoad')
    ) {
      throw errors.E_HTTP_REQUEST_ABORTED.invoke('This page has expired', 419)
    }

    return undefined
  }

  /**
   * PHP parity: `exception($e, $stopPropagation)`. The component is asked first,
   * then the exception itself (as `handle` does in AdonisJS), then decorators and
   * component hooks. Stopped, the request goes on and renders.
   */
  protected async stoppedByExceptionHook(component: Component, error: unknown) {
    let stopped = false
    const stopPropagation = () => {
      stopped = true
    }

    await stoppedByOwnHandlers(component, error, stopPropagation, () => stopped)
    if (!stopped) await this.trigger('exception', component, error, stopPropagation)

    return stopped
  }

  /**
   * Current values of the properties a navigation call from the browser may
   * write, so the change can go through updateProperties() like `$set`.
   */
  protected pageValues(component: any, method: string, params: any[]): Map<string, unknown> {
    let targets = [method]
    let args = params
    if (method === '__dispatch') {
      const [event, payload] = params ?? []
      const listeners: Record<string, any> = component.getListeners?.() ?? {}
      targets = [
        Object.hasOwn(listeners, event) ? listeners[event] : undefined,
        findListener(component, event)?.event,
      ]
      args = [payload]
    }

    const values = new Map<string, unknown>()
    for (const target of targets) {
      if (!target || !inheritsPaginationMethod(component, target)) continue
      const arg = args?.[PROPERTY_NAME_ARGUMENT.get(target)!]
      const name = typeof arg === 'string' ? arg : 'page'
      if (this.isPageProperty(component, name) && !this.lockedProperty(component, name)) {
        values.set(name, component[name])
      }
    }
    return values
  }

  /** Undo each direct page write and apply it again with the update hooks. */
  protected async applyPageWrites(
    component: any,
    before: Map<string, unknown>,
    context: ComponentContext
  ) {
    for (const [name, old] of before) {
      const next = component[name]
      component[name] = old
      // Settled: a throwing `updated*` hook must not roll the value back
      before.delete(name)
      if (next !== old) {
        await this.updateProperties(component, { [name]: next }, {}, context, true)
      }
    }
  }

  async callMethods(
    component: Component,
    calls: ComponentCall[],
    context: ComponentContext
  ): Promise<any[]> {
    debug('callMethods: executing %d calls on component=%s', calls.length, component.getName())

    const config = this.config || this.app?.config?.get<Config>('livewire', {}) || ({} as any)
    const maxCalls = config.limits?.maxCalls ?? 20

    if (calls.length > maxCalls) {
      throw new Error(
        `Too many method calls. Maximum allowed: ${maxCalls}, received: ${calls.length}`
      )
    }

    // Get valid public methods for validation
    const publicMethods = this.getPublicMethods(component)

    let returns: any[] = []
    let returnsMeta: any[] = []
    let hasReturnsMeta = false

    for (const call of calls) {
      let method = call['method']
      let params = call['params']
      debug('callMethods: executing method=%s with params=%O', method, params)

      // PHP parity: only methods declared by the component class (plus the
      // magic actions) are callable; framework internals never are.
      if (typeof method !== 'string' || !publicMethods.has(method)) {
        throw new Error(
          `Method \`${method}\` does not exist or is not callable on component ${component.getName()}`
        )
      }

      // Once per call: a `__dispatch` validates several listeners and keeps every mark
      refusedPageNames.delete(component)
      this.assertWritableArgument(component, method, params)

      const decorators = (component as any).getDecorators?.() || []
      const isJsonAction = decorators.some((d: any) => d instanceof Json && d.name === method)

      const pages = this.pageValues(component, method, params)

      try {
        let earlyReturnCalled = false
        let earlyReturn: any = null
        const returnEarly = (returnVal: any = null) => {
          earlyReturnCalled = true
          earlyReturn = returnVal
        }

        const callbacks = await this.trigger(
          'call',
          component,
          method,
          params,
          context,
          returnEarly
        )

        if (earlyReturnCalled) {
          // Execute all callbacks returned by hooks
          for (const callback of callbacks) {
            if (typeof callback === 'function') {
              await callback(earlyReturn)
            }
          }
          returns.push(earlyReturn)
          returnsMeta.push(null)
          continue
        }

        if (method === '__dispatch') {
          // SupportEvents already ran the listener from the "call" hook
          // above; running it again here fired every listener twice.
          await this.applyPageWrites(component, pages, context)
          returns.push(null)
          returnsMeta.push(null)
        } else if (method === '__lazyLoad') {
          // Handled by SupportLazyLoading via trigger('call', ...) above
          // If we reach here, returnEarly wasn't called - just push null
          returns.push(null)
          returnsMeta.push(null)
        } else if (method === '$refresh') {
          // $refresh is a special method that just triggers a re-render
          // No actual method call needed - the component will be re-rendered at the end of the request
          returns.push(null)
          returnsMeta.push(null)
        } else if (method === '$commit') {
          // $commit is similar to $refresh - just triggers a re-render
          returns.push(null)
          returnsMeta.push(null)
        } else if (['$set', '$toggle'].includes(method)) {
          // $set(property, value) - sets a property value
          // $toggle(property) - toggles a boolean property value
          // Same rules as `updates`: writable state only, `@locked`
          // respected, updating/updated hooks fired.
          const [property, value] = params
          const next = method === '$toggle' ? !component[String(property).split('.')[0]] : value
          if (typeof property === 'string') {
            await this.updateProperties(component, { [property]: next }, {}, context)
          }
          returns.push(null)
          returnsMeta.push(null)
        } else if (method === '$sync') {
          // $sync(property, value) - like $set, but also fires the
          // updating/updated lifecycle hooks (PHP parity: MagicActions::$sync)
          const [property, value] = params
          if (typeof property === 'string') {
            await this.updateProperties(component, { [property]: value }, {}, context)
          }
          returns.push(null)
          returnsMeta.push(null)
        } else if (typeof (component as any)[method] === 'function') {
          let result = await callWithDependencies(component, method, params)
          await this.applyPageWrites(component, pages, context)
          returns.push(result)
          returnsMeta.push(null)
        } else {
          returns.push(null)
          returnsMeta.push(null)
        }
      } catch (error: any) {
        debug('callMethods: ERROR in method=%s error=%O', method, error)
        // A call that failed half-way leaves no page written without hooks
        for (const [name, old] of pages) (component as any)[name] = old

        if (await this.stoppedByExceptionHook(component, error)) {
          returns.push(null)
          returnsMeta.push(null)
          continue
        }

        if (isJsonAction) {
          const isValError =
            error.code === 'E_VALIDATION_ERROR' ||
            error.code === 'E_VALIDATION_FAILURE' ||
            error.name === 'ValidationException' ||
            (error.messages && typeof error.messages === 'object') ||
            (error.errors && typeof error.errors === 'object')

          if (isValError) {
            const formattedErrors: Record<string, string[]> = {}
            if (error.messages) {
              if (Array.isArray(error.messages)) {
                for (const issue of error.messages) {
                  const field = issue.field || issue.path?.join('.') || 'default'
                  if (!formattedErrors[field]) formattedErrors[field] = []
                  formattedErrors[field].push(issue.message || String(issue))
                }
              } else if (typeof error.messages === 'object') {
                for (const [k, v] of Object.entries(error.messages)) {
                  formattedErrors[k] = Array.isArray(v) ? v.map(String) : [String(v)]
                }
              }
            } else if (error.errors && typeof error.errors === 'object') {
              for (const [k, v] of Object.entries(error.errors)) {
                formattedErrors[k] = Array.isArray(v) ? v.map(String) : [String(v)]
              }
            }

            returns.push(null)
            returnsMeta.push({ status: 422, errors: formattedErrors })
            hasReturnsMeta = true

            try {
              if (typeof (component as any).resetErrorBag === 'function') {
                ;(component as any).resetErrorBag()
              }
            } catch {
              // Ignore if store is not available in isolated context
            }
          } else {
            returns.push(null)
            returnsMeta.push({ status: error.status || 500 })
            hasReturnsMeta = true
          }
        } else {
          if ((error as any).code === 'E_VALIDATION_ERROR') {
            recordThrownValidationErrors(component, error)
            //@ts-ignore
            component.ctx.session?.flashValidationErrors(error)
          } else if ((error as any).code === 'E_INVALID_CREDENTIALS') {
            //@ts-ignore
            const session = component.ctx.session

            if (session) {
              session.flashExcept(['_csrf', '_method', 'password', 'password_confirmation'])
              session.flashErrors({ [(error as any).code!]: (error as any).message })
            } else {
              throw error
            }
          } else {
            throw error
          }
        }
      }
    }

    context.addEffect('returns', returns)
    if (hasReturnsMeta) {
      context.addEffect('returnsMeta', returnsMeta)
    }
    return returns
  }

  async mount(
    ctx: HttpContext,
    name: string,
    params: Record<string, any> = {},
    options: MountOptions = {},
    slots: Record<string, string> = {}
  ) {
    debug('mounting component %s with params %O and options %O', name, params, options)

    const outerLivewireContext = getLivewireContext()
    const parent = outerLivewireContext?.context?.component ?? null
    const parentPath =
      typeof outerLivewireContext?.context?.memo?.path === 'string' &&
      outerLivewireContext.context.memo.path.length > 0
        ? outerLivewireContext.context.memo.path
        : null
    const parentMethod =
      typeof outerLivewireContext?.context?.memo?.method === 'string' &&
      outerLivewireContext.context.memo.method.length > 0
        ? outerLivewireContext.context.memo.method.toUpperCase()
        : null
    const parentHost =
      typeof outerLivewireContext?.context?.memo?.host === 'string' &&
      outerLivewireContext.context.memo.host.length > 0
        ? outerLivewireContext.context.memo.host.toLowerCase()
        : null

    const parentRoute = outerLivewireContext?.context?.memo?.route

    const eventBus = await this.eventBus()
    const hijack: { hijacked: boolean; html: string | null } = { hijacked: false, html: null }
    await eventBus.trigger('pre-mount', name, params, options.key ?? null, parent, hijack, slots)

    if (hijack.hijacked) {
      return hijack.html
    }

    const clock = lifecycle.record ? new PhaseClock() : null
    let component = await this.new(ctx, name)
    component.withSlots(slots, parent)

    let context = new ComponentContext(component, true)
    let dataStore = outerLivewireContext?.dataStore ?? new DataStore(string.generateRandom(32))
    let features = this.getFeatures().map((Feature) => new Feature(component, this.app))

    return await livewireContext.run({ dataStore, context, features, ctx }, async () => {
      if (options.layout && !component.getDecorators().some((d) => d instanceof Layout)) {
        component.addDecorator(new Layout(options.layout.name))
      }

      context.addMemo('path', parentPath ?? ctx.request.url())
      context.addMemo('method', parentMethod ?? normalizeHttpMethod(ctx.request.method()))
      const mountRoute = parentRoute ?? ctx.route?.pattern
      if (mountRoute) {
        context.addMemo('route', mountRoute)
      }
      const mountHost = parentHost ?? ctx.request.hostname()?.toLowerCase()
      if (mountHost) {
        context.addMemo('host', mountHost)
      }

      await this.trigger('mount', component, params, options.key)

      const s = store(component)

      let skipMount = s.get('skipMount') ?? false
      skipMount = Array.isArray(skipMount) ? skipMount[0] : skipMount
      if (!skipMount) {
        const htmlAttributes: Record<string, any> = {}
        for (const key in params) {
          if (key in component) continue
          if (key.startsWith('@')) continue
          if (key.startsWith('wire:')) continue
          htmlAttributes[key] = params[key]
        }
        if (Object.keys(htmlAttributes).length > 0) {
          component.withHtmlAttributes(htmlAttributes)
        }

        //@ts-ignore
        if (typeof component.mount === 'function') {
          const resolvedParams = [params]

          const isResourceModel = (value: any) => {
            if (!value) {
              return false
            }

            return (
              typeof value['findForRequest'] === 'function' ||
              typeof value['findOrFail'] === 'function' ||
              typeof value['findRelatedForRequest'] === 'function'
            )
          }

          if (component['bindings'] && component['bindings']['mount']) {
            for (let index = 1; index < component['bindings']['mount'].length; index++) {
              const binding = component['bindings']['mount'][index]

              if (isResourceModel(binding.type)) {
                resolvedParams.push(await binding.type.findOrFail(params[binding.name]))
              } else {
                resolvedParams.push(params[binding.name])
              }
            }
          }

          //@ts-ignore
          await callWithDependencies(component, 'mount', resolvedParams)
        } else {
          for (let paramKey in params) {
            if (paramKey in component) {
              component[paramKey] = params[paramKey]
            }
          }
        }
      }

      clock?.lap('mount')

      // pickup newely added props, like ts declared props
      this.setOrUpdateComponentView(component, ctx)

      // render() returns finished HTML and fires the "render" hooks: the
      // output is never compiled again (see renderTemplate), and the hooks
      // run exactly once.
      let html = (await this.render(component, '<div></div>')) || '<div></div>'
      clock?.lap('render')

      // Let dehydrate hooks (e.g. SupportStyles) see/modify the rendered
      // HTML on the initial full-page mount too, not just AJAX updates —
      // mirrors the same context.addEffect('html', html) done in update().
      // Pulled back out and removed right after: mount()'s local `html`
      // (not the effects payload) is what actually reaches the browser
      // here, and this key has no purpose in the `wire:effects` attribute
      // embedded in a full-page response.
      context.addEffect('html', html)

      await this.trigger('dehydrate', component, context)

      if (typeof context.effects['html'] === 'string') {
        html = context.effects['html']
      }
      delete context.effects['html']

      let snapshot = await this.snapshotManager.snapshot(component, context)
      clock?.lap('dehydrate')

      // Every root attribute in one pass over the HTML (each pass copies the
      // whole string). Listed in the order the separate insertions used to
      // leave them in: each one went right after the tag name, so the last
      // inserted came first.
      const forwarded: Array<[string, string]> = []
      for (const key of Object.keys(params)) {
        if (key.startsWith('@')) {
          const fullEvent = string.dashCase(key.replace('@', ''))
          forwarded.push(['x-on:' + fullEvent, `$wire.$parent.${params[key]}`])
        } else if (key.startsWith('wire:')) {
          forwarded.push([key, params[key]])
        }
      }

      const rootAttributes: Record<string, any> = {
        'wire:snapshot': JSON.stringify(snapshot),
        'wire:effects': JSON.stringify(context.effects),
      }

      const binding = mostDerived<{ inner: string; depth?: number }>(s.get('bindings'))
      if (binding) {
        rootAttributes['x-modelable'] = `$wire.${binding.inner}`
      }

      for (let index = forwarded.length - 1; index >= 0; index--) {
        const [attribute, value] = forwarded[index]
        if (!(attribute in rootAttributes)) rootAttributes[attribute] = value
      }

      html = insertAttributesIntoHtmlRoot(html, rootAttributes)

      const mountFinish = await eventBus.trigger(
        'mount',
        component,
        params,
        options.key ?? null,
        parent
      )
      html = await mountFinish(html)

      let decorators = component.getDecorators()
      let layouts = decorators.filter((d) => d instanceof Layout) as Layout[]

      // Stacked in declaration order: the @layout() closest to the class
      // wraps first (innermost), each one further away wraps the previous
      // result (outermost last) — top-to-bottom in code reads as
      // outside-to-inside in the rendered output.
      for (const layout of layouts) {
        html = await layout.wrap(component.view, html)
      }

      if (clock) {
        clock.lap('render')
        lifecycle.record?.(ctx, {
          name: component.getName(),
          id: component.getId(),
          kind: 'mount',
          phases: clock.phases,
          total: clock.total,
        })
      }

      return html
    })
  }

  async update(
    ctx: HttpContext,
    snapshot: ComponentSnapshot,
    updates: Record<string, any>,
    calls: ComponentCall[]
  ) {
    debug(
      'updating component %s with updates %O and calls %O',
      snapshot?.memo?.name,
      updates,
      calls
    )
    let dataStore = getLivewireContext()?.dataStore ?? new DataStore(string.generateRandom(32))
    const clock = lifecycle.record ? new PhaseClock() : null

    this.validateSnapshotShapeAndChecksum(snapshot)

    return await this.runWithRouteMiddleware(ctx, snapshot.memo, async () => {
      let verifiedLazyMountParams: Record<string, any> | undefined
      let [component, context] = await this.hydrateFromSnapshot(ctx, snapshot, () => {
        verifiedLazyMountParams = this.validateLazyLoadRequest(ctx, snapshot.memo, updates, calls)
      })
      let features = this.getFeatures().map((Feature) => new Feature(component, this.app))

      return await livewireContext.run({ dataStore, context, features, ctx }, async () => {
        let data = snapshot.data
        let memo = snapshot.memo
        let path = snapshot.memo.path ?? ''
        let method = normalizeHttpMethod(snapshot.memo.method)

        context.addMemo('path', path)
        context.addMemo('method', method)
        if (typeof memo.route === 'string') {
          context.addMemo('route', memo.route)
        }
        if (typeof memo.host === 'string' && memo.host.length > 0) {
          context.addMemo('host', memo.host.toLowerCase())
        }

        if (verifiedLazyMountParams !== undefined) {
          store(component).set('verifiedLazyMountParams', verifiedLazyMountParams)
        }

        await this.trigger('hydrate', component, memo, context)
        clock?.lap('hydrate')

        await this.updateProperties(component, updates ?? {}, data, context)
        clock?.lap('update')

        await this.callMethods(component, calls, context)
        clock?.lap('call')

        // handle declare properties, they should be set after mount
        this.setOrUpdateComponentView(component, ctx)

        // Tell `SupportIslands` which island names *this* request is loading
        // (via `wire:island`/`$wire.$island()`) before rendering — a lazy
        // island renders its real content instead of the placeholder only
        // when its name is in this set (or was already marked loaded in a
        // prior request's memo).
        store(component).set(
          'loadingIslandNames',
          new Set(calls.filter((c) => c.metadata?.island).map((c) => c.metadata!.island!.name))
        )

        // Finished HTML, never compiled again: see renderTemplate
        let html = await this.render(component)

        // Rendering still runs the whole template (the `island()` helper's
        // side effect — recording into the store — only happens during a
        // real render pass), but when every call in this request was
        // island-scoped, only the matching fragment(s) go back to the
        // client, not the full `html` effect — this is what gives
        // `wire:island` its "only that island re-renders" behavior.
        const islandCalls = calls.filter((c) => c.metadata?.island)
        if (islandCalls.length > 0) {
          const renderedIslands = store(component).get('renderedIslands') as Island[]
          const fragments: string[] = []

          for (const call of islandCalls) {
            const { name, mode } = call.metadata!.island!
            for (const rendered of renderedIslands.filter((i) => i.name === name)) {
              fragments.push(
                new Island(rendered.name, rendered.content, rendered.componentId, mode).toHtml()
              )
            }
          }

          if (fragments.length > 0) {
            context.addEffect('islandFragments', fragments)
          }
        }

        const allCallsAreIslandScoped = calls.length > 0 && islandCalls.length === calls.length

        if (html && !allCallsAreIslandScoped) {
          context.addEffect('html', html)
        }

        clock?.lap('render')
        await this.trigger('dehydrate', component, context)

        let newSnapshot = await this.snapshotManager.snapshot(component, context)

        if (clock) {
          clock.lap('dehydrate')
          lifecycle.record?.(ctx, {
            name: component.getName(),
            id: component.getId(),
            kind: 'update',
            phases: clock.phases,
            total: clock.total,
          })
        }

        return [newSnapshot, context.effects] as [ComponentSnapshot, ComponentEffects]
      })
    })
  }
}
