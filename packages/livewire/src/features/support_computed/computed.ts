import { callWithDependencies } from '../../utils/invoke.js'
import { Decorator } from '../support_decorators/decorator.js'
import { CannotCallComputedDirectlyException } from './cannot_call_computed_directly_exception.js'
import { defaultCacheStore, type CacheStore } from './cache_store.js'

export interface ComputedOptions {
  name?: string
  persist?: boolean
  cache?: boolean | string
  key?: string
  seconds?: number
}

export default class Computed extends Decorator {
  protected requestCachedValue: unknown = undefined
  protected requestCachedPromise: Promise<unknown> | undefined
  public options: ComputedOptions

  constructor(
    public name: string,
    public method: string,
    options: ComputedOptions = {}
  ) {
    super()
    this.options = options
  }

  inheritedBy(subclass: object, own: Decorator[]): Decorator | undefined {
    const inherited = super.inheritedBy(subclass, own)
    const renamed = own.some((child) => child instanceof Computed && child.name === this.name)

    // The name moved to another method: keep only the direct-call protection
    return inherited && renamed ? new ComputedGuard(this.method) : inherited
  }

  getCacheKey(): string {
    if (this.options.key) return this.options.key
    const compName = (this.component as any)?.__name ?? this.component.constructor.name
    return `livewire:computed:${compName}:${this.name}`
  }

  protected getCacheStore(): CacheStore {
    const app = (this.component as any)?.app
    if (app?.container) {
      try {
        const hasCache =
          typeof app.container.hasBinding === 'function'
            ? app.container.hasBinding('cache')
            : typeof app.container.has === 'function'
              ? app.container.has('cache')
              : false

        if (hasCache) {
          const cacheService = app.container.make('cache')
          return {
            get: async (key: string) => {
              const service = await cacheService
              return service.get(key)
            },
            set: async (key: string, value: unknown, seconds?: number) => {
              const service = await cacheService
              if (seconds) {
                await service.put(key, value, seconds * 1000)
              } else {
                await service.put(key, value)
              }
            },
            delete: async (key: string) => {
              const service = await cacheService
              return service.forget(key)
            },
            clear: async () => {
              const service = await cacheService
              return service.clear()
            },
          }
        }
      } catch {}
    }
    return defaultCacheStore
  }

  /** Memoized get. Use in render or when reading computed. */
  async getValue(): Promise<unknown> {
    if (typeof this.component[this.method] !== 'function') return
    if (this.requestCachedPromise) return this.requestCachedPromise

    this.requestCachedPromise = (async () => {
      // 1. Check app cache if cache: true
      if (this.options.cache) {
        const store = this.getCacheStore()
        const cached = await store.get(this.getCacheKey())
        if (cached !== undefined) {
          this.requestCachedValue = cached
          return cached
        }
      }

      // 2. If already hydrated from persisted memo
      if (this.requestCachedValue !== undefined) {
        return this.requestCachedValue
      }

      // 3. Compute
      const result = await callWithDependencies(this.component, this.method)
      this.requestCachedValue = result

      // 4. Store in app cache if cache: true
      if (this.options.cache) {
        const store = this.getCacheStore()
        await store.set(this.getCacheKey(), result, this.options.seconds)
      }

      return result
    })()

    return this.requestCachedPromise
  }

  /** Thenable whose computation starts only when Edge evaluates this local. */
  protected getLazyValue(): PromiseLike<unknown> {
    return {
      then: (resolve, reject) => this.getValue().then(resolve, reject),
    }
  }

  /** The request is over: the next one computes again (persisted and app caches stay). */
  endRequest(): void {
    this.requestCachedValue = undefined
    this.requestCachedPromise = undefined
  }

  /** Bust cache (local request, persisted, and app cache). */
  async clearCache(): Promise<void> {
    this.requestCachedValue = undefined
    this.requestCachedPromise = undefined

    if (this.options.cache) {
      const store = this.getCacheStore()
      await store.delete(this.getCacheKey())
    }
  }

  async hydrate(memo: any) {
    if (this.options.persist && memo?.computed && this.name in memo.computed) {
      this.requestCachedValue = memo.computed[this.name]
      this.requestCachedPromise = Promise.resolve(this.requestCachedValue)
    }
  }

  async dehydrate(context: any) {
    if (this.options.persist && this.requestCachedValue !== undefined) {
      const existing = context.memo?.computed ?? {}
      context.addMemo('computed', {
        ...existing,
        [this.name]: this.requestCachedValue,
      })
    }
  }

  async render() {
    if (typeof this.component[this.method] !== 'function') return
    const value = this.getLazyValue()
    this.component.view.share({
      [this.name]: value,
    })
  }

  /** Throw when computed method is invoked as action. */
  async call(method: string, _params: unknown[], _returnEarly: () => void) {
    if (method === this.method) {
      throw new CannotCallComputedDirectlyException(
        (this.component as any).__name ?? this.component.constructor.name,
        this.method
      )
    }
  }
}

/** A computed method whose name a subclass gave to another method. */
class ComputedGuard extends Decorator {
  constructor(public member: string) {
    super()
  }

  async call(method: string) {
    if (method === this.member) {
      throw new CannotCallComputedDirectlyException(
        (this.component as any).__name ?? this.component.constructor.name,
        method
      )
    }
  }
}
