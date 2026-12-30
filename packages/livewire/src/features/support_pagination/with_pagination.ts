import { type BaseComponent } from '../../base_component.js'
import { type Constructor } from '../../types.js'
import { attachPaginationLinks } from './attach_links.js'
import { UnsafeClientInputException } from '../../utils/client_input.js'

/**
 * A duck-typed slice of Lucid's ModelQueryBuilder — just the one method
 * `paginate()` actually calls. Avoids a hard dependency on
 * `@adonisjs/lucid` from this package's public surface; any object
 * shaped like this (a real Lucid query builder, a hand-rolled one) works.
 */
export interface Paginatable<TResult> {
  paginate(page: number, perPage: number): Promise<TResult>
}

/** A page is a safe integer from 1 up; anything else the client sent is page 1. */
export function normalizePage(value: unknown): number {
  const page = typeof value === 'number' || typeof value === 'string' ? Number(value) : 1
  return Number.isSafeInteger(page) && page >= 1 ? page : 1
}

/**
 * A name the browser sent to an overridden navigation method that isn't a
 * paginator: the override may run, but `super` must not write it.
 */
export const refusedPageNames = new WeakMap<object, string>()

/** Components running a generic update hook for a navigation write: resetPage() is ignored. */
export const navigatingComponents = new WeakSet<object>()

/** A listener hands over its event payload (`{}`) where the page name goes. */
function toPageName(component: object, name: unknown): string {
  if (typeof name !== 'string') return 'page'
  if (refusedPageNames.get(component) === name) {
    throw new UnsafeClientInputException(
      `Livewire: property [${name}] cannot be updated from the browser`
    )
  }
  return name
}

const mixinMethods = new WeakSet<object>()

/** Whether `method` is one of the trait's own navigation methods, not an override. */
export function isPaginationMethod(method: unknown): boolean {
  return typeof method === 'function' && mixinMethods.has(method)
}

/** Whether `method` is, or overrides, one of the trait's navigation methods. */
export function inheritsPaginationMethod(component: object, method: string): boolean {
  for (let target = component; target; target = Object.getPrototypeOf(target)) {
    if (isPaginationMethod(Object.getOwnPropertyDescriptor(target, method)?.value)) return true
  }
  return false
}

/**
 * Opt-in trait, applied via `compose(Component, WithPagination)` — not
 * composed into the base `Component`, matching how PHP Livewire's
 * `WithPagination` is `use`d only by components that actually paginate.
 *
 * Declares a real `page = 1` property (so `Post.paginate(10)`-style
 * usage works with zero extra setup, matching the official trait's
 * every example) and the navigation methods (`setPage`/`gotoPage`/
 * `nextPage`/`previousPage`/`resetPage`) plus a `paginate()` helper.
 *
 * Query-string sync is NOT automatic, unlike the PHP trait. Add `@url()`
 * yourself on top if you want `page` synced to the address bar:
 *
 * ```ts
 * export default class ShowPosts extends compose(Component, WithPagination) {
 *   @url()
 *   declare page: number
 * }
 * ```
 */
export function WithPagination<T extends Constructor<BaseComponent>>(Base: T) {
  const Paginated = class extends Base {
    page: number = 1

    /** Jump directly to a page number, floored at 1. */
    setPage(page: number, pageName: string = 'page'): void {
      ;(this as any)[toPageName(this, pageName)] = normalizePage(page)
    }

    /** Alias of `setPage`, as in PHP Livewire (`wire:click="gotoPage(3)"`). */
    gotoPage(page: number, pageName: string = 'page'): void {
      this.setPage(page, pageName)
    }

    /** Go to the next page. */
    nextPage(pageName: string = 'page'): void {
      const name = toPageName(this, pageName)
      const next = normalizePage((this as any)[name]) + 1
      ;(this as any)[name] = normalizePage(Math.min(next, Number.MAX_SAFE_INTEGER))
    }

    /** Go to the previous page, floored at 1. */
    previousPage(pageName: string = 'page'): void {
      const name = toPageName(this, pageName)
      ;(this as any)[name] = normalizePage(normalizePage((this as any)[name]) - 1)
    }

    /** Reset the page back to 1 — call from an action that changes a filter/search property. */
    resetPage(pageName: string = 'page'): void {
      if (navigatingComponents.has(this)) return
      ;(this as any)[toPageName(this, pageName)] = 1
    }

    /**
     * Wraps Lucid's native `queryBuilder.paginate(page, perPage)` —
     * pagination logic itself isn't reimplemented here, just the glue
     * between the component's current page property and the call.
     *
     * `pageName` targets a different property than `page` — declare it
     * yourself (e.g. `invoicesPage = 1`) for a second paginator in the
     * same component; every method above accepts the same parameter.
     */
    async paginate<TResult>(
      queryBuilder: Paginatable<TResult>,
      perPage: number = 20,
      pageName: string = 'page'
    ): Promise<TResult> {
      const page = normalizePage((this as any)[pageName])
      // A paginator without an initial value has to exist to be navigated
      ;(this as any)[pageName] ??= page
      const result = await queryBuilder.paginate(page, perPage)
      attachPaginationLinks(result, this as unknown as BaseComponent, pageName)
      return result
    }
  }

  for (const name of ['setPage', 'gotoPage', 'nextPage', 'previousPage', 'resetPage'] as const) {
    mixinMethods.add(Paginated.prototype[name])
  }

  return Paginated
}
