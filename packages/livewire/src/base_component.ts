import type { HttpContext } from '@adonisjs/core/http'
import { store } from './store.js'
import { componentTemplateData } from './utils/component_data.js'
import { type Edge } from 'edge.js'
import { type ApplicationService, type HttpRouterService } from '@adonisjs/core/types'

export class BaseComponent {
  // Hard private fields (Runtime private)
  #id!: string
  #name!: string
  #viewPath!: string
  #viewProxy: ReturnType<Edge['createRenderer']> | null = null
  #shared: Record<string, any> = {}
  #viewData: Record<string, any> = {}
  #router!: HttpRouterService
  #edgeRenders = 0

  declare bindings: any

  declare app: ApplicationService
  declare ctx: HttpContext

  /**
   * How many times this component asked Edge to render something. The
   * request handler compares it around `render()` to know whether the
   * returned string is finished HTML (Edge ran) or template source that
   * still has to be compiled.
   * @internal
   */
  __edgeRenders(): number {
    return this.#edgeRenders
  }

  /**
   * Internal method to set router - not exposed to end users
   * @internal
   */
  __setRouter(router: HttpRouterService): void {
    this.#router = router
  }

  /**
   * Internal method to get router - not exposed to end users
   * @internal
   */
  __getRouter(): HttpRouterService {
    return this.#router
  }

  // Getters & Setters for controlled access
  get __id(): string {
    return this.#id
  }

  set __id(value: string) {
    this.#id = value
  }

  get __name(): string {
    return this.#name
  }

  set __name(value: string) {
    this.#name = value
  }

  get viewPath(): string {
    return this.#viewPath
  }

  set viewPath(path: string) {
    this.#viewPath = path
  }

  get view(): ReturnType<Edge['createRenderer']> {
    if (!this.#viewProxy) {
      throw new Error(`View renderer not initialized for component: ${this.#name}`)
    }

    return this.#viewProxy
  }

  /**
   * The component's view: an Edge renderer whose templates also see the
   * component's current properties and methods.
   *
   * Layering, lowest to highest: the request's shared locals (in the cloned
   * renderer), the component's data, whatever features/users `share()`d on
   * this view, then the state passed to the render call. Everything above
   * the request locals is a shallow, render-time merge: the component's
   * state is never deep-copied into the renderer.
   */
  set view(renderer: ReturnType<Edge['createRenderer']>) {
    this.#shared = {}

    const state = (extra?: Record<string, any>) => ({
      ...componentTemplateData(this),
      ...this.#shared,
      ...extra,
    })
    const track = (extra?: Record<string, any>) => {
      this.#edgeRenders++
      if (extra) this.#viewData = { ...this.#viewData, ...extra }
    }

    const proxy = {
      share: (data: Record<string, any>) => {
        Object.assign(this.#shared, data)
        return proxy
      },
      render: async (templatePath: string, extra?: Record<string, any>) => {
        track(extra)
        return await renderer.render(templatePath, state(extra))
      },
      renderSync: (templatePath: string, extra?: Record<string, any>) => {
        track(extra)
        return renderer.renderSync(templatePath, state(extra))
      },
      renderRaw: async (contents: string, extra?: Record<string, any>, templatePath?: string) => {
        track(extra)
        return await renderer.renderRaw(contents, state(extra), templatePath)
      },
      renderRawSync: (contents: string, extra?: Record<string, any>, templatePath?: string) => {
        track(extra)
        return renderer.renderRawSync(contents, state(extra), templatePath)
      },
    }

    this.#viewProxy = proxy as unknown as ReturnType<Edge['createRenderer']>
  }

  get viewData(): Record<string, any> {
    return this.#viewData
  }

  set viewData(data: Record<string, any>) {
    this.#viewData = data
  }

  // Compatibility methods (maintained for backward compatibility)
  setId(id: string) {
    this.__id = id
  }

  getId() {
    return this.__id
  }

  setName(name: string) {
    this.__name = name
  }

  setViewPath(view: string) {
    this.viewPath = view
  }

  getName() {
    return this.__name
  }

  async render(): Promise<string> {
    return this.view.render(this.viewPath)
  }

  skipRender(html?: string) {
    store(this).set('skipRender', html ?? true)
  }

  /**
   * PHP parity: Livewire\Attributes\Transition's runtime alternative,
   * $this->transition(type: ...). Configures the browser's View
   * Transitions API for whatever DOM morph happens as a result of the
   * current action - see support_transition/support_transition.ts for
   * where this actually reaches the client (as the 'transition' effect).
   */
  transition(type?: string) {
    store(this).set('transitionOptions', type ? { type } : {})
  }

  /**
   * PHP parity: $this->skipTransition(). Forces an instant DOM update for
   * the current action, bypassing the view transition entirely (even if
   * `wire:transition` is present on the morphed element).
   */
  skipTransition() {
    store(this).set('transitionOptions', { skip: true })
  }

  /**
   * Whether skipRender() was called for this render pass.
   * PHP parity: shouldSkipRender()
   */
  shouldSkipRender(): boolean {
    return store(this).has('skipRender')
  }

  skipMount() {
    store(this).set('skipMount', true)
  }

  skipHydrate() {
    store(this).set('skipHydrate', true)
  }
}
